import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'
import { readFileSync } from 'node:fs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
test('registrar table preserves registration, nameservers and explicitly denominated renewal quote',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 const rows=recognizeRenewals('Domain\tExpiration\tRegistered\tDNS\tRenewal Price\nEXAMPLE.test\t2027/11/13\t2026/11/13\tns1.host.test ns2.host.test\tUSD 12.50 / year')
 assert.equal(rows[0].registrar_date,'2026-11-13')
 assert.equal(rows[0].dns_config,'ns1.host.test')
 assert.equal(rows[0].renewal_price,12.5);assert.equal(rows[0].renewal_currency,'USD');assert.equal(rows[0].renewal_period_months,12)
 assert.equal(rows[0].domain,'example.test');assert.equal(rows[0].expiry_date,'2027-11-13')
})
test('renewal reminders exclude stopped websites but keep unassigned and HTTP-offline assets',async()=>{
 const {expiringDomains}=await server.ssrLoadModule('/extension/src/model.ts')
 const rows=[{domain:'stopped.test',expiry_date:'2026-12-01',website_lifecycle:'stopped'},{domain:'active.test',expiry_date:'2026-12-02',website_lifecycle:'active',status:'离线'},{domain:'unassigned.test',expiry_date:'2026-12-03',website_id:null}]
 assert.deepEqual(expiringDomains(rows,'2026-12-04').map(row=>row.domain),['active.test','unassigned.test'])
})
test('captured TSV context carries registrar and currency across recognition without guessing a renewal period',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 const [row]=recognizeRenewals('Domain\tRegistered\tExpiration\tDNS Settings\tRenewal Cost\tRegistrar\tCurrency\nmcauthorityguide.com\t2026/11/29\t2027/11/29\tNS: hasslo.ns.cloudflare.com noor.ns.cloudflare.com\t$11.62 - Renew\tDynadot\tUSD')
 assert.equal(row.registrar,'Dynadot');assert.equal(row.registrar_date,'2026-11-29');assert.equal(row.renewal_price,11.62);assert.equal(row.renewal_currency,'USD');assert.equal(row.renewal_period_months,undefined)
 const [truncated]=recognizeRenewals('Domain\tExpiration\tDNS Settings\nexample.test\t2027/11/29\tNS: hasslo.ns.... noor.ns.cloudflare.com')
 assert.ok(truncated.issues.some(issue=>issue.includes('DNS')&&issue.includes('截断')))
})
test('DNS capture keeps only a complete IPv4 or the first nameserver, ignoring truncated secondary text',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 for(const [input,expected] of [['Dynadot DNS: 167.88.177.211 www\\.beleu...','167.88.177.211'],['NS: helios.dns-parking.com aster.dns-...','helios.dns-parking.com'],['NS: OLLIE.NS.CLOUDFLARE.COM. porter.ns…','ollie.ns.cloudflare.com'],['NS: ns1.host.test ns2.host.test','ns1.host.test']]){
  const [row]=recognizeRenewals('Domain\tExpiration\tDNS Settings\nexample.test\t2027/11/29\t'+input)
  assert.equal(row.dns_config,expected);assert.ok(!row.issues?.some(issue=>issue.includes('DNS')),input)
 }
 for(const input of ['Dynadot DNS: 167.88.177...','Dynadot DNS: 999.88.177.211 www...','NS: helios.dns-... aster.dns-parking.com']){
  const [row]=recognizeRenewals('Domain\tExpiration\tDNS Settings\nexample.test\t2027/11/29\t'+input)
  assert.equal(row.dns_config,input);assert.ok(row.issues.some(issue=>issue.includes('截断')))
 }
 const [repeated]=recognizeRenewals('Domain: example.test\nExpires: 2027/11/29\nDNS: NS: helios.dns-parking.com aster.dns-...\nDNS: NS: helios.dns-parking.com other.host.test')
 assert.equal(repeated.dns_config,'helios.dns-parking.com');assert.ok(!repeated.issues?.some(issue=>issue.includes('多个值')))
})
test('existing unedited DNS drafts adopt primary-only capture without rewriting manual values or database baselines',async()=>{
 const {compareRenewals,completeRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 const original={domain:'example.test',expiry_date:'2027-11-29',dns_config:'NS: helios.dns-parking.com aster.dns-...',issues:['DNS 设置显示截断，请补齐完整值或清空以跳过，不会自动写入残缺内容']}
 const asset={id:7,domain:'example.test',dns_config:'old.host.test',expiry_date:'2027-11-29'}
 const [row]=compareRenewals([original],[asset]);assert.equal(row.kind,'update');assert.equal(row.changes.dns_config,'helios.dns-parking.com');assert.equal(row.expected.dns_config,'old.host.test');assert.ok(!row.issues.length)
 assert.equal(original.dns_config,'NS: helios.dns-parking.com aster.dns-...');assert.equal(asset.dns_config,'old.host.test')
 const [manual]=compareRenewals([{...original,edited_fields:['dns_config'],issues:[]}],[asset]);assert.equal(manual.changes.dns_config,original.dns_config)
 assert.equal(completeRenewals([original],[])[0].dns_config,'helios.dns-parking.com')
 const same=compareRenewals([original,{...original,dns_config:'NS: helios.dns-parking.com other.host.test',issues:[]}],[asset]);assert.equal(same[0].kind,'update')
})
test('page completion fills only missing fields of matching domains and preserves explicit user edits',async()=>{
 const {completeRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 const old=[{domain:'EXAMPLE.test.',expiry_date:'2028-01-01',dns_config:'manual DNS',edited_fields:['registrar_date'],issues:['DNS 设置显示截断']}]
 const fresh=[{domain:'example.test',registrar:'Dynadot',registrar_date:'2026-01-01',expiry_date:'2029-01-01',dns_config:'page DNS',renewal_price:11.62,renewal_currency:'USD'},{domain:'unrelated.test',expiry_date:'2030-01-01'}]
 const rows=completeRenewals(old,fresh)
 assert.equal(rows.length,1);assert.equal(rows[0].registrar,'Dynadot');assert.equal(rows[0].registrar_date,undefined);assert.equal(rows[0].expiry_date,'2028-01-01');assert.equal(rows[0].dns_config,'manual DNS');assert.equal(old[0].registrar,undefined)
})
test('decorated registrar headers survive capture serialization and recognition',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 const [row]=recognizeRenewals('Domain\tExpiration\uf106\uf059\tRegistered\tRenewal Cost\uf059\tCurrency\nexample.test\t2027/11/29\t2026/11/29\t$11.62 - Renew\tCAD')
 assert.equal(row?.expiry_date,'2027-11-29');assert.equal(row.registrar_date,'2026-11-29');assert.equal(row.renewal_price,11.62)
})
test('page completion does not choose between conflicting observations',async()=>{
 const {completeRenewals,compareRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 const rows=completeRenewals([{domain:'example.test',expiry_date:'2027-01-01'}],[{domain:'EXAMPLE.test.',registrar:'Dynadot',registrar_date:'2026-01-01'},{domain:'example.test',registrar:'Dynadot',registrar_date:'2025-01-01'}])
 assert.equal(compareRenewals(rows,[])[0].kind,'conflict')
 assert.ok(rows[0].issues.some(issue=>issue.includes('注册日期存在多个值')))
})
test('labelled blocks keep DNS hostnames out of the domain identity and keep quotes distinct from paid amounts',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 const rows=recognizeRenewals('域名：example.test\n注册时间：2026年1月2日\n到期时间：2027年1月2日\nDNS：ns1.host.test ns2.host.test\n续费价格：CNY 88.00 / 2 年\n注册价格：CNY 1.00')
 assert.equal(rows.length,1);assert.equal(rows[0].domain,'example.test');assert.equal(rows[0].registrar_date,'2026-01-02')
 assert.equal(rows[0].renewal_price,88);assert.equal(rows[0].renewal_period_months,24)
 assert.equal(rows[0].dns_config,'ns1.host.test')
})
test('unlabelled dates, ambiguous dollar prices and invalid cells are not guessed',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 assert.deepEqual(recognizeRenewals('example.test 2026/01/01 2027/01/01 $9.99'),[])
 const [row]=recognizeRenewals('Domain\tRegistered\tExpiration\tRenewal Price\nexample.test\t2026/02/30\t2027/01/01\t$9.99')
 assert.equal(row.registrar_date,undefined);assert.equal(row.renewal_price,undefined)
 assert.ok(row.issues.some(message=>message.includes('注册')));assert.ok(row.issues.some(message=>message.includes('币种')))
 const [price]=recognizeRenewals('Domain\tExpiration\tRenewal Price\nexample.test\t2027/01/01\tEUR 9.99')
 assert.equal(price.renewal_period_months,undefined)
 const [fee]=recognizeRenewals('Domain\tExpiration\tRenewal FEE\nexample.test\t2027/01/01\t$9.99')
 assert.equal(fee.renewal_currency,undefined);assert.ok(fee.issues.some(message=>message.includes('币种')))
 const [conflict]=recognizeRenewals('Domain: example.test\nRegistered: 2026/01/01\nRegistered: 2025/01/01\nExpires: 2027/01/01')
 assert.ok(conflict.issues.some(message=>message.includes('多个值')))
 assert.equal(recognizeRenewals('Domain\tExpiration\nexample.xn--p1ai\t2027/01/01')[0].domain,'example.xn--p1ai')
})
test('renewal comparison merges complementary rows but blocks conflicting values for one normalized domain',async()=>{
 const {compareRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 const existing={id:3,domain:'EXAMPLE.test.',registrar_date:'2026-01-01',expiry_date:'2027-01-01',dns_config:'ns1.host.test',website_id:7,is_primary:1}
 const rows=compareRenewals([{domain:'example.test',expiry_date:'2028-01-01'},{domain:'example.test',registrar_date:'2026-01-02'}],[existing])
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'update');assert.deepEqual(rows[0].changes,{registrar_date:'2026-01-02',expiry_date:'2028-01-01'})
 assert.deepEqual(rows[0].expected,{registrar_date:'2026-01-01',expiry_date:'2027-01-01'})
 assert.equal(compareRenewals([{domain:'example.test',expiry_date:'2028-01-01'},{domain:'EXAMPLE.test.',expiry_date:'2029-01-01'}],[existing])[0].kind,'conflict')
 assert.equal(compareRenewals([{domain:'example.test',expiry_date:'2027-01-01'}],[existing])[0].kind,'unchanged')
 const missing=compareRenewals([{domain:'new.test',expiry_date:'2028-01-01'}],[])[0]
 assert.equal(missing.kind,'incomplete');assert.ok(missing.issues.some(message=>message.includes('注册')))
 assert.equal(compareRenewals([{domain:'new.test',registrar:'Dynadot',registrar_date:'2026-01-01',expiry_date:'2028-01-01'}],[])[0].kind,'create')
})
test('domain metadata validation enforces paired price currency and does not coerce empty price to zero',async()=>{
 const {validateDomainMetadata}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 assert.equal(validateDomainMetadata({dns_config:'ns1.host.test',renewal_price:0,renewal_currency:'USD',renewal_period_months:12}),null)
 for(const fields of [{renewal_price:''},{renewal_price:-1,renewal_currency:'USD'},{renewal_price:12.345,renewal_currency:'USD'},{renewal_price:12,renewal_currency:'US'},{renewal_price:12,renewal_currency:'FEE'},{renewal_currency:'USD'},{renewal_period_months:0},{dns_config:12}])assert.ok(validateDomainMetadata(fields),JSON.stringify(fields))
 assert.equal(validateDomainMetadata({renewal_price:null,renewal_currency:null,renewal_period_months:null}),null)
})
test('editing one quote component cannot silently reuse its cleared counterpart from the database',async()=>{
 const {compareRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 const asset={id:7,domain:'example.test',renewal_price:10,renewal_currency:'USD',renewal_period_months:24}
 for(const fields of [{renewal_price:0,edited_fields:['renewal_currency']},{renewal_currency:'USD',edited_fields:['renewal_price']}]){
  const [row]=compareRenewals([{domain:'example.test',renewal_period_months:12,...fields}],[asset]);assert.equal(row.kind,'incomplete');assert.ok(row.issues.some(issue=>issue.includes('同时填写')))
 }
 const [cleared]=compareRenewals([{domain:'example.test',renewal_period_months:12,edited_fields:['renewal_price','renewal_currency']}],[asset]);assert.equal(cleared.kind,'unchanged');assert.deepEqual(cleared.changes,{})
})
test('annual estimates group currencies, exclude unknown periods and do not reuse an old period for a new quote',async()=>{
 const {renewalCostSummary,compareRenewals}=await server.ssrLoadModule('/shared/domain-renewal.ts')
 assert.deepEqual(renewalCostSummary([{renewal_price:20,renewal_currency:'USD',renewal_period_months:24},{renewal_price:10,renewal_currency:'USD',renewal_period_months:12},{renewal_price:88,renewal_currency:'CNY',renewal_period_months:12},{renewal_price:12,renewal_currency:'USD'}]),{totals:[{currency:'CNY',amount:88,count:1},{currency:'USD',amount:20,count:2}],unknown:1})
 const [row]=compareRenewals([{domain:'example.test',renewal_price:12,renewal_currency:'USD'}],[{id:1,domain:'example.test',renewal_price:10,renewal_currency:'USD',renewal_period_months:24}])
 assert.equal(row.changes.renewal_period_months,null)
 const [quote]=compareRenewals([{domain:'example.test',renewal_price:12,renewal_currency:'USD',renewal_period_months:12}],[{id:1,domain:'example.test',renewal_price:10,renewal_currency:'USD',renewal_period_months:12}])
 assert.deepEqual(quote.expected,{renewal_price:10,renewal_currency:'USD',renewal_period_months:12})
})
test('renewal writes and lifecycle edits invalidate the domain catalog without losing local drafts',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={connection:{origin:'https://example.test',token:'session'},cache:{'catalog:domains':{origin:'https://example.test',saved_at:Date.now(),value:[{id:1,domain:'stale.test'}]}},toolDrafts:{'renewal:global':{version:2,raw:'Keep'}}},calls=[]
 const browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value),remove:async keys=>{for(const key of Array.isArray(keys)?keys:[keys])delete state[key]}}}}
 const bridge=createBridge(browser,async(url,options)=>{calls.push([url,options]);return Response.json({data:url.includes('catalog')?[{id:1,domain:'example.test',website_id:7,website_lifecycle:'active'}]:[]})})
 assert.equal((await bridge({type:'CATALOG',kind:'domains'}))[0].domain,'example.test')
 await bridge({type:'CATALOG',kind:'domains'});assert.equal(calls.length,1)
 await bridge({type:'API',path:'/api/domains/sync',method:'POST',body:{items:[]}})
 await bridge({type:'CATALOG',kind:'domains'});assert.equal(calls.length,3)
 await bridge({type:'API',path:'/api/websites/7',method:'PATCH',body:{lifecycle:'stopped'}})
 await bridge({type:'CATALOG',kind:'domains'});assert.equal(calls.length,5)
 assert.equal(state.toolDrafts['renewal:global'].raw,'Keep')
})
test('batch sync creates a primary website per new domain, preserves existing ownership and returns retry-safe receipts',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(7,'Existing'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(3,7,'EXAMPLE.test.','Other','2026-01-01','2027-01-01','网站')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const {onRequestPost}=await server.ssrLoadModule('/functions/api/domains/sync.ts')
  const items=[{domain:'example.test',id:3,changes:{registrar_date:'2026-01-02',expiry_date:'2028-01-01',dns_config:'ns1.host.test',renewal_price:12.5,renewal_currency:'USD',renewal_period_months:12},expected:{registrar_date:'2026-01-01',expiry_date:'2027-01-01',dns_config:null,renewal_price:null,renewal_currency:null,renewal_period_months:null}},{domain:'new.test',changes:{registrar:'Dynadot',registrar_date:'2026-02-02',expiry_date:'2027-02-02'}}]
  const call=(data=items,auth=true)=>onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://example.test/api/domains/sync',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({items:data})})})
  assert.equal((await call(items,false)).status,401)
  const response=await call();assert.equal(response.status,200);const saved=(await response.json()).data
  assert.deepEqual(saved.map(row=>row.status),['updated','created'])
  const old=store.sql('SELECT * FROM domains WHERE id=3')[0];assert.equal(old.website_id,7);assert.equal(old.is_primary,1);assert.equal(old.registrar,'Other');assert.equal(old.renewal_price,12.5);assert.ok(old.renewal_price_checked_date)
  const added=store.sql("SELECT * FROM domains WHERE domain='new.test'")[0];assert.ok(added.website_id);assert.equal(added.is_primary,1);assert.equal(added.domain_role,'主域名');assert.equal(added.status,'离线')
  assert.equal(saved[1].record.website_id,added.website_id);assert.equal(saved[1].website_created,true)
  assert.equal(store.sql('SELECT name FROM websites WHERE id=?',[added.website_id])[0].name,'new.test')
  assert.equal(store.sql('SELECT domain_id FROM website_monitors WHERE website_id=?',[added.website_id])[0].domain_id,added.id)
  assert.deepEqual((await (await call()).json()).data.map(row=>row.status),['unchanged','unchanged'])
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM websites')[0].count,2)
  store.sql("UPDATE domains SET expiry_date='2030-01-01' WHERE id=3")
  const retry=(await (await call()).json()).data;assert.equal(retry[0].status,'conflict');assert.equal(retry[1].status,'unchanged')
  assert.equal(store.sql('SELECT expiry_date FROM domains WHERE id=3')[0].expiry_date,'2030-01-01')
  const quote={domain:'example.test',id:3,changes:{renewal_price:15},expected:{renewal_price:12.5,renewal_currency:'USD',renewal_period_months:12}}
  store.sql("UPDATE domains SET renewal_currency='CNY' WHERE id=3")
  assert.equal((await (await call([quote])).json()).data[0].status,'conflict')
  assert.equal(store.sql('SELECT renewal_price FROM domains WHERE id=3')[0].renewal_price,12.5)
  assert.equal((await call([{...items[0],changes:{website_id:null},expected:{website_id:7}}])).status,400)
  assert.equal((await call([items[1],items[1]])).status,400)
  assert.equal((await call(Array(101).fill(items[1]))).status,400)
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 }finally{store.close()}
})
test('domain asset creation without a selected website creates its own website and primary relationship',async()=>{
 const store=database();store.init()
 try{
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const {onRequestPost}=await server.ssrLoadModule('/functions/api/domains/index.ts')
  const create=body=>onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://example.test/api/domains',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})})
  const body={domain:'HOTSHOTPATH.test.',registrar:'Dynadot',registrar_date:'2026-11-29',expiry_date:'2027-11-29',service_type:'网站',status:'离线',domain_role:'主域名'}
  const response=await create(body);assert.equal(response.status,201)
  const {data}=await response.json();assert.ok(data.website_id);assert.equal(data.domain,'hotshotpath.test');assert.equal(data.is_primary,1)
  assert.equal(store.sql('SELECT name FROM websites')[0].name,'hotshotpath.test')
  assert.equal((await create(body)).status,409);assert.equal(store.sql('SELECT COUNT(*) count FROM websites')[0].count,1)
 }finally{store.close()}
})
test('renewal migration preserves assets and metadata survives full backup restore with validation',async()=>{
 const store=database()
 try{
  const schema=readFileSync('schema.sql','utf8'),old=schema.replace(/^    (?:dns_config|renewal_price|renewal_currency|renewal_period_months|renewal_price_checked_date) .*\n/gm,'')
  store.init(old);store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES(7,'keep.test','Dynadot','2026-01-01','2027-01-01','网站',0,'备用域名')")
  store.script(readFileSync('scripts/migrations/schema-migration-v1.42.0.sql','utf8'))
  assert.equal(store.sql('SELECT domain FROM domains')[0].domain,'keep.test')
  const fields={dns_config:'ns1.host.test ns2.host.test',renewal_price:0,renewal_currency:'USD',renewal_period_months:12,renewal_price_checked_date:'2026-12-04'}
  store.sql('UPDATE domains SET '+Object.keys(fields).map(key=>key+'=?').join(',')+' WHERE id=7',Object.values(fields))
  const {exportBackup,restoreBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts'),backup=await exportBackup(store.db)
  for(const [key,value] of Object.entries(fields))assert.equal(backup.domains[0][key],value)
  store.init();const restored=await restoreBackup(store.db,backup);assert.equal(restored.status,200,JSON.stringify(restored))
  for(const [key,value] of Object.entries(fields))assert.equal(store.sql('SELECT * FROM domains')[0][key],value)
  backup.domains[0].renewal_price=-1;assert.equal((await restoreBackup(store.db,backup)).status,400)
  assert.equal(store.sql('SELECT renewal_price FROM domains')[0].renewal_price,0)
 }finally{store.close()}
})
test('normal domain create and edit share DNS quote validation and preserve quote check dates on unrelated edits',async()=>{
 const store=database();store.init()
 try{
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const create=await server.ssrLoadModule('/functions/api/domains/index.ts'),edit=await server.ssrLoadModule('/functions/api/domains/[id].ts')
  const context=(body,id)=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id},request:new Request('https://example.test/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})})
  const body={domain:'new.test',registrar:'Dynadot',registrar_date:'2026-01-01',expiry_date:'2027-01-01',service_type:'网站',status:'离线',dns_config:'Dynadot DNS',renewal_price:0,renewal_currency:'USD',renewal_period_months:12}
  const saved=await create.onRequestPost(context(body));assert.equal(saved.status,201);const {data}=await saved.json()
  assert.equal(data.renewal_price,0);assert.equal(data.dns_config,'Dynadot DNS');assert.ok(data.renewal_price_checked_date)
  store.sql("UPDATE domains SET renewal_price_checked_date='2026-01-01' WHERE id=?",[data.id])
  assert.equal((await edit.onRequestPatch(context({dns_config:'ns1.host.test'},String(data.id)))).status,200)
  assert.equal(store.sql('SELECT renewal_price_checked_date FROM domains')[0].renewal_price_checked_date,'2026-01-01')
  assert.equal((await edit.onRequestPatch(context({renewal_currency:null},String(data.id)))).status,400)
  assert.equal((await edit.onRequestPatch(context({renewal_price:null,renewal_currency:null,renewal_period_months:null},String(data.id)))).status,200)
  const cleared=store.sql('SELECT * FROM domains')[0];assert.equal(cleared.renewal_price,null);assert.equal(cleared.renewal_price_checked_date,null)
  const sites=await server.ssrLoadModule('/functions/api/websites/index.ts'),created=await sites.onRequestPost(context({name:'Website with domain',domain:{...body,domain:'website.test'}}))
  assert.equal(created.status,201);const site=(await created.json()).data
  assert.equal(site.domains[0].dns_config,body.dns_config);assert.equal(site.domains[0].renewal_price,0)
  const readContext=context({});readContext.request=new Request('https://example.test/api/websites',{headers:{Authorization:'Bearer '+token}})
  const list=(await (await sites.onRequestGet(readContext)).json()).data
  assert.equal(list.find(website=>website.id===site.website.id).domains[0].renewal_currency,'USD')
 }finally{store.close()}
})
test('website linking is guarded, atomic and idempotent while keeping DNS, prices and existing assignments',async()=>{
 const store=database();store.init()
 try{
  const {domainWebsiteStatements}=await server.ssrLoadModule('/functions/domain/domain-websites.ts')
  store.sql("INSERT INTO websites(id,name) VALUES(7,'keep.test'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(3,7,'keep.test','Other','2026-01-01','2027-01-01','网站'); INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role,dns_config,renewal_price,renewal_currency) VALUES(8,'HOTSHOTPATH.test.','Dynadot','2026-11-29','2027-11-29','网站',0,'备用域名','ns1.host.test',12,'USD'),(9,'another.test','Dynadot','2026-11-30','2027-11-30','网站',0,'备用域名',NULL,NULL,NULL)")
  const before=store.sql('SELECT * FROM domains ORDER BY id')
  await store.db.batch(domainWebsiteStatements(store.db,'hotshotpath.test',{},8))
  await store.db.batch(domainWebsiteStatements(store.db,'another.test',{},9))
  const after=store.sql('SELECT * FROM domains ORDER BY id')
  assert.deepEqual(after[0],before[0]);assert.equal(after[1].domain,'HOTSHOTPATH.test.');assert.equal(after[1].renewal_price,12);assert.equal(after[1].dns_config,'ns1.host.test')
  assert.ok(after[1].website_id);assert.ok(after[2].website_id);assert.notEqual(after[1].website_id,after[2].website_id)
  assert.equal(store.sql('SELECT name FROM websites WHERE id=?',[after[1].website_id])[0].name,'hotshotpath.test')
  await store.db.batch(domainWebsiteStatements(store.db,'hotshotpath.test',{},8))
  await store.db.batch(domainWebsiteStatements(store.db,'keep.test',{},3))
  assert.equal(store.sql('SELECT COUNT(*) count FROM websites')[0].count,3)
  store.sql("INSERT INTO domains(id,domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES(10,'fail.test','Dynadot','2026-11-30','2027-11-30','网站',0,'备用域名')")
  await store.db.batch(domainWebsiteStatements(store.db,'fail.test',{expiry_date:'2030-01-01'},10));assert.equal(store.sql('SELECT COUNT(*) count FROM websites')[0].count,3)
  store.script("CREATE TRIGGER fail_link BEFORE UPDATE OF website_id ON domains WHEN NEW.id=10 BEGIN SELECT RAISE(ABORT,'link_rejected'); END;")
  await assert.rejects(store.db.batch(domainWebsiteStatements(store.db,'fail.test',{},10)),/link_rejected/)
  assert.equal(store.sql('SELECT COUNT(*) count FROM websites')[0].count,3);assert.equal(store.sql('SELECT website_id FROM domains WHERE id=10')[0].website_id,null)
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 }finally{store.close()}
})
