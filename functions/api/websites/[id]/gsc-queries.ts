import {queryRelations} from '../../../domain/query-relations'
import {comparableQueryReports} from '../../../../shared/gsc-query-analysis'
import type {Env} from '../../../types'
import {checkAuth} from '../../../utils/auth'
import {validateQueryReport,queryReportScope,type QueryReport} from '../../../../shared/gsc-query'
import {collectionCutoff} from '../../../domain/collection-retention'
import {managementJson as json,managementError} from '../../../domain/website-management'
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 try{
  const id=Number(context.params.id),body=await context.request.json() as QueryReport,error=validateQueryReport(body)
  if(!Number.isSafeInteger(id)||id<1||error)return json(null,400,error||'网站编号无效')
  if(body.period_end<collectionCutoff()||body.period_end>new Date().toISOString().slice(0,10)||Date.parse(body.captured_at)>Date.now()+300000)return json(null,400,'报告须在保留窗口内且不能来自未来')
  const db=context.env.DB,domains=(await db.prepare('SELECT domain FROM domains WHERE website_id=?').bind(id).all<{domain:string}>()).results
  const host=(body.property.startsWith('sc-domain:')?body.property.slice(10):new URL(body.property).hostname).toLowerCase().replace(/^www\./,'')
  if(!domains.some(row=>row.domain.toLowerCase().replace(/^www\./,'')===host))return json(null,409,'GSC 资源不属于目标网站')
  const scope=queryReportScope(body),captured=new Date(body.captured_at).toISOString()
  const writes=[db.prepare(`INSERT INTO website_gsc_query_reports(website_id,scope,property,period_start,period_end,search_type,country,device,page,page_filter,coverage,captured_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(website_id,scope) DO UPDATE SET captured_at=MAX(captured_at,excluded.captured_at)`).bind(id,scope,body.property,body.period_start,body.period_end,body.search_type,body.country,body.device,body.page,body.page_filter,body.coverage,captured)]
  for(const row of body.rows)writes.push(db.prepare(`INSERT INTO website_gsc_query_entries(report_id,query,clicks,impressions,position,captured_at) SELECT id,?,?,?,?,? FROM website_gsc_query_reports WHERE website_id=? AND scope=? ON CONFLICT(report_id,query) DO UPDATE SET clicks=excluded.clicks,impressions=excluded.impressions,position=excluded.position,captured_at=excluded.captured_at WHERE excluded.captured_at>website_gsc_query_entries.captured_at`).bind(row.query,row.clicks,row.impressions,row.position,captured,id,scope))
  await db.batch(writes)
  return json(await db.prepare('SELECT id FROM website_gsc_query_reports WHERE website_id=? AND scope=?').bind(id,scope).first(),201,'Query 样本已保存')
 }catch(error){return managementError(error)}
}
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 try{
  const id=Number(context.params.id),params=new URL(context.request.url).searchParams,report=params.get('report_id'),after=params.get('after')||''
  if(!Number.isSafeInteger(id)||id<1||report&&!/^[1-9]\d*$/.test(report)||after.length>500)return json(null,400,'查询参数无效')
  const db=context.env.DB
  if(!report)return json((await db.prepare('SELECT r.*,(SELECT COUNT(*) FROM website_gsc_query_entries WHERE report_id=r.id) AS query_count FROM website_gsc_query_reports r WHERE website_id=? ORDER BY period_end DESC,id DESC LIMIT 100').bind(id).all()).results)
  const metadata=await db.prepare('SELECT * FROM website_gsc_query_reports WHERE website_id=? AND id=?').bind(id,Number(report)).first()
  if(!metadata)return json(null,404,'Query 报告不存在')
  if(params.has('relations')){const query=params.get('relations')||'';if(!query||query.length>500)return json(null,400,'Query 无效');return json(await queryRelations(db,id,metadata,query))}
  const comparison=params.get('comparison_id'),opportunity=params.get('opportunity')||'all',minimum=Number(params.get('min_impressions')||0)
  if(!['all','near_top10','no_clicks','click_drop','weak_ctr'].includes(opportunity)||!Number.isSafeInteger(minimum)||minimum<0||comparison&&!/^[1-9]\d*$/.test(comparison))return json(null,400,'机会筛选无效')
  let baseline:Record<string,unknown>|null=null
  if(comparison){baseline=await db.prepare('SELECT * FROM website_gsc_query_reports WHERE website_id=? AND id=?').bind(id,Number(comparison)).first();if(!baseline||!comparableQueryReports(metadata as unknown as QueryReport,baseline as unknown as QueryReport))return json(null,400,'只能比较同口径、等长且已结束的不重叠周期')}
  if(['click_drop','weak_ctr'].includes(opportunity)&&!baseline)return json(null,400,'请先选择可比周期')
  const rules:Record<string,string>={all:'1=1',near_top10:'c.position>10 AND c.position<=20',no_clicks:'c.clicks=0',click_drop:'p.clicks IS NOT NULL AND c.clicks<p.clicks',weak_ctr:'c.position<=10 AND c.position>0 AND p.impressions>0 AND c.impressions>0 AND 1.0*c.clicks/c.impressions<1.0*p.clicks/p.impressions'}
  const rows=(await db.prepare(`SELECT c.query,c.clicks,c.impressions,c.position,CASE WHEN c.impressions>0 THEN 100.0*c.clicks/c.impressions ELSE NULL END AS ctr,p.clicks AS previous_clicks,p.impressions AS previous_impressions,p.position AS previous_position FROM website_gsc_query_entries c LEFT JOIN website_gsc_query_entries p ON p.report_id=? AND p.query=c.query WHERE c.report_id=? AND c.query>? AND c.impressions>=? AND (${rules[opportunity]}) ORDER BY c.query LIMIT 51`).bind(baseline?.id??-1,Number(report),after,minimum).all()).results
  return json({report:metadata,items:rows.slice(0,50),next_cursor:rows.length>50?rows[49]!.query:null})
 }catch(error){return managementError(error)}
}
