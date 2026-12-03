import assert from 'node:assert/strict'
import { test, after, beforeEach } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
const store=database();let token
const ctx=(body,method='GET',id='1')=>({env:{DB:store.db,USER:'test',PASS:'secret',API_TOKEN:'api-secret'},params:{id},request:new Request('https://test.local/api/test',{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})})})
const call=async(path,handler,context,status=200)=>{const mod=await server.ssrLoadModule(path);const response=await mod[handler](context);const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body.data}
const route='/functions/api/websites/[id]/top-pages.ts'
const page=(letter,clicks=10)=>({url:`https://example.test/${letter}`,impressions:100,clicks})
const snapshot=(date,pages)=>({recorded_date:date,pages})
beforeEach(async()=>{store.init();token=await(await server.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret');store.sql("INSERT INTO websites(id,name) VALUES(1,'Example'),(2,'Other'); INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type,is_primary) VALUES(1,'example.test','r','2026-01-01','2027-01-01','网站',1),(2,'other.test','r','2026-01-01','2027-01-01','网站',1)")})
after(async()=>{store.close();await server.close()})
test('paste recognition accepts TSV/Markdown and header column order, preserves missing metrics',async()=>{
 const {recognizeTopPages}=await server.ssrLoadModule('/shared/top-pages.ts')
 assert.deepEqual(recognizeTopPages('URL\t展示\t点击\nhttps://example.test/a\t1,000\t10'),[page('a',10)].map(p=>({...p,impressions:1000})))
 assert.deepEqual(recognizeTopPages('| URL | 点击 | 展示 |\n| --- | --- | --- |\n| https://example.test/b | 0 | 30 |'),[{url:'https://example.test/b',clicks:0,impressions:30}])
 assert.deepEqual(recognizeTopPages('https://example.test/a'),[{url:'https://example.test/a',impressions:null,clicks:null}])
 assert.throws(()=>recognizeTopPages('no URL here'))
})
test('two changed entries are retained as dropped; two new entries carry the new date',async()=>{
 const {topPageTimeline}=await server.ssrLoadModule('/shared/top-pages.ts')
 const first='abcdefghij'.split('').map(v=>page(v)),second='cdefghijkl'.split('').map(v=>page(v))
 const result=topPageTimeline([snapshot('2026-12-01',first),snapshot('2026-12-02',second)])
 assert.equal(result.length,12)
 assert.deepEqual(result.filter(p=>p.change==='新增').map(p=>[p.url,p.changed_date]),[['https://example.test/k','2026-12-02'],['https://example.test/l','2026-12-02']])
 assert.deepEqual(result.filter(p=>p.change==='下降').map(p=>[p.url,p.changed_date]),[['https://example.test/a','2026-12-02'],['https://example.test/b','2026-12-02']])
 assert.equal(result.filter(p=>p.change==='在榜').length,8)
 const later=topPageTimeline([snapshot('2026-12-01',first),snapshot('2026-12-02',second),snapshot('2026-12-03',second)])
 assert.equal(later.find(p=>p.url.endsWith('/a')).changed_date,'2026-12-02')
})
test('API appends dated snapshots, accepts API token and keeps website isolation',async()=>{
 await call(route,'onRequestPost',ctx(snapshot('2026-12-01',[page('a')]),'POST'),201)
 token='api-secret';await call(route,'onRequestPost',ctx(snapshot('2026-12-02',[page('b')]),'POST'),201)
 const result=await call(route,'onRequestGet',ctx());assert.equal(result.length,2);assert.equal(result[0].pages[0].url,page('a').url)
 assert.deepEqual(await call(route,'onRequestGet',ctx(undefined,'GET','2')),[])
 token='wrong';await call(route,'onRequestGet',ctx(),401)
})
test('invalid dates, duplicate URLs and unsafe URLs do not add history',async()=>{
 for(const body of [snapshot('2026-02-30',[page('a')]),snapshot('2026-12-01',[page('a'),page('a')]),snapshot('2026-12-01',[{...page('a'),url:'javascript:alert(1)'}]),snapshot('2026-12-01',[{...page('a'),clicks:-1}]),snapshot('2026-12-01',Array.from({length:11},(_,i)=>page(String(i))))])await call(route,'onRequestPost',ctx(body,'POST'),400)
 assert.deepEqual(await call(route,'onRequestGet',ctx()),[])
})
test('backup preserves all snapshots and invalid history is rejected before writes',async()=>{
 await call(route,'onRequestPost',ctx(snapshot('2026-12-01',[page('a')]),'POST'),201)
 const backup=await call('/functions/api/backups/index.ts','onRequestGet',ctx());assert.equal(backup.website_top_page_snapshots.length,1)
 store.sql('DELETE FROM website_top_page_snapshots');await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'))
 assert.equal((await call(route,'onRequestGet',ctx())).length,1)
 backup.website_top_page_snapshots[0].pages_json='[]';await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'),400)
})
test('same-date maintenance updates that day without duplicating history and rejects a different website URL',async()=>{
 await call(route,'onRequestPost',ctx(snapshot('2026-12-01',[page('a')]),'POST'),201)
 await call(route,'onRequestPost',ctx(snapshot('2026-12-01',[page('b')]),'POST'),201)
 const saved=await call(route,'onRequestGet',ctx());assert.equal(saved.length,1);assert.equal(saved[0].pages[0].url,page('b').url)
 await call(route,'onRequestPost',ctx(snapshot('2026-12-02',[{...page('a'),url:'https://other.test/a'}]),'POST'),400)
 assert.equal((await call(route,'onRequestGet',ctx())).length,1)
})
const gscData=()=>({property:'https://example.test/',period_start:'2026-08-29',period_end:'2026-11-28',preset:'3_months',search_type:'web',filters:[],sort:'clicks_desc',summary:{clicks:20,impressions:1000,ctr:2,position:12.4},daily:[{date:'2026-11-28',clicks:20,impressions:1000,ctr:2,position:12.4}]})
test('GSC summary is atomic, keeps daily clicks untouched and server blocks updates for more than 20 days',async()=>{
 const body={...snapshot('2026-12-01',[page('a')]),gsc:gscData()}
 const first=await call(route,'onRequestPost',ctx(body,'POST'),201);assert.ok(first.gsc_saved_at);assert.equal(first.gsc.summary.clicks,20)
 assert.equal(store.sql('SELECT gsc_connected FROM websites WHERE id=1')[0].gsc_connected,'已开通')
 await call(route,'onRequestPost',ctx({...body,recorded_date:'2099-12-01'},'POST'),429)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_top_page_snapshots')[0].n,1)
 assert.equal(store.sql('SELECT daily_clicks FROM websites WHERE id=1')[0].daily_clicks,null)
 // The server gate is based on receipt time, never an editable recorded date.
 store.sql('UPDATE website_top_page_snapshots SET gsc_saved_at=?',[new Date(Date.now()-21*86400000).toISOString()])
 await call(route,'onRequestPost',ctx(body,'POST'),201)
 const saved=await call(route,'onRequestGet',ctx());assert.equal(saved[0].gsc.preset,'3_months')
 const backup=await call('/functions/api/backups/index.ts','onRequestGet',ctx());store.sql('DELETE FROM website_top_page_snapshots')
 await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'));assert.equal((await call(route,'onRequestGet',ctx()))[0].gsc.summary.impressions,1000)
})
test('extension website picker returns only ids, stages and primary-first domains',async()=>{
 store.sql("INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type,is_primary) VALUES(1,'alias.test','r','2026-01-01','2027-01-01','网站',0)")
 const context=ctx();context.request=new Request('https://test.local/api/websites?view=extension',{headers:{Authorization:`Bearer ${token}`}})
 const rows=await call('/functions/api/websites/index.ts','onRequestGet',context)
 assert.deepEqual(rows,[{id:1,stage:'待评估',domains:['example.test','alias.test'],gsc_saved_at:null},{id:2,stage:'待评估',domains:['other.test'],gsc_saved_at:null}])
})
test('concurrent GSC submissions save once and manual input cannot erase the capture receipt',async()=>{
 const mod=await server.ssrLoadModule(route),body={...snapshot('2026-12-01',[page('a')]),gsc:gscData()}
 const responses=await Promise.all([mod.onRequestPost(ctx(body,'POST')),mod.onRequestPost(ctx(body,'POST'))])
 assert.deepEqual(responses.map(response=>response.status).sort(),[201,429])
 const [saved]=await call(route,'onRequestGet',ctx());await call(route,'onRequestPost',ctx(snapshot(saved.recorded_date,[page('b')]),'POST'),409)
 assert.ok(store.sql('SELECT gsc_saved_at FROM website_top_page_snapshots')[0].gsc_saved_at)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_top_page_snapshots')[0].n,1)
})

test('new GSC POST requires daily rows; daily values survive reads and backup restoration',async()=>{
 const gsc=gscData();delete gsc.daily
 await call(route,'onRequestPost',ctx({...snapshot('2026-12-01',[page('a')]),gsc},'POST'),400)
 assert.deepEqual(await call(route,'onRequestGet',ctx()),[])
 await call(route,'onRequestPost',ctx({...snapshot('2026-12-01',[page('a')]),gsc:gscData()},'POST'),201)
 assert.deepEqual((await call(route,'onRequestGet',ctx()))[0].gsc.daily,gscData().daily)
 const backup=await call('/functions/api/backups/index.ts','onRequestGet',ctx());store.sql('DELETE FROM website_top_page_snapshots')
 await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'))
 assert.deepEqual((await call(route,'onRequestGet',ctx()))[0].gsc.daily,gscData().daily)
 backup.website_top_page_snapshots[0].gsc_saved_at='invalid receipt'
 await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'),400)
 backup.website_top_page_snapshots[0].gsc_saved_at=new Date().toISOString()
 // Historical backups created before daily capture remain restorable.
 const old=JSON.parse(backup.website_top_page_snapshots[0].gsc_json);delete old.daily
 backup.website_top_page_snapshots[0].gsc_json=JSON.stringify(old)
 await call('/functions/api/backups/index.ts','onRequestPost',ctx(backup,'POST'))
 assert.equal((await call(route,'onRequestGet',ctx()))[0].gsc.daily,undefined)
})

test('GSC picker status reads only the selected site receipt, without tasks or profile data',async()=>{
 const context=ctx();context.request=new Request('https://test.local/api/websites/1/extension-context?view=gsc',{headers:{Authorization:`Bearer ${token}`}})
 const data=await call('/functions/api/websites/[id]/extension-context.ts','onRequestGet',context)
 assert.deepEqual(data,{gsc_saved_at:null})
})
test('existing GSC snapshots imply connected on website and extension reads without rewriting history',async()=>{
 store.sql('INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at) VALUES(1,?,?,?,?)',['2026-12-02','[]',JSON.stringify(gscData()),'2026-12-02T00:00:00Z'])
 assert.equal((await call('/functions/api/websites/[id]/extension-context.ts','onRequestGet',ctx())).website.gsc_connected,'已开通')
 const rows=await call('/functions/api/websites/index.ts','onRequestGet',ctx())
 assert.equal(rows.find(site=>site.id===1).gsc_connected,'已开通');assert.equal(rows.find(site=>site.id===2).gsc_connected,'未知')
 assert.equal(store.sql('SELECT gsc_connected FROM websites WHERE id=1')[0].gsc_connected,'未知')
})
test('failed GSC connection writes roll back the matching snapshot atomically',async()=>{
 store.sql("CREATE TRIGGER reject_gsc_connection BEFORE UPDATE OF gsc_connected ON websites BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
 await call(route,'onRequestPost',ctx({...snapshot('2026-12-01',[page('a')]),gsc:gscData()},'POST'),500)
 assert.equal(store.sql('SELECT COUNT(*) total FROM website_top_page_snapshots')[0].total,0)
 assert.equal(store.sql('SELECT gsc_connected FROM websites WHERE id=1')[0].gsc_connected,'未知')
})
