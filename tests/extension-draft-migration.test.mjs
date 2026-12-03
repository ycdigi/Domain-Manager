import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
after(() => server.close())
const migrate = async value => (await server.ssrLoadModule('/extension/src/draft-migration.ts')).migrateDraftSnapshot(value)
const snapshot = () => ({ draftOwner: 'https://example.test|user', connection: { origin: 'https://example.test', token: 'PRIVATE' }, sites: { origin: 'https://example.test', items: [{ id: 1, domains: ['one.test'] }, { id: 2, domains: ['two.test'] }] } })

test('offline GSC migration uses actual resource ownership, preserves quick forms and is idempotent', async () => {
  const input = { ...snapshot(), draft: { version: 1, websiteId: '2', quick: { title: 'keep' }, manual: { property: 'sc-domain:one.test', raw: 'unfinished' }, gsc: { gsc: { property: 'https://two.test/' }, pages: [] } } }
  const before = structuredClone(input)
  const result = await migrate(input)
  assert.equal(result.snapshot.draft.version, 2)
  assert.equal(result.snapshot.draft.gscDrafts['1'].manual.raw, 'unfinished')
  assert.equal(result.snapshot.draft.gscDrafts['2'].gsc.gsc.property, 'https://two.test/')
  assert.equal(result.snapshot.draft.gsc.gsc.property, 'https://two.test/')
  assert.deepEqual(result.snapshot.draft.quick, { title: 'keep' })
  assert.deepEqual(input, before)
  assert.deepEqual((await migrate(result.snapshot)).snapshot, result.snapshot)
})

test('ambiguous ownership and conflicting GSC parts stay intact for a decision', async () => {
  for (const extra of [{ sites: { origin: 'https://other.test', items: snapshot().sites.items } }, { sites: { origin: 'https://example.test', items: [{ id: 1, domains: ['one.test'] }, { id: 2, domains: ['one.test'] }] } }, { draftOwner: null }]) {
    const input = { ...snapshot(), draft: { manual: { property: 'sc-domain:one.test', raw: 'secret draft' } }, ...extra }
    const result = await migrate(input)
    assert.deepEqual(result.snapshot, input)
    assert.ok(result.report.pending > 0)
    assert.ok(!JSON.stringify(result.report).includes('secret draft'))
  }
  const input = { ...snapshot(), draft: { version: 1, manual: { property: 'sc-domain:one.test', raw: 'old' }, gscDrafts: { 1: { manual: { raw: 'new' } } } } }
  assert.deepEqual((await migrate(input)).snapshot, input)
})

test('per-site renewal and income drafts migrate without deleting originals or guessing conflicting targets', async () => {
  const toolDrafts = {
    'renewal:1': { id: '10', raw: 'expiry text', expiry_date: '2028-01-01' },
    'renewal:2': { id: '', raw: 'unknown domain' },
    'income:1': { income_month: '2026-11', source: 'Affiliate', currency: 'USD', amount: '0', raw: 'text', confirmed: true },
    'income:2': { scope: 'adsense', account_id: '9', amount: '12', raw: 'account A' },
    'income:3': { scope: 'adsense', account_id: '9', amount: '13', raw: 'account B' },
    'maintenance:1': { kind: 'github', url: 'https://github.com/acme/demo.git', name: 'keep' },
    'markdown:global': { version: 1, source: 'keep markdown' },
    'prompts:global': { version: 1, content: 'keep prompt' },
    'unknown:global': { version: 77, data: 'keep unknown' }
  }
  const result = await migrate({ ...snapshot(), toolDrafts })
  const output = result.snapshot.toolDrafts
  for (const key of ['renewal:1', 'renewal:2', 'income:1', 'income:2', 'income:3', 'markdown:global', 'prompts:global', 'unknown:global']) assert.deepEqual(output[key], toolDrafts[key])
  assert.deepEqual(output['renewal:global'].domains['10'], { raw: 'expiry text', expiry_date: '2028-01-01' })
  assert.deepEqual(output['renewal:global'].legacy['renewal:2'], toolDrafts['renewal:2'])
  assert.equal(output['income:global'].forms['website:1'].amount, '0')
  assert.equal(output['income:global'].forms['website:1'].confirmed, false)
  assert.equal(output['income:global'].forms['adsense:9'], undefined)
  assert.deepEqual(output['income:global'].legacy['income:2'], toolDrafts['income:2'])
  assert.deepEqual(output['income:global'].legacy['income:3'], toolDrafts['income:3'])
  assert.equal(output['maintenance:1'].version, 2)
  assert.equal(output['maintenance:1'].active.name, 'keep')
  assert.deepEqual((await migrate(result.snapshot)).snapshot, result.snapshot)
})

