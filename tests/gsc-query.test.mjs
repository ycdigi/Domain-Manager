import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const sample=()=>({property:'https://example.test/',period_start:'2026-11-01',period_end:'2026-11-28',search_type:'web',country:'',device:'',page:null,page_filter:null,coverage:'partial',captured_at:'2026-12-01T00:00:00.000Z',rows:[{query:'Resistor Calculator',clicks:2,impressions:100,position:12.4}]})
test('query contract requires explicit exact-page evidence and retains source dimensions',async()=>{
 const {validateQueryReport,queryReportScope}=await server.ssrLoadModule('/shared/gsc-query.ts')
 assert.equal(validateQueryReport(sample()),null)
 assert.ok(validateQueryReport({...sample(),page:'https://example.test/tool/'}))
 const page={...sample(),page:'https://example.test/tool/?a=1',page_filter:'exact'}
 assert.equal(validateQueryReport(page),null)
 assert.notEqual(queryReportScope(page),queryReportScope({...page,page:'https://example.test/tool/'}))
 assert.notEqual(queryReportScope(page),queryReportScope({...page,country:'usa'}))
 assert.notEqual(queryReportScope(page),queryReportScope({...page,device:'mobile'}))
 for(const patch of [{page:'https://evil.test/',page_filter:'exact'},{period_end:'2026-02-30'},{device:'unknown'},{rows:[{query:'x',clicks:20,impressions:10,position:1}]},{coverage:'complete'}])assert.ok(validateQueryReport({...sample(),...patch}))
})
test('query rows deduplicate by exact query text and reject inconsistent repeated metrics',async()=>{
 const {validateQueryReport,parseQueryTable}=await server.ssrLoadModule('/shared/gsc-query.ts')
 const rows=parseQueryTable('Query\tClicks\tImpressions\tCTR\tPosition\nresistor\t2\t100\t2%\t12.4')
 assert.deepEqual(rows,[{query:'resistor',clicks:2,impressions:100,position:12.4}])
 assert.ok(validateQueryReport({...sample(),rows:[...rows,...rows]}))
 assert.throws(()=>parseQueryTable('Query\tClicks\tImpressions\tPosition\nx\t1K\t100\t2'),/精确/)
})
test('query API isolates sites, deduplicates retries, preserves page evidence and clears paused collections',async()=>{
 const {database}=await import('./helpers/database.mjs'),store=database();store.init()
 try{
 store.sql("INSERT INTO websites(id,name) VALUES(1,'One'),(2,'Two'); INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,'example.test','r','2026-01-01','2027-01-01','网站'),(2,'other.test','r','2026-01-01','2027-01-01','网站')")
 const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret'),api=await server.ssrLoadModule('/functions/api/websites/[id]/gsc-queries.ts')
 const call=(method,body,query='',id='1')=>api[method==='POST'?'onRequestPost':'onRequestGet']({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id},request:new Request('https://test/api'+query,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})})
 assert.equal((await call('POST',sample())).status,201);assert.equal((await call('POST',sample())).status,201)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_gsc_query_entries')[0].n,1)
 const detail=(await(await call('GET',null,'?report_id=1')).json()).data
 assert.equal(detail.items[0].ctr,2);assert.equal(detail.report.page,null)
 assert.equal((await call('GET',null,'?report_id=1','2')).status,404)
 assert.equal((await call('POST',{...sample(),captured_at:'2026-11-30T00:00:00Z',rows:[{query:'Resistor Calculator',clicks:1,impressions:10,position:2}]})).status,201)
 assert.equal(store.sql('SELECT clicks FROM website_gsc_query_entries')[0].clicks,2)
 const taskApi=await server.ssrLoadModule('/functions/api/websites/[id]/tasks/index.ts')
 const taskResponse=await taskApi.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id:'1'},request:new Request('https://test/api/tasks',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({task_type:'SEO',title:'Improve query',description:'Add examples',target_url:'https://example.test/tool/',query_source:{report_id:1,query:'Resistor Calculator'}})})})
 assert.equal(taskResponse.status,201)
 const task=(await taskResponse.json()).data
 assert.equal(JSON.parse(task.seo_evidence_json).row.clicks,2)
 const {editWebsiteTask}=await server.ssrLoadModule('/functions/domain/website-task-transitions.ts')
 assert.equal((await editWebsiteTask(store.db,1,task.id,{status:'已完成'})).status,200)
 const review=store.sql('SELECT * FROM website_tasks WHERE review_of_task_id=?',[task.id])[0]
 assert.equal(review.seo_evidence_json,task.seo_evidence_json);assert.equal(review.target_url,task.target_url)
 const {reviewQueryTask}=await server.ssrLoadModule('/functions/domain/query-task-review.ts')
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'提升',note:'test'}})).status,400)
 store.sql("UPDATE website_tasks SET completed_at='2026-10-01' WHERE id=?",[task.id])
 store.sql("UPDATE website_tasks SET due_at='2026-10-29' WHERE id=?",[review.id])
 const beforeEvidence=JSON.parse(task.seo_evidence_json);beforeEvidence.report.period_start='2026-09-01';beforeEvidence.report.period_end='2026-09-28'
 store.sql('UPDATE website_tasks SET seo_evidence_json=? WHERE id=?',[JSON.stringify(beforeEvidence),review.id])
 for(const invalid of ['{', 'null', '{}', JSON.stringify({...beforeEvidence,row:{...beforeEvidence.row,clicks:-1}})]){
  store.sql('UPDATE website_tasks SET seo_evidence_json=? WHERE id=?',[invalid,review.id])
  const rejected=await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'提升',note:'invalid evidence'}})
  assert.equal(rejected.status,400,'invalid evidence must return a controlled rejection')
  assert.notEqual(store.sql('SELECT status FROM website_tasks WHERE id=?',[review.id])[0].status,'已完成')
 }
 store.sql('UPDATE website_tasks SET seo_evidence_json=? WHERE id=?',[JSON.stringify(beforeEvidence),review.id])
 store.sql("UPDATE website_gsc_query_reports SET country='usa' WHERE id=1")
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'提升',note:'different country'}})).status,400)
 store.sql("UPDATE website_gsc_query_reports SET country='' WHERE id=1")
 store.sql("UPDATE website_gsc_query_entries SET query='another query' WHERE report_id=1")
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'下降',note:'missing query'}})).status,400)
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'数据不足',note:'样本未包含该 Query'}})).status,200)
 const insufficient=store.sql('SELECT status,review_basis FROM website_tasks WHERE id=?',[review.id])[0]
 assert.equal(insufficient.status,'待跟进');assert.equal(JSON.parse(insufficient.review_basis).after.row,null)
 store.sql("UPDATE website_gsc_query_entries SET query='Resistor Calculator' WHERE report_id=1")
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'持平',note:'同口径 Query 样本对比'}})).status,200)
 const savedBasis=store.sql('SELECT review_basis FROM website_tasks WHERE id=?',[review.id])[0].review_basis
 assert.equal((await reviewQueryTask(store.db,1,review.id,{query_review:{report_id:1,conclusion:'下降',note:'overwrite'}})).status,409)
 assert.equal(store.sql('SELECT review_basis FROM website_tasks WHERE id=?',[review.id])[0].review_basis,savedBasis)

 assert.equal(store.sql('SELECT status FROM website_tasks WHERE id=?',[review.id])[0].status,'已完成')
 const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts')
 const backup=await exportBackup(store.db);store.init();const restored=await restoreBackup(store.db,backup);assert.equal(restored.status,200,JSON.stringify(restored))
 assert.equal(store.sql('SELECT clicks FROM website_gsc_query_entries')[0].clicks,2)
 store.sql("UPDATE websites SET stage='暂停' WHERE id=1")
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_gsc_query_entries')[0].n,0)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_tasks WHERE seo_evidence_json IS NOT NULL')[0].n,2)
 assert.equal((await call('POST',sample())).status,409)
 }finally{store.close()}
})
test('comparison only accepts equal complete non-overlapping windows with identical scope',async()=>{
 const {comparableQueryReports,queryOpportunity}=await server.ssrLoadModule('/shared/gsc-query-analysis.ts')
 const current={...sample(),period_start:'2026-11-01',period_end:'2026-11-28'},previous={...sample(),period_start:'2026-10-04',period_end:'2026-10-31'}
 assert.equal(comparableQueryReports(current,previous,'2026-12-04'),true)
 for(const patch of [{country:'usa'},{page:'https://example.test/'},{period_start:'2026-10-03'},{period_end:'2026-11-01'}])assert.equal(comparableQueryReports(current,{...previous,...patch},'2026-12-04'),false)
 assert.equal(comparableQueryReports(current,previous,'2026-11-28'),false)
 const row={query:'x',clicks:2,impressions:100,position:12}
 assert.equal(queryOpportunity(row,'near_top10',100),true);assert.equal(queryOpportunity(row,'near_top10',101),false)
 assert.equal(queryOpportunity(row,'click_drop',10,null),false)
 assert.equal(queryOpportunity(row,'click_drop',10,{...row,clicks:4}),true)
})
test('query relations only associate exact pages from the same website and report dimensions',async()=>{
 const {database}=await import('./helpers/database.mjs'),store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(1,'One'),(2,'Two')")
  const base=sample()
  const fixtures=[
   {id:1,site:1,page:'https://example.test/a/'},
   {id:2,site:2,page:'https://example.test/other-site/'},
   {id:3,site:1,page:'https://example.test/country/',country:'usa'},
   {id:4,site:1,page:'https://example.test/device/',device:'mobile'},
   {id:5,site:1,page:'https://example.test/old/',period_start:'2026-10-01',period_end:'2026-10-28'},
   {id:6,site:1,page:null},
   {id:7,site:1,page:'https://example.test/b/'},
  ]
  for(const f of fixtures){
   const r={...base,...f}
   store.sql('INSERT INTO website_gsc_query_reports(id,website_id,scope,property,period_start,period_end,search_type,country,device,page,page_filter,coverage,captured_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[r.id,r.site,String(r.id),r.property,r.period_start,r.period_end,r.search_type,r.country,r.device,r.page,r.page?'exact':null,'partial',r.captured_at])
   store.sql('INSERT INTO website_gsc_query_entries VALUES(?,?,?,?,?,?)',[r.id,'Resistor Calculator',2,100,12.4,r.captured_at])
  }
  const {queryRelations}=await server.ssrLoadModule('/functions/domain/query-relations.ts')
  const result=await queryRelations(store.db,1,base,'Resistor Calculator')
  assert.deepEqual(result.pages.map(p=>p.page),['https://example.test/a/','https://example.test/b/'])
  assert.equal(result.coverage,'partial')
  assert.deepEqual((await queryRelations(store.db,1,base,'unobserved')).pages,[])
 }finally{store.close()}
})
test('query review cannot use a reopened parent as a completed optimization',async()=>{
 const {database}=await import('./helpers/database.mjs'),store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(1,'One')")
  store.sql("INSERT INTO website_tasks(id,website_id,task_type,title,status,completed_at) VALUES(1,1,'SEO','Change page','待做','2026-10-01')")
  const evidence={report:{...sample(),period_start:'2026-09-01',period_end:'2026-09-28'},row:sample().rows[0]}
  store.sql("INSERT INTO website_tasks(id,website_id,task_type,title,status,due_at,review_of_task_id,seo_evidence_json) VALUES(2,1,'SEO复查','Review','待做','2026-10-29',1,?)",[JSON.stringify(evidence)])
  const r=sample()
  store.sql('INSERT INTO website_gsc_query_reports VALUES(1,1,?,?,?,?,?,?,?,?,?,?,?)',['scope',r.property,r.period_start,r.period_end,r.search_type,r.country,r.device,r.page,r.page_filter,r.coverage,r.captured_at])
  const {reviewQueryTask}=await server.ssrLoadModule('/functions/domain/query-task-review.ts')
  assert.equal((await reviewQueryTask(store.db,1,2,{query_review:{report_id:1,conclusion:'数据不足',note:'Not completed'}})).status,400)
  assert.equal(store.sql('SELECT review_basis FROM website_tasks WHERE id=2')[0].review_basis,null)
 }finally{store.close()}
})
