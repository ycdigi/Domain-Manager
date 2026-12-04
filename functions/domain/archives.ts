import { after, digest, JobError } from './jobs'
import { collectionCutoff } from './collection-retention'
// Children are drained before parents; a chunk can never cascade an unbounded report.
const sources = {
 monitor_checks:{table:'website_monitor_checks',where:'checked_at<?',days:30},
 keyword_snapshots:{table:'website_keyword_snapshots',where:'report_date<?',days:180},
 keyword_entries:{table:'website_keyword_entries',where:'report_id IN (SELECT id FROM website_keyword_reports WHERE report_date<?)',days:180},
 keyword_reports:{table:'website_keyword_reports',where:'report_date<? AND NOT EXISTS(SELECT 1 FROM website_keyword_entries e WHERE e.report_id=website_keyword_reports.id) AND NOT EXISTS(SELECT 1 FROM website_keyword_snapshots s WHERE s.report_id=website_keyword_reports.id)',days:180},
 gsc_query_entries:{table:'website_gsc_query_entries',where:'report_id IN (SELECT id FROM website_gsc_query_reports WHERE period_end<?)',days:180},
 gsc_query_reports:{table:'website_gsc_query_reports',where:'period_end<? AND NOT EXISTS(SELECT 1 FROM website_gsc_query_entries e WHERE e.report_id=website_gsc_query_reports.id)',days:180},
 top_pages:{table:'website_top_page_snapshots',where:'recorded_date<?',days:180},
 site_search:{table:'website_search_snapshots',where:'saved_at<?',days:180},
 domain_seo:{table:'domain_seo_snapshots',where:'saved_at<?',days:180},
 job_attempts:{table:'job_attempts',where:"finished_at<? AND job_id IN (SELECT id FROM jobs WHERE status IN ('succeeded','dead'))",days:7},
 jobs:{table:'jobs',where:"finished_at<? AND status IN ('succeeded','dead') AND NOT EXISTS(SELECT 1 FROM job_attempts a WHERE a.job_id=jobs.id)",days:7},
 incidents:{table:'ops_incidents',where:'resolved_at<?',days:90}
} as const
export type ArchiveSource = keyof typeof sources | 'gsc_days'
export const archiveSources:ArchiveSource[]=[...Object.keys(sources) as (keyof typeof sources)[],'gsc_days']
export const putVerifiedArchive = async (db:D1Database,bucket:R2Bucket,source:string,rows:Record<string,unknown>[],now:string,days=365) => {
 const text=rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
 if(new TextEncoder().encode(text).length>(source==='backups'?20:1)*1024*1024)throw new JobError('archive_chunk_too_large',false)
 const compressed=new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
 const checksum=await digest(compressed),key=`archives/${source}/${now.slice(0,10)}/${checksum}.ndjson.gz`
 await db.prepare(`INSERT INTO archive_objects(object_key,source,checksum,row_count,bytes,status,created_at,expires_at) VALUES(?,?,?,?,?,'pending',?,?) ON CONFLICT(object_key) DO NOTHING`)
  .bind(key,source,checksum,rows.length,compressed.length,now,after(now,days*86400000)).run()
 await bucket.put(key,compressed,{httpMetadata:{contentType:'application/x-ndjson',contentEncoding:'gzip'},customMetadata:{sha256:checksum}})
 const stored=await bucket.get(key)
 if(!stored||await digest(new Uint8Array(await stored.arrayBuffer()))!==checksum)throw new JobError('archive_verification')
 await db.prepare("UPDATE archive_objects SET status='verified' WHERE object_key=? AND checksum=?").bind(key,checksum).run()
 return key
}
export const archiveChunk = async (db:D1Database,bucket:R2Bucket,source:ArchiveSource,now:string) => {
 const definition=source==='gsc_days'?{table:'website_top_page_snapshots',where:"gsc_json IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')<?)",days:180}:sources[source]
 if(!definition)throw new JobError('invalid_archive_source',false)
 const cutoff=definition.days===180?collectionCutoff(now):after(now,-definition.days*86400000)
 const order=source==='gsc_days'?'rowid':definition.where.split(/[< ]/)[0]
 const rows=(await db.prepare(`SELECT rowid AS _archive_rowid,* FROM ${definition.table} WHERE ${definition.where} ORDER BY ${order},rowid LIMIT 20`).bind(cutoff).all<Record<string,unknown>>()).results||[]
 // Keep memory bounded even when the table contains large JSON values.
 const selected:Record<string,unknown>[]=[];let bytes=0
 for(const row of rows){const size=new TextEncoder().encode(JSON.stringify(row)).length;if(bytes+size>256*1024&&selected.length)break;selected.push(row);bytes+=size}
 if(!selected.length)return {deleted:0,more:false}
 const key=await putVerifiedArchive(db,bucket,source,selected,now,['jobs','job_attempts','incidents'].includes(source)?90:365)
 const writes=selected.map(row=>{
  const fields=Object.keys(row).filter(k=>k!=='_archive_rowid'),guard=fields.map(k=>`"${k}" IS ?`).join(' AND '),values=fields.map(k=>row[k] as string|number|null)
  if(source==='gsc_days')return db.prepare(`UPDATE website_top_page_snapshots SET gsc_json=json_set(gsc_json,'$.daily',json(COALESCE((SELECT json_group_array(json(value)) FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')>=?),'[]'))) WHERE rowid=? AND ${guard}`).bind(cutoff,row._archive_rowid as number,...values)
  return db.prepare(`DELETE FROM ${definition.table} WHERE rowid=? AND ${guard} AND ${definition.where}`).bind(row._archive_rowid as number,...values,cutoff)
 })
 const deletes=writes.length
 if(source==='keyword_snapshots'){
  const ids=[...new Set(selected.map(row=>row.report_id).filter(id=>id!=null))]
  writes.push(db.prepare('UPDATE website_keyword_reports SET page_count=(SELECT COUNT(*) FROM (SELECT page_offset,page_limit FROM website_keyword_snapshots WHERE report_id=website_keyword_reports.id GROUP BY page_offset,page_limit)) WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)))
 }
 const result=await db.batch(writes)
 return {deleted:result.slice(0,deletes).reduce((sum,row)=>sum+(row.meta.changes||0),0),more:selected.length===20||selected.length<rows.length,object_key:key}
}
export const expireArchives = async (db:D1Database,bucket:R2Bucket,now:string) => {
 const rows=(await db.prepare("SELECT object_key FROM archive_objects WHERE expires_at<? ORDER BY expires_at LIMIT 3").bind(now).all<{object_key:string}>()).results||[]
 for(const row of rows){await bucket.delete(row.object_key);await db.prepare('DELETE FROM archive_objects WHERE object_key=? AND expires_at<?').bind(row.object_key,now).run()}
}
