import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
test('Wrangler remote SQL file progress is separated from its final JSON results',async()=>{
 const {readWranglerJson}=await import('../scripts/lib/wrangler-json.mjs')
 assert.deepEqual(readWranglerJson('├ Checking if file needs uploading\nUploading\n[\n {"success":true,"results":[{"pending":0}]}\n]\n'),[{success:true,results:[{pending:0}]}])
 assert.deepEqual(readWranglerJson('[{"results":[]}]'),[{results:[]}])
 assert.throws(()=>readWranglerJson('upload failed'),/JSON/)
})
const source='https://app.ahrefs.com/site-explorer/organic-keywords?target=example.test&mode=subdomains&country=allByLocation&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=100&offset=0&sort=OrganicTrafficInitial&sortDirection=desc'
const row=index=>({keyword:'keyword '+index,country:'us',position:8,volume:100,kd:0,cpc:null,traffic:4,url:'https://example.test/page/',intents:'I'})
const capture=(start,count,offset=0,extra={})=>({source_url:source.replace('offset=0','offset='+offset),report_date:'2026-12-03',captured_at:'2026-12-03T01:00:00Z',rows:Array.from({length:count},(_,index)=>row(start+index)),...extra})
const setup=async()=>{
 const store=database();store.init();store.sql("INSERT INTO websites(id,name) VALUES(1,'First'),(2,'Second'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,is_primary,service_type) VALUES(1,1,'example.test','r','2026-01-01','2027-01-01',1,'网站'),(2,2,'other.test','r','2026-01-01','2027-01-01',1,'网站')")
 const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
 const pages=await server.ssrLoadModule('/functions/api/websites/[id]/ahrefs-keywords/index.ts')
 const ctx=(body,query='',id='1',reportId='1')=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id,report_id:reportId},request:new Request('https://example.test/api/keywords'+query,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})})
 return {store,pages,ctx}
}
test('overlapping pages accumulate unique country-keywords, ignore retries and isolate dates and filters',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  const first=await pages.onRequestPost(ctx(capture(0,100)));assert.equal(first.status,201);assert.equal((await first.json()).data.keyword_count,100)
  const second=await pages.onRequestPost(ctx(capture(80,100,100)));assert.equal((await second.json()).data.keyword_count,180)
  const repeat=await pages.onRequestPost(ctx(capture(0,100)));const receipt=(await repeat.json()).data;assert.equal(receipt.keyword_count,180);assert.equal(receipt.page_count,2)
  assert.equal(store.sql('SELECT COUNT(*) count FROM website_keyword_entries')[0].count,180)
  await pages.onRequestPost(ctx(capture(0,1,0,{report_date:'2026-12-02'})))
  await pages.onRequestPost(ctx(capture(0,1,0,{source_url:source+'&keywordRules=boat'})))
  assert.equal(store.sql('SELECT COUNT(*) count FROM website_keyword_reports')[0].count,3)
  const endpoint=await server.ssrLoadModule('/functions/api/websites/[id]/keyword-reports/[report_id].ts')
  const firstPage=(await (await endpoint.onRequestGet(ctx())).json()).data;assert.equal(firstPage.items.length,50);assert.equal(firstPage.has_more,true)
  const secondPage=(await (await endpoint.onRequestGet(ctx(undefined,'?cursor='+encodeURIComponent(firstPage.next_cursor)))).json()).data
  assert.equal(secondPage.items.length,50);assert.ok(!secondPage.items.some(next=>firstPage.items.some(old=>old.country===next.country&&old.keyword_key===next.keyword_key)))
  assert.equal((await endpoint.onRequestGet(ctx(undefined,'?comparison_id=999'))).status,400)
  assert.equal((await endpoint.onRequestGet(ctx(undefined,'?cursor=not-json'))).status,400)
 }finally{store.close()}
})
test('canonical report scope ignores sort and pagination but retains semantic filters; Unicode identities normalize',async()=>{
 const {keywordReportTarget,keywordIdentity}=await server.ssrLoadModule('/shared/keyword-reports.ts')
 assert.equal(keywordReportTarget(source).scope,keywordReportTarget(source.replace('offset=0','offset=100').replace('sortDirection=desc','sortDirection=asc')).scope)
 assert.notEqual(keywordReportTarget(source).scope,keywordReportTarget(source+'&keywordRules=boat').scope)
 assert.equal(keywordIdentity(' CAFE\u0301  Search '),keywordIdentity('café search'))
})
test('same-day updates preserve missing metrics, ignore older captures, and expose paged comparisons without JSON scans',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  await pages.onRequestPost(ctx(capture(0,2)))
  await pages.onRequestPost(ctx(capture(0,1,0,{captured_at:'2026-12-03T02:00:00Z',rows:[{...row(0),keyword:' KEYWORD  0 ',position:3,volume:null,url:'https://example.test/new/'}]})))
  await pages.onRequestPost(ctx(capture(0,1,0,{captured_at:'2026-12-03T01:30:00Z',rows:[{...row(0),position:9}]})))
  const entry=store.sql("SELECT * FROM website_keyword_entries WHERE keyword_key='keyword 0'")[0];assert.equal(entry.position,3);assert.equal(entry.volume,100)
  await pages.onRequestPost(ctx(capture(0,1,0,{report_date:'2026-12-02'})))
  const reports=await server.ssrLoadModule('/functions/api/keywords.ts'),rows=await server.ssrLoadModule('/functions/api/websites/[id]/keyword-reports/[report_id].ts')
  const queries=[],context=ctx(undefined,'?website_id=1');context.env.DB={...store.db,prepare(sql){queries.push(sql);return store.db.prepare(sql)}}
  const summaries=(await (await reports.onRequestGet(context)).json()).data;assert.equal(summaries.items.length,2);assert.ok(queries.every(sql=>!/rows_json|SELECT\s+\*/i.test(sql)))
  const baseline=store.sql("SELECT id FROM website_keyword_reports WHERE report_date='2026-12-02'")[0].id
  const detail=(await (await rows.onRequestGet(ctx(undefined,'?comparison_id='+baseline))).json()).data;assert.equal(detail.items.length,2);assert.equal(detail.items[0].change,5);assert.equal(detail.items[0].previous_url,'https://example.test/page/')
  assert.equal((await rows.onRequestGet(ctx(undefined,'','2'))).status,404)
  store.sql("CREATE TRIGGER reject_keyword BEFORE INSERT ON website_keyword_entries BEGIN SELECT RAISE(ABORT,'rollback'); END")
  assert.equal((await pages.onRequestPost(ctx(capture(10,1)))).status,500)
  assert.equal(store.sql("SELECT COUNT(*) count FROM website_keyword_snapshots WHERE rows_json LIKE '%keyword 10%'")[0].count,0)
 }finally{store.close()}
})
test('legacy snapshots backfill idempotently and backup roundtrips derived reports and entries',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  await pages.onRequestPost(ctx(capture(0,2)))
  store.sql('UPDATE website_keyword_snapshots SET report_id=NULL; DELETE FROM website_keyword_entries; DELETE FROM website_keyword_reports')
  const {backfillKeywordReports}=await server.ssrLoadModule('/functions/domain/keyword-reports.ts')
  await backfillKeywordReports(store.db);await backfillKeywordReports(store.db)
  assert.equal(store.sql('SELECT COUNT(*) count FROM website_keyword_entries')[0].count,2)
  const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts'),backup=await exportBackup(store.db)
  assert.equal(backup.website_keyword_reports.length,1);assert.equal(backup.website_keyword_entries.length,2)
  store.init();const restored=await restoreBackup(store.db,backup);assert.equal(restored.status,200,JSON.stringify(restored))
  assert.equal(store.sql('SELECT keyword_count FROM website_keyword_reports')[0].keyword_count,2)
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
  const oldBackup={...backup};delete oldBackup.website_keyword_reports;delete oldBackup.website_keyword_entries
  store.init();assert.equal((await restoreBackup(store.db,oldBackup)).status,200)
  assert.equal(store.sql('SELECT keyword_count FROM website_keyword_reports')[0].keyword_count,2)
  const invalid={...backup,website_keyword_entries:backup.website_keyword_entries.map((entry,index)=>index?entry:{...entry,position:1})}
  assert.equal((await restoreBackup(store.db,invalid)).status,400)
 }finally{store.close()}
})
test('library defaults to latest scope reports, deduplicates overlaps and computes totals before pagination',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  await pages.onRequestPost(ctx(capture(0,60)))
  await pages.onRequestPost(ctx(capture(0,1,0,{source_url:source+'&keywordRules=boat',captured_at:'2026-12-03T02:00:00Z',rows:[{...row(0),position:25,url:'https://example.test/other/'}]})))
  await pages.onRequestPost(ctx(capture(100,1,0,{report_date:'2026-12-02'})))
  const endpoint=await server.ssrLoadModule('/functions/api/keywords.ts')
  const get=async query=>(await (await endpoint.onRequestGet(ctx(undefined,'?view=library'+query))).json()).data
  const data=await get('');assert.equal(data.items.length,50);assert.equal(data.summary.keywords,60);assert.equal(data.summary.pages,2);assert.equal(data.summary.top10_pages,1);assert.equal(data.countries[0].value,60);assert.equal(data.items[0].primary_domain,'example.test');assert.deepEqual(data.dates,[])
  const more=await get('&cursor='+encodeURIComponent(data.next_cursor));assert.equal(more.items.length,10);assert.equal(more.summary.keywords,60)
  const historical=await get('&website_id=1&date=2026-12-02');assert.equal(historical.summary.keywords,1);assert.equal(historical.items[0].keyword,'keyword 100')
  const absent=await get('&country=de&q=missing');assert.equal(absent.summary.keywords,0);assert.deepEqual(absent.country_options,['us'])
  const filtered=await get('&q=keyword%200');assert.equal(filtered.summary.keywords,1);assert.equal(filtered.summary.top10_pages,0)
  assert.equal((await endpoint.onRequestGet(ctx(undefined,'?view=library&date=2026-12-03'))).status,400)
 }finally{store.close()}
})

