import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { mkdtempSync, rmSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync,spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { Miniflare } from 'miniflare'
const directory=mkdtempSync(join(tmpdir(),'domain-api-routes-'))
execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','pages','functions','build','--outdir',directory],{stdio:'pipe'})
const runtime=new Miniflare({modules:true,script:readFileSync(join(directory,'index.js'),'utf8'),compatibilityDate:'2024-01-01',bindings:{USER:'test',PASS:'secret'},d1Databases:{DB:'route-test'},serviceBindings:{ASSETS:()=>new Response('<!doctype html><title>SPA</title>',{headers:{'Content-Type':'text/html'}})}})
after(async()=>{await runtime.dispose();rmSync(directory,{recursive:true,force:true})})
test('release probe checks renewal POST routing and rejects empty 405 responses without submitting data',async()=>{
 const calls=[],server=createServer((request,response)=>{
  let body='';request.on('data',chunk=>body+=chunk);request.on('end',()=>{
   calls.push({path:request.url,method:request.method,authorization:request.headers.authorization,body})
   if(request.url==='/api/domains/sync'){response.writeHead(405);response.end();return}
   const status=request.url==='/api/extension-route-probe-missing'?404:401
   response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify({status,message:'probe',data:null}))
  })
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 try{
  const child=spawn(process.execPath,['scripts/check-extension-service.mjs','http://127.0.0.1:'+server.address().port],{stdio:['ignore','pipe','pipe']})
  let output='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk)
  const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve)})
  assert.equal(code,1);assert.match(output,/FAIL POST \/api\/domains\/sync · HTTP 405/)
  const sync=calls.find(call=>call.path==='/api/domains/sync');assert.equal(sync.method,'POST');assert.equal(sync.authorization,'Bearer invalid-release-route-probe');assert.deepEqual(JSON.parse(sync.body),{items:[]})
 }finally{await new Promise(resolve=>server.close(resolve))}
})
test('compiled Pages router distinguishes known authenticated endpoints from missing API routes',async()=>{
 const planned=await runtime.dispatchFetch('https://example.test/api/websites/1/article-tasks',{method:'POST',headers:{Authorization:'Bearer invalid-route-probe','Content-Type':'application/json'},body:JSON.stringify({titles:['Private']})})
 assert.equal(planned.status,401);assert.match(planned.headers.get('Content-Type'),/json/)
 for(const path of ['/api/keywords','/api/websites/1/keyword-reports/1','/api/workspace-summary','/api/extension-catalog?kind=domains','/api/websites/1/extension-context','/api/websites/1/extension-context?view=gsc','/api/websites/1/top-pages','/api/domain-seo?ids=1','/api/websites/1/site-search','/api/websites/1/ahrefs-keywords','/api/websites/1/ahrefs-keywords/1','/api/articles','/api/websites/1/articles','/api/websites/1/articles/1']){
  const response=await runtime.dispatchFetch('https://example.test'+path,{headers:{Authorization:'Bearer invalid-route-probe'}})
  assert.equal(response.status,401,path);assert.match(response.headers.get('Content-Type'),/json/);assert.equal(typeof (await response.json()).message,'string')
 }
 for(const [path,method] of [['/api/missing','GET'],['/api/extension-catalog','POST'],['/api/websites/1/extension-resource','GET']]){
  const response=await runtime.dispatchFetch('https://example.test'+path,{method,headers:{Authorization:'Bearer invalid-route-probe'}})
  assert.equal(response.status,404,path);assert.match(response.headers.get('Content-Type'),/json/);assert.equal(response.headers.get('Cache-Control'),'no-store');await response.json()
 }
 const login=await runtime.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})})
 const {data}=await login.json()
 const retired=await runtime.dispatchFetch('https://example.test/api/resources/credentials/migrate',{method:'POST',headers:{Authorization:'Bearer '+data.token}})
 assert.equal(retired.status,404);assert.equal(retired.headers.get('Cache-Control'),'no-store')
 const html=await runtime.dispatchFetch('https://example.test/home');assert.match(await html.text(),/<!doctype html>/)
})
test('article planning and URL completion run atomically in compiled Pages and native D1 across concurrent retries',async()=>{
 const articles=new Miniflare({modules:true,script:readFileSync(join(directory,'index.js'),'utf8'),compatibilityDate:'2024-01-01',bindings:{USER:'test',PASS:'secret'},d1Databases:{DB:'article-tasks-test'}})
 try{
  const db=await articles.getD1Database('DB'),schema=readFileSync('schema.sql','utf8'),definition=name=>schema.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'))[0]
  await db.batch([
   db.prepare('CREATE TABLE websites(id INTEGER PRIMARY KEY,name TEXT)'),db.prepare('CREATE TABLE domains(id INTEGER PRIMARY KEY,website_id INTEGER,domain TEXT)'),
   db.prepare(definition('website_tasks').replace('    article_request_id TEXT,\n','')),db.prepare(definition('website_work_records')),
   db.prepare("INSERT INTO websites VALUES(1,'Article site')"),db.prepare("INSERT INTO domains VALUES(1,1,'example.test')"),
   db.prepare("INSERT INTO website_tasks(website_id,title) VALUES(1,'Existing')")
  ])
  await db.batch(readFileSync('scripts/migrations/schema-migration-v1.43.0.sql','utf8').split(';').filter(sql=>sql.trim()).map(sql=>db.prepare(sql)))
  assert.equal((await db.prepare('SELECT article_request_id FROM website_tasks WHERE id=1').first()).article_request_id,null)
  const login=await articles.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})}),{data}=await login.json(),headers={Authorization:'Bearer '+data.token,'Content-Type':'application/json'}
  const request=async(path,method,body,status=200)=>{const response=await articles.dispatchFetch('https://example.test/api'+path,{method,headers,body:JSON.stringify(body)}),json=await response.json();assert.equal(response.status,status,JSON.stringify(json));return json.data}
  await Promise.all([1,2].map(()=>request('/websites/1/article-tasks','POST',{titles:['First article','Second article']})))
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_tasks WHERE article_request_id IS NOT NULL').first()).n,2)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_work_records').first()).n,0)
  const task=await db.prepare("SELECT id FROM website_tasks WHERE title='First article'").first(),path='/websites/1/tasks/'+task.id
  await request(path,'PUT',{status:'已完成',result_url:'https://other.test/first'},400)
  await Promise.all([1,2].map(()=>request(path,'PUT',{status:'已完成',result_url:'https://example.test/first'})))
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_work_records WHERE voided_at IS NULL').first()).n,1)
  await request(path,'PUT',{status:'处理中'})
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_work_records WHERE voided_at IS NULL').first()).n,0)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
 }finally{await articles.dispose()}
})
test('compiled missing GitHub catalog executes a read-only primary-domain projection in native D1',async()=>{
 const catalog=new Miniflare({modules:true,script:readFileSync(join(directory,'index.js'),'utf8'),compatibilityDate:'2024-01-01',bindings:{USER:'test',PASS:'secret'},d1Databases:{DB:'maintenance-catalog-test'}})
 try{
  const db=await catalog.getD1Database('DB')
  await db.batch([
   db.prepare('CREATE TABLE websites(id INTEGER PRIMARY KEY,name TEXT,github_push_url TEXT)'),
   db.prepare('CREATE TABLE domains(id INTEGER PRIMARY KEY,website_id INTEGER,domain TEXT,is_primary INTEGER)'),
   db.prepare("INSERT INTO websites VALUES(1,'First',NULL),(2,'Ready','https://github.com/acme/ready.git'),(3,'No domain',' ');"),
   db.prepare("INSERT INTO domains VALUES(1,1,'alias.test',0),(2,1,'primary.test',1),(3,2,'ready.test',1)")
  ])
  const url='https://example.test/api/extension-catalog?kind=missing-github'
  assert.equal((await catalog.dispatchFetch(url)).status,401)
  const login=await catalog.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})}),{data}=await login.json(),headers={Authorization:'Bearer '+data.token}
  const response=await catalog.dispatchFetch(url,{headers});assert.equal(response.status,200)
  const rows=(await response.json()).data;assert.deepEqual(rows,[{id:3,name:'No domain',domain:null},{id:1,name:'First',domain:'primary.test'}])
  assert.equal((await db.prepare('SELECT github_push_url FROM websites WHERE id=3').first()).github_push_url,' ')
  await db.prepare("UPDATE websites SET github_push_url='https://github.com/acme/first.git' WHERE id=1").run()
  assert.deepEqual((await (await catalog.dispatchFetch(url,{headers})).json()).data,[rows[0]])
  await db.prepare("UPDATE websites SET github_push_url='https://github.com/acme/third.git' WHERE id=3").run()
  assert.deepEqual((await (await catalog.dispatchFetch(url,{headers})).json()).data,[])
 }finally{await catalog.dispose()}
})
test('compiled renewal batch uses native D1 guarded writes and preserves website ownership on retries and conflicts',async()=>{
 const renewal=new Miniflare({modules:true,script:readFileSync(join(directory,'index.js'),'utf8'),compatibilityDate:'2024-01-01',bindings:{USER:'test',PASS:'secret'},d1Databases:{DB:'renewal-sync-test'}})
 try{
  const db=await renewal.getD1Database('DB'),schema=readFileSync('schema.sql','utf8'),old=schema.match(/CREATE TABLE IF NOT EXISTS domains \([\s\S]*?\n\);/)[0].replace(/^    (?:dns_config|renewal_price|renewal_currency|renewal_period_months|renewal_price_checked_date) .*\n/gm,'')
  const migration=readFileSync('scripts/migrations/schema-migration-v1.42.0.sql','utf8').split(';').filter(sql=>sql.trim()).map(sql=>db.prepare(sql))
  await db.batch([db.prepare('CREATE TABLE websites(id INTEGER PRIMARY KEY,name TEXT,lifecycle TEXT,ownership TEXT)'),db.prepare(old),...migration,db.prepare("CREATE UNIQUE INDEX uq_domains_normalized_name ON domains(lower(rtrim(domain,'.')))"),db.prepare("INSERT INTO websites(id,name,lifecycle) VALUES(1,'Example','active')"),db.prepare("INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'EXAMPLE.test.','Dynadot','2026-01-01','2027-01-01','网站')")])
  await db.batch([db.prepare('CREATE TABLE monitor_ids(id INTEGER PRIMARY KEY AUTOINCREMENT,website_id INTEGER)'),db.prepare('INSERT INTO monitor_ids VALUES(100,1)'),db.prepare('CREATE TRIGGER create_monitor AFTER INSERT ON websites BEGIN INSERT INTO monitor_ids(website_id) VALUES(NEW.id); END')])
  const url='https://example.test/api/domains/sync'
  assert.equal((await renewal.dispatchFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401)
  const login=await renewal.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})}),{data}=await login.json(),headers={Authorization:'Bearer '+data.token,'Content-Type':'application/json'}
  const items=[{id:1,domain:'example.test',changes:{registrar_date:'2026-01-02',expiry_date:'2028-01-01',dns_config:'ns1.host.test',renewal_price:15,renewal_currency:'USD',renewal_period_months:12},expected:{registrar_date:'2026-01-01',expiry_date:'2027-01-01',dns_config:null,renewal_price:null,renewal_currency:null,renewal_period_months:null}},{domain:'new.test',changes:{registrar:'Dynadot',registrar_date:'2026-02-01',expiry_date:'2027-02-01'}}]
  const post=()=>renewal.dispatchFetch(url,{method:'POST',headers,body:JSON.stringify({items})})
  const saved=await post();assert.equal(saved.status,200);assert.deepEqual((await saved.json()).data.map(row=>row.status),['updated','created'])
  assert.deepEqual((await (await post()).json()).data.map(row=>row.status),['unchanged','unchanged'])
  await db.prepare("UPDATE domains SET expiry_date='2030-01-01' WHERE id=1").run()
  assert.deepEqual((await (await post()).json()).data.map(row=>row.status),['conflict','unchanged'])
  const current=await db.prepare('SELECT * FROM domains WHERE id=1').first();assert.equal(current.website_id,1);assert.equal(current.expiry_date,'2030-01-01');assert.equal(current.dns_config,'ns1.host.test')
  const added=await db.prepare("SELECT * FROM domains WHERE domain='new.test'").first();assert.ok(added.website_id);assert.equal(added.is_primary,1);assert.equal(added.status,'离线')
  assert.equal((await db.prepare('SELECT name FROM websites WHERE id=?').bind(added.website_id).first()).name,'new.test')
  assert.equal((await db.prepare('SELECT COUNT(*) count FROM websites').first()).count,2)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM domains').first()).n,2)
  const concurrent=()=>renewal.dispatchFetch(url,{method:'POST',headers,body:JSON.stringify({items:[{domain:'concurrent.test',changes:{registrar:'Dynadot',registrar_date:'2026-02-01',expiry_date:'2027-02-01'}}]})})
  for(const response of await Promise.all([concurrent(),concurrent()]))assert.equal(response.status,200)
  assert.equal((await db.prepare('SELECT COUNT(*) count FROM websites').first()).count,3)
  assert.equal((await db.prepare("SELECT COUNT(*) count FROM domains WHERE domain='concurrent.test' AND website_id IS NOT NULL AND is_primary=1").first()).count,1)
  await db.prepare("CREATE TRIGGER fail_link BEFORE UPDATE OF website_id ON domains WHEN NEW.domain='fail.test' BEGIN SELECT RAISE(ABORT,'link_rejected'); END").run()
  const failed=await renewal.dispatchFetch(url,{method:'POST',headers,body:JSON.stringify({items:[{domain:'fail.test',changes:{registrar:'Dynadot',registrar_date:'2026-02-01',expiry_date:'2027-02-01'}}]})})
  assert.equal(failed.status,500);assert.equal((await db.prepare('SELECT COUNT(*) count FROM websites').first()).count,3)
  assert.equal((await db.prepare("SELECT COUNT(*) count FROM domains WHERE domain='fail.test'").first()).count,0)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
 }finally{await renewal.dispose()}
})
test('native D1 accepts the Ahrefs batch SQL and preserves its conditional insert',async()=>{
 const db=await runtime.getD1Database('DB')
 await db.prepare('CREATE TABLE domains(id INTEGER PRIMARY KEY,domain TEXT)').run()
 await db.prepare("INSERT INTO domains VALUES(1,'EXAMPLE.test.')").run()
 for(const statement of readFileSync('scripts/migrations/schema-migration-v1.34.0.sql','utf8').replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(statement).run()
 const login=await runtime.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})})
 const {data}=await login.json();assert.ok(data.token)
 const body={items:[{domain_id:1,domain:'example.test',captured_at:new Date().toISOString(),metrics:{dr:1,referring_domains:10,organic_traffic:15,organic_keywords:2,health_score:null,crawl_status:null}}]}
 const submit=()=>runtime.dispatchFetch('https://example.test/api/domain-seo',{method:'POST',headers:{Authorization:'Bearer '+data.token,'Content-Type':'application/json'},body:JSON.stringify(body)})
 assert.equal((await (await submit()).json()).data[0].reason,'saved')
 assert.equal((await (await submit()).json()).data[0].reason,'unchanged')
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM domain_seo_snapshots').first()).n,1)
})
test('compiled prompt sync is authenticated and returns exact bodies only when the content version changes',async()=>{
 const db=await runtime.getD1Database('DB')
 const migration=readFileSync('scripts/migrations/schema-migration-v1.31.0.sql','utf8').split(';').filter(sql=>sql.trim())
 await db.batch(migration.map(sql=>db.prepare(sql)))
 const login=await runtime.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})}),{data}=await login.json(),headers={Authorization:'Bearer '+data.token,'Content-Type':'application/json'}
 const content='\\- 原文\r\nC:\\tools\\run'
 const saved=await runtime.dispatchFetch('https://example.test/api/prompts',{method:'POST',headers,body:JSON.stringify({category_name:'Ops',title:'Native sync',content})});assert.equal(saved.status,201)
 const url='https://example.test/api/prompts?view=extension-sync'
 assert.equal((await runtime.dispatchFetch(url)).status,401)
 const first=(await (await runtime.dispatchFetch(url,{headers})).json()).data;assert.equal(first.items[0].content,content)
 const unchanged=(await (await runtime.dispatchFetch(url+'&revision='+first.revision,{headers})).json()).data;assert.equal(unchanged.unchanged,true);assert.equal(unchanged.items,undefined)
 await db.prepare("UPDATE prompts SET content='Updated natively' WHERE title='Native sync'").run()
 const changed=(await (await runtime.dispatchFetch(url+'&revision='+first.revision,{headers})).json()).data;assert.notEqual(changed.revision,first.revision);assert.equal(changed.items[0].content,'Updated natively')
 const prompt=changed.items[0],detailUrl='https://example.test/api/prompts/'+prompt.id,newBody='\\- Only body\r\nC:\\tools'
 const patch=body=>runtime.dispatchFetch(detailUrl,{method:'PATCH',headers,body:JSON.stringify(body)})
 const savedBody=await patch({content:newBody,expected_content:prompt.content});assert.equal(savedBody.status,200)
 const receipt=(await savedBody.json()).data;assert.equal(receipt.content,newBody);assert.equal(receipt.title,prompt.title);assert.equal(receipt.category_id,prompt.category_id)
 assert.equal((await patch({content:'Stale overwrite',expected_content:prompt.content})).status,409)
 assert.equal((await db.prepare('SELECT content FROM prompts WHERE id=?').bind(prompt.id).first()).content,newBody)
})

