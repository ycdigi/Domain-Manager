import type {Env} from '../../../../types'
import {checkAuth} from '../../../../utils/auth'
import {keywordIdentity,type KeywordReport} from '../../../../../shared/keyword-reports'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const websiteId=Number(context.params.id),reportId=Number(context.params.report_id),params=new URL(context.request.url).searchParams
 const comparison=params.get('comparison_id'),country=params.get('country')||'',search=params.get('q')||'',cursor=params.get('cursor')||''
 if(![websiteId,reportId].every(value=>Number.isSafeInteger(value)&&value>0)||comparison!==null&&(!/^[1-9]\d*$/.test(comparison)||!Number.isSafeInteger(Number(comparison)))||country&&!/^[a-z]{2}$/.test(country)||search.length>500||cursor.length>3000)return json(null,400,'关键词查询参数无效')
 let after:string[]|null=null
 try{if(cursor){after=JSON.parse(cursor);if(!Array.isArray(after)||after.length!==2||after.some(item=>typeof item!=='string')||! /^[a-z]{2}$/.test(after[0]!))throw new Error()}}catch{return json(null,400,'关键词游标无效')}
 try{
  const report=await context.env.DB.prepare('SELECT id,website_id,domain,scope,report_date,country,keyword_count,page_count,created_at,updated_at FROM website_keyword_reports WHERE website_id=? AND id=?').bind(websiteId,reportId).first<KeywordReport>()
  if(!report)return json(null,404,'关键词报告不存在')
  let baseline:KeywordReport|null=null
  if(comparison){baseline=await context.env.DB.prepare('SELECT id,website_id,domain,scope,report_date,country,keyword_count,page_count,created_at,updated_at FROM website_keyword_reports WHERE website_id=? AND id=?').bind(websiteId,Number(comparison)).first<KeywordReport>();if(!baseline||baseline.domain!==report.domain||baseline.scope!==report.scope||baseline.report_date>=report.report_date)return json(null,400,'仅可比较同域名、同范围的更早报告')}
  const clauses=['current.report_id=?'],values:unknown[]=[baseline?.id??-1,reportId]
  if(country){clauses.push('current.country=?');values.push(country)}if(search){clauses.push('instr(current.keyword_key,?)>0');values.push(keywordIdentity(search))}
  if(after){clauses.push('(current.country,current.keyword_key)>(?,?)');values.push(...after)}
  const items=(await context.env.DB.prepare(`SELECT current.country,current.keyword_key,current.keyword,current.position,current.volume,current.kd,current.cpc,current.traffic,current.url,current.intents,current.captured_at,current.source_hash,previous.position AS previous_position,previous.url AS previous_url,previous.position-current.position AS change FROM website_keyword_entries current LEFT JOIN website_keyword_entries previous ON previous.report_id=? AND previous.country=current.country AND previous.keyword_key=current.keyword_key WHERE ${clauses.join(' AND ')} ORDER BY current.country,current.keyword_key LIMIT 51`).bind(...values).all()).results||[]
  const page=items.slice(0,50),last=page[page.length-1]
  return json({report,comparison:baseline,items:page,has_more:items.length>50,next_cursor:items.length>50&&last?JSON.stringify([last.country,last.keyword_key]):null})
 }catch{return json(null,500,'关键词明细读取失败')}
}
