import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const metrics={dr:3,referring_domains:389,organic_traffic:404,organic_keywords:28,health_score:null,crawl_status:'Crawl error'}
const captured_at='2026-11-01T00:00:00.000Z'
test('Ahrefs capture rejects other hosts before injection and explains revoked host access',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 let url='https://example.test/dashboard',injections=0
 const browser={storage:{local:{}},tabs:{query:async()=>[{id:12,url}]},scripting:{executeScript:async()=>{injections++;throw new Error('Cannot access contents of the page. Extension manifest must request permission to access the respective host.')}}}
 const bridge=createBridge(browser,async()=>{throw new Error('Capture must not call the API')})
 await assert.rejects(bridge({type:'CAPTURE_AHREFS'}),/Ahrefs Dashboard/)
 assert.equal(injections,0)
 url='https://app.ahrefs.com.evil.test/dashboard'
 await assert.rejects(bridge({type:'CAPTURE_AHREFS'}),/Ahrefs Dashboard/)
 assert.equal(injections,0)
 url='https://app.ahrefs.com/dashboard?tab=overview'
 await assert.rejects(bridge({type:'CAPTURE_AHREFS'}),/Ahrefs.*权限|权限.*Ahrefs/)
 assert.equal(injections,1)
})
test('Ahrefs gate requires both changed keywords and strictly more than 15 days; zero is a valid baseline',async()=>{
 const {ahrefsDecision,ahrefsIntervalMs,validateAhrefsItem,matchAhrefsDomain}=await server.ssrLoadModule('/shared/ahrefs.ts')
 const latest={saved_at:captured_at,organic_keywords:28},time=Date.parse(captured_at)
 assert.equal(ahrefsDecision(null,0,time).reason,'new')
 assert.equal(ahrefsDecision(latest,29,time+ahrefsIntervalMs).reason,'interval')
 assert.equal(ahrefsDecision(latest,29,time+ahrefsIntervalMs+1).reason,'changed')
 assert.equal(ahrefsDecision(latest,28,time+ahrefsIntervalMs+1).reason,'unchanged')
 assert.ok(validateAhrefsItem({domain_id:1,domain:'example.test',metrics:{...metrics,organic_keywords:null},captured_at},time))
 assert.equal(validateAhrefsItem({domain_id:1,domain:'example.test',metrics:{...metrics,organic_keywords:0},captured_at},time),null)
 const domains=[{id:1,domain:'example.test'},{id:2,domain:'news.example.test'}]
 assert.equal(matchAhrefsDomain(domains,'www.example.test')?.id,1)
 assert.equal(matchAhrefsDomain(domains,'other.example.test'),null)
 assert.equal(matchAhrefsDomain([...domains,{id:3,domain:'www.example.test'}],'www.example.test')?.id,3)
})
test('batch API stores history only for eligible keyword changes, including concurrent submissions and domain renames',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,'example.test','r','2026-01-01','2027-01-01','网站')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const mod=await server.ssrLoadModule('/functions/api/domain-seo/index.ts')
  const context=(method,items)=>({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://example.test/api/domain-seo?ids=1',{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(items?{body:JSON.stringify({items})}:{})})})
  const item={domain_id:1,domain:'example.test',metrics,captured_at:new Date().toISOString()}
  const first=await mod.onRequestPost(context('POST',[item]));assert.equal(first.status,200);assert.equal((await first.json()).data[0].reason,'saved')
  assert.equal((await (await mod.onRequestPost(context('POST',[item]))).json()).data[0].reason,'unchanged')
  assert.equal((await (await mod.onRequestPost(context('POST',[{...item,metrics:{...metrics,organic_keywords:29}}]))).json()).data[0].reason,'interval')
  store.sql('UPDATE domain_seo_snapshots SET saved_at=?,captured_at=?',[captured_at,captured_at])
  const changed={...item,metrics:{...metrics,organic_keywords:29}}
  const results=await Promise.all([mod.onRequestPost(context('POST',[changed])),mod.onRequestPost(context('POST',[changed]))])
  assert.equal((await Promise.all(results.map(r=>r.json()))).flatMap(r=>r.data).filter(r=>r.reason==='saved').length,1)
  assert.equal(store.sql('SELECT COUNT(*) n FROM domain_seo_snapshots')[0].n,2)
  const latest=(await (await mod.onRequestGet(context('GET'))).json()).data[0];assert.equal(latest.latest.organic_keywords,29)
  const domainsApi=await server.ssrLoadModule('/functions/api/domains/index.ts');const domainRows=(await (await domainsApi.onRequestGet(context('GET'))).json()).data;assert.equal(domainRows[0].seo_keywords,29);assert.equal(domainRows[0].seo_dr,3)
  const historyContext=context('GET');historyContext.request=new Request('https://example.test/api/domain-seo?ids=1&history=1',{headers:{Authorization:'Bearer '+token}});const history=(await (await mod.onRequestGet(historyContext)).json()).data;assert.equal(history.length,2);assert.equal(history[0].metrics.organic_keywords,29)
  store.sql("UPDATE domains SET domain='renamed.test' WHERE id=1")
  assert.equal((await (await mod.onRequestPost(context('POST',[item]))).json()).data[0].reason,'domain_changed')
  assert.equal((await (await mod.onRequestGet(context('GET'))).json()).data[0].latest,null)
  const unauth=context('GET');unauth.request=new Request('https://example.test/api/domain-seo?ids=1');assert.equal((await mod.onRequestGet(unauth)).status,401)
 }finally{store.close()}
})
test('local Ahrefs receipts suppress all requests for unchanged keywords and updates within 15 days',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={connection:{origin:'https://example.test',token:'session'}},calls=[]
 const browser={storage:{local:{get:async()=>structuredClone(state),set:async values=>Object.assign(state,values),remove:async keys=>{for(const key of [].concat(keys))delete state[key]}}}}
 const bridge=createBridge(browser,async(url,options)=>{calls.push(options.method);return Response.json({data:options.method==='POST'?[{domain_id:1,domain:'example.test',reason:'saved',latest:{saved_at:new Date().toISOString(),organic_keywords:28}}]:[{domain_id:1,domain:'example.test',latest:null}]})})
 const item={domain_id:1,domain:'example.test',metrics,captured_at:new Date().toISOString()}
 await bridge({type:'AHREFS_SAVE',items:[item]});assert.deepEqual(calls,['POST'])
 await bridge({type:'AHREFS_PREVIEW',items:[item]});await bridge({type:'AHREFS_SAVE',items:[item]})
 await bridge({type:'AHREFS_PREVIEW',items:[{...item,metrics:{...metrics,organic_keywords:29}}]})
 assert.deepEqual(calls,['POST'])
 const stored=structuredClone(state.ahrefsReceipts)
 await bridge({type:'AHREFS_PREVIEW',items:[{...item,metrics:{...metrics,organic_keywords:29}}]})
 assert.deepEqual(state.ahrefsReceipts,stored)
})
test('server interval boundary is strict and unchanged/stale observations never extend the receipt',async()=>{
 const store=database();store.init();const originalNow=Date.now,base=Date.parse('2026-10-01T00:00:00.000Z')
 try{
  store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,'example.test','r','2026-01-01','2027-01-01','网站')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts');Date.now=()=>base
  const mod=await server.ssrLoadModule('/functions/api/domain-seo/index.ts')
  // Refresh auth at each simulated date; the database interval uses only server receipts.
  const send=async keywords=>{const fresh=await issueSessionToken('test','secret');const response=await mod.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://example.test/api/domain-seo',{method:'POST',headers:{Authorization:'Bearer '+fresh},body:JSON.stringify({items:[{domain_id:1,domain:'example.test',metrics:{...metrics,organic_keywords:keywords},captured_at:new Date(Date.now()).toISOString()}]})})});assert.equal(response.status,200);return (await response.json()).data[0]}
  assert.equal((await send(28)).reason,'saved');Date.now=()=>base+15*86400000
  assert.equal((await send(29)).reason,'interval');assert.equal(store.sql('SELECT COUNT(*) n FROM domain_seo_snapshots')[0].n,1)
  Date.now=()=>base+15*86400000+1;assert.equal((await send(29)).reason,'saved')
  Date.now=()=>base+40*86400000;assert.equal((await send(29)).reason,'unchanged');assert.equal(store.sql('SELECT MAX(saved_at) saved FROM domain_seo_snapshots')[0].saved,new Date(base+15*86400000+1).toISOString())
 }finally{Date.now=originalNow;store.close()}
})
test('Ahrefs snapshots survive backup restore with domain identity remapping and reject malformed history',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type,status) VALUES(7,'example.test','r','2026-01-01','2027-01-01','网站','在线')")
  store.sql("INSERT INTO domain_seo_snapshots(domain_id,domain,organic_keywords,metrics_json,captured_at,saved_at) VALUES(7,'example.test',28,?,?,?)",[JSON.stringify(metrics),captured_at,captured_at])
  const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts')
  const backup=await exportBackup(store.db)
  assert.equal(backup.domain_seo_snapshots.length,1)
  store.sql('DELETE FROM domains');store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type,status) VALUES(18,'example.test','r','2026-01-01','2027-01-01','网站','在线')")
  const result=await restoreBackup(store.db,backup);assert.equal(result.status,200,JSON.stringify(result));assert.equal(store.sql('SELECT domain_id FROM domain_seo_snapshots')[0].domain_id,18)
  backup.domain_seo_snapshots[0].metrics_json='{}';assert.equal((await restoreBackup(store.db,backup)).status,400)
 }finally{store.close()}
})
