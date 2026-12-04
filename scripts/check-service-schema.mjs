import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
// Local schema is authoritative; never introspect production implicitly.
const schema=fs.readFileSync('schema.sql','utf8')
const result=execFileSync('python3',['-c',`import sqlite3,sys,json
con=sqlite3.connect(':memory:');con.executescript(sys.stdin.read())
print(json.dumps({'tables':con.execute("select count(*) from sqlite_schema where type='table' and name not like 'sqlite_%'").fetchone()[0],'indexes':con.execute("select count(*) from sqlite_schema where type='index' and sql is not null").fetchone()[0],'triggers':con.execute("select count(*) from sqlite_schema where type='trigger'").fetchone()[0],'foreign_key_violations':con.execute('pragma foreign_key_check').fetchall()}))`],{input:schema,encoding:'utf8'})
const migrations=fs.readdirSync('scripts/migrations').filter(name=>/^schema-migration-v1\.\d+\.\d+\.sql$/.test(name)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
const schemaVersion=migrations.at(-1).match(/v([\d.]+)\.sql$/)[1]
const packageVersion=JSON.parse(fs.readFileSync('package.json','utf8')).version
if(packageVersion!==schemaVersion)throw new Error('Package/schema version mismatch: '+packageVersion+' / '+schemaVersion)
console.log(JSON.stringify({package_version:packageVersion,schema_version:schemaVersion,...JSON.parse(result)},null,2))
