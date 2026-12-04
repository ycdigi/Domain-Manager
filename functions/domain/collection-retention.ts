// An inclusive calendar window, independent of the last time a site was visited.
export const collectionCutoff = (now = new Date().toISOString()) => {
 const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now))
 return new Date(Date.parse(today+'T00:00:00Z')-179*86400000).toISOString().slice(0,10)
}
export const pruneCollections = async (db:D1Database,now=new Date().toISOString()) => {
 const cutoff=collectionCutoff(now),limit=100
 const claim=await db.prepare(`INSERT INTO collection_retention(id,next_run_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET next_run_at=excluded.next_run_at WHERE collection_retention.next_run_at<=? RETURNING id`).bind(new Date(Date.parse(now)+60000).toISOString(),now).first()
 if(!claim)return
 const sources=[['website_gsc_query_reports','period_end'],['website_keyword_snapshots','report_date'],['website_keyword_reports','report_date'],['website_top_page_snapshots','recorded_date'],['website_search_snapshots','saved_at'],['domain_seo_snapshots','saved_at']]
 const writes=sources.map(([table,date])=>db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${date}<? ORDER BY ${date} LIMIT ${limit})`).bind(cutoff))
 writes.push(db.prepare(`UPDATE website_top_page_snapshots SET gsc_json=json_set(gsc_json,'$.daily',json(COALESCE((SELECT json_group_array(json(value)) FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')>=?),'[]'))) WHERE rowid IN (SELECT rowid FROM website_top_page_snapshots WHERE EXISTS(SELECT 1 FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')<?) LIMIT ${limit})`).bind(cutoff,cutoff))
 const results=await db.batch(writes)
 // A full chunk might have more work. Continue next minute; otherwise sleep a day.
 const remaining=results.some(result=>(result.meta.changes||0)>=limit)
 await db.prepare('UPDATE collection_retention SET next_run_at=? WHERE id=1').bind(new Date(Date.parse(now)+(remaining?60000:86400000)).toISOString()).run()
}
