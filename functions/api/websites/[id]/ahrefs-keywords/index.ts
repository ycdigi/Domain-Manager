import { collectionCutoff } from '../../../../domain/collection-retention'
import type {Env} from '../../../../types'
import {checkAuth} from '../../../../utils/auth'
import {ahrefsKeywordTarget,keywordCaptureHash,validateKeywordCapture,type KeywordCapture} from '../../../../../shared/ahrefs-keywords'
import {articleQueryId} from '../../../../domain/website-articles'
import {keywordProjection} from '../../../../domain/keyword-reports'
const columns='id,website_id,domain,report_date,country,row_count,page_offset,page_limit,captured_at,saved_at'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const websiteId=Number(context.params.id);if(!Number.isSafeInteger(websiteId)||websiteId<1)return json(null,400,'网站编号无效')
 let before:number|undefined
 try{before=articleQueryId(new URL(context.request.url).searchParams.get('before'))}catch{return json(null,400,'分页编号无效')}
 try{
  const rows=(await context.env.DB.prepare(`SELECT ${columns} FROM website_keyword_snapshots WHERE website_id=?${before?' AND id<?':''} ORDER BY id DESC LIMIT 21`).bind(websiteId,...(before?[before]:[])).all()).results||[]
  return json({items:rows.slice(0,20),has_more:rows.length>20})
 }catch{return json(null,500,'关键词历史读取失败，请确认已应用 v1.40 迁移')}
}
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const websiteId=Number(context.params.id);if(!Number.isSafeInteger(websiteId)||websiteId<1)return json(null,400,'网站编号无效')
 try{
  const body=await context.request.json() as KeywordCapture,validation=validateKeywordCapture(body)
  if(validation)return json(null,400,validation)
  if(body.report_date<collectionCutoff())return json(null,400,'仅保留最近 180 天的关键词报告')
  if(Object.keys(body).some(key=>!['source_url','report_date','captured_at','rows'].includes(key)))return json(null,400,'关键词采集包含不支持的字段')
  if(Date.parse(body.captured_at)>Date.now()+300000||body.report_date>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date()))return json(null,400,'报告或采集时间不能在未来')
  const target=ahrefsKeywordTarget(body.source_url)!,hash=await keywordCaptureHash(body)
  const insert=context.env.DB.prepare(`INSERT INTO website_keyword_snapshots(website_id,domain,scope,report_date,country,row_count,page_offset,page_limit,source_url,rows_json,content_hash,captured_at)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM domains WHERE website_id=? AND (lower(rtrim(domain,'.'))=? OR lower(rtrim(domain,'.'))=?))
   ON CONFLICT(website_id,content_hash) DO NOTHING RETURNING ${columns}`).bind(websiteId,target.domain,target.scope,body.report_date,target.country,body.rows.length,target.offset,target.limit,body.source_url,JSON.stringify(body.rows),hash,body.captured_at,websiteId,target.domain,target.domain.startsWith('www.')?target.domain.slice(4):'www.'+target.domain)
  const receipt=context.env.DB.prepare(`SELECT ${columns.split(',').map(column=>'snapshot.'+column).join(',')},report.id AS report_id,report.keyword_count,report.page_count FROM website_keyword_snapshots snapshot JOIN website_keyword_reports report ON report.id=snapshot.report_id WHERE snapshot.website_id=? AND snapshot.content_hash=?`).bind(websiteId,hash)
  const results=await context.env.DB.batch([insert,...keywordProjection(context.env.DB,websiteId,body,hash),receipt])
  const inserted=Boolean(results[0].results?.length),existing=results[results.length-1].results?.[0]
  if(!existing)return json(null,409,'报告域名与目标网站不一致，请刷新网站资料后重新读取')
  return json({...existing,created:Boolean(inserted)},inserted?201:200,inserted?'关键词快照已保存':'此页已保存')
 }catch(error){if(String(error).includes('collection_disabled'))return json(null,409,'网站已暂停或停止经营，不能保存采集明细');return json(null,error instanceof SyntaxError?400:500,error instanceof SyntaxError?'JSON 格式无效':'关键词保存失败，请确认已应用 v1.41 迁移')}
}
