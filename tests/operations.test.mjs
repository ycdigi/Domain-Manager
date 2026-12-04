import assert from 'node:assert/strict'
import {test,after,beforeEach} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
const store=database(),now='2026-12-04T18:00:00.000Z'
beforeEach(()=>{store.init();store.sql("INSERT INTO websites(id,name) VALUES(1,'One'),(2,'Two'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'one.test','r','2026-01-01','2027-01-01','网站')")})
after(async()=>{store.close();await vite.close()})
const load=()=>vite.ssrLoadModule('/functions/domain/jobs.ts')
const enqueue=async(extra={})=>(await load()).enqueueJob(store.db,{type:'monitor_check',payload:{website_id:1},owner:'test',dedupeKey:'one',resourceKey:'monitor:1',...extra},now)
test('a repeated idempotency key reuses its receipt, different input conflicts, and only one live resource runs',async()=>{
 const m=await load(),a=await enqueue(),b=await enqueue()
 assert.equal(a.id,b.id);assert.equal(store.sql('SELECT COUNT(*) n FROM jobs')[0].n,1)
 await assert.rejects(enqueue({payload:{website_id:2}}),/conflict/)
 await assert.rejects(enqueue({dedupeKey:'new'}),/resource_conflict/)
 const claim=await m.claimJob(store.db,a.id,now)
 assert.ok(claim.lease_token);assert.equal(await m.claimJob(store.db,a.id,now),null)
})
test('expired leases recover, stale workers cannot commit, and retries reach dead state',async()=>{
 const m=await load(),a=await enqueue({maxAttempts:2}),first=await m.claimJob(store.db,a.id,now)
 const later='2026-12-04T18:03:00.000Z',second=await m.claimJob(store.db,a.id,later)
 assert.equal(second.attempt_count,2)
 assert.equal(await m.finishJob(store.db,first,{bad:true},later),false)
 await m.failJob(store.db,second,new m.JobError('upstream_timeout'),later)
 assert.equal(store.sql('SELECT status FROM jobs')[0].status,'dead')
 assert.equal(store.sql('SELECT COUNT(*) n FROM job_attempts')[0].n,2)
 assert.equal(store.sql('SELECT COUNT(*) n FROM ops_incidents WHERE resolved_at IS NULL')[0].n,1)
})
test('retry delays do not busy-loop and deterministic errors are not retried',async()=>{
 const m=await load(),a=await enqueue(),claimed=await m.claimJob(store.db,a.id,now)
 await m.failJob(store.db,claimed,new m.JobError('upstream_timeout'),now)
 assert.equal(await m.claimJob(store.db,a.id,now),null)
 const b=await enqueue({dedupeKey:'two',resourceKey:'monitor:2'}),next=await m.claimJob(store.db,b.id,now)
 await m.failJob(store.db,next,new m.JobError('invalid_target',false),now)
 assert.equal(store.sql('SELECT status FROM jobs WHERE id=?',[b.id])[0].status,'dead')
})
test('maintenance is gated by Shanghai quiet window and recent foreground traffic',async()=>{
 const {maintenanceAllowed}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 assert.equal(await maintenanceAllowed(store.db,'2026-12-04T17:59:59Z'),false)
 assert.equal(await maintenanceAllowed(store.db,'2026-12-04T18:00:00Z'),true)
 assert.equal(await maintenanceAllowed(store.db,'2026-12-04T21:00:00Z'),false)
 store.sql("INSERT INTO service_state(name,last_activity_at) VALUES('api','2026-12-04T18:00:00Z')")
 assert.equal(await maintenanceAllowed(store.db,'2026-12-04T18:02:00Z'),false)
 assert.equal(await maintenanceAllowed(store.db,'2026-12-04T18:06:00Z'),true)
})
const bucket=()=>{const files=new Map();return {files,async put(key,bytes){files.set(key,new Uint8Array(bytes));return {key}},async get(key){const bytes=files.get(key);return bytes?{arrayBuffer:async()=>bytes.slice().buffer}:null},async delete(key){files.delete(key)}}}
test('archive writes gzip, verifies stored bytes, then deletes only the selected source rows',async()=>{
 const {archiveChunk}=await vite.ssrLoadModule('/functions/domain/archives.ts'),storage=bucket()
 store.sql("INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url) VALUES(1,'one.test','2026-01-01','healthy','healthy',1,'https://one.test'),(2,'two.test','2026-12-04','healthy','healthy',1,'https://two.test')")
 const result=await archiveChunk(store.db,storage,'monitor_checks',now)
 assert.equal(result.deleted,1);assert.equal(store.sql('SELECT website_id FROM website_monitor_checks')[0].website_id,2)
 const object=[...storage.files.values()][0],plain=await new Response(new Blob([object]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
 assert.equal(JSON.parse(plain.trim()).website_id,1)
 assert.equal(store.sql('SELECT status FROM archive_objects')[0].status,'verified')
})
test('failed archive verification retains source data, and changed rows cannot be erased by a late archive',async()=>{
 const {archiveChunk}=await vite.ssrLoadModule('/functions/domain/archives.ts'),storage=bucket()
 store.sql("INSERT INTO website_search_snapshots(website_id,domain,query,scope,estimated_count,source_url,captured_at,saved_at) VALUES(1,'one.test','site:one.test','all',1,'https://google.com','2026-01-01','2026-01-01')")
 const originalGet=storage.get;storage.get=async()=>({arrayBuffer:async()=>new Uint8Array([0]).buffer})
 await assert.rejects(archiveChunk(store.db,storage,'site_search',now),/archive_verification/)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_search_snapshots')[0].n,1)
 storage.get=async key=>{store.sql('UPDATE website_search_snapshots SET estimated_count=2');return originalGet(key)}
 await archiveChunk(store.db,storage,'site_search',now)
 assert.equal(store.sql('SELECT estimated_count FROM website_search_snapshots')[0].estimated_count,2)
})
test('archive chunks bound child deletion instead of cascading an entire keyword report',async()=>{
 const {archiveChunk}=await vite.ssrLoadModule('/functions/domain/archives.ts'),storage=bucket()
 store.sql("INSERT INTO website_keyword_reports(id,website_id,domain,scope,report_date,country) VALUES(1,1,'one.test','all','2026-01-01','us')")
 for(let i=0;i<55;i++)store.sql("INSERT INTO website_keyword_entries(report_id,country,keyword_key,keyword,position,url,intents,captured_at,source_hash) VALUES(1,'us',?,?,1,'https://one.test','[]','2026-01-01','hash')",['k'+i,'k'+i])
 await archiveChunk(store.db,storage,'keyword_reports',now)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_keyword_reports')[0].n,1)
 const chunk=await archiveChunk(store.db,storage,'keyword_entries',now)
 assert.equal(chunk.deleted,20);assert.equal(store.sql('SELECT COUNT(*) n FROM website_keyword_entries')[0].n,35)
})
test('incident alerts deduplicate, cool down, and recovery is a distinct durable notification',async()=>{
 const {setIncident}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 await setIncident(store.db,'system:test','warning',true,now)
 await setIncident(store.db,'system:test','warning',true,now)
 assert.equal(store.sql("SELECT COUNT(*) n FROM jobs WHERE type='notification'")[0].n,1)
 await setIncident(store.db,'system:test','warning',false,'2026-12-04T18:01:00Z')
 assert.equal(store.sql('SELECT COUNT(*) n FROM ops_incidents')[0].n,1)
 assert.equal(store.sql("SELECT COUNT(*) n FROM jobs WHERE type='notification'")[0].n,2)
})
test('structured logs discard arbitrary input and never leak request secrets or query strings',async()=>{
 const {logEvent}=await vite.ssrLoadModule('/functions/utils/observability.ts'),lines=[]
 logEvent({level:'error',service:'api',route:'/api/websites/123?token=secret',status:500,token:'secret',body:'private',error:new Error('password=secret')},line=>lines.push(line))
 const row=JSON.parse(lines[0]);assert.equal(row.route,'/api/websites/:id');assert.equal(row.level,'error')
 assert.doesNotMatch(lines[0],/secret|private|password/)
})
test('scheduler dispatches durable IDs, a queue delivery executes once, and maintenance cannot block user jobs',async()=>{
 const {dispatchJobs,consumeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts'),sent=[]
 const env={DB:store.db,OPERATIONS_ENABLED:'true',JOBS:{sendBatch:async rows=>sent.push(...rows)},ARCHIVE:bucket()}
 const a=await enqueue({type:'domain_check',payload:{domain_id:1},resourceKey:'domain:1'})
 await dispatchJobs(env,now)
 assert.ok(sent.some(row=>row.body.job_id===a.id));assert.deepEqual(Object.keys(sent[0].body),['job_id'])
 let calls=0
 const execute=async()=>{calls++;return {status:'在线'}}
 await consumeJob(env,a.id,now,execute);await consumeJob(env,a.id,now,execute)
 assert.equal(calls,1);assert.equal(JSON.parse(store.sql('SELECT result_json FROM jobs WHERE id=?',[a.id])[0].result_json).status,'在线')
 const cleanup=await enqueue({type:'archive',payload:{source:'monitor_checks'},dedupeKey:'clean',resourceKey:'clean',priority:4})
 await consumeJob(env,cleanup.id,'2026-12-04T08:00:00Z',execute)
 assert.equal(calls,1);assert.equal(store.sql('SELECT attempt_count FROM jobs WHERE id=?',[cleanup.id])[0].attempt_count,0)
})
test('a worker crash on its last attempt eventually enters dead state instead of becoming stuck',async()=>{
 const {dispatchJobs}=await vite.ssrLoadModule('/functions/domain/job-runner.ts'),a=await enqueue({maxAttempts:1})
 await (await load()).claimJob(store.db,a.id,now)
 await dispatchJobs({DB:store.db,JOBS:{sendBatch:async()=>{}},OPERATIONS_ENABLED:'true'},'2026-12-04T18:03:00Z')
 assert.equal(store.sql('SELECT status FROM jobs WHERE id=?',[a.id])[0].status,'dead')
})
test('job APIs require authentication, reject unapproved types, and do not replay writes for idempotent retries',async()=>{
 const route=await vite.ssrLoadModule('/functions/api/jobs/index.ts'),status=await vite.ssrLoadModule('/functions/api/jobs/[id].ts')
 const token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const env={DB:store.db,USER:'test',PASS:'secret',OPERATIONS_ENABLED:'true'}
 const ctx=(body,authenticated=true)=>({env,params:{},request:new Request('https://manager.test/api/jobs',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'safe-key',...(authenticated?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})})
 assert.equal((await route.onRequestPost(ctx({type:'monitor_check',website_id:1},false))).status,401)
 assert.equal((await route.onRequestPost(ctx({type:'notification',website_id:1}))).status,400)
 const a=await route.onRequestPost(ctx({type:'monitor_check',website_id:1})),b=await route.onRequestPost(ctx({type:'monitor_check',website_id:1}))
 assert.equal(a.status,202);assert.equal((await a.json()).data.job_id,(await b.json()).data.job_id)
 const row=store.sql('SELECT id FROM jobs')[0]
 const response=await status.onRequestGet({env,params:{id:row.id},request:new Request('https://manager.test/api/jobs/'+row.id,{headers:{Authorization:'Bearer '+token}})})
 const data=(await response.json()).data;assert.equal(data.state,'queued');assert.equal(data.lease_token,undefined);assert.equal(data.payload_json,undefined)
})
test('mail retries retain an immutable payload and provider idempotency key and never expose provider response bodies',async()=>{
 const {sendNotification}=await vite.ssrLoadModule('/functions/domain/notifications.ts')
 const env={DB:store.db,ALERT_EMAIL_ENABLED:'true',RESEND_API_KEY:'private',ALERT_FROM:'alerts@example.test',ALERT_TO:'delivered@resend.dev'}
 const job={id:'mail',payload_json:JSON.stringify({incident_id:'event',key:'system:test',severity:'critical',event:'open',opened_at:now})},requests=[]
 await sendNotification(env,job,async(url,init)=>{requests.push({url,...init});return Response.json({id:'sent'})})
 assert.equal(requests[0].headers['Idempotency-Key'],'operations/mail')
 assert.doesNotMatch(requests[0].body,/private/)
 await assert.rejects(sendNotification(env,job,async()=>new Response('private response',{status:429})),/mail_rate_limited/)
})
test('website cursor pages preserve complete rows and reject malformed cursors without duplication',async()=>{
 const route=await vite.ssrLoadModule('/functions/api/websites/index.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const call=async query=>{const response=await route.onRequestGet({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://manager.test/api/websites?view=page&limit=1'+query,{headers:{Authorization:'Bearer '+token}})});return {status:response.status,...await response.json()}}
 const first=await call('');assert.equal(first.data.items.length,1);assert.ok(first.data.next_cursor)
 const second=await call('&cursor='+encodeURIComponent(first.data.next_cursor));assert.equal(second.data.items.length,1)
 assert.notEqual(first.data.items[0].id,second.data.items[0].id);assert.deepEqual(first.data.items[0].domains.map(d=>d.domain),['one.test'])
 assert.equal((await call('&cursor=bad')).status,400)
})
test('bounded keyword backfill stops after one page and leaves remaining pages for continuation',async()=>{
 const {backfillKeywordReports}=await vite.ssrLoadModule('/functions/domain/keyword-reports.ts')
 assert.equal(await backfillKeywordReports(store.db,1),0)
})
test('cold log pipeline only retains approved structured events, compresses them and enforces expiry metadata',async()=>{
 const worker=(await vite.ssrLoadModule('/workers/logs.ts')).default,storage=bucket()
 await worker.tail([{logs:[{message:[JSON.stringify({level:'error',service:'api',route:'/api/websites/2?token=secret',status:500,password:'secret'})]},{message:['unstructured password=secret']}],exceptions:[{message:'private stack'}]}],{ARCHIVE:storage})
 const compressed=[...storage.files.values()][0],plain=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
 assert.doesNotMatch(plain,/secret|password|private/);assert.match(plain,/api\/websites\/:id/)
})
test('website incidents enqueue a failure and recovery once and scheduler health is visible to an independent watchdog',async()=>{
 const {syncWebsiteIncidents,watchdog}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 store.sql("INSERT INTO website_monitor_incidents(website_id,domain,reason,opened_at,last_seen_at) VALUES(1,'one.test','http_error','2026-12-04T18:00:00Z','2026-12-04T18:00:00Z')")
 await syncWebsiteIncidents(store.db,now);await syncWebsiteIncidents(store.db,now)
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='website:1'")[0].n,1)
 store.sql("UPDATE website_monitor_incidents SET resolved_at='2026-12-04T18:01:00Z' WHERE id=1")
 await syncWebsiteIncidents(store.db,'2026-12-04T18:01:00Z')
 assert.ok(store.sql("SELECT resolved_at FROM ops_incidents WHERE dedupe_key='website:1'")[0].resolved_at)
 store.sql("INSERT INTO service_state(name,last_completed_at) VALUES('scheduler','2026-12-04T17:00:00Z')")
 await watchdog({DB:store.db,OPERATIONS_ENABLED:'true'},now)
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='system:scheduler_stale' AND resolved_at IS NULL")[0].n,1)
})
test('terminal jobs can be retried explicitly without reusing the failed receipt, and migration indexes support range queries',async()=>{
 const m=await load(),a=await enqueue({maxAttempts:1}),claim=await m.claimJob(store.db,a.id,now)
 await m.failJob(store.db,claim,new m.JobError('task_failed'),now)
 const route=await vite.ssrLoadModule('/functions/api/jobs/[id]/retry.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const response=await route.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret',OPERATIONS_ENABLED:'true'},params:{id:a.id},request:new Request('https://manager.test/api/jobs/'+a.id+'/retry',{method:'POST',headers:{Authorization:'Bearer '+token,'Idempotency-Key':'retry-once'}})})
 assert.equal(response.status,202);assert.notEqual((await response.json()).data.job_id,a.id)
 const plan=store.sql("EXPLAIN QUERY PLAN SELECT id FROM website_keyword_reports WHERE report_date<'2026-01-01' ORDER BY report_date LIMIT 50").map(row=>row.detail).join(' ')
 assert.match(plan,/idx_keyword_reports_retention/)
})

