import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
const sites = await server.ssrLoadModule('/functions/api/websites/index.ts')
const siteEdit = await server.ssrLoadModule('/functions/api/websites/[id].ts')
const siteBatch = await server.ssrLoadModule('/functions/api/websites/batch/index.ts')
const tasks = await server.ssrLoadModule('/functions/api/websites/[id]/tasks/index.ts')
const taskEdit = await server.ssrLoadModule('/functions/api/websites/[id]/tasks/[task_id].ts')
const domains = await server.ssrLoadModule('/functions/api/domains/index.ts')
const domainEdit = await server.ssrLoadModule('/functions/api/domains/[id].ts')
const domainBatch = await server.ssrLoadModule('/functions/api/domains/batch/index.ts')
const income = await server.ssrLoadModule('/functions/api/websites/[id]/income/index.ts')
const adsenseIncome = await server.ssrLoadModule('/functions/api/adsense/income/index.ts')
const effort = await server.ssrLoadModule('/functions/api/websites/[id]/effort/index.ts')
const notes = await server.ssrLoadModule('/functions/api/websites/[id]/ai-notes/index.ts')
const note = await server.ssrLoadModule('/functions/api/websites/[id]/ai-notes/[note_id]/index.ts')
const operations = await server.ssrLoadModule('/functions/api/websites/[id]/operations/index.ts')
const sync = await server.ssrLoadModule('/functions/api/ai/sync/index.ts')
const importData = await server.ssrLoadModule('/functions/api/backups/index.ts')
const snapshotApi = await server.ssrLoadModule('/functions/api/backups/index.ts')
const context = (url, body, method = 'GET', apiToken = false, id = '1') => ({
  env: { DB: store.db, USER: 'test', PASS: 'secret', API_TOKEN: 'sync-token' },
  params: { id, task_id: '1', note_id: '1', operation_id: '1' },
  request: new Request(`https://example.test${url}`, { method, headers: { Authorization: `Bearer ${apiToken ? 'sync-token' : session}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
})
const store = database()
let session
const payload = response => response.json()
const call = async (handler, ctx, status = 200) => {
  const response = await handler(ctx)
  const body = await payload(response)
  assert.equal(response.status, status, JSON.stringify(body))
  return body.data
}
const shanghaiDateAfter = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(Date.now() + days * 86_400_000))
beforeEach(async () => {
  store.init()
  const auth = await server.ssrLoadModule('/functions/utils/auth.ts')
  session = await auth.issueSessionToken('test', 'secret')
})
after(async () => { store.close(); await server.close() })

test('website creation requires and stores its first domain', async () => {
  const created = await call(sites.onRequestPost, context('/api/websites', { name: 'New site', domain: { domain: 'new.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  assert.equal(created.website.id, 1)
  assert.equal(created.website.stage, '待评估')
  assert.equal(created.domains.length, 1)
  await call(sites.onRequestPost, context('/api/websites', { name: 'No domain' }, 'POST'), 400)
})

test('website portfolio exposes the primary repository and all actual resource links', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Resource site', domain: { domain: 'resource.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  store.sql(`
    INSERT INTO provider_accounts (provider, name) VALUES ('github', 'main');
    INSERT INTO provider_resources (account_id, provider, name, status) VALUES (1, 'github', 'legacy-repo', '正常');
    INSERT INTO provider_resources (account_id, provider, name, status) VALUES (1, 'github', 'primary-repo', '正常');
    INSERT INTO website_resources (website_id, resource_id, role, is_primary) VALUES (1, 1, '其他', 0);
    INSERT INTO website_resources (website_id, resource_id, role, is_primary) VALUES (1, 2, '代码仓库', 1);
  `)
  const [site] = await call(sites.onRequestGet, context('/api/websites'))
  assert.deepEqual(site.resource_ids, [1, 2])
  assert.equal(site.repository.id, 2)
  assert.equal(site.repository.account_id,1)
  assert.equal(site.repository.name, 'primary-repo')
  assert.equal(site.resource_ids.length, 2)
})

test('website newness uses the primary domain registration date and supports manual override', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Recent site', domain: { domain: 'recent.test', registrar: 'r', registrar_date: '2026-10-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(sites.onRequestPost, context('/api/websites', { name: 'Old site', domain: { domain: 'old.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const initial = await call(sites.onRequestGet, context('/api/websites'))
  assert.deepEqual(initial.map(site => site.is_new_site), [true, false])
  await call(siteEdit.onRequestPatch, context('/api/websites/2', { new_site_override: 1 }, 'PATCH', false, '2'))
  assert.equal((await call(sites.onRequestGet, context('/api/websites')))[1].is_new_site, true)
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { new_site_override: 0 }, 'PATCH'))
  assert.equal((await call(sites.onRequestGet, context('/api/websites')))[0].is_new_site, false)
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { new_site_override: null }, 'PATCH'))
  assert.equal((await call(sites.onRequestGet, context('/api/websites')))[0].is_new_site, true)
})

test('website batch updates validate every selected website before applying changes', async () => {
  for (const [name, domain] of [['Batch one', 'batch-one.test'], ['Batch two', 'batch-two.test']]) await call(sites.onRequestPost, context('/api/websites', { name, domain: { domain, registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(siteBatch.onRequestPatch, context('/api/websites/batch', { website_ids: [1, 2], fields: { stage: '增长' } }, 'PATCH'))
  assert.deepEqual(store.sql('SELECT id, stage FROM websites ORDER BY id;'), [{ id: 1, stage: '增长' }, { id: 2, stage: '增长' }])
  await call(siteBatch.onRequestPatch, context('/api/websites/batch', { website_ids: [1, 999], fields: { lifecycle: 'stopped' } }, 'PATCH'), 404)
  assert.deepEqual(store.sql('SELECT id, lifecycle FROM websites ORDER BY id;'), [{ id: 1, lifecycle: 'active' }, { id: 2, lifecycle: 'active' }])
  await call(siteBatch.onRequestPatch, context('/api/websites/batch', { website_ids: [1], fields: { stage: '无效阶段' } }, 'PATCH'), 400)
})

test('a website cannot lose its final domain through domain deletion', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Keep', domain: { domain: 'keep.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(domainEdit.onRequestDelete, context('/api/domains/1', undefined, 'DELETE'), 409)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM domains;')[0].count, 1)
})

test('website profile accepts known service status while protecting click date requirements', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Profile', daily_clicks: 12, clicks_updated_date: '2026-11-01', domain: { domain: 'profile.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { daily_clicks: 24 }, 'PATCH'), 400)
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { adsense_connected: '已开通' }, 'PATCH'))
  await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, fields: { adsense_connected: '未开通', gsc_connected: '已开通' } }, 'POST', true))
  assert.deepEqual(store.sql('SELECT adsense_connected, gsc_connected FROM websites;'), [{ adsense_connected: '未开通', gsc_connected: '已开通' }])
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { industry: '工程站' }, 'PATCH'), 400)
  assert.deepEqual(store.sql('SELECT name, daily_clicks FROM websites;'), [{ name: 'Profile', daily_clicks: 12 }])
})




test('the offline status queue only writes validated domain status fields', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Status', domain: { domain: 'status.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(domainBatch.onRequestPost, context('/api/domains/batch', { operations: [{ type: 'domain_patch', id: 1, fields: { status: '在线', last_status_check_at: '2026-11-01' } }] }, 'POST'))
  assert.deepEqual(store.sql('SELECT status, last_status_check_at FROM domains WHERE id=1;'), [{ status: '在线', last_status_check_at: '2026-11-01' }])
  await call(domainBatch.onRequestPost, context('/api/domains/batch', { operations: [{ type: 'domain_patch', id: 1, fields: { registrar: 'changed' } }] }, 'POST'), 400)
})


test('new domain assets create their website while historic unassigned domains remain readable', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Domains', domain: { domain: 'assigned.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(domains.onRequestPost, context('/api/domains', { domain: 'unassigned.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' }, 'POST'), 201)
  store.sql("INSERT INTO domains(domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES('historic.test','r','2026-01-01','2027-01-01','网站',0,'备用域名')")
  const rows = await call(domains.onRequestGet, context('/api/domains'))
  assert.deepEqual(rows.map(row => row.domain).sort(), ['assigned.test', 'historic.test', 'unassigned.test'])
  assert.ok(rows.find(row => row.domain === 'unassigned.test').website_id)
  assert.equal(rows.find(row => row.domain === 'historic.test').website_id, null)
})

test('legacy domain arrays are rejected before changing asset data', async () => {
  const asset = { domain: 'legacy.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' }
  store.sql("INSERT INTO domains(domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES('legacy.test','r','2026-01-01','2027-01-01','网站',0,'备用域名')")
  await call(importData.onRequestPost, context('/api/backups', [asset], 'POST'), 400)
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM websites')[0].n, 0)
  assert.equal(store.sql('SELECT website_id FROM domains')[0].website_id,null)
})

test('an unassigned domain can be attached, but a website keeps at least one domain', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Attach', domain: { domain: 'attach.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const original = store.sql("SELECT id FROM domains WHERE domain='attach.test';")[0].id
  const detached = store.sql("INSERT INTO domains(domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES('free.test','r','2026-01-01','2027-01-01','网站',0,'备用域名') RETURNING id")[0]
  await call(domainEdit.onRequestPatch, context(`/api/domains/${detached.id}`, { website_id: 1 }, 'PATCH', false, String(detached.id)))
  assert.equal(store.sql('SELECT website_id FROM domains WHERE domain=?', ['free.test'])[0].website_id, 1)
  assert.deepEqual(store.sql("SELECT id,domain,website_id FROM domains ORDER BY id;"), [{ id: original, domain: 'attach.test', website_id: 1 }, { id: detached.id, domain: 'free.test', website_id: 1 }])
  await call(domainEdit.onRequestPatch, context(`/api/domains/${original}`, { website_id: null }, 'PATCH', false, String(original)))
  await call(domainEdit.onRequestPatch, context(`/api/domains/${detached.id}`, { website_id: null }, 'PATCH', false, String(detached.id)), 409)
})

test('website prompt notes keep version history and operations under stable website IDs', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Notes', domain: { domain: 'notes.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const created = await call(notes.onRequestPost, context('/api/websites/1/ai-notes', { kind: 'AI提示词', content: '第一版' }, 'POST'), 201)
  await call(note.onRequestPut, context(`/api/websites/1/ai-notes/${created.id}`, { kind: 'AI提示词', content: '第二版' }, 'PUT'))
  const versions = await call(note.onRequestGet, context(`/api/websites/1/ai-notes/${created.id}`))
  assert.deepEqual(versions.map(item => item.content), ['第二版', '第一版'])
  await call(operations.onRequestPost, context('/api/websites/1/operations', { operation_date: '2026-11-01', operation_kind: 'SEO' }, 'POST'), 201)
  assert.equal(store.sql('SELECT website_id FROM website_operations;')[0].website_id, 1)
})

test('completing an SEO task creates one 28-day follow-up and records an optional baseline', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'SEO site', domain: { domain: 'seo.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const task = await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: 'SEO', title: 'Improve page', review_window_days: 28, baseline: { period_start: '2026-01-01', period_end: '2026-01-28', clicks: 30 } }, 'POST'), 201)
  await call(taskEdit.onRequestPut, context(`/api/websites/1/tasks/${task.id}`, { review_window_days: 0 }, 'PUT'), 400)
  const completed = await call(taskEdit.onRequestPut, context(`/api/websites/1/tasks/${task.id}`, { status: '已完成', completed_at: '2026-02-01' }, 'PUT'))
  assert.equal(completed.status, '已完成')
  assert.equal(store.sql("SELECT COUNT(*) AS count FROM website_tasks WHERE task_type='SEO复查' AND review_of_task_id=?", [task.id])[0].count, 1)
  assert.deepEqual(store.sql('SELECT period_kind, clicks FROM website_click_snapshots WHERE task_id=(SELECT id FROM website_tasks WHERE review_of_task_id=?);', [task.id]), [{ period_kind: 'before', clicks: 30 }])
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_click_snapshots WHERE period_kind=\'before\';')[0].count, 1)
  await call(taskEdit.onRequestPut, context(`/api/websites/1/tasks/${task.id}`, { status: '已完成', completed_at: '2026-02-01' }, 'PUT'))
  assert.equal(store.sql("SELECT COUNT(*) AS count FROM website_tasks WHERE task_type='SEO复查' AND review_of_task_id=?", [task.id])[0].count, 1)
})

test('invalid SEO baseline is rejected before a task is created', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Bad baseline', domain: { domain: 'bad-baseline.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: 'SEO', title: 'Bad window', baseline: { period_start: '2026-01-01', period_end: '2026-01-27', clicks: 2 } }, 'POST'), 400)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_tasks;')[0].count, 0)
})

test('website income and weekly effort preserve independent history', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Money', domain: { domain: 'money.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const row = await call(income.onRequestPost, context('/api/websites/1/income', { income_month: '2026-10', source: 'Affiliate', currency: 'EUR', amount: 12.5 }, 'POST'), 201)
  assert.equal(row.amount, 12.5)
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
  for (const item of [{ source: 'AdSense', currency: 'USD', amount: 7 }, { source: 'Affiliate', currency: 'EUR', amount: 9 }]) await call(income.onRequestPost, context('/api/websites/1/income', { income_month: currentMonth, ...item }, 'POST'), 201)
  const portfolio = await call(sites.onRequestGet, context('/api/websites'))
  assert.deepEqual(portfolio[0].current_income.sort((a, b) => a.currency.localeCompare(b.currency)), [{ id: 3, source: 'Affiliate', currency: 'EUR', amount: 9, origin: 'website' }, { id: 2, source: 'AdSense', currency: 'USD', amount: 7, origin: 'website' }])
  assert.deepEqual(portfolio[0].income_totals, [{ currency: 'EUR', amount: 21.5 }, { currency: 'USD', amount: 7 }])
  assert.equal((await call(income.onRequestGet, context('/api/websites/1/income'))).length, 3)
  await call(effort.onRequestPost, context('/api/websites/1/effort', { week_start: '2026-10-26', hours: 4.5 }, 'POST'), 201)
  await call(effort.onRequestPost, context('/api/websites/1/effort', { week_start: '2026-11-02', hours: 2 }, 'POST'), 201)
  assert.deepEqual(store.sql('SELECT week_start, hours FROM website_effort WHERE website_id=1 ORDER BY week_start;'), [{ week_start: '2026-10-26', hours: 4.5 }, { week_start: '2026-11-02', hours: 2 }])
})

test('portfolio income combines a uniquely linked AdSense account with explicit site allocations', async () => {
  store.sql("INSERT INTO adsense_accounts (name, owner) VALUES ('Publisher', 'Owner');")
  await call(sites.onRequestPost, context('/api/websites', { name: 'Single AdSense site', adsense_account_id: 1, adsense_connected: '已开通', domain: { domain: 'single-adsense.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
  await call(adsenseIncome.onRequestPost, context('/api/adsense/income', { adsense_account_id: 1, income_month: currentMonth, amount_usd: 100, amount_cny: 600 }, 'POST'), 200)
  store.sql(`INSERT INTO website_income (website_id, income_month, source, currency, amount) VALUES (1, '${currentMonth}', 'AdSense', 'USD', 80), (1, '${currentMonth}', 'Affiliate', 'EUR', 8);`)

  const site = (await call(sites.onRequestGet, context('/api/websites')))[0]
  assert.deepEqual(site.current_income.sort((a, b) => a.currency.localeCompare(b.currency)), [
    { id: null, source: 'AdSense', currency: 'CNY', amount: 600, origin: 'adsense_account' },
    { id: 2, source: 'Affiliate', currency: 'EUR', amount: 8, origin: 'website' },
    { id: 1, source: 'AdSense', currency: 'USD', amount: 80, origin: 'website' }
  ])
  assert.deepEqual(site.income_totals, [{ currency: 'EUR', amount: 8 }, { currency: 'USD', amount: 80 }])
  assert.equal(site.current_income.find(row => row.origin === 'adsense_account').id, null)
  const history = await call(income.onRequestGet, context('/api/websites/1/income'))
  assert.equal(history.length, 3)
  assert.deepEqual(history.find(row => row.currency === 'CNY'), { id: null, income_month: currentMonth, source: 'AdSense', currency: 'CNY', amount: 600, origin: 'adsense_account' })
})

test('portfolio does not allocate one AdSense account total to multiple linked websites', async () => {
  store.sql("INSERT INTO adsense_accounts (name, owner) VALUES ('Shared Publisher', 'Owner');")
  for (const [name, domain] of [['Shared one', 'shared-one.test'], ['Shared two', 'shared-two.test']]) {
    await call(sites.onRequestPost, context('/api/websites', { name, adsense_account_id: 1, adsense_connected: '已开通', domain: { domain, registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  }
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
  store.sql(`INSERT INTO adsense_income (adsense_account_id, income_month, amount_usd, amount_cny) VALUES (1, '${currentMonth}', 100, 600);`)
  store.sql(`INSERT INTO website_income (website_id, income_month, source, currency, amount) VALUES (1, '${currentMonth}', 'AdSense', 'USD', 45);`)

  const portfolio = await call(sites.onRequestGet, context('/api/websites'))
  assert.deepEqual(portfolio.map(site => site.current_income), [[{ id: 1, source: 'AdSense', currency: 'USD', amount: 45, origin: 'website' }], []])
  assert.deepEqual(portfolio.map(site => site.income_totals), [[{ currency: 'USD', amount: 45 }], []])
  assert.equal(portfolio[0].latest_income.month, currentMonth)
  assert.equal(portfolio[1].latest_income, null)
})

test('legacy AdSense allocations match account rows without relying on capitalization', async () => {
  store.sql("INSERT INTO adsense_accounts (name, owner) VALUES ('Legacy Publisher', 'Owner');")
  await call(sites.onRequestPost, context('/api/websites', { name: 'Legacy allocation', adsense_account_id: 1, domain: { domain: 'legacy-allocation.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
  store.sql(`INSERT INTO adsense_income (adsense_account_id, income_month, amount_usd, amount_cny) VALUES (1, '${currentMonth}', 100, 600);
    INSERT INTO website_income (website_id, income_month, source, currency, amount) VALUES (1, '${currentMonth}', 'adsense', 'usd', 75);`)

  const site = (await call(sites.onRequestGet, context('/api/websites')))[0]
  assert.deepEqual(site.current_income.sort((a, b) => a.currency.localeCompare(b.currency)), [
    { id: null, source: 'AdSense', currency: 'CNY', amount: 600, origin: 'adsense_account' },
    { id: 1, source: 'adsense', currency: 'usd', amount: 75, origin: 'website' }
  ])
  assert.deepEqual(site.income_totals, [{ currency: 'USD', amount: 75 }])
})

test('portfolio separates current-month emptiness from the latest recorded month', async () => {
  store.sql("INSERT INTO adsense_accounts (name, owner) VALUES ('Previous Month Publisher', 'Owner');")
  await call(sites.onRequestPost, context('/api/websites', { name: 'Previous Month site', adsense_account_id: 1, adsense_connected: '已开通', domain: { domain: 'previous-month.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  store.sql("INSERT INTO adsense_income (adsense_account_id, income_month, amount_usd, amount_cny) VALUES (1, '2026-10', 574, 3440); INSERT INTO website_income (website_id, income_month, source, currency, amount) VALUES (1, '2026-10', 'AdSense', 'USD', 574);")

  const site = (await call(sites.onRequestGet, context('/api/websites')))[0]
  assert.deepEqual(site.current_income, [])
  assert.deepEqual(site.latest_income, {
    month: '2026-10',
    items: [
      { id: null, source: 'AdSense', currency: 'CNY', amount: 3440, origin: 'adsense_account' },
      { id: 1, source: 'AdSense', currency: 'USD', amount: 574, origin: 'website' }
    ]
  })
  assert.deepEqual(site.income_totals, [{ currency: 'USD', amount: 574 }])
  const history = await call(income.onRequestGet, context('/api/websites/1/income'))
  assert.equal(history.length, 2)
})

test('a task can use its own waiting period and equal comparison windows', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Custom review', domain: { domain: 'custom-review.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const task = await call(tasks.onRequestPost, context('/api/websites/1/tasks', { title: 'Custom', task_type: 'SEO', review_delay_days: 35, review_window_days: 7, baseline: { period_start: '1999-12-25', period_end: '1999-12-31', clicks: 10 } }, 'POST'), 201)
  await call(taskEdit.onRequestPut, context('/api/websites/1/tasks/1', { status: '已完成', completed_at: '2000-01-01' }, 'PUT'))
  const review = store.sql('SELECT id, due_at, review_window_days FROM website_tasks WHERE review_of_task_id=?', [task.id])[0]
  assert.equal(review.due_at, '2000-02-05')
  assert.equal(review.review_window_days, 7)
  const result = await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: review.id, review: { after: { period_start: '2000-01-30', period_end: '2000-02-05', clicks: 15 }, conclusion: '提升', basis: '相等的 7 天窗口：10 → 15 次' } }] }, 'POST', true))
  assert.deepEqual(result.applied.tasks, [review.id])
})

test('AI sync addresses a stable website and rejects review conclusions before due date', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'AI', domain: { domain: 'ai.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: 'SEO', title: 'AI task' }, 'POST'), 201)
  await call(taskEdit.onRequestPut, context('/api/websites/1/tasks/1', { status: '已完成', completed_at: shanghaiDateAfter(0) }, 'PUT'))
  const review = { after: { period_start: shanghaiDateAfter(1), period_end: shanghaiDateAfter(28), clicks: 12 }, conclusion: '提升', basis: '等待完整的复查窗口' }
  const early = await sync.onRequestPost(context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: 2, review }] }, 'POST', true))
  assert.equal(early.status, 409)
  const partial = await sync.onRequestPost(context('/api/ai/sync', { website_id: 1, fields: { gsc_connected: '已开通' }, task_updates: [{ task_id: 2, review }] }, 'POST', true))
  assert.equal(partial.status, 200)
  assert.deepEqual(store.sql('SELECT gsc_connected, name FROM websites WHERE id=1;'), [{ gsc_connected: '已开通', name: 'AI' }])
  assert.equal(store.sql('SELECT review_conclusion FROM website_tasks WHERE id=2;')[0].review_conclusion, null)
  const unknown = await sync.onRequestPost(context('/api/ai/sync', { website_id: 999, fields: { gsc_connected: '已开通' } }, 'POST', true))
  assert.equal(unknown.status, 404)
  const byDomain = await sync.onRequestGet(context('/api/ai/sync?domain=ai.test', undefined, 'GET', true))
  assert.equal((await payload(byDomain)).data.website.id, 1)
})

test('AI sync no longer returns external-link context', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'AI context', domain: { domain: 'ai-context.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const response = await sync.onRequestGet(context('/api/ai/sync?website_id=1', undefined, 'GET', true))
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(Object.keys(result.data).sort(), ['tasks', 'website'])
})

test('AI sync rejects removed external-link fields before writing website fields', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'AI legacy field', domain: { domain: 'ai-legacy-field.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const response = await sync.onRequestPost(context('/api/ai/sync', {
    website_id: 1,
    fields: { gsc_connected: '已开通' },
    link_updates: []
  }, 'POST', true))
  const body = await response.json()
  assert.equal(response.status, 400)
  assert.match(body.message, /不支持/)
  assert.equal(store.sql('SELECT gsc_connected FROM websites WHERE id=1;')[0].gsc_connected, '未知')
})

test('versioned backups reject retired data collections', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Legacy backup', domain: { domain: 'legacy-backup.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const backup = await call(snapshotApi.onRequestGet, context('/api/backups'))
  backup.link_sources = [{ id: 1, name: 'Retired', source_url: 'https://source.example' }]
  backup.link_source_reviews = [{ source_id: 1, check_status: '可访问' }]
  backup.link_source_review_runs = [{ id: 1, status: '已完成' }]
  backup.website_link_opportunities = [{ id: 1, website_id: 1, source_id: 1, target_url: 'https://legacy-backup.test' }]
  backup.link_attempts = [{ id: 1, opportunity_id: 1, request_status: '已完成' }]
  await call(importData.onRequestPost, context('/api/backups', backup, 'POST'),400)
  const restored = await call(snapshotApi.onRequestGet, context('/api/backups'))
  for (const key of ['link_sources', 'link_source_reviews', 'link_source_review_runs', 'website_link_opportunities', 'link_attempts']) assert.equal(Object.hasOwn(restored, key), false)
  assert.equal(restored.websites.length, 1)
  assert.equal(restored.domains.length, 1)
})

test('a review without comparison data remains pending when there is no baseline', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'No baseline', domain: { domain: 'no-baseline.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const review = store.sql("INSERT INTO website_tasks (website_id, task_type, title, status, due_at, baseline_missing) VALUES (1, 'SEO复查', '复查：旧任务', '待跟进', '2000-01-28', 1) RETURNING id;")[0]
  await call(taskEdit.onRequestPut, { ...context(`/api/websites/1/tasks/${review.id}`, { status: '已完成' }, 'PUT'), params: { id: '1', task_id: String(review.id) } }, 400)
  await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: review.id, status: '已完成' }] }, 'POST', true), 400)
  const reviewContext = context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: review.id, review: { conclusion: '数据不足', basis: '没有修改前基线' } }] }, 'POST', true)
  await call(sync.onRequestPost, reviewContext)
  assert.equal(store.sql('SELECT status FROM website_tasks WHERE id=?', [review.id])[0].status, '待跟进')
  const withClicks = context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: review.id, review: { after: { period_start: '2000-01-01', period_end: '2000-01-28', clicks: 0 }, conclusion: '数据不足', basis: '缺少修改前点击基线' } }] }, 'POST', true)
  await call(sync.onRequestPost, withClicks)
  assert.equal(store.sql('SELECT status FROM website_tasks WHERE id=?', [review.id])[0].status, '已完成')
  assert.equal(store.sql("SELECT baseline_missing FROM website_tasks WHERE id=?", [review.id])[0].baseline_missing, 1)
  assert.equal(store.sql("SELECT period_kind, clicks FROM website_click_snapshots WHERE task_id=?", [review.id])[0].period_kind, 'after')
})

test('a review needs a real baseline for directional conclusions and reports saved review IDs', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Review', domain: { domain: 'review.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const task = store.sql("INSERT INTO website_tasks (website_id, task_type, title, due_at, baseline_missing) VALUES (1,'SEO复查','Review','2000-01-28',1) RETURNING id;")[0]
  const after = { period_start: '2000-01-01', period_end: '2000-01-28', clicks: 10 }
  await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: task.id, review: { after, conclusion: '提升', basis: '假设之前更低' } }] }, 'POST', true), 400)
  store.sql("INSERT INTO website_click_snapshots (task_id,period_kind,period_start,period_end,clicks) VALUES (?,'before','1999-12-01','1999-12-28',5)", [task.id])
  const applied = await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: task.id, review: { after, conclusion: '提升', basis: '前后各 28 天，5 → 10 次' } }] }, 'POST', true))
  assert.deepEqual(applied.applied.tasks, [task.id])
  assert.equal(store.sql('SELECT status FROM website_tasks WHERE id=?', [task.id])[0].status, '已完成')
})

test('AI completion of an existing SEO task creates the same follow-up as manual completion', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'AI completion', domain: { domain: 'ai-complete.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: 'SEO', title: 'Fix headings' }, 'POST'), 201)
  await call(sync.onRequestPost, context('/api/ai/sync', { website_id: 1, task_updates: [{ task_id: 1, status: '已完成', completion_summary: '标题已更新', result_url: 'https://ai-complete.test', baseline: { period_start: '2026-10-10', period_end: '2026-11-06', clicks: 55 } }] }, 'POST', true))
  const followup = store.sql("SELECT title, due_at FROM website_tasks WHERE review_of_task_id=1;")[0]
  assert.equal(followup.title, '复查：Fix headings')
  assert.equal(followup.due_at, shanghaiDateAfter(28))
  assert.equal(store.sql("SELECT clicks FROM website_click_snapshots WHERE task_id=(SELECT id FROM website_tasks WHERE review_of_task_id=1) AND period_kind='before';")[0]?.clicks, 55)
})

test('portfolio backup snapshot restores websites, domains, tasks, income and effort', async () => {
  store.sql("INSERT INTO adsense_accounts (name, owner) VALUES ('main', 'self');")
  await call(sites.onRequestPost, context('/api/websites', { name: 'Backup', domain: { domain: 'backup.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  store.sql("UPDATE websites SET adsense_account_id=1, adsense_connected='已开通', adsense_opened_date='2026-02-01' WHERE id=1;")
  store.sql("INSERT INTO domains(domain,registrar,registrar_date,expiry_date,service_type,is_primary,domain_role) VALUES('free-backup.test','r','2026-01-01','2027-01-01','网站',0,'备用域名')")
  await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: '内容', title: 'Write article' }, 'POST'), 201)
  await call(tasks.onRequestPost, context('/api/websites/1/tasks', { task_type: '内容', title: 'Write article', description: 'Second article' }, 'POST'), 201)
  await call(notes.onRequestPost, context('/api/websites/1/ai-notes', { kind: 'AI提示词', content: 'Backup note' }, 'POST'), 201)
  store.sql("INSERT INTO provider_accounts (provider,name) VALUES ('github','Backup account'); INSERT INTO provider_resources (account_id,provider,name,identifier) VALUES (1,'github','Backup repo','account:1'); INSERT INTO website_resources(website_id,resource_id,role,is_primary) VALUES(1,1,'代码仓库',1);")
  await call(income.onRequestPost, context('/api/websites/1/income', { income_month: '2026-10', source: 'AdSense', currency: 'USD', amount: 10 }, 'POST'), 201)
  await call(effort.onRequestPost, context('/api/websites/1/effort', { week_start: '2026-10-26', hours: 3 }, 'POST'), 201)
  for (const table of ['websites','domains','website_tasks','website_income','website_effort','website_ai_notes','provider_accounts','provider_resources','website_resources','adsense_accounts']) store.sql(`UPDATE ${table} SET created_at='2025-01-02 03:04:05'`)
  const backup = await call(snapshotApi.onRequestGet, context('/api/backups', undefined, 'GET'))
  backup.provider_accounts[0].login_email='restored@example.test'
  backup.provider_resources[0].resource_url='https://github.com/restored/repo'
  backup.websites[0].adsense_account_id = 99
  backup.adsense_accounts[0].id = 99
  store.sql('DELETE FROM websites;')
  await call(importData.onRequestPost, context('/api/backups', backup, 'POST'))
  assert.equal(store.sql("SELECT name FROM websites WHERE name='Backup';")[0].name, 'Backup')
  assert.equal(store.sql("SELECT domain FROM domains WHERE domain='backup.test';")[0].domain, 'backup.test')
  assert.equal(store.sql("SELECT website_id FROM domains WHERE domain='free-backup.test';")[0].website_id, null)
  assert.equal(store.sql("SELECT title FROM website_tasks WHERE title='Write article';")[0].title, 'Write article')
  assert.deepEqual(store.sql('SELECT id, description FROM website_tasks ORDER BY id;'), [{ id: 1, description: null }, { id: 2, description: 'Second article' }])
  assert.equal(store.sql("SELECT amount FROM website_income WHERE source='AdSense';")[0].amount, 10)
  assert.equal(store.sql('SELECT hours FROM website_effort WHERE website_id=1;')[0].hours, 3)
  assert.equal(store.sql('SELECT adsense_account_id FROM websites WHERE id=1;')[0].adsense_account_id, 1)
  assert.equal(store.sql('SELECT content FROM website_ai_notes;')[0].content, 'Backup note')
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_ai_note_versions;')[0].count, 1)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_resources WHERE website_id=1;')[0].count, 1)
  for (const table of ['websites','domains','website_tasks','website_income','website_effort','website_ai_notes','provider_accounts','provider_resources','website_resources','adsense_accounts']) assert.equal(store.sql(`SELECT created_at FROM ${table} LIMIT 1`)[0].created_at,'2025-01-02 03:04:05',table)
  assert.equal(store.sql('SELECT login_email FROM provider_accounts')[0].login_email,'restored@example.test')
  assert.equal(store.sql('SELECT resource_url FROM provider_resources')[0].resource_url,'https://github.com/restored/repo')
  await call(importData.onRequestPost, context('/api/backups', backup, 'POST'))
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_tasks;')[0].count, 2)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM website_ai_note_versions;')[0].count, 1)
})

test('a backup failure rolls back every website and history write in that import', async () => {
  store.sql("CREATE TRIGGER reject_income BEFORE INSERT ON website_income BEGIN SELECT RAISE(ABORT,'test failure'); END;")
  const data = {
    format_version: 1,
    websites: [{ id: 10, name: 'Invalid backup' }],
    domains: [{ id: 10, website_id: 10, domain: 'atomic.test', is_primary: 1, domain_role: '主域名', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站', status: '在线' }],
    website_income: [{ website_id: 10, income_month: '2026-11', source: 'Bad', currency: 'USD', amount: 1 }]
  }
  const response = await importData.onRequestPost(context('/api/backups', data, 'POST'))
  assert.equal(response.status, 500)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM websites;')[0].count, 0)
  assert.equal(store.sql('SELECT COUNT(*) AS count FROM domains;')[0].count, 0)
})

test('domain role promotion switches the actual primary atomically and demotes its old role', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Primary site', domain: { domain: 'first.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  store.sql("INSERT INTO domains (website_id, domain, registrar, registrar_date, expiry_date, service_type, domain_role, is_primary) VALUES (1,'second.test','r','2026-01-01','2027-01-01','网站','备用域名',0)")
  await call(domainEdit.onRequestPut, context('/api/domains/2', { domain_role: '主域名' }, 'PUT', false, '2'))
  const rows = store.sql('SELECT id, is_primary, domain_role FROM domains ORDER BY id')
  assert.deepEqual(rows, [{ id: 1, is_primary: 0, domain_role: '备用域名' }, { id: 2, is_primary: 1, domain_role: '主域名' }])
})

test('finance read returns the same website income sources as the detail without exporting unrelated data', async () => {
  const finance = await server.ssrLoadModule('/functions/api/finance/index.ts')
  store.sql("INSERT INTO adsense_accounts(name,owner,currency) VALUES('account','owner','USD'); INSERT INTO websites(name,adsense_account_id) VALUES('site',1); INSERT INTO adsense_income(adsense_account_id,income_month,amount_usd,amount_cny) VALUES(1,'2026-10',12.5,88); INSERT INTO website_income(website_id,income_month,source,currency,amount) VALUES(1,'2026-10','Direct','USD',0);")
  const data = await call(finance.onRequestGet, context('/api/finance'))
  const detail = await call(income.onRequestGet, context('/api/websites/1/income'))
  assert.deepEqual(data.website_income.map(({ website_id, ...row }) => row), detail)
  assert.deepEqual(Object.keys(data).sort(), ['website_effort','website_income','websites'])
  assert.equal(data.website_income.find(row => row.source === 'Direct').amount,0)
})

test('canonical APIs reject obsolete website fields instead of translating aliases', async () => {
  store.sql("INSERT INTO websites(name) VALUES('site')")
  await call(siteEdit.onRequestPatch,context('/api/websites/1',{wp_article_count:3,content_stats_updated_date:'2026-11-21'},'PATCH'),400)
  await call(siteEdit.onRequestPatch,context('/api/websites/1',{operating_scenario:'通用网站'},'PATCH'),400)
})

test('backup endpoint requires the explicit current format version', async () => {
  const backups = await server.ssrLoadModule('/functions/api/backups/index.ts')
  await call(backups.onRequestPost,context('/api/backups',[],'POST'),400)
  await call(backups.onRequestPost,context('/api/backups',{websites:[],domains:[]},'POST'),400)
  const exported = await call(backups.onRequestGet,context('/api/backups'))
  assert.equal(exported.format_version,1)
  assert.ok(Array.isArray(exported.website_accounts))
  assert.equal(exported.provider_credentials,undefined)
})

test('creating a domain with the primary role promotes it and demotes the existing primary consistently',async()=>{
 await call(sites.onRequestPost,context('/api/websites',{name:'domain site',domain:{domain:'oldprimary.test',registrar:'r',registrar_date:'2026-01-01',expiry_date:'2027-01-01',service_type:'网站'}},'POST'),201)
 await call(domains.onRequestPost,context('/api/domains',{website_id:1,domain:'newprimary.test',domain_role:'主域名',registrar:'r',registrar_date:'2026-01-01',expiry_date:'2027-01-01',service_type:'网站'},'POST'),201)
 assert.deepEqual(store.sql('SELECT domain_role,is_primary FROM domains ORDER BY id'),[{domain_role:'备用域名',is_primary:0},{domain_role:'主域名',is_primary:1}])
})


test('versioned backups reject contradictory primary domains before any writes', async () => {
  await call(sites.onRequestPost, context('/api/websites', { name: 'Primary backup', domain: { domain: 'primary-backup.test', registrar: 'r', registrar_date: '2026-01-01', expiry_date: '2027-01-01', service_type: '网站' } }, 'POST'), 201)
  const backup = await call(snapshotApi.onRequestGet, context('/api/backups'))
  backup.domains[0].is_primary = 0
  await call(importData.onRequestPost, context('/api/backups', backup, 'POST'), 400)
  assert.equal(store.sql('SELECT is_primary FROM domains')[0].is_primary, 1)
})

// Both live adapters must enforce the same metric invariant before writing.
test('manual and AI edits reject conflicting exact clicks and click ranges without writes', async () => {
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Clicks');")
  for (const [handler, url, body, token] of [
    [siteEdit.onRequestPatch, '/api/websites/1', { daily_clicks: 0, daily_clicks_range: 'under10', clicks_updated_date: '2026-11-01' }, false],
    [sync.onRequestPost, '/api/ai/sync', { website_id: 1, fields: { daily_clicks: 0, daily_clicks_range: 'under10', clicks_updated_date: '2026-11-01' } }, true]
  ]) {
    await call(handler, context(url, body, token ? 'POST' : 'PATCH', token), 400)
    assert.deepEqual(store.sql('SELECT daily_clicks,daily_clicks_range FROM websites'), [{ daily_clicks: null, daily_clicks_range: null }])
  }
})

test('clearing an AdSense association does not validate the removed account as the next account', async () => {
  store.sql("INSERT INTO adsense_accounts(id,name,owner) VALUES(1,'Old','Owner'); INSERT INTO websites(id,name,adsense_account_id) VALUES(1,'Site',1);")
  // Historical databases can contain a dangling reference; clearing it must repair it.
  store.script('PRAGMA foreign_keys=OFF; DELETE FROM adsense_accounts WHERE id=1;')
  await call(siteEdit.onRequestPatch, context('/api/websites/1', { adsense_account_id: null }, 'PATCH'))
  assert.equal(store.sql('SELECT adsense_account_id FROM websites')[0].adsense_account_id, null)
})

test('backup import rolls back restored data when optional batch assignment fails', async () => {
  store.sql("INSERT INTO website_batches(id,name) VALUES(1,'Import');")
  store.sql("CREATE TRIGGER reject_import_member BEFORE INSERT ON website_batch_members BEGIN SELECT RAISE(ABORT,'membership failure'); END;")
  const form = new FormData()
  form.append('batch_id','1')
  form.append('file',new File([JSON.stringify({format_version:1,websites:[{id:10,name:'Atomic'}],domains:[{id:10,website_id:10,domain:'atomic-batch.test',registrar:'r',registrar_date:'2026-01-01',expiry_date:'2027-01-01',service_type:'网站',status:'在线',is_primary:1,domain_role:'主域名'}]})], 'backup.json', {type:'application/json'}))
  const ctx = context('/api/backups', undefined, 'POST')
  ctx.request = new Request('https://example.test/api/backups',{method:'POST',headers:{Authorization:`Bearer ${session}`},body:form})
  await call(importData.onRequestPost,ctx,500)
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM websites')[0].n,0)
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM domains')[0].n,0)
})

test('backup preview validates the same optional batch as execution', async () => {
 const form = new FormData()
 form.append('batch_id','999')
 form.append('file',new File([JSON.stringify({format_version:1,websites:[],domains:[]})],'backup.json',{type:'application/json'}))
 const ctx = context('/api/backups?dry_run=1',undefined,'POST')
 ctx.request = new Request('https://example.test/api/backups?dry_run=1',{method:'POST',headers:{Authorization:`Bearer ${session}`},body:form})
 await call(importData.onRequestPost,ctx,404)
})

test('manual and AI task completion roll back completion when follow-up insertion fails', async () => {
 for (const ai of [false,true]) {
  store.init()
  store.sql("INSERT INTO websites(id,name) VALUES(1,'SEO'); INSERT INTO website_tasks(id,website_id,task_type,title) VALUES(1,1,'SEO','Improve');")
  store.sql("CREATE TRIGGER reject_review BEFORE INSERT ON website_tasks WHEN NEW.task_type='SEO复查' BEGIN SELECT RAISE(ABORT,'review failure'); END;")
  await call(ai ? sync.onRequestPost : taskEdit.onRequestPut, context(ai ? '/api/ai/sync' : '/api/websites/1/tasks/1', ai ? {website_id:1,fields:{name:'Changed'},task_updates:[{task_id:1,status:'已完成'}]} : {status:'已完成'},ai?'POST':'PUT',ai),500)
  assert.deepEqual(store.sql('SELECT status,completed_at FROM website_tasks'),[{status:'待做',completed_at:null}])
  assert.equal(store.sql('SELECT name FROM websites')[0].name,'SEO')
  store.sql('DROP TRIGGER reject_review;')
  await call(ai ? sync.onRequestPost : taskEdit.onRequestPut, context(ai ? '/api/ai/sync' : '/api/websites/1/tasks/1', ai ? {website_id:1,task_updates:[{task_id:1,status:'已完成'}]} : {status:'已完成'},ai?'POST':'PUT',ai))
  assert.equal(store.sql("SELECT COUNT(*) AS n FROM website_tasks WHERE task_type='SEO复查'")[0].n,1)
 }
})

test('portable export includes task history but never reads credential storage', async () => {
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Export'); INSERT INTO website_tasks(id,website_id,task_type,title) VALUES(1,1,'SEO','Task'); INSERT INTO website_click_snapshots(task_id,period_kind,period_start,period_end,clicks) VALUES(1,'before','2026-01-01','2026-01-28',9);")
 const ctx = context('/api/backups')
 ctx.env = {...ctx.env, DB: {...store.db, prepare(sql) {
  assert.doesNotMatch(sql,/provider_credentials|ciphertext|CREDENTIAL_ENCRYPTION_KEY|API_TOKEN/)
  return store.db.prepare(sql)
 }}}
 const data=await call(snapshotApi.onRequestGet,ctx)
 assert.equal(data.website_tasks[0].title,'Task')
 assert.equal(data.website_click_snapshots[0].clicks,9)
 assert.equal(Object.hasOwn(data,'provider_credentials'),false)
})

test('baseline validation follows the actual review window after it changes',async()=>{
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Window'); INSERT INTO website_tasks(id,website_id,task_type,title,status,completed_at) VALUES(1,1,'SEO','Task','已完成','2026-01-01'); INSERT INTO website_tasks(id,website_id,task_type,title,status,review_of_task_id,review_window_days,due_at) VALUES(2,1,'SEO复查','Review','待跟进',1,7,'2026-01-29');")
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,baseline:{period_start:'2026-01-01',period_end:'2026-01-28',clicks:10}}]},'POST',true),400)
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,baseline:{period_start:'2026-01-01',period_end:'2026-01-07',clicks:10}}]},'POST',true))
 assert.deepEqual(store.sql('SELECT task_id,period_end FROM website_click_snapshots'),[{task_id:2,period_end:'2026-01-07'}])
})
test('a completed review rejects a changed baseline but permits an identical retry',async()=>{
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Final'); INSERT INTO website_tasks(id,website_id,task_type,title,status,completed_at) VALUES(1,1,'SEO','Task','已完成','2026-01-01'); INSERT INTO website_tasks(id,website_id,task_type,title,status,review_of_task_id,due_at,review_conclusion,review_basis) VALUES(2,1,'SEO复查','Review','已完成',1,'2026-01-29','提升','10 to 20'); INSERT INTO website_click_snapshots(task_id,period_kind,period_start,period_end,clicks) VALUES(2,'before','2026-01-01','2026-01-28',10),(2,'after','2026-01-02','2026-01-29',20);")
 const baseline={period_start:'2026-01-01',period_end:'2026-01-28',clicks:30}
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,baseline}]},'POST',true),400)
 baseline.clicks=10
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,baseline}]},'POST',true))
 assert.equal(store.sql("SELECT clicks FROM website_click_snapshots WHERE period_kind='before'")[0].clicks,10)
 assert.equal(store.sql('SELECT review_basis FROM website_tasks WHERE id=2')[0].review_basis,'10 to 20')
})
test('a baseline correction after completion updates the follow-up snapshot instead of losing it', async () => {
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Correction'); INSERT INTO website_tasks(id,website_id,task_type,title) VALUES(1,1,'SEO','Task');")
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,status:'已完成',baseline:{period_start:'2026-01-01',period_end:'2026-01-28',clicks:10}}]},'POST',true))
 await call(sync.onRequestPost,context('/api/ai/sync',{website_id:1,task_updates:[{task_id:1,baseline:{period_start:'2026-01-01',period_end:'2026-01-28',clicks:20}}]},'POST',true))
 assert.deepEqual(store.sql("SELECT t.task_type,s.clicks FROM website_click_snapshots s JOIN website_tasks t ON t.id=s.task_id"),[{task_type:'SEO复查',clicks:20}])
})

test('website list resolves the linked AdSense account name live, including renamed and unassigned accounts', async () => {
  store.sql("INSERT INTO adsense_accounts(id,name,owner) VALUES(1,'Google main','self'); INSERT INTO websites(id,name,adsense_account_id,adsense_connected) VALUES(1,'Enabled',1,'已开通'),(2,'Unassigned',NULL,'已开通'),(3,'Not enabled',1,'未开通')")
  let rows = await call(sites.onRequestGet, context('/api/websites'))
  assert.equal(rows.find(row=>row.id===1).adsense_account_name, 'Google main')
  assert.equal(rows.find(row=>row.id===2).adsense_account_name, null)
  assert.equal(rows.find(row=>row.id===3).adsense_connected, '未开通')
  store.sql("UPDATE adsense_accounts SET name='Renamed' WHERE id=1")
  rows = await call(sites.onRequestGet, context('/api/websites'))
  assert.equal(rows.find(row=>row.id===1).adsense_account_name, 'Renamed')
})