test('existing current and future versions are not overwritten; bindings reuse current validation', async () => {
  const current = { ...snapshot(), draft: { version: 99 }, toolDrafts: { 'income:global': { version: 2, forms: { 'website:1': { amount: '7' } } }, 'income:1': { amount: '8' }, 'maintenance:1': { version: 99 }, 'bindings:global': { version: 1, rules: [{ pattern: 'perplexity.ai', tool: 'markdown', enabled: false }] } } }
  const result = await migrate(current)
  assert.deepEqual(result.snapshot.draft, current.draft)
  assert.deepEqual(result.snapshot.toolDrafts['income:global'], current.toolDrafts['income:global'])
  assert.ok(result.report.pending > 0)
  assert.ok(result.report.entries.some(entry => entry.tool === 'income' && entry.status === 'pending'))
  assert.deepEqual(result.snapshot.toolDrafts['maintenance:1'], current.toolDrafts['maintenance:1'])
  assert.equal(result.snapshot.toolDrafts['bindings:global'].version, 2)
  assert.equal(result.snapshot.toolDrafts['bindings:global'].rules[0].enabled, false)
  assert.deepEqual(result.snapshot.toolDrafts['bindings:global'].rules,current.toolDrafts['bindings:global'].rules)
})

test('renewal migration preserves nested per-domain forms and the active edit takes precedence over its stale slot', async () => {
  const toolDrafts = { 'renewal:1': { id: '10', raw: 'active edit', expiry_date: '2029-01-01', domains: {
    10: { raw: 'previous edit', expiry_date: '2028-01-01' },
    11: { raw: 'other domain', expiry_date: '2030-01-01' }
  } } }
  const result = await migrate({ ...snapshot(), toolDrafts })
  assert.deepEqual(result.snapshot.toolDrafts['renewal:global'].domains, {
    10: { raw: 'active edit', expiry_date: '2029-01-01' },
    11: { raw: 'other domain', expiry_date: '2030-01-01' }
  })
  assert.equal(result.snapshot.toolDrafts['renewal:global'].id, '10')
  assert.equal(result.snapshot.toolDrafts['renewal:global'].raw, 'active edit')
  assert.deepEqual(result.snapshot.toolDrafts['renewal:1'], toolDrafts['renewal:1'])
  assert.deepEqual((await migrate(result.snapshot)).snapshot, result.snapshot)
  const conflicting = { ...toolDrafts, 'renewal:2': { id: '11', raw: 'conflicting edit', expiry_date: '2031-01-01' } }
  const pending = await migrate({ ...snapshot(), toolDrafts: conflicting })
  assert.deepEqual(pending.snapshot.toolDrafts['renewal:global'].legacy['renewal:1'], toolDrafts['renewal:1'])
  assert.deepEqual(pending.snapshot.toolDrafts['renewal:global'].legacy['renewal:2'], conflicting['renewal:2'])
  assert.equal(pending.snapshot.toolDrafts['renewal:global'].domains['11'], undefined)
})

test('CLI previews without writes, creates protected new copy and never prints credentials or drafts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-draft-migrate-'))
  try {
    const input = path.join(dir, 'input.json'), output = path.join(dir, 'output.json')
    const source = JSON.stringify({ ...snapshot(), toolDrafts: { 'maintenance:1': { kind: 'github', url: 'SECRET-DRAFT' } } })
    fs.writeFileSync(input, source)
    const run = args => spawnSync(process.execPath, ['scripts/migrate-extension-drafts.mjs', '--input', input, ...args], { encoding: 'utf8' })
    const preview = run([])
    assert.equal(preview.status, 0, preview.stderr)
    assert.ok(!fs.existsSync(output))
    const applied = run(['--output', output])
    assert.equal(applied.status, 0, applied.stderr)
    assert.equal(fs.readFileSync(input, 'utf8'), source)
    assert.equal(fs.statSync(output).mode & 0o777, 0o600)
    assert.equal(JSON.parse(fs.readFileSync(output)).toolDrafts['maintenance:1'].active.url, 'SECRET-DRAFT')
    assert.notEqual(run(['--output', output]).status, 0)
    for (const message of [preview.stdout, preview.stderr, applied.stdout, applied.stderr]) assert.ok(!/PRIVATE|SECRET-DRAFT/.test(message))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('offline conversion still reads old object-domain catalogs after runtime support exits',async()=>{
 const input={...snapshot(),sites:{origin:'https://example.test',items:[{id:1,domains:[{domain:'one.test',is_primary:1}]}]},draft:{version:1,websiteId:'1',manual:{property:'sc-domain:one.test',raw:'keep offline'}}}
 const before=structuredClone(input),result=await migrate(input)
 assert.equal(result.snapshot.draft.version,2);assert.equal(result.snapshot.draft.gscDrafts['1'].manual.raw,'keep offline');assert.deepEqual(input,before)
})
