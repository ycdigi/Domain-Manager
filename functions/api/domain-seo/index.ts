import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
import { ahrefsDecision, ahrefsIntervalMs, validateAhrefsItem, type AhrefsItem } from '../../../shared/ahrefs'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
const latestJoin=`LEFT JOIN domain_seo_snapshots s ON s.id=(SELECT id FROM domain_seo_snapshots WHERE domain_id=d.id AND domain=lower(rtrim(d.domain,'.')) ORDER BY saved_at DESC LIMIT 1)`
const readLatest=async(db:D1Database,ids:number[])=>{const rows=await db.prepare(`SELECT d.id AS requested_id,lower(rtrim(d.domain,'.')) AS requested_domain,s.* FROM domains d ${latestJoin} WHERE d.id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<any>();return rows.results.map(row=>({domain_id:row.requested_id,domain:row.requested_domain,latest:row.id?present(row):null}))}
const present=(row:any)=>row?{id:row.id,domain_id:row.domain_id,domain:row.domain,source:row.source,organic_keywords:row.organic_keywords,captured_at:row.captured_at,saved_at:row.saved_at,metrics:JSON.parse(row.metrics_json)}:null
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const params=new URL(context.request.url).searchParams,raw=params.get('ids')||'',history=params.get('history')==='1'
 if(!/^\d+(,\d+)*$/.test(raw))return json(null,400,'请提供域名编号')
 const ids=[...new Set(raw.split(',').map(Number))]
 if(ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<1)||history&&ids.length!==1)return json(null,400,'域名编号无效')
 try{
  const domains=(await context.env.DB.prepare(`SELECT id,domain FROM domains WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:number;domain:string}>()).results||[]
  if(history){const domain=domains[0];if(!domain)return json(null,404,'域名不存在')
   const rows=await context.env.DB.prepare(`SELECT s.* FROM domain_seo_snapshots s JOIN domains d ON d.id=s.domain_id AND lower(rtrim(d.domain,'.'))=s.domain WHERE s.domain_id=? AND s.domain=? ORDER BY s.saved_at DESC LIMIT 100`).bind(domain.id,domain.domain.toLowerCase().replace(/\.$/,'')).all()
   return json(rows.results.map(present))
  }
  if(!domains.length)return json([])
  return json(await readLatest(context.env.DB,ids))
 }catch{return json(null,500,'读取 Ahrefs 历史失败，请确认已应用 v1.34 迁移')}
}
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 let items:AhrefsItem[]
 try{items=(await context.request.json() as {items:AhrefsItem[]}).items}catch{return json(null,400,'请求必须为 JSON')}
 if(!Array.isArray(items)||!items.length||items.length>100)return json(null,400,'每次保存 1–100 个域名')
 const now=Date.now(),saved_at=new Date(now).toISOString(),cutoff=new Date(now-ahrefsIntervalMs).toISOString(),seen=new Set<number>()
 for(const item of items){const error=validateAhrefsItem(item,now);if(error||seen.has(item.domain_id))return json(null,400,error||'域名重复');seen.add(item.domain_id)}
 try{
  // The condition is evaluated by SQLite when each INSERT executes, also across devices.
  const inserted=await context.env.DB.prepare(`INSERT INTO domain_seo_snapshots(domain_id,domain,organic_keywords,metrics_json,captured_at,saved_at)
   SELECT d.id,lower(rtrim(d.domain,'.')),json_extract(incoming.value,'$.metrics.organic_keywords'),json_extract(incoming.value,'$.metrics'),json_extract(incoming.value,'$.captured_at'),?
   FROM json_each(?) incoming JOIN domains d ON d.id=json_extract(incoming.value,'$.domain_id') AND lower(rtrim(d.domain,'.'))=json_extract(incoming.value,'$.domain')
   ${latestJoin}
   WHERE s.id IS NULL OR (s.saved_at<? AND s.organic_keywords<>json_extract(incoming.value,'$.metrics.organic_keywords') AND s.captured_at<json_extract(incoming.value,'$.captured_at'))
   RETURNING *`).bind(saved_at,JSON.stringify(items),cutoff).all<any>()
  const saved=new Set(inserted.results.map(row=>row.domain_id)),latest=await readLatest(context.env.DB,items.map(item=>item.domain_id))
  return json(items.map(item=>{
   const row=latest.find(row=>row.domain_id===item.domain_id&&row.domain===item.domain)?.latest||null,decision=ahrefsDecision(row,item.metrics.organic_keywords,now)
   const stale=decision.eligible&&row&&row.captured_at>=item.captured_at&&row.organic_keywords!==item.metrics.organic_keywords
   return {domain_id:item.domain_id,domain:item.domain,reason:saved.has(item.domain_id)?'saved':!row?'domain_changed':stale?'stale':decision.reason,latest:row,next_update_at:decision.next_update_at}
  }))
 }catch(error){if(String(error).includes('collection_disabled'))return json(null,409,'部分网站已暂停或停止经营，不能保存采集明细');return json(null,500,'保存 Ahrefs 指标失败，请确认已应用 v1.34 迁移')}
}