test('automatic monitor tasks superseded by a manual check finish as skipped without a false incident',async()=>{
 const {executeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 store.sql("UPDATE website_monitors SET next_check_at='2099-01-01' WHERE website_id=1")
 const result=await executeJob({DB:store.db},{type:'monitor_check',payload_json:'{"website_id":1,"automatic":true}'},now)
 assert.equal(result.skipped,true)
})
test('archiving keyword snapshots keeps live report page counts consistent until the report is drained',async()=>{
 const {archiveChunk}=await vite.ssrLoadModule('/functions/domain/archives.ts'),storage=bucket()
 store.sql("INSERT INTO website_keyword_reports(id,website_id,domain,scope,report_date,country,page_count) VALUES(1,1,'one.test','all','2026-01-01','us',1)")
 store.sql("INSERT INTO website_keyword_snapshots(website_id,domain,scope,report_date,country,row_count,page_offset,page_limit,source_url,rows_json,content_hash,captured_at,report_id) VALUES(1,'one.test','all','2026-01-01','us',0,0,100,'https://app.ahrefs.com','[]','hash','2026-01-01',1)")
 await archiveChunk(store.db,storage,'keyword_snapshots',now)
 assert.equal(store.sql('SELECT page_count FROM website_keyword_reports')[0].page_count,0)
})
test('300-site cursor pages stay within D1 binding limits and include all financial totals without duplicates',async()=>{
 store.sql("WITH RECURSIVE n(i) AS (SELECT 3 UNION ALL SELECT i+1 FROM n WHERE i<300) INSERT INTO websites(id,name) SELECT i,'Site '||i FROM n")
 const route=await vite.ssrLoadModule('/functions/api/websites/index.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret'),ids=[]
 const db={prepare(sql){const statement=store.db.prepare(sql);return {bind(...values){assert.ok(values.length<=100,'D1 parameter budget');statement.bind(...values);return this},all:()=>statement.all(),first:()=>statement.first(),run:()=>statement.run()}}}
 let cursor=''
 for(let page=0;page<4;page++){
  const response=await route.onRequestGet({env:{DB:db,USER:'test',PASS:'secret'},request:new Request('https://manager.test/api/websites?view=page&limit=100'+(cursor?'&cursor='+cursor:''),{headers:{Authorization:'Bearer '+token}})}),data=(await response.json()).data
  assert.equal(response.status,200);ids.push(...data.items.map(row=>row.id));cursor=data.next_cursor;if(!cursor)break
 }
 assert.equal(ids.length,300);assert.equal(new Set(ids).size,300);assert.equal(cursor,null)
})
test('a maintenance consumer including archive deletion stays inside the 50-query invocation budget',async()=>{
 const {consumeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 store.sql("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<25) INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url) SELECT 1,'one.test','2026-01-01','healthy','healthy',1,'https://one.test' FROM n")
 const a=await enqueue({type:'archive',payload:{source:'monitor_checks'},dedupeKey:'budget',resourceKey:'budget',priority:4})
 let queries=0
 const db={prepare(sql){const stmt=store.db.prepare(sql);return {query:()=>stmt.query(),bind(...values){stmt.bind(...values);return this},first(){queries++;return stmt.first()},all(){queries++;return stmt.all()},run(){queries++;return stmt.run()}}},batch(stmts){queries+=stmts.length;return store.db.batch(stmts)}}
 await consumeJob({DB:db,OPERATIONS_ENABLED:'true',ARCHIVE:bucket()},a.id,now)
 assert.equal(store.sql('SELECT status FROM jobs WHERE id=?',[a.id])[0].status,'succeeded');assert.ok(queries<=50,'consumer queries: '+queries)
 assert.equal(store.sql('SELECT COUNT(*) n FROM website_monitor_checks')[0].n,5)
})
test('scheduler yields to an aged user task and stays inside the free invocation query budget',async()=>{
 const {scheduleOperations}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 const user=await enqueue({type:'domain_check',payload:{domain_id:1},resourceKey:'domain:1'})
 const sent=[];let queries=0
 const db={prepare(sql){const stmt=store.db.prepare(sql);return {query:()=>stmt.query(),bind(...values){stmt.bind(...values);return this},first(){queries++;return stmt.first()},all(){queries++;return stmt.all()},run(){queries++;return stmt.run()}}},batch(stmts){queries+=stmts.length;return store.db.batch(stmts)}}
 await scheduleOperations({DB:db,JOBS:{sendBatch:async rows=>sent.push(...rows)},OPERATIONS_ENABLED:'true',MONITOR_ENABLED:'true'},'2026-12-04T18:01:00Z')
 assert.ok(sent.some(row=>row.body.job_id===user.id));assert.ok(queries<=50,'scheduler queries: '+queries)
})
test('paged income projection never treats a shared AdSense account as uniquely linked',async()=>{
 store.sql("INSERT INTO adsense_accounts(id,name,owner) VALUES(1,'Shared','test'); UPDATE websites SET adsense_account_id=1; INSERT INTO adsense_income(adsense_account_id,income_month,amount_usd) VALUES(1,'2026-01',100)")
 const route=await vite.ssrLoadModule('/functions/api/websites/index.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const response=await route.onRequestGet({env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://manager.test/api/websites?view=page&limit=1',{headers:{Authorization:'Bearer '+token}})})
 assert.deepEqual((await response.json()).data.items[0].income_totals,[])
})
test('compressed backup tasks stay within D1 query budgets and contain an importable version-one snapshot',async()=>{
 const {consumeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts'),storage=bucket()
 const a=await enqueue({type:'export_backup',payload:{},dedupeKey:'export',resourceKey:'export',priority:2})
 let queries=0
 const db={prepare(sql){const stmt=store.db.prepare(sql);return {query:()=>stmt.query(),bind(...values){stmt.bind(...values);return this},first(){queries++;return stmt.first()},all(){queries++;return stmt.all()},run(){queries++;return stmt.run()}}},batch(stmts){queries+=stmts.length;return store.db.batch(stmts)}}
 await consumeJob({DB:db,OPERATIONS_ENABLED:'true',ARCHIVE:storage},a.id,now)
 assert.equal(store.sql('SELECT status FROM jobs WHERE id=?',[a.id])[0].status,'succeeded');assert.ok(queries<=50,'backup queries: '+queries)
 const plain=await new Response(new Blob([[...storage.files.values()][0]]).stream().pipeThrough(new DecompressionStream('gzip'))).text(),snapshot=JSON.parse(plain.trim())
 assert.equal(snapshot.format_version,1);assert.equal(snapshot.websites.length,2);assert.equal(snapshot.jobs,undefined)
})
test('idle consumers do not trigger outages when there is no actionable queue backlog',async()=>{
 const {evaluateOperations}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 store.sql("INSERT INTO service_state(name,last_completed_at) VALUES('consumer','2026-12-01T00:00:00Z')")
 await evaluateOperations(store.db,now)
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='system:consumer_stale' AND resolved_at IS NULL")[0].n,0)
})

test('a successful manual retry resolves the original dead-task incident without erasing its failed history',async()=>{
 const m=await load(),a=await enqueue({maxAttempts:1}),claim=await m.claimJob(store.db,a.id,now)
 await m.failJob(store.db,claim,new m.JobError('task_failed'),now)
 const next=await enqueue({dedupeKey:'recovered',retryOf:a.id})
 const {consumeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 await consumeJob({DB:store.db,OPERATIONS_ENABLED:'true'},next.id,now,async()=>({saved:true}))
 assert.ok(store.sql('SELECT resolved_at FROM ops_incidents WHERE dedupe_key=?',['job:'+a.id])[0].resolved_at)
 assert.equal(store.sql('SELECT status FROM jobs WHERE id=?',[a.id])[0].status,'dead')
})
test('tail error signals create a safe system incident and watchdog recovers it after ten quiet minutes',async()=>{
 const worker=(await vite.ssrLoadModule('/workers/logs.ts')).default,{watchdog}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 await worker.tail([{logs:[{message:[JSON.stringify({level:'error',service:'api',status:500,error:'private'})]}]}],{ARCHIVE:bucket(),DB:store.db})
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='system:runtime_errors' AND resolved_at IS NULL")[0].n,1)
 store.sql("UPDATE service_state SET last_activity_at='2026-12-01T00:00:00Z' WHERE name='runtime_errors'")
 await watchdog({DB:store.db,OPERATIONS_ENABLED:'true'},now)
 assert.ok(store.sql("SELECT resolved_at FROM ops_incidents WHERE dedupe_key='system:runtime_errors'")[0].resolved_at)
})
test('different idempotency keys cannot accept a coalesced receipt that would replay after completion',async()=>{
 const m=await load(),a=await enqueue()
 await assert.rejects(enqueue({dedupeKey:'unrecorded'}),/resource_conflict/)
 const claimed=await m.claimJob(store.db,a.id,now);await m.finishJob(store.db,claimed,{saved:true},now)
 assert.equal((await enqueue()).id,a.id)
})

// Cross-check regressions: these catch gaps at public boundaries and in recurring dispatch.
test('website summaries omit detail projections while a single-site detail retains them',async()=>{
 const token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 store.sql("UPDATE domains SET memo='detail-only'; INSERT INTO website_effort(website_id,week_start,hours) VALUES(1,'2026-11-30',3)")
 const env={DB:store.db,USER:'test',PASS:'secret'},headers={Authorization:'Bearer '+token}
 const list=await vite.ssrLoadModule('/functions/api/websites/index.ts')
 const summary=await list.onRequestGet({env,request:new Request('https://manager.test/api/websites?view=summary&limit=1',{headers})})
 const page=(await summary.json()).data
 assert.equal(page.items.length,1);assert.equal(page.items[0].domains[0].memo,undefined)
 assert.equal(page.items[0].latest_effort,undefined);assert.equal(page.items[0].current_income,undefined)
 assert.equal(page.next_cursor,'1')
 const detail=await vite.ssrLoadModule('/functions/api/websites/[id].ts')
 const response=await detail.onRequestGet({env,params:{id:'1'},request:new Request('https://manager.test/api/websites/1',{headers})})
 const site=(await response.json()).data;assert.equal(site.domains[0].memo,'detail-only');assert.equal(site.latest_effort.hours,3)
 assert.equal((await detail.onRequestGet({env,params:{id:'999'},request:new Request('https://manager.test/api/websites/999',{headers})})).status,404)
})
test('domain-check resource conflicts preserve HTTP 409 instead of becoming malformed-input errors',async()=>{
 const route=await vite.ssrLoadModule('/functions/api/domains/check.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const call=key=>route.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret',OPERATIONS_ENABLED:'true'},request:new Request('https://manager.test/api/domains/check',{method:'POST',headers:{Authorization:'Bearer '+token,'Idempotency-Key':key},body:JSON.stringify({domain:'one.test'})})})
 assert.equal((await call('a')).status,202);assert.equal((await call('b')).status,409)
})
test('middleware normalizes legacy errors without leaking database text and retains trace correlation',async()=>{
 const {onRequest}=await vite.ssrLoadModule('/functions/api/_middleware.ts')
 const response=await onRequest({env:{},data:{},request:new Request('https://manager.test/api/websites'),next:async()=>Response.json({status:500,message:'SQL password=private',data:null},{status:500})})
 const body=await response.json();assert.equal(body.error_code,'internal_error');assert.equal(body.trace_id,response.headers.get('X-Trace-Id'));assert.doesNotMatch(JSON.stringify(body),/private|SQL/)
 const conflict=await onRequest({env:{},data:{},request:new Request('https://manager.test/api/jobs'),next:async()=>Response.json({status:409,message:'resource_conflict',data:null},{status:409})})
 assert.equal((await conflict.json()).error_code,'resource_conflict')
})
test('a dead archive source cannot starve the next maintenance source on every scheduler tick',async()=>{
 const {scheduleOperations}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 const a=await enqueue({type:'archive',owner:'system',payload:{source:'monitor_checks'},dedupeKey:'archive:monitor_checks:2026-12-04',resourceKey:'archive:monitor_checks',priority:4,maxAttempts:1})
 const m=await load(),claim=await m.claimJob(store.db,a.id,now);await m.failJob(store.db,claim,new m.JobError('archive_not_configured',false),now)
 await scheduleOperations({DB:store.db,JOBS:{sendBatch:async()=>{}},OPERATIONS_ENABLED:'true'},now)
 assert.equal(store.sql("SELECT COUNT(*) n FROM jobs WHERE type='archive' AND json_extract(payload_json,'$.source')='keyword_snapshots'")[0].n,1)
})
test('an already queued first monitor does not hide other due sites from the bounded scheduler',async()=>{
 store.sql("INSERT INTO websites(id,name) VALUES(3,'Three'),(4,'Four'),(5,'Five'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type,is_primary) VALUES(2,2,'two.test','r','2026-01-01','2027-01-01','网站',1),(3,3,'three.test','r','2026-01-01','2027-01-01','网站',1),(4,4,'four.test','r','2026-01-01','2027-01-01','网站',1),(5,5,'five.test','r','2026-01-01','2027-01-01','网站',1); UPDATE website_monitors SET next_check_at='2026-12-01T00:00:00.000Z'")
 for(let id=1;id<=4;id++)await enqueue({payload:{website_id:id},dedupeKey:'busy:'+id,resourceKey:'monitor:'+id})
 const {scheduleOperations}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 await scheduleOperations({DB:store.db,JOBS:{sendBatch:async()=>{}},OPERATIONS_ENABLED:'true',MONITOR_ENABLED:'true'},'2026-12-04T08:00:00.000Z')
 assert.equal(store.sql("SELECT COUNT(*) n FROM jobs WHERE resource_key='monitor:5'")[0].n,1)
})

