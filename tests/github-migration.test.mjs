import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
after(() => server.close())
const key = 'synthetic-only-encryption-key-for-local-test', token = 'ghp_' + 'synthetic'.repeat(5)
const plan = async rows => (await server.ssrLoadModule('/scripts/lib/github-migration.ts')).planGithubMigration(rows, key, '2026-12-03')
const fixture = () => ({ accounts: [{ id: 1, provider: 'github', status: '正常', login_email: 'fixture@example.test', memo: token }], credentials: [], sites: [{ id: 1, github_push_url: null }], resources: [{ id: 7, provider: 'github', account_id: 1, status: '正常', resource_url: 'https://github.com/acme/demo' }], links: [{ website_id: 1, resource_id: 7, role: '代码仓库', is_primary: 1 }], direct: [] })

test('local plan encrypts a unique memo Token and fills only a unique explicit address/account', async () => {
  const result = await plan(fixture())
  assert.equal(result.report.tokens, 1)
  assert.equal(result.report.websites, 1)
  const store = database(); store.init()
  try {
    store.sql("INSERT INTO websites(id,name) VALUES(1,'Keep')")
    store.sql("INSERT INTO provider_accounts(id,provider,name,memo) VALUES(1,'github','Main',?)", [token])
    await store.db.batch(result.writes.map(write => store.db.prepare(write.sql).bind(...write.values)))
    assert.equal(store.sql('SELECT github_push_url FROM websites')[0].github_push_url, 'https://github.com/acme/demo.git')
    assert.deepEqual(store.sql('SELECT website_id,account_id FROM website_accounts'), [{ website_id: 1, account_id: 1 }])
    assert.equal(store.sql('SELECT memo FROM provider_accounts')[0].memo, '')
    const encrypted = store.sql('SELECT ciphertext FROM provider_credentials')[0].ciphertext
    const { decryptCredential } = await server.ssrLoadModule('/functions/utils/credentials.ts')
    assert.equal(await decryptCredential(encrypted, key), token)
    assert.ok(!JSON.stringify(result.report).includes(token))
  } finally { store.close() }
})

test('conflicts, disabled sources and missing or expired credentials are reported without overwrite', async () => {
  const { encryptCredential } = await server.ssrLoadModule('/functions/utils/credentials.ts')
  const ciphertext = await encryptCredential(token, key)
  for (const change of [
    rows => { rows.accounts.push({ id: 2, provider: 'github', status: '正常', login_email: 'other@example.test' }); rows.direct = [{ website_id: 1, account_id: 1 }, { website_id: 1, account_id: 2 }] },
    rows => { rows.resources[0].status = '停用' },
    rows => { rows.accounts[0].status = '停用' },
    rows => { rows.accounts[0].login_email = '' },
    rows => { rows.credentials = [{ id: 9, account_id: 1, is_default: 1, status: '有效', ciphertext: 'invalid' }] },
    rows => { rows.accounts[0].memo = ''; rows.credentials = [] },
    rows => { rows.accounts[0].memo = ''; rows.credentials = [{ account_id: 1, is_default: 1, status: '有效', expires_at: '2020-01-01', ciphertext }] }
  ]) {
    const rows = fixture(); change(rows)
    const before = structuredClone(rows), result = await plan(rows)
    assert.equal(result.report.websites, 0)
    assert.ok(result.report.pending.length)
    assert.ok(!result.writes.some(write => /UPDATE websites|INSERT INTO website_accounts/.test(write.sql)))
    assert.deepEqual(rows, before)
  }
  const rows = fixture(); rows.credentials = [{ id: 9, account_id: 1, is_default: 1, status: '有效', ciphertext: await encryptCredential('different token', key) }]
  assert.equal((await plan(rows)).report.tokens, 0)
  assert.equal((await plan(rows)).writes.length, 0)
})

test('same existing Token preserves disabled status and expiry rather than reactivating it', async () => {
  const { encryptCredential } = await server.ssrLoadModule('/functions/utils/credentials.ts')
  const rows = fixture(); rows.credentials = [{ id: 4, account_id: 1, is_default: 1, status: '停用', expires_at: '2020-01-01', ciphertext: await encryptCredential(token, key) }]
  const result = await plan(rows)
  assert.equal(result.report.tokens, 1)
  assert.equal(result.report.websites, 0)
  assert.equal(result.writes.length, 1)
  assert.match(result.writes[0].sql, /UPDATE provider_accounts/)
})

test('explicit configurations remain independent of repository ownership; conflicting inferred candidates stay pending', async () => {
  const rows = fixture()
  rows.accounts.push({ id: 2, provider: 'github', status: '正常', login_email: 'other@example.test', memo: token })
  rows.direct = [{ website_id: 1, account_id: 2 }]
  const conflicted = await plan(rows)
  assert.equal(conflicted.report.websites, 0)
  assert.ok(conflicted.report.pending.some(item => item.reason === 'account-candidates-conflict'))
  rows.sites[0].github_push_url = 'https://github.com/acme/explicit.git'
  rows.resources[0].status = '停用'
  const explicit = await plan(rows)
  assert.equal(explicit.report.websites, 0)
  assert.ok(!explicit.report.pending.some(item => item.kind === 'website'))
  assert.ok(!explicit.writes.some(write => /websites|website_accounts/.test(write.sql)))
})

test('CLI changes only a new local copy, checks invariants and supports a no-op replay', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-github-migrate-'))
  try {
    const input = path.join(dir, 'input.sql'), output = path.join(dir, 'output.sql')
    const source = fs.readFileSync('schema.sql', 'utf8') + `\nINSERT INTO websites(id,name) VALUES(1,'Keep');\nINSERT INTO provider_accounts(id,provider,name,login_email,memo) VALUES(1,'github','Main','fixture@example.test','${token}');\nINSERT INTO provider_resources(id,provider,account_id,name,resource_url) VALUES(7,'github',1,'Repo','https://github.com/acme/demo');\nINSERT INTO website_resources(website_id,resource_id,role,is_primary) VALUES(1,7,'代码仓库',1);\n`
    fs.writeFileSync(input, source)
    const run = (file, args = [], secret = key) => spawnSync(process.execPath, ['scripts/migrate-github-local.mjs', '--input', file, ...args], { encoding: 'utf8', env: { ...process.env, CREDENTIAL_ENCRYPTION_KEY: secret } })
    const preview = run(input)
    assert.equal(preview.status, 0, preview.stderr)
    assert.ok(!fs.existsSync(output))
    const applied = run(input, ['--output', output])
    assert.equal(applied.status, 0, applied.stderr)
    assert.equal(fs.readFileSync(input, 'utf8'), source)
    assert.equal(fs.statSync(output).mode & 0o777, 0o600)
    assert.ok(!fs.readFileSync(output, 'utf8').includes(token))
    const replay = run(output)
    assert.equal(replay.status, 0, replay.stderr)
    assert.equal(JSON.parse(replay.stdout).websites, 0)
    assert.equal(JSON.parse(replay.stdout).tokens, 0)
    assert.notEqual(run(input, ['--output', output]).status, 0)
    assert.notEqual(run(output, [], 'wrong-key-but-long-enough-for-encryption').status, 0)
    assert.ok(![preview, applied, replay].map(result => result.stdout + result.stderr).join('').includes(token))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
