import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const store = database()
const now = '2026-12-02T00:00:00.000Z'
beforeEach(() => store.init())
after(async () => { store.close(); await server.close() })

test('idle cron writes a heartbeat only once per five minutes', async () => {
  const { runMonitorTick } = await server.ssrLoadModule('/functions/domain/monitor.ts')
  await runMonitorTick(store.db, { now })
  const initial = store.sql('SELECT * FROM monitor_runner')
  let writes = 0
  store.sql(`CREATE TABLE audit(n); CREATE TRIGGER count_idle AFTER UPDATE ON monitor_runner BEGIN INSERT INTO audit VALUES(1); END;`)
  for (let minute = 1; minute < 5; minute++) await runMonitorTick(store.db, { now: `2026-12-02T00:0${minute}:00.000Z` })
  writes = store.sql('SELECT * FROM audit').length
  assert.equal(writes, 0)
  assert.deepEqual(store.sql('SELECT * FROM monitor_runner'), initial)
  await runMonitorTick(store.db, { now: '2026-12-02T00:05:00.000Z' })
  assert.equal(store.sql('SELECT last_completed_at FROM monitor_runner')[0].last_completed_at, '2026-12-02T00:05:00.000Z')
})

test('retention removes at most 500 checks per tick, continues, then waits a day', async () => {
  const { runMonitorTick } = await server.ssrLoadModule('/functions/domain/monitor.ts')
  store.sql("INSERT INTO websites(id,name) VALUES(1,'One'); UPDATE website_monitors SET enabled=0;")
  store.sql(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1002)
    INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url) SELECT 1,'one.test','2026-10-01','healthy','',0,'https://one.test/' FROM n`)
  await runMonitorTick(store.db, { now })
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_monitor_checks')[0].n, 502)
  await runMonitorTick(store.db, { now: '2026-12-02T00:01:00.000Z' })
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_monitor_checks')[0].n, 2)
  await runMonitorTick(store.db, { now: '2026-12-02T00:02:00.000Z' })
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_monitor_checks')[0].n, 0)
  store.sql("INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url) VALUES(1,'one.test','2026-10-01','healthy','',0,'https://one.test/')")
  await runMonitorTick(store.db, { now: '2026-12-02T00:03:00.000Z' })
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_monitor_checks')[0].n, 1)
})

test('empty favicon queue is scanned at most hourly', async () => {
  const { runFaviconTick } = await server.ssrLoadModule('/functions/domain/favicons.ts')
  let scans = 0
  const db = { ...store.db, prepare(sql) { if (sql.includes('SELECT d.id FROM domains')) scans++; return store.db.prepare(sql) } }
  await runFaviconTick(db, { now })
  await runFaviconTick(db, { now: '2026-12-02T00:59:00.000Z' })
  assert.equal(scans, 1)
  await runFaviconTick(db, { now: '2026-12-02T01:00:00.000Z' })
  assert.equal(scans, 2)
})

test('summary shares queue predicates and review changes without per-batch reads', async () => {
  const { readWorkQueue } = await server.ssrLoadModule('/functions/domain/work-queue.ts')
  store.sql(`INSERT INTO websites(id,name,next_action_due_date) VALUES(1,'One','2026-01-01');
    UPDATE website_monitors SET status='failure';
    INSERT INTO website_tasks(website_id,task_type,title,status) VALUES(1,'其他','Follow up','待跟进');
    INSERT INTO website_batches(id,name,status) VALUES(1,'Review','待复盘'),(2,'Reviewed','已复盘');`)
  let queries = 0
  const db = { ...store.db, prepare(sql) { queries++; return store.db.prepare(sql) } }
  const full = await readWorkQueue(db, '2026-12-02')
  const cost = queries
  assert.deepEqual(full.counts, { monitor: 1, next_action: 1, task: 1, batch: 1, total: 4 })
  assert.deepEqual((await readWorkQueue(db, '2026-12-02', true)).counts, full.counts)
  store.sql("WITH RECURSIVE n(x) AS (VALUES(3) UNION ALL SELECT x+1 FROM n WHERE x<50) INSERT INTO website_batches(id,name,status) SELECT x,'Batch','待复盘' FROM n")
  queries = 0
  assert.equal((await readWorkQueue(db, '2026-12-02')).counts.batch, 49)
  assert.equal(queries, cost)
})


test('replayed website and prompt saves do not perform no-op updates', async () => {
  const { updateWebsite } = await server.ssrLoadModule('/functions/domain/website-edits.ts')
  const prompts = await server.ssrLoadModule('/functions/domain/prompts.ts')
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Same'); CREATE TABLE updates(n); CREATE TRIGGER noop_website AFTER UPDATE ON websites BEGIN INSERT INTO updates VALUES(1); END;")
  assert.equal((await updateWebsite(store.db,1,{name:'Same'})).name,'Same')
  await updateWebsite(store.db,1,{name:'Changed'});assert.equal(store.sql('SELECT * FROM updates').length,1)
  await updateWebsite(store.db,1,{name:'Changed'});assert.equal(store.sql('SELECT * FROM updates').length,1)
  const fields={title:'Same prompt',content:'Original content',category_name:''}
  const first=await prompts.savePrompt(store.db,fields)
  store.sql('CREATE TRIGGER noop_prompt AFTER UPDATE ON prompts BEGIN INSERT INTO updates VALUES(1); END;')
  await prompts.savePrompt(store.db,fields,first.id);await prompts.favoritePrompt(store.db,first.id,{is_favorite:false})
  assert.equal(store.sql('SELECT * FROM updates').length,1)
})

// Catch treating retired content-review states as current HTTP incidents.
test('monitor queue includes only active HTTP failures, in both summary and list', async () => {
  const { readWorkQueue } = await server.ssrLoadModule('/functions/domain/work-queue.ts')
  store.sql(`INSERT INTO websites(id,name,lifecycle) VALUES
    (1,'Failure','active'),(2,'Healthy','active'),(3,'Pending','active'),
    (4,'Unchecked','active'),(5,'Stopped failure','stopped'),(6,'Old review','active'),(7,'Old incomplete','active');
    UPDATE website_monitors SET status=CASE website_id WHEN 1 THEN 'failure' WHEN 2 THEN 'healthy' WHEN 3 THEN 'pending' WHEN 5 THEN 'failure' ELSE 'unchecked' END;
    PRAGMA ignore_check_constraints=ON;
    UPDATE website_monitors SET status='review' WHERE website_id=6;
    UPDATE website_monitors SET status='incomplete' WHERE website_id=7;`)
  const full = await readWorkQueue(store.db, '2026-12-03')
  assert.deepEqual(full.items.map(item => item.website_id), [1])
  assert.equal(full.counts.monitor, 1)
  assert.deepEqual((await readWorkQueue(store.db, '2026-12-03', true)).counts, full.counts)
  assert.deepEqual(store.sql('SELECT status FROM website_monitors WHERE website_id IN (6,7) ORDER BY website_id'), [{ status: 'review' }, { status: 'incomplete' }])
})
