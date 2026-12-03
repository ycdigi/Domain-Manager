import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const source='https://app.ahrefs.com/site-explorer/organic-keywords?target=www.example.test%2F&mode=subdomains&country=allByLocation&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=50&offset=0&sort=OrganicTrafficInitial&sortDirection=desc'
const row={keyword:'boat lien search',country:'us',position:3,volume:100,kd:0,cpc:1.19,traffic:13,url:'https://www.example.test/guides/check/',intents:'I C'}
const sample=(overrides={})=>({source_url:source,report_date:'2026-12-03',captured_at:new Date().toISOString(),rows:[{...row}],...overrides})
test('keyword scope retains filters and location while presentation, dates and paging do not alter comparison scope',async()=>{
 const {ahrefsKeywordTarget}=await server.ssrLoadModule('/shared/ahrefs-keywords.ts')
 const target=ahrefsKeywordTarget(source);assert.equal(target.domain,'www.example.test');assert.equal(target.offset,0);assert.equal(target.country,'allByLocation')
 assert.equal(ahrefsKeywordTarget(source.replace('offset=0','offset=50').replace('today','2026-12-01')+'&hiddenColumns=kd&chartInterval=month3').scope,target.scope)
 assert.notEqual(ahrefsKeywordTarget(source+'&keywordRules=boat').scope,target.scope)
 assert.notEqual(ahrefsKeywordTarget(source.replace('allByLocation','us')).scope,target.scope)
 for(const value of [source.replace('app.ahrefs.com','evil.test'),source.replace('organic-keywords','organic-positions'),source.replace('%2F','%2Fblog%2F'),source+'&country=us',source.replace('dontCompare','2026-11-01'),source.replace('limit=50','limit=99999')])assert.equal(ahrefsKeywordTarget(value),null,value)
})
test('keyword validation rejects ambiguous identities and incomplete metrics without replacing missing values with zero',async()=>{
 const {validateKeywordCapture}=await server.ssrLoadModule('/shared/ahrefs-keywords.ts')
 assert.equal(validateKeywordCapture(sample()),null)
 assert.equal(validateKeywordCapture(sample({rows:[{...row,kd:null,cpc:null,volume:null,traffic:null}]})),null)
 assert.ok(validateKeywordCapture(sample({source_url:source.replace('today','2026-01-01')})))
 assert.ok(validateKeywordCapture(sample({rows:[{...row,secret:'not a keyword field'}]})))
 for(const value of [null,{},sample({rows:[]}),sample({report_date:'2026-02-30'}),sample({captured_at:'broken'}),sample({rows:[row,row]}),sample({rows:[{...row,position:null}]}),sample({rows:[{...row,position:0}]}),sample({rows:[{...row,country:''}]}),sample({rows:[{...row,kd:101}]}),sample({rows:[{...row,url:'https://evil.test/'}]}),sample({rows:[{...row,url:'javascript:alert(1)'}]})])assert.ok(validateKeywordCapture(value),JSON.stringify(value)?.slice(0,100))
})
test('rank comparisons use keyword and country, preserve URL changes and never infer new or lost rankings from partial pages',async()=>{
 const {compareKeywordPages,ahrefsKeywordTarget}=await server.ssrLoadModule('/shared/ahrefs-keywords.ts')
 const base={...sample(),scope:ahrefsKeywordTarget(source).scope,domain:'www.example.test'}
 const old={...base,report_date:'2026-12-01',rows:[{...row,position:8,url:'https://www.example.test/old/'},{...row,keyword:'old only'},{...row,country:'gb',position:2}]}
 const result=compareKeywordPages({...base,rows:[row,{...row,keyword:'current only'},{...row,country:'gb',position:5}]},old)
 assert.equal(result.comparable,true);assert.equal(result.rows[0].change,5);assert.equal(result.rows[0].previous_url,'https://www.example.test/old/');assert.equal(result.rows[1].change,null);assert.equal(result.rows[1].status,'未在对照页出现');assert.equal(result.rows[2].change,-3);assert.equal(result.rows.length,3)
 assert.equal(compareKeywordPages(base,{...old,scope:'different'}).comparable,false)
 assert.equal(compareKeywordPages(base,{...old,report_date:'2026-12-04'}).comparable,false)
})
const setup=async()=>{
 const store=database();store.init();store.sql("INSERT INTO websites(id,name) VALUES(1,'First'),(2,'Second'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,is_primary,service_type) VALUES(1,1,'example.test','r','2026-01-01','2027-01-01',1,'网站'),(2,2,'other.test','r','2026-01-01','2027-01-01',1,'网站')")
 const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
 const list=await server.ssrLoadModule('/functions/api/websites/[id]/ahrefs-keywords/index.ts'),detail=await server.ssrLoadModule('/functions/api/websites/[id]/ahrefs-keywords/[snapshot_id].ts')
 const ctx=(id='1',body,snapshotId='1',query='')=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id,snapshot_id:snapshotId},request:new Request('https://example.test/api'+query,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})})})
 return {store,list,detail,ctx}
}
test('keyword snapshots save atomically, deduplicate page retries and list metadata without loading rows',async()=>{
 const {store,list,detail,ctx}=await setup()
 try{
  const saved=await list.onRequestPost(ctx('1',sample()));assert.equal(saved.status,201);const receipt=(await saved.json()).data;assert.equal(receipt.row_count,1);assert.equal(receipt.rows,undefined)
  assert.equal((await list.onRequestPost(ctx('1',sample({captured_at:new Date().toISOString()})))).status,200)
  assert.equal((await list.onRequestPost(ctx('2',sample()))).status,409)
  const queries=[],context=ctx(),prepare=store.db.prepare;context.env.DB={...store.db,prepare(sql){queries.push(sql);return prepare(sql)}}
  const history=(await (await list.onRequestGet(context)).json()).data;assert.equal(history.items.length,1);assert.equal(history.items[0].rows_json,undefined);assert.ok(queries.every(sql=>!/rows_json|SELECT\s+\*/i.test(sql)))
  assert.deepEqual((await (await detail.onRequestGet(ctx('1',undefined,String(receipt.id)))).json()).data.rows,[row])
  assert.equal((await detail.onRequestGet(ctx('2',undefined,String(receipt.id)))).status,404)
  for(let index=0;index<21;index++)await list.onRequestPost(ctx('1',sample({rows:[{...row,keyword:'word '+index}]})))
  const first=(await (await list.onRequestGet(ctx())).json()).data;assert.equal(first.items.length,20);assert.equal(first.has_more,true)
  const second=(await (await list.onRequestGet(ctx('1',undefined,'1','?before='+first.items.at(-1).id))).json()).data;assert.equal(second.items.length,2)
  const unsigned=ctx();unsigned.request=new Request('https://example.test/api');assert.equal((await list.onRequestGet(unsigned)).status,401)
  assert.equal((await list.onRequestPost(ctx('1',sample({report_date:'2099-01-01'})))).status,400)
  store.sql('DELETE FROM websites WHERE id=1');assert.equal(store.sql('SELECT COUNT(*) n FROM website_keyword_snapshots')[0].n,0)
 }finally{store.close()}
})
test('keyword migration and backup restore preserve rows, associations, deduplication and record IDs',async()=>{
 const {store,list,ctx}=await setup()
 try{
  const expected=store.sql('PRAGMA table_info(website_keyword_snapshots)');store.sql('DROP TABLE website_keyword_snapshots')
  const migration=readFileSync('scripts/migrations/schema-migration-v1.40.0.sql','utf8');store.script(migration);store.script(migration);store.script(readFileSync('scripts/migrations/schema-migration-v1.41.0.sql','utf8'));assert.deepEqual(store.sql('PRAGMA table_info(website_keyword_snapshots)'),expected)
  await list.onRequestPost(ctx('1',sample()))
  const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts'),backup=await exportBackup(store.db)
  assert.equal(backup.website_keyword_snapshots.length,1);const original=backup.website_keyword_snapshots;store.init();assert.equal((await restoreBackup(store.db,backup)).status,200)
  assert.deepEqual((await exportBackup(store.db)).website_keyword_snapshots,original)
  assert.equal((await restoreBackup(store.db,backup)).status,200);assert.equal(store.sql('SELECT COUNT(*) n FROM website_keyword_snapshots')[0].n,1)
  assert.equal((await restoreBackup(store.db,{...backup,website_keyword_snapshots:[{...original[0],content_hash:'bad'}]})).status,400)
  assert.equal((await restoreBackup(store.db,{...backup,website_keyword_snapshots:[{...original[0],id:null}]})).status,400)
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 }finally{store.close()}
})
test('keyword bridge uses a distinct capture, checks the active page and limits API methods',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),state={connection:{origin:'https://example.test',token:'session'}},requests=[],scripts=[],tab={id:1,windowId:10,url:source}
 const browser={storage:{local:{get:async()=>state,set:async value=>Object.assign(state,value)}},tabs:{query:async()=>[structuredClone(tab)]},scripting:{executeScript:async input=>{scripts.push(input);return [{result:sample()}]}}}
 const bridge=createBridge(browser,async(url,options)=>{requests.push([url,options.method]);return Response.json({data:{items:[],has_more:false}})})
 assert.equal((await bridge({type:'CAPTURE_AHREFS_KEYWORDS'})).tab_id,1);assert.equal(scripts[0].func.name,'readAhrefsKeywords');assert.equal(requests.length,0)
 await assert.rejects(bridge({type:'CAPTURE_AHREFS'}),/Dashboard/)
 for(const path of ['/api/websites/1/ahrefs-keywords','/api/websites/1/ahrefs-keywords?before=20','/api/websites/1/ahrefs-keywords/3'])await bridge({type:'API',path})
 await bridge({type:'API',method:'POST',path:'/api/websites/1/ahrefs-keywords',body:sample()})
 for(const method of ['PATCH','DELETE'])await assert.rejects(bridge({type:'API',method,path:'/api/websites/1/ahrefs-keywords/3'}),/不支持/)
 browser.scripting.executeScript=async()=>{tab.url=source+'&keywordRules=new';return [{result:sample()}]}
 await assert.rejects(bridge({type:'CAPTURE_AHREFS_KEYWORDS'}),/页面已变化/)
})