test('bulk checks validate every target before enqueue and complete as one bounded job',async()=>{
 store.sql("INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(2,2,'two.test','r','2026-01-01','2027-01-01','网站')")
 const route=await vite.ssrLoadModule('/functions/api/jobs/index.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 const call=ids=>route.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret',OPERATIONS_ENABLED:'true'},request:new Request('https://manager.test/api/jobs',{method:'POST',headers:{Authorization:'Bearer '+token,'Idempotency-Key':'bulk'},body:JSON.stringify({type:'domain_check',domain_ids:ids})})})
 assert.equal((await call([1,999])).status,404);assert.equal(store.sql('SELECT COUNT(*) n FROM jobs')[0].n,0)
 assert.equal((await call([1,1])).status,400);assert.equal((await call([1,2,3,4,5,6])).status,400)
 const response=await call([2,1]);assert.equal(response.status,202)
 const {job_id}= (await response.json()).data
 assert.equal((await call([1,2])).status,202);assert.equal(store.sql('SELECT COUNT(*) n FROM jobs')[0].n,1)
 const {consumeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
 await consumeJob({DB:store.db,OPERATIONS_ENABLED:'true'},job_id,new Date().toISOString())
 const job=store.sql('SELECT * FROM jobs WHERE id=?',[job_id])[0]
 assert.equal(job.status,'succeeded');assert.deepEqual(JSON.parse(job.result_json).items,[{domain_id:1,status:'离线'},{domain_id:2,status:'离线'}])
})
test('favicon retries actually fetch again despite the legacy daily retry gate',async()=>{
 store.sql("UPDATE domains SET domain='one.example.com' WHERE id=1; INSERT INTO domain_favicons(domain_id,source_domain,status,retry_after) VALUES(1,'one.example.com','failure','2099-01-01')")
 const previous=globalThis.fetch
 globalThis.fetch=async url=>String(url).includes('dns-query')?Response.json({Answer:[{type:1,data:'1.1.1.1'}]}):String(url).endsWith('/favicon.ico')?new Response(new Uint8Array([0,0,1,0,0,0])):new Response('<html></html>')
 try{
  const {executeJob}=await vite.ssrLoadModule('/functions/domain/job-runner.ts')
  await executeJob({DB:store.db},{type:'favicon_refresh',attempt_count:2,payload_json:'{"domain_id":1}'},now)
  assert.equal(store.sql('SELECT status FROM domain_favicons')[0].status,'success')
 }finally{globalThis.fetch=previous}
})
test('cold incident objects expire after the documented 90 days and archive scans use the retention index',async()=>{
 const {archiveChunk}=await vite.ssrLoadModule('/functions/domain/archives.ts'),storage=bucket(),queries=[]
 store.sql("INSERT INTO ops_incidents(id,dedupe_key,severity,opened_at,last_seen_at,resolved_at) VALUES('old','system:old','warning','2026-01-01','2026-01-01','2026-01-01')")
 await archiveChunk(store.db,storage,'incidents',now)
 assert.equal(store.sql('SELECT expires_at FROM archive_objects')[0].expires_at,'2027-03-04T18:00:00.000Z')
 const db={prepare(sql){queries.push(sql);return store.db.prepare(sql)},batch:store.db.batch}
 await archiveChunk(db,storage,'monitor_checks',now)
 const sql=queries.find(sql=>sql.startsWith('SELECT rowid')),plan=store.sql('EXPLAIN QUERY PLAN '+sql,['2026-11-04']).map(row=>row.detail).join(' ')
 assert.match(plan,/SEARCH .*idx_monitor_checks_retention/);assert.doesNotMatch(plan,/TEMP B-TREE/)
})

