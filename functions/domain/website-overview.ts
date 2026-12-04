import {gscNextUpdate,type GscContext} from '../../shared/gsc'
import {rollingGscDays,type TopPageSnapshot} from '../../shared/top-pages'
export async function websiteOverview(db:D1Database){
 const [sites,snapshots,seo]=await db.batch([
  db.prepare(`SELECT w.id,w.name,w.stage,w.priority_order,(SELECT json_group_array(batch_id) FROM website_batch_members WHERE website_id=w.id AND membership_status='active') AS batch_ids_json,d.id AS domain_id,d.domain FROM websites w LEFT JOIN domains d ON d.id=(SELECT id FROM domains WHERE website_id=w.id ORDER BY is_primary DESC,domain LIMIT 1) WHERE w.lifecycle='active' AND w.stage<>'暂停' AND EXISTS(SELECT 1 FROM website_top_page_snapshots s WHERE s.website_id=w.id AND s.gsc_json IS NOT NULL AND s.gsc_saved_at IS NOT NULL) ORDER BY CASE w.stage WHEN '待评估' THEN 0 WHEN '验证' THEN 1 WHEN '增长' THEN 2 WHEN '平稳' THEN 3 WHEN '下降' THEN 4 WHEN '维护' THEN 5 ELSE 6 END,w.priority_order,w.id`),
  db.prepare('SELECT website_id,recorded_date,gsc_json,gsc_saved_at FROM website_top_page_snapshots WHERE gsc_json IS NOT NULL AND gsc_saved_at IS NOT NULL ORDER BY gsc_saved_at,recorded_date'),
  db.prepare(`SELECT s.domain_id,s.domain,s.source,s.metrics_json,s.organic_keywords,s.captured_at,s.saved_at,s.id FROM domain_seo_snapshots s JOIN domains d ON d.id=s.domain_id AND lower(rtrim(d.domain,'.'))=s.domain WHERE d.id=(SELECT id FROM domains WHERE website_id=d.website_id ORDER BY is_primary DESC,domain LIMIT 1) ORDER BY s.captured_at DESC,s.id DESC`)
 ])
 return (sites.results||[]).flatMap((site:any)=>{
  const history=(snapshots.results||[]).filter((s:any)=>s.website_id===site.id).map((s:any)=>({...s,gsc:JSON.parse(s.gsc_json),pages:[]})) as (TopPageSnapshot&{website_id:number})[]
  const latest=history[history.length-1];if(!latest?.gsc)return []
  const gsc=latest.gsc as GscContext,entries=(seo.results||[]).filter((s:any)=>s.domain_id===site.domain_id),first=entries[0] as any,previous=entries.find((s:any)=>s!==first&&s.source===first?.source&&s.captured_at!==first.captured_at) as any
  const metric=(row:any,key:string)=>row?key==='keywords'?row.organic_keywords:JSON.parse(row.metrics_json).dr:null
  return [{id:site.id,name:site.name,stage:site.stage,batch_ids:JSON.parse(site.batch_ids_json||'[]'),domain:site.domain,gsc,daily:rollingGscDays(history),saved_at:latest.gsc_saved_at,next_update_at:gscNextUpdate(latest.gsc_saved_at),seo:{dr:metric(first,'dr'),previous_dr:metric(previous,'dr'),keywords:metric(first,'keywords'),previous_keywords:metric(previous,'keywords'),captured_at:first?.captured_at||null,previous_at:previous?.captured_at||null}}]
 })
}
