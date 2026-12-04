import assert from 'node:assert/strict'
import {test,after,beforeEach} from 'node:test'
import fs from 'node:fs'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
const parser=await server.ssrLoadModule('/shared/site-search.ts'),endpoint=await server.ssrLoadModule('/functions/api/websites/[id]/site-search.ts'),store=database()
let token
beforeEach(async()=>{store.init();token=await (await server.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret');store.sql("INSERT INTO websites(name) VALUES('First'),('Second'); INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,'example.test','r','2026-01-01','2027-01-01','网站')")})
after(async()=>{store.close();await server.close()})
const snapshot=(count=35,date='2026-11-28T00:00:00Z',extra='')=>({domain:'example.test',query:'site:example.test',estimated_count:count,captured_at:date,source_url:'https://www.google.com/search?q=site%3Aexample.test'+extra})
const context=(body,id='1')=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id},request:new Request('https://manager.test/api/websites/'+id+'/site-search',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})})
const save=async(body,id='1')=>{const response=await endpoint.onRequestPost(context(body,id));return {status:response.status,...await response.json()}}
test('Site save interval is per website, uses server receipt time and cannot be bypassed by changing query scope',async()=>{
 const first=await save(snapshot());assert.equal(first.data.saved,true)
 const next=await save(snapshot(40,'2026-11-29T00:00:00Z','&gl=us'));assert.equal(next.data.saved,false)
 assert.equal(next.data.reason,'interval');assert.ok(Date.parse(next.data.next_update_at)>Date.now())
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_search_snapshots')[0].n,1)
})
test('saved Site counts appear in the website overview for the matching primary domain',async()=>{
 const websites=await server.ssrLoadModule('/functions/api/websites/index.ts')
 assert.equal((await save(snapshot(56))).data.saved,true)
 const read=async()=>{const response=await websites.onRequestGet(context());assert.equal(response.status,200);return (await response.json()).data.find(row=>row.id===1)}
 assert.equal((await read()).site_search.estimated_count,56)
 store.sql("UPDATE domains SET domain='www.example.test' WHERE id=1")
 assert.equal((await read()).site_search.estimated_count,56)
 store.sql("UPDATE domains SET domain='renamed.test' WHERE id=1")
 assert.equal((await read()).site_search,null)
})
test('Site interval is strictly over twenty days; trend requires two positive values',()=>{
 const saved='2026-11-01T00:00:00.000Z',boundary=Date.parse(saved)+20*86400000
 assert.equal(parser.siteSearchCanUpdate(saved,boundary),false)
 assert.equal(parser.siteSearchCanUpdate(saved,boundary+1),true)
 assert.equal(parser.siteSearchChange(40,35),5);assert.equal(parser.siteSearchChange(30,35),-5)
 for(const [current,previous] of [[0,35],[35,0],[null,35],[35,null]])assert.equal(parser.siteSearchChange(current,previous),null)
})
test('only whole-domain Google site searches qualify, and locale/filter scopes stay distinct',()=>{
 assert.equal(parser.siteSearchTarget(snapshot().source_url).domain,'example.test')
 for(const url of ['https://google.com.evil.test/search?q=site:example.test','https://www.google.com/search?q=site:example.test/blog','https://www.google.com/search?q=site:example.test+words','https://www.google.com/search?q=site:example.test&tbm=isch'])assert.equal(parser.siteSearchTarget(url),null)
 assert.equal(parser.siteSearchTarget(snapshot().source_url+'&start=20').scope,parser.siteSearchTarget(snapshot().source_url).scope)
 assert.notEqual(parser.siteSearchTarget('https://www.google.com/search?q=site:https://example.test').scope,parser.siteSearchTarget(snapshot().source_url).scope)
 assert.notEqual(parser.siteSearchTarget(snapshot().source_url+'&gl=us').scope,parser.siteSearchTarget(snapshot().source_url).scope)
})
test('counts parse visible English and Chinese estimates without manufacturing zero or malformed numbers',()=>{
 for(const [text,count] of [['About 1,234 results (0.12 seconds)',1234],['Page 3 of about 35 results (0.12s)',35],['约 1.2 万条结果',12000],['約 1,230 項結果',1230],['0 results',0],['No count',null],['About 1.23 results',null]])assert.equal(parser.searchEstimate(text),count,text)
})
test('save is authenticated, checks domain ownership and rejects source mismatch',async()=>{
 assert.equal((await save(snapshot(), '2')).status,409)
 assert.equal((await save({...snapshot(),domain:'evil.test'})).status,400)
 assert.equal((await save({...snapshot(),estimated_count:null})).status,400)
 const ctx=context(snapshot());ctx.request=new Request(ctx.request.url,{method:'POST',body:JSON.stringify(snapshot())})
 assert.equal((await endpoint.onRequestPost(ctx)).status,401)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_search_snapshots')[0].n,0)
})
test('only changes add history; stale/duplicate captures skip, zero and reversals are real changes',async()=>{
 assert.equal((await save(snapshot())).data.saved,true)
 assert.equal((await save(snapshot())).data.saved,false)
 assert.equal((await save(snapshot(35,'2026-11-29T00:00:00Z'))).data.saved,false)
 assert.equal((await save(snapshot(99,'2026-11-27T00:00:00Z'))).data.saved,false)
 store.sql("UPDATE website_search_snapshots SET saved_at='2026-10-01T00:00:00.000Z'")
 assert.equal((await save(snapshot(0,'2026-11-29T00:00:00Z'))).data.saved,true)
 store.sql("UPDATE website_search_snapshots SET saved_at='2026-10-01T00:00:00.000Z'")
 const changed=await save(snapshot(35,'2026-11-30T00:00:00Z'));assert.equal(changed.data.saved,true)
 assert.deepEqual(changed.data.history.map(row=>row.estimated_count),[35,0,35])
 store.sql("UPDATE website_search_snapshots SET saved_at='2026-10-01T00:00:00.000Z'")
 assert.equal((await save(snapshot(35,'2026-11-30T00:00:00Z','&gl=us'))).data.saved,true)
 store.sql("UPDATE website_search_snapshots SET saved_at='2026-10-01T00:00:00.000Z'")
 const concurrent=await Promise.all([save(snapshot(50,'2026-12-01T00:00:00Z')),save(snapshot(50,'2026-12-01T00:00:00Z'))]);assert.equal(concurrent.filter(result=>result.data.saved).length,1)
 const response=await endpoint.onRequestGet(context());assert.equal((await response.json()).data.length,5)
})
test('Site history migration is repeatable and JSON backups roundtrip without duplicated rows',async()=>{
 store.script(fs.readFileSync('scripts/migrations/schema-migration-v1.35.0.sql','utf8'));store.script(fs.readFileSync('scripts/migrations/schema-migration-v1.35.0.sql','utf8'))
 await save(snapshot())
 store.sql("DELETE FROM websites WHERE id=2")
 const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts')
 const backup=await exportBackup(store.db);assert.equal(backup.website_search_snapshots.length,1)
 const restored=await restoreBackup(store.db,backup);assert.equal(restored.status,200,JSON.stringify(restored))
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_search_snapshots')[0].n,1)
 const invalid=structuredClone(backup);invalid.website_search_snapshots[0].scope='wrong';assert.equal((await restoreBackup(store.db,invalid)).status,400)
})
