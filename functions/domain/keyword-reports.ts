import {keywordIdentity,keywordReportTarget} from '../../shared/keyword-reports'
import type {KeywordCapture} from '../../shared/ahrefs-keywords'
export function keywordProjection(db:D1Database,websiteId:number,body:KeywordCapture,hash:string){
 const target=keywordReportTarget(body.source_url)!
 const identity=[websiteId,target.domain,target.scope,body.report_date]
 const lookup='SELECT id FROM website_keyword_reports WHERE website_id=? AND domain=? AND scope=? AND report_date=?'
 const source='SELECT id FROM website_keyword_snapshots WHERE website_id=? AND content_hash=?'
 const rows=body.rows.map(row=>({...row,keyword_key:keywordIdentity(row.keyword)}))
 return [
  db.prepare(`INSERT INTO website_keyword_reports(website_id,domain,scope,report_date,country,created_at,updated_at)
   SELECT ?,?,?,?,?,saved_at,saved_at FROM website_keyword_snapshots WHERE website_id=? AND content_hash=?
   ON CONFLICT(website_id,domain,scope,report_date) DO NOTHING`).bind(...identity,target.country,websiteId,hash),
  db.prepare(`INSERT INTO website_keyword_entries(report_id,country,keyword_key,keyword,position,volume,kd,cpc,traffic,url,intents,captured_at,source_hash)
   SELECT (${lookup}),json_extract(item.value,'$.country'),json_extract(item.value,'$.keyword_key'),json_extract(item.value,'$.keyword'),json_extract(item.value,'$.position'),json_extract(item.value,'$.volume'),json_extract(item.value,'$.kd'),json_extract(item.value,'$.cpc'),json_extract(item.value,'$.traffic'),json_extract(item.value,'$.url'),json_extract(item.value,'$.intents'),snapshot.captured_at,snapshot.content_hash
   FROM json_each(?) item JOIN website_keyword_snapshots snapshot ON snapshot.id=(${source}) WHERE snapshot.report_id IS NULL
   ON CONFLICT(report_id,country,keyword_key) DO UPDATE SET keyword=excluded.keyword,position=excluded.position,volume=COALESCE(excluded.volume,website_keyword_entries.volume),kd=COALESCE(excluded.kd,website_keyword_entries.kd),cpc=COALESCE(excluded.cpc,website_keyword_entries.cpc),traffic=COALESCE(excluded.traffic,website_keyword_entries.traffic),url=excluded.url,intents=excluded.intents,captured_at=excluded.captured_at,source_hash=excluded.source_hash
   WHERE julianday(excluded.captured_at)>julianday(website_keyword_entries.captured_at) OR (julianday(excluded.captured_at)=julianday(website_keyword_entries.captured_at) AND excluded.source_hash>website_keyword_entries.source_hash)`).bind(...identity,JSON.stringify(rows),websiteId,hash),
  db.prepare(`UPDATE website_keyword_snapshots SET report_id=(${lookup}) WHERE id=(${source}) AND report_id IS NULL`).bind(...identity,websiteId,hash),
  db.prepare(`UPDATE website_keyword_reports SET page_count=(SELECT COUNT(*) FROM (SELECT page_offset,page_limit FROM website_keyword_snapshots WHERE report_id=website_keyword_reports.id GROUP BY page_offset,page_limit)),updated_at=MAX(updated_at,COALESCE((SELECT saved_at FROM website_keyword_snapshots WHERE id=(${source})),updated_at)) WHERE id=(${lookup})`).bind(websiteId,hash,...identity)
 ]
}
export async function backfillKeywordReports(db:D1Database,maxPages=Infinity){
 let processed=0
 for(;;){
  const rows=(await db.prepare('SELECT website_id,source_url,report_date,captured_at,rows_json,content_hash FROM website_keyword_snapshots WHERE report_id IS NULL ORDER BY id LIMIT 20').all<{website_id:number;source_url:string;report_date:string;captured_at:string;rows_json:string;content_hash:string}>()).results||[]
  if(!rows.length)return processed
  for(const row of rows){if(processed>=maxPages)return processed;const body={...row,rows:JSON.parse(row.rows_json)};if(!keywordReportTarget(row.source_url))throw new Error('旧关键词来源报告无效，未跳过记录');await db.batch(keywordProjection(db,row.website_id,body,row.content_hash));processed++}
 }
}

export function keywordBackupGroups(snapshots:Record<string,any>[]){
 const groups=new Map<string,{website_id:number;domain:string;scope:string;report_date:string;country:string;pages:Set<string>;entries:Map<string,Record<string,any>>}>()
 for(const snapshot of [...snapshots].sort((first,second)=>first.id-second.id)){
  const target=keywordReportTarget(snapshot.source_url)!
  const key=JSON.stringify([snapshot.website_id,target.domain,target.scope,snapshot.report_date])
  let group=groups.get(key)
  if(!group){group={website_id:snapshot.website_id,domain:target.domain,scope:target.scope,report_date:snapshot.report_date,country:target.country,pages:new Set(),entries:new Map()};groups.set(key,group)}
  group.pages.add(JSON.stringify([snapshot.page_offset,snapshot.page_limit]))
  for(const row of JSON.parse(snapshot.rows_json)){
   const keyword_key=keywordIdentity(row.keyword),identity=JSON.stringify([row.country,keyword_key]),old=group.entries.get(identity)
   if(old&&(Date.parse(snapshot.captured_at)<Date.parse(old.captured_at)||Date.parse(snapshot.captured_at)===Date.parse(old.captured_at)&&snapshot.content_hash<=old.source_hash))continue
   const next={...row,keyword_key,captured_at:snapshot.captured_at,source_hash:snapshot.content_hash}
   for(const field of ['volume','kd','cpc','traffic'])next[field]=next[field]??old?.[field]??null
   group.entries.set(identity,next)
  }
 }
 return groups
}
