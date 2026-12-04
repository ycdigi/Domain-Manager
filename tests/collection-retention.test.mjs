import assert from 'node:assert/strict'
import {test,after,beforeEach} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
const store=database()
beforeEach(()=>{store.init();store.sql("INSERT INTO websites(id,name) VALUES(1,'One'),(2,'Two')")})
after(async()=>{store.close();await vite.close()})
const day=(date,clicks=1)=>({date,clicks,impressions:10,ctr:10,position:1})
const save=(date,days,id=1)=>store.sql('INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at) VALUES(?,?,?,?,?)',[id,date,'[]',JSON.stringify({property:'sc-domain:example.test',daily:days}),date+'T00:00:00Z'])
test('pausing atomically clears collected details, retains business records, and blocks late writes',()=>{
 save('2026-12-01',[day('2026-11-30')]);save('2026-12-01',[],2)
 store.sql("INSERT INTO website_work_records(website_id,kind,request_id) VALUES(1,'文章开发','keep')")
 store.sql("UPDATE websites SET stage='暂停' WHERE id=1")
 assert.equal(store.sql('SELECT * FROM website_top_page_snapshots WHERE website_id=1').length,0)
 assert.equal(store.sql('SELECT * FROM website_top_page_snapshots WHERE website_id=2').length,1)
 assert.equal(store.sql('SELECT * FROM website_work_records').length,1)
 assert.throws(()=>save('2026-12-02',[]),/collection_disabled/)
 store.sql("UPDATE websites SET stage='维护' WHERE id=1");save('2026-12-02',[])
 store.sql("UPDATE websites SET lifecycle='stopped' WHERE id=1")
 assert.equal(store.sql('SELECT * FROM website_top_page_snapshots WHERE website_id=1').length,0)
})
test('overlapping GSC days are stored once; a newer receipt wins',()=>{
 save('2026-11-01',[day('2026-10-01'),day('2026-10-02')])
 save('2026-12-01',[day('2026-10-02',7),day('2026-11-30')])
 const days=store.sql('SELECT gsc_json FROM website_top_page_snapshots ORDER BY recorded_date').flatMap(r=>JSON.parse(r.gsc_json).daily)
 assert.equal(days.filter(d=>d.date==='2026-10-02').length,1)
 assert.equal(days.find(d=>d.date==='2026-10-02').clicks,7)
})
test('calendar retention expires on idle sites and keeps the inclusive 180th date',async()=>{
 save('2026-06-01',[day('2026-06-01')]);save('2026-12-01',[day('2026-06-07'),day('2026-06-08'),day('2026-12-01')])
 const {pruneCollections}=await vite.ssrLoadModule('/functions/domain/collection-retention.ts')
 await pruneCollections(store.db,'2026-12-04T08:00:00.000Z')
 const rows=store.sql('SELECT * FROM website_top_page_snapshots')
 assert.equal(rows.length,1)
 assert.deepEqual(JSON.parse(rows[0].gsc_json).daily.map(d=>d.date),['2026-06-08','2026-12-01'])
})
test('rolling chart combines dates with newest precedence and preserves gaps',async()=>{
 const {rollingGscDays}=await vite.ssrLoadModule('/shared/top-pages.ts')
 const context=days=>({property:'sc-domain:example.test',daily:days})
 const rows=[{recorded_date:'2026-11-01',gsc:context([day('2026-06-07'),day('2026-06-08'),day('2026-10-01')])},{recorded_date:'2026-12-01',gsc:context([day('2026-10-01',8),day('2026-12-01')])}]
 assert.deepEqual(rollingGscDays(rows,'2026-12-04').map(d=>[d.date,d.clicks]),[['2026-06-08',1],['2026-10-01',8],['2026-12-01',1]])
})
test('D1 runtime executes retention triggers, idempotent migration and pruning',async()=>{
 const {Miniflare}=await import('miniflare'),fs=await import('node:fs'),{execFileSync}=await import('node:child_process')
 const runtime=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2024-01-01',d1Databases:{DB:'retention-test'}})
 try{
  const db=await runtime.getD1Database('DB')
  const statements=source=>JSON.parse(execFileSync('python3',['-c',`import sqlite3,json,sys
parts=[];pending=''
for line in sys.stdin:
 pending+=line
 if sqlite3.complete_statement(pending): parts.append(pending);pending=''
print(json.dumps(parts))`],{input:source,encoding:'utf8'}))
  for(const sql of statements(fs.readFileSync('schema.sql','utf8')))await db.prepare(sql).run()
  await db.prepare("INSERT INTO websites(id,name) VALUES(1,'D1')").run()
  const put=async(date,days)=>db.prepare('INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at) VALUES(1,?,?,?,?)').bind(date,'[]',JSON.stringify({property:'sc-domain:example.test',daily:days}),date+'T00:00:00Z').run()
  await put('2026-11-01',[day('2026-06-07'),day('2026-10-01')])
  await put('2026-12-01',[day('2026-10-01',9),day('2026-12-01')])
  for(const sql of statements(fs.readFileSync('scripts/migrations/schema-migration-v1.44.0.sql','utf8')))await db.prepare(sql).run()
  const {pruneCollections}=await vite.ssrLoadModule('/functions/domain/collection-retention.ts')
  await pruneCollections(db,'2026-12-04T08:00:00.000Z')
  const {results}=await db.prepare('SELECT gsc_json FROM website_top_page_snapshots').all()
  assert.deepEqual(results.flatMap(row=>JSON.parse(row.gsc_json).daily).map(row=>[row.date,row.clicks]),[['2026-10-01',9],['2026-12-01',1]])
  await db.prepare("UPDATE websites SET stage='暂停' WHERE id=1").run()
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_top_page_snapshots').first()).n,0)
  await assert.rejects(put('2026-12-02',[]),/collection_disabled/)
 }finally{await runtime.dispose()}
})