test('library keeps same keywords on different sites distinct and joins primary domains',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  await pages.onRequestPost(ctx(capture(0,1)))
  const second=capture(0,1,0,{source_url:source.replace('example.test','other.test'),rows:[{...row(0),url:'https://other.test/page/',position:12}]})
  assert.equal((await pages.onRequestPost(ctx(second,'','2'))).status,201)
  const {onRequestGet}=await server.ssrLoadModule('/functions/api/keywords.ts')
  const data=(await (await onRequestGet(ctx(undefined,'?view=library'))).json()).data
  assert.equal(data.summary.keywords,2);assert.equal(data.summary.pages,2);assert.equal(data.summary.top10_pages,1)
  assert.deepEqual(data.items.map(item=>item.primary_domain),['example.test','other.test'])
  const single=(await (await onRequestGet(ctx(undefined,'?view=library&website_id=2'))).json()).data
  assert.equal(single.items.length,1);assert.equal(single.items[0].website_id,2)
 }finally{store.close()}
})
test('page aggregation groups full URLs and page detail filters exactly without losing keywords',async()=>{
 const {store,pages,ctx}=await setup()
 try{
  await pages.onRequestPost(ctx(capture(0,60)))
  await pages.onRequestPost(ctx(capture(60,1,100,{rows:[{...row(60),url:'https://example.test/page/?variant=1',position:19}]})))
  const {onRequestGet}=await server.ssrLoadModule('/functions/api/keywords.ts')
  const get=async suffix=>(await (await onRequestGet(ctx(undefined,'?view=library'+suffix))).json()).data
  const grouped=await get('&group=pages');assert.equal(grouped.items.length,2)
  assert.equal(grouped.items[0].keyword_count,60);assert.equal(grouped.items[0].top10_keywords,60)
  assert.equal(grouped.items[1].top10_keywords,0);assert.equal(grouped.items[1].best_position,19)
  const detail=await get('&website_id=1&url='+encodeURIComponent('https://example.test/page/'))
  assert.equal(detail.summary.keywords,60);assert.equal(detail.items.length,50)
  assert.ok(detail.items.every(item=>item.url==='https://example.test/page/'))
  const second=await get('&website_id=1&url='+encodeURIComponent('https://example.test/page/')+'&cursor='+encodeURIComponent(detail.next_cursor))
  assert.equal(second.items.length,10)
 }finally{store.close()}
})
