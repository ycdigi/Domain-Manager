import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

test('deployment verification rejects the old partial predicate even when the index name exists', () => {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-schema-verifier-'))
 try {
  const fake = path.join(directory, 'node_modules/wrangler/bin/wrangler.js')
  fs.mkdirSync(path.dirname(fake), { recursive: true })
  // Substitute only Wrangler transport: run the verifier's actual SQL in real SQLite.
  const python = "import sqlite3,json,sys\np=json.load(sys.stdin)\nc=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row;c.executescript(p['schema'])\nprint(json.dumps([{'success':True,'results':[dict(r) for r in c.execute(q)]} for q in p['queries']]))"
  fs.writeFileSync(fake, [
   "const fs=require('node:fs'),{execFileSync}=require('node:child_process');",
   "const queries=process.argv[process.argv.indexOf('--command')+1].split(';');",
   'const source=' + JSON.stringify(python) + ';',
   "process.stdout.write(execFileSync('python3',['-c',source],{input:JSON.stringify({schema:fs.readFileSync('schema.sql','utf8'),queries}),encoding:'utf8'}));"
  ].join('\n'))
  const schema = fs.readFileSync('schema.sql', 'utf8')
  fs.writeFileSync(path.join(directory, 'schema.sql'), schema)
  const verify = () => spawnSync(process.execPath, [path.resolve('scripts/verify-d1.mjs'), 'preview'], { cwd: directory, encoding: 'utf8' })
  const fresh = verify(); assert.equal(fresh.status, 0, fresh.stderr)
  const old = schema.replace("WHERE status='failure'", "WHERE status IN ('failure','review','incomplete')")
  assert.notEqual(old, schema)
  fs.writeFileSync(path.join(directory, 'schema.sql'), old)
  const rejected = verify()
  assert.notEqual(rejected.status, 0)
  assert.match(rejected.stderr, /predicate/)
 } finally { fs.rmSync(directory, { recursive: true, force: true }) }
})