test('native D1 atomically replaces legacy AI tables and rolls back an interrupted batch',async()=>{
 const db=await runtime.getD1Database('DB')
 const old=readFileSync('scripts/migrations/schema-migration-v1.15.0.sql','utf8')
 const names=['website_ai_notes','website_ai_note_versions']
 await db.prepare('CREATE TABLE websites(id INTEGER PRIMARY KEY)').run()
 await db.prepare('INSERT INTO websites VALUES(1)').run()
 for(const name of names)await db.prepare(old.match(new RegExp(`CREATE TABLE ${name} \\([\\s\\S]*?\\n\\);`))[0]).run()
 await db.prepare("INSERT INTO website_ai_notes(id,website_id,kind,content) VALUES(7,1,'想法说明','Keep')").run()
 await db.prepare("INSERT INTO website_ai_note_versions(id,note_id,kind,content,version_no) VALUES(9,7,'想法说明','Keep',1)").run()
 const sql=readFileSync('scripts/migrations/schema-migration-v1.38.0.sql','utf8').replace(/--[^\n]*/g,'').split(';').filter(x=>x.trim())
 const before=await db.prepare("SELECT name,sql FROM sqlite_master WHERE name LIKE 'website_ai_%' ORDER BY name").all()
 await assert.rejects(db.batch([...sql.slice(0,6).map(x=>db.prepare(x)),db.prepare('SELECT * FROM intentionally_missing_migration_table'),...sql.slice(6).map(x=>db.prepare(x))]))
 assert.deepEqual((await db.prepare("SELECT name,sql FROM sqlite_master WHERE name LIKE 'website_ai_%' ORDER BY name").all()).results,before.results)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_ai_note_versions').first()).n,1)
 await db.batch(sql.map(x=>db.prepare(x)))
 assert.equal((await db.prepare('SELECT content,created_at FROM website_ai_notes WHERE id=7').first()).content,'Keep')
 assert.equal((await db.prepare('SELECT content,created_at FROM website_ai_notes WHERE id=7').first()).created_at,null)
 await db.prepare("INSERT INTO website_ai_notes(website_id,kind,content) VALUES(1,'AI提示词','New')").run()
 assert.ok((await db.prepare("SELECT created_at,updated_at FROM website_ai_notes WHERE content='New'").first()).created_at)
 await assert.rejects(db.prepare("INSERT INTO website_ai_note_versions(note_id,kind,content,version_no) VALUES(7,'invalid','Rejected',2)").run())
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
})