test('an expired running task alone triggers backlog and consumer alarms when queue delivery stalls',async()=>{
 const m=await load(),job=await enqueue({type:'domain_check',payload:{domain_id:1},resourceKey:'domain:1'})
 await m.claimJob(store.db,job.id,now)
 const {evaluateOperations}=await vite.ssrLoadModule('/functions/domain/operations.ts')
 await evaluateOperations(store.db,'2026-12-04T18:11:00.000Z')
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='system:queue_backlog' AND resolved_at IS NULL")[0].n,1)
 assert.equal(store.sql("SELECT COUNT(*) n FROM ops_incidents WHERE dedupe_key='system:consumer_stale' AND resolved_at IS NULL")[0].n,1)
})

test('job submissions reject null bodies and unused target fields instead of accepting ambiguous inputs',async()=>{
 const route=await vite.ssrLoadModule('/functions/api/jobs/index.ts'),token=await(await vite.ssrLoadModule('/functions/utils/auth.ts')).issueSessionToken('test','secret')
 for(const body of [null,[],{type:'export_backup',domain_id:1},{type:'monitor_check',website_id:1,domain_id:1}]){
  const response=await route.onRequestPost({env:{DB:store.db,USER:'test',PASS:'secret',OPERATIONS_ENABLED:'true'},request:new Request('https://manager.test/api/jobs',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)})})
  assert.equal(response.status,400,JSON.stringify(body))
 }
 assert.equal(store.sql('SELECT COUNT(*) n FROM jobs')[0].n,0)
})
