import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { database } from './helpers/database.mjs'

test('enrichment uses framework signatures, rejects challenges and emits safe SQL for canonical and custom stacks', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'domain-enrichment-'))
  const store = database()
  try {
    const fixtures = {
      'prose.test': { html: '<title>Migration guide</title><p>WordPress, Next.js and Astro comparison</p>' },
      'wordpress.test': { html: '<title>WP site</title><link href="/wp-content/themes/main.css">' },
      'next.test': { html: '<title>Next site</title><script src="/_next/a.js"></script>' },
      'astro.test': { html: '<title>Astro site</title><astro-island></astro-island>' },
      'challenge.test': { html: '<title>Just a moment</title><link href="/wp-content/main.css">' },
      'error.test': { html: '<title>Error</title><link href="/wp-content/main.css">', status: 503 },
      'conflict.test': { html: '<title>Conflicting site</title><script src="/_next/a.js"></script><link href="/wp-content/main.css">' },
      'nuxt.test': { html: '<title>Nuxt site</title><script src="/_nuxt/a.js"></script>' }
    }
    const input = path.join(directory, 'input.json'), output = path.join(directory, 'output.json'), sql = path.join(directory, 'output.sql')
    fs.writeFileSync(input, JSON.stringify(Object.keys(fixtures)))
    const mock = path.join(directory, 'mock.mjs')
    fs.writeFileSync(mock, `const fixtures=${JSON.stringify(fixtures)};globalThis.fetch=async url=>{const f=fixtures[new URL(url).hostname];if(!f)throw new Error('Unexpected request');return new Response(f.html,{status:f.status||200})}`)
    execFileSync(process.execPath, ['--import', mock, 'scripts/enrich-domains.mjs', '--input', input, '--output', output, '--sql-output', sql], { stdio: 'pipe' })
    const results = JSON.parse(fs.readFileSync(output, 'utf8')).results
    assert.deepEqual(results.map(row => row.stack), [null, 'WordPress', 'Next.js', 'Astro', null, null, null, 'Nuxt'])
    store.init()
    for (const [index, domain] of Object.keys(fixtures).entries()) {
      store.sql('INSERT INTO websites(id,name,platform,platform_other) VALUES(?,?,?,?)', [index + 1, domain, domain === 'wordpress.test' ? '其他' : domain === 'next.test' ? 'Astro' : '其他', domain === 'wordpress.test' ? 'Custom' : null])
      store.sql("INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(?,?,'r','2026-01-01','2027-01-01','网站')", [index + 1, domain])
    }
    store.sql("INSERT INTO websites(id,name,platform) VALUES(99,'Unrelated','WordPress')")
    store.script(fs.readFileSync(sql, 'utf8'))
    assert.deepEqual(store.sql('SELECT platform,platform_other FROM websites WHERE id=2'), [{ platform: 'WordPress', platform_other: null }])
    assert.deepEqual(store.sql('SELECT platform,platform_other FROM websites WHERE id=8'), [{ platform: '其他', platform_other: 'Nuxt' }])
    assert.equal(store.sql('SELECT platform FROM websites WHERE id=3')[0].platform, 'Astro', 'known stack must not be overwritten')
    assert.equal(store.sql('SELECT platform FROM websites WHERE id=99')[0].platform, 'WordPress', 'unrelated row must not be updated')
    assert.equal(store.sql('SELECT platform FROM websites WHERE id=1')[0].platform, '其他')
  } finally { store.close(); fs.rmSync(directory, { recursive: true, force: true }) }
})