test('compiled article routes store exact Markdown in native D1 and scope history to its website',async()=>{
 const db=await runtime.getD1Database('DB')
 await db.prepare('INSERT OR IGNORE INTO websites(id) VALUES(2)').run()
 const sql=readFileSync('scripts/migrations/schema-migration-v1.39.0.sql','utf8').split(';').filter(value=>value.trim())
 await db.batch(sql.map(value=>db.prepare(value)))
 const login=await runtime.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})})
 const {data}=await login.json(),headers={Authorization:'Bearer '+data.token,'Content-Type':'application/json'}
 const article={title:'Native article',markdown:'# 原文\n\n**完整** [22]\n'},url='https://example.test/api/websites/1/articles'
 const post=()=>runtime.dispatchFetch(url,{method:'POST',headers,body:JSON.stringify(article)})
 const saved=await post();assert.equal(saved.status,201);const created=(await saved.json()).data
 assert.equal(created.created,true);assert.equal(created.markdown,undefined)
 assert.equal((await post()).status,200)
 const history=await runtime.dispatchFetch(url,{headers});assert.equal((await history.json()).data.items.length,1)
 const all=(await (await runtime.dispatchFetch('https://example.test/api/articles',{headers})).json()).data
 assert.equal(all.items.length,1);assert.deepEqual(Object.keys(all.items[0]).sort(),['created_at','id','title','website_id'])
 assert.equal((await (await runtime.dispatchFetch('https://example.test/api/articles?website_id=2',{headers})).json()).data.items.length,0)
 for(const sql of ['SELECT id,website_id,title,created_at FROM website_articles ORDER BY id DESC LIMIT 21','SELECT id,website_id,title,created_at FROM website_articles WHERE website_id=1 AND id<100 ORDER BY id DESC LIMIT 21'])assert.match((await db.prepare('EXPLAIN QUERY PLAN '+sql).all()).results.map(row=>row.detail).join(' '),/COVERING INDEX/)
 assert.equal((await (await runtime.dispatchFetch(url+'/'+created.id,{headers})).json()).data.markdown,article.markdown)
 assert.equal((await runtime.dispatchFetch('https://example.test/api/websites/2/articles/'+created.id,{headers})).status,404)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_articles').first()).n,1)
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
})
test('compiled keyword routes enforce website identity and native D1 snapshot transactions',async()=>{
 const keywords=new Miniflare({modules:true,script:readFileSync(join(directory,'index.js'),'utf8'),compatibilityDate:'2024-01-01',bindings:{USER:'test',PASS:'secret'},d1Databases:{DB:'keyword-route-test'}})
 try{
  const db=await keywords.getD1Database('DB'),migration=readFileSync('scripts/migrations/schema-migration-v1.40.0.sql','utf8').split(';').filter(sql=>sql.trim())
  await db.batch([db.prepare('CREATE TABLE websites(id INTEGER PRIMARY KEY)'),db.prepare('CREATE TABLE domains(id INTEGER PRIMARY KEY,website_id INTEGER,domain TEXT)'),db.prepare('INSERT INTO websites VALUES(1),(2)'),db.prepare("INSERT INTO domains VALUES(1,1,'example.test')")])
  await assert.rejects(db.batch([db.prepare(migration[0]),db.prepare('SELECT * FROM deliberately_missing_keyword_table')]))
  assert.equal(await db.prepare("SELECT name FROM sqlite_schema WHERE name='website_keyword_snapshots'").first(),null)
  await db.batch(migration.map(sql=>db.prepare(sql)));await db.batch(migration.map(sql=>db.prepare(sql)))
  const upgrade=readFileSync('scripts/migrations/schema-migration-v1.41.0.sql','utf8').match(/CREATE TRIGGER[\s\S]*?END;|(?:CREATE TABLE|CREATE INDEX|ALTER TABLE)[\s\S]*?;/g)
  await db.batch(upgrade.map(sql=>db.prepare(sql)))
  await db.batch(upgrade.filter(sql=>!sql.startsWith('ALTER TABLE')).map(sql=>db.prepare(sql)))
  const login=await keywords.dispatchFetch('https://example.test/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test',password:'secret'})}),{data}=await login.json(),headers={Authorization:'Bearer '+data.token,'Content-Type':'application/json'}
  const body={source_url:'https://app.ahrefs.com/site-explorer/organic-keywords?target=example.test%2F&mode=subdomains&country=us&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=50',report_date:'2026-12-03',captured_at:new Date().toISOString(),rows:[{keyword:'boat',country:'us',position:3,volume:0,kd:null,cpc:0,traffic:0,url:'https://example.test/boat',intents:'I'}]},prefix='https://example.test/api/websites/'
  const submit=id=>keywords.dispatchFetch(prefix+id+'/ahrefs-keywords',{method:'POST',headers,body:JSON.stringify(body)})
  const saved=await submit(1);assert.equal(saved.status,201);const receipt=(await saved.json()).data;assert.equal(receipt.rows,undefined);assert.equal((await submit(1)).status,200);assert.equal((await submit(2)).status,409)
  assert.equal(receipt.keyword_count,1);assert.equal(receipt.page_count,1)
  const reports=(await (await keywords.dispatchFetch('https://example.test/api/keywords?website_id=1',{headers})).json()).data
  assert.equal(reports.items.length,1)
  const merged=(await (await keywords.dispatchFetch(prefix+'1/keyword-reports/'+receipt.report_id,{headers})).json()).data
  assert.equal(merged.items[0].volume,0)
  await db.prepare("CREATE TRIGGER reject_keyword BEFORE INSERT ON website_keyword_entries BEGIN SELECT RAISE(ABORT,'rollback'); END").run()
  const interrupted={...body,rows:[{...body.rows[0],keyword:'rollback'}]}
  assert.equal((await keywords.dispatchFetch(prefix+'1/ahrefs-keywords',{method:'POST',headers,body:JSON.stringify(interrupted)})).status,500)
  assert.equal((await db.prepare('SELECT COUNT(*) count FROM website_keyword_snapshots').first()).count,1)
  await db.prepare('DROP TRIGGER reject_keyword').run()
  const history=(await (await keywords.dispatchFetch(prefix+'1/ahrefs-keywords',{headers})).json()).data;assert.equal(history.items.length,1);assert.equal(history.items[0].rows_json,undefined)
  assert.deepEqual((await (await keywords.dispatchFetch(prefix+'1/ahrefs-keywords/'+receipt.id,{headers})).json()).data.rows,body.rows)
  assert.equal((await keywords.dispatchFetch(prefix+'2/ahrefs-keywords/'+receipt.id,{headers})).status,404)
  const plan=await db.prepare('EXPLAIN QUERY PLAN SELECT id,domain,report_date,country,row_count,page_offset,page_limit,captured_at,saved_at FROM website_keyword_snapshots WHERE website_id=1 ORDER BY id DESC LIMIT 21').all();assert.match(plan.results.map(row=>row.detail).join(' '),/COVERING INDEX idx_website_keywords_history/)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
 }finally{await keywords.dispose()}
})
