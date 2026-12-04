import assert from 'node:assert/strict'
import {test} from 'node:test'
import {build} from 'esbuild'
import {Miniflare} from 'miniflare'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const statements=source=>JSON.parse(execFileSync('python3',['-c',`import sqlite3,json,sys
parts=[];pending=''
for line in sys.stdin:
 pending+=line
 if sqlite3.complete_statement(pending):parts.append(pending);pending=''
print(json.dumps(parts))`],{input:source,encoding:'utf8'}))
test('native D1 migrates idempotently and real Queue plus R2 execute and archive one durable task',async()=>{
 const code=(await build({stdin:{resolveDir:process.cwd(),contents:`import worker from './workers/monitor.ts';import {enqueueJob} from './functions/domain/jobs.ts';import {dispatchJobs,consumeJob} from './functions/domain/job-runner.ts';export default {...worker,async queue(batch,env){for(const message of batch.messages){await consumeJob(env,message.body.job_id,'2026-12-04T18:00:00.000Z');message.ack()}},async fetch(request,env){const now='2026-12-04T18:00:00.000Z';const job=await enqueueJob(env.DB,{type:'archive',owner:'test',payload:{source:'monitor_checks'},dedupeKey:'native',resourceKey:'native',priority:4},now);await dispatchJobs(env,now);return Response.json({id:job.id})}}`},bundle:true,format:'esm',platform:'browser',write:false})).outputFiles[0].text
 const runtime=new Miniflare({modules:true,script:code,compatibilityDate:'2024-01-01',bindings:{OPERATIONS_ENABLED:'true',MONITOR_ENABLED:'false'},d1Databases:{DB:'operations'},r2Buckets:{ARCHIVE:'archives'},queueProducers:{JOBS:'jobs'},queueConsumers:{jobs:{maxBatchSize:1,maxBatchTimeout:0}}})
 try{
  const db=await runtime.getD1Database('DB'),bucket=await runtime.getR2Bucket('ARCHIVE')
  await db.batch(statements(fs.readFileSync('schema.sql','utf8')).map(sql=>db.prepare(sql)))
  const migration=statements(fs.readFileSync('scripts/migrations/schema-migration-v1.47.0.sql','utf8'))
  for(let i=0;i<2;i++)await db.batch(migration.map(sql=>db.prepare(sql)))
  await db.prepare("INSERT INTO websites(id,name) VALUES(1,'Native')").run()
  await db.prepare("INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url) VALUES(1,'native.test','2026-01-01','healthy','healthy',1,'https://native.test')").run()
  const response=await runtime.dispatchFetch('https://local.test/');const {id}=await response.json();assert.ok(id)
  let row
  for(let i=0;i<60;i++){row=await db.prepare('SELECT status,attempt_count FROM jobs WHERE id=?').bind(id).first();if(row.status==='succeeded')break;await new Promise(resolve=>setTimeout(resolve,50))}
  assert.equal(row.status,'succeeded');assert.equal(row.attempt_count,1)
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM website_monitor_checks').first()).n,0)
  const object=(await bucket.list()).objects[0];assert.ok(object.key.endsWith('.ndjson.gz'))
  const plain=await new Response(new Blob([await (await bucket.get(object.key)).arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'))).text();assert.equal(JSON.parse(plain.trim()).website_id,1)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[])
  assert.equal((await bucket.list()).truncated,false)
 }finally{await runtime.dispose()}
})
