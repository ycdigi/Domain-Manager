import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import { database } from './helpers/database.mjs'
const legacy = fs.readFileSync(new URL('./fixtures/schema-v1.23.0.sql', import.meta.url), 'utf8')
// Keep literals and predicates; ignore only layout, keyword case and optional identifier quotes.
const canonicalSql = source => (source.replace(/\bIF NOT EXISTS\b/gi, '').match(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|[a-z_]\w*|\d+|<>|!=|>=|<=|\S/gi) || [])
 .filter(token => !token.startsWith('--') && !token.startsWith('/*'))
 .map(token => token.startsWith("'") ? token : token.replace(/^"|"$/g, '').toLowerCase()).join(' ').replace(/ ;$/, '')

test('upgrading the real v1.15 AI table shape restores current constraints without changing rows or sequences', () => {
 const store=database(),fresh=database()
 try {
  const current=fs.readFileSync(new URL('../schema.sql',import.meta.url),'utf8')
  const oldMigration=fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.15.0.sql',import.meta.url),'utf8')
  const tables=['website_ai_notes','website_ai_note_versions']
  const oldDefinitions=tables.map(name=>oldMigration.match(new RegExp(`CREATE TABLE ${name} \\([\\s\\S]*?\\n\\);`))[0]).join('\n')
  const currentBlock=current.slice(current.indexOf('CREATE TABLE IF NOT EXISTS website_ai_notes ('),current.indexOf('CREATE TABLE IF NOT EXISTS website_operations ('))
  assert.ok(currentBlock.includes('idx_website_ai_notes_site'))
  store.init(current.replace(currentBlock,oldDefinitions+'\n'));fresh.init()
  store.sql("INSERT INTO websites(id,name) VALUES(1,'AI migration'); INSERT INTO website_ai_notes(id,website_id,kind,content,created_at,updated_at,archived_at) VALUES(7,1,'想法说明','Original',NULL,NULL,NULL); INSERT INTO website_ai_note_versions(id,note_id,kind,content,version_no,created_at) VALUES(9,7,'想法说明','Original',1,NULL); INSERT INTO website_ai_notes(id,website_id,kind,content) VALUES(100,1,'AI提示词','Deleted'); INSERT INTO website_ai_note_versions(id,note_id,kind,content,version_no) VALUES(200,7,'想法说明','Deleted',2); DELETE FROM website_ai_note_versions WHERE id=200; DELETE FROM website_ai_notes WHERE id=100;")
  const legacyDefinitions=store.sql("SELECT name,sql FROM sqlite_schema WHERE name IN ('website_ai_notes','website_ai_note_versions') ORDER BY name").map(x=>({...x,sql:canonicalSql(x.sql)}))
  const rows=()=>tables.map(name=>store.sql(`SELECT * FROM ${name} ORDER BY id`))
  const originalRows=rows(),originalSequences=store.sql("SELECT name,seq FROM sqlite_sequence WHERE name IN ('website_ai_notes','website_ai_note_versions') ORDER BY name")
  for(const db of [store,fresh])for(const row of db.sql("SELECT name FROM sqlite_schema WHERE type='trigger' AND name LIKE 'sync_%'"))db.sql(`DROP TRIGGER ${row.name}`)
  const upgrade=fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.38.0.sql',import.meta.url),'utf8')
  store.script('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;\n'+upgrade+'\nCOMMIT;')
  for(const name of tables)assert.deepEqual(store.sql(`PRAGMA table_info(${name})`),fresh.sql(`PRAGMA table_info(${name})`))
  assert.deepEqual(rows(),originalRows)
  assert.deepEqual(store.sql("SELECT name,seq FROM sqlite_sequence WHERE name IN ('website_ai_notes','website_ai_note_versions') ORDER BY name"),originalSequences)
  for(const name of tables)assert.deepEqual(store.sql(`SELECT name,sql FROM sqlite_schema WHERE tbl_name='${name}' AND sql IS NOT NULL ORDER BY name`).map(x=>({...x,sql:canonicalSql(x.sql)})),fresh.sql(`SELECT name,sql FROM sqlite_schema WHERE tbl_name='${name}' AND sql IS NOT NULL ORDER BY name`).map(x=>({...x,sql:canonicalSql(x.sql)})))
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
  assert.deepEqual(store.sql('PRAGMA integrity_check'),[{integrity_check:'ok'}])
  const rollback=fs.readFileSync(new URL('../scripts/rollback/schema-v1.38.0.sql',import.meta.url),'utf8')
  for(const sql of [upgrade,rollback,upgrade]){
   store.script('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;\n'+sql+'\nCOMMIT;')
   assert.deepEqual(rows(),originalRows)
   assert.deepEqual(store.sql("SELECT name,seq FROM sqlite_sequence WHERE name IN ('website_ai_notes','website_ai_note_versions') ORDER BY name"),originalSequences)
   assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
   if(sql===rollback)assert.deepEqual(store.sql("SELECT name,sql FROM sqlite_schema WHERE name IN ('website_ai_notes','website_ai_note_versions') ORDER BY name").map(x=>({...x,sql:canonicalSql(x.sql)})),legacyDefinitions)
  }
  store.sql("INSERT INTO website_ai_notes(website_id,kind,content) VALUES(1,'AI提示词','New'); INSERT INTO website_ai_note_versions(note_id,kind,content,version_no) VALUES(101,'AI提示词','New',1)")
  assert.equal(store.sql("SELECT id FROM website_ai_notes WHERE content='New'")[0].id,101)
  assert.equal(store.sql("SELECT id FROM website_ai_note_versions WHERE content='New'")[0].id,201)
  assert.ok(store.sql('SELECT created_at,updated_at FROM website_ai_notes WHERE id=101')[0].created_at)
  assert.ok(store.sql('SELECT created_at FROM website_ai_note_versions WHERE id=201')[0].created_at)
  assert.throws(()=>store.sql("INSERT INTO website_ai_notes(website_id,kind,content) VALUES(1,'invalid','Rejected')"),/CHECK constraint failed/)
 } finally {store.close();fresh.close()}
})

test('v1.38 preserves deleted-ID high-water marks when both AI tables are empty', () => {
 const store=database();store.init()
 try {
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Empty AI'); INSERT INTO website_ai_notes(id,website_id,kind,content) VALUES(100,1,'想法说明','Delete'); INSERT INTO website_ai_note_versions(id,note_id,kind,content,version_no) VALUES(200,100,'想法说明','Delete',1); DELETE FROM website_ai_note_versions; DELETE FROM website_ai_notes;")
  const migration=fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.38.0.sql',import.meta.url),'utf8')
  for(let attempt=0;attempt<2;attempt++)store.script('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;\n'+migration+'\nCOMMIT;')
  store.sql("INSERT INTO website_ai_notes(website_id,kind,content) VALUES(1,'想法说明','New'); INSERT INTO website_ai_note_versions(note_id,kind,content,version_no) VALUES(101,'想法说明','New',1)")
  assert.equal(store.sql('SELECT id FROM website_ai_notes')[0].id,101)
  assert.equal(store.sql('SELECT id FROM website_ai_note_versions')[0].id,201)
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 } finally {store.close()}
})

test('current failure query can use the monitor partial index without retired states', () => {
 const store = database(); store.init()
 try {
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Failure'),(2,'Healthy'); UPDATE website_monitors SET status=CASE website_id WHEN 1 THEN 'failure' ELSE 'healthy' END")
  assert.deepEqual(store.sql("SELECT website_id FROM website_monitors INDEXED BY idx_monitor_attention WHERE status='failure'"), [{ website_id: 1 }])
 } finally { store.close() }
})

test('v1.37 forward, replay and rollback change only the attention index, never data', () => {
 const store = database(); store.init()
 try {
  const rollback = fs.readFileSync(new URL('../scripts/rollback/schema-v1.37.0.sql', import.meta.url), 'utf8')
  const forward = fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.37.0.sql', import.meta.url), 'utf8')
  const atomic = sql => store.script('BEGIN IMMEDIATE;\n' + sql + '\nCOMMIT;')
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Failure'),(2,'Healthy'),(3,'Pending'),(4,'Unchecked'); UPDATE website_monitors SET status=CASE website_id WHEN 1 THEN 'failure' WHEN 2 THEN 'healthy' WHEN 3 THEN 'pending' ELSE 'unchecked' END")
  const tables = store.sql("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  const rows = () => tables.map(({ name }) => ({ name, rows: store.sql(`SELECT * FROM ${name} ORDER BY rowid`) }))
  const before = rows(), definitions = () => store.sql("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name<>'idx_monitor_attention' ORDER BY type,name")
  const oldDefinitions = definitions()
  for (const sql of [rollback, forward, forward, rollback, forward]) {
   atomic(sql)
   assert.deepEqual(rows(), before)
   assert.deepEqual(definitions(), oldDefinitions)
   assert.deepEqual(store.sql('PRAGMA foreign_key_check'), [])
   assert.deepEqual(store.sql('PRAGMA integrity_check'), [{ integrity_check: 'ok' }])
  }
  assert.deepEqual(store.sql("SELECT website_id FROM website_monitors INDEXED BY idx_monitor_attention WHERE status='failure'"), [{ website_id: 1 }])
  atomic(rollback)
  assert.match(store.sql("SELECT sql FROM sqlite_schema WHERE name='idx_monitor_attention'")[0].sql, /WHERE status IN \('failure','review','incomplete'\)/)
 } finally { store.close() }
})
test('v1.28 preserves membership history, permits repeat removals and can be safely reapplied', () => {
 const store=database()
 try {
  const current=fs.readFileSync(new URL('../schema.sql',import.meta.url),'utf8')
  const old=current.replace("    removed_reason TEXT\n);\nCREATE UNIQUE INDEX IF NOT EXISTS idx_website_batch_members_active ON website_batch_members(batch_id, website_id) WHERE membership_status='active';","    removed_reason TEXT,\n    UNIQUE(batch_id,website_id,membership_status)\n);")
  assert.notEqual(old,current);store.init(old)
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Member'); INSERT INTO website_batches(id,name) VALUES(1,'Batch'); INSERT INTO website_batch_members(id,batch_id,website_id,member_note,membership_status,removed_reason) VALUES(3,1,1,'First','removed','Keep'),(4,1,1,'Second','active',NULL)")
  store.sql("INSERT INTO websites(id,name) VALUES(2,'Sequence'); INSERT INTO website_batch_members(id,batch_id,website_id,membership_status) VALUES(99,1,2,'removed'); DELETE FROM website_batch_members WHERE id=99")
  const sql=fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.28.0.sql',import.meta.url),'utf8')
  store.script(sql);store.script(sql)
  store.sql("UPDATE website_batch_members SET membership_status='removed' WHERE id=4; INSERT INTO website_batch_members(batch_id,website_id,membership_status) VALUES(1,1,'active')")
  assert.deepEqual(store.sql('SELECT id,member_note,removed_reason FROM website_batch_members WHERE id IN (3,4) ORDER BY id'),[{id:3,member_note:'First',removed_reason:'Keep'},{id:4,member_note:'Second',removed_reason:null}])
  assert.equal(store.sql("SELECT COUNT(*) n FROM website_batch_members WHERE membership_status='removed'")[0].n,2)
  assert.equal(store.sql("SELECT id FROM website_batch_members WHERE membership_status='active'")[0].id,100)
  assert.throws(()=>store.sql("INSERT INTO website_batch_members(batch_id,website_id,membership_status) VALUES(1,1,'active')"))
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 } finally {store.close()}
})
test('v1.24 preserves all records while moving counts and primary-domain computer', () => {
  const store = database()
  try {
    store.init(legacy)
    store.sql(`INSERT INTO websites(name,wp_article_count,wp_calculator_count,page_count) VALUES('legacy',8,3,20);
 INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type,computer_name) VALUES(1,'example.com','r','2026-01-01','2027-01-01','网站','Mac Mini YC');
 INSERT INTO provider_accounts(provider,name,login_email) VALUES('github','main','user@example.com'),('cloudflare','main','cf@example.com');
 INSERT INTO provider_resources(account_id,provider,name) VALUES(1,'github','repo'),(2,'cloudflare','zone');
 INSERT INTO website_resources(website_id,resource_id,role,is_primary,memo) VALUES(1,1,'代码仓库',1,'preserve primary'),(1,1,'历史关联',0,'preserve duplicate'),(1,2,'DNS/CDN',0,'dns');
 INSERT INTO provider_credentials(account_id,label,ciphertext,status) VALUES(1,'main','encrypted','有效');`)
    store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.24.0.sql', import.meta.url), 'utf8'))
    assert.deepEqual(store.sql('SELECT calculator_count,article_count,page_count,computer_name FROM websites'), [
      { calculator_count: 3, article_count: 8, page_count: 20, computer_name: 'Mac Mini YC' }
    ])
    assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_resources')[0].n, 3)
    assert.equal(store.sql("SELECT memo FROM website_resources WHERE role='历史关联'")[0].memo, 'preserve duplicate')
    assert.equal(store.sql('SELECT is_default FROM provider_credentials')[0].is_default, 1)
    assert.deepEqual(store.sql('PRAGMA foreign_key_check'), [])
    store.sql('UPDATE websites SET article_count=12 WHERE id=1')
    assert.equal(store.sql('SELECT wp_article_count FROM websites')[0].wp_article_count, 12)
    assert.equal(
      store.sql("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0].n,
      23
    )
  } finally {
    store.close()
  }
})

test('v1.25 migrates account ownership links without keeping placeholder deployment resources', () => {
  const store = database()
  try {
    store.init(fs.readFileSync(new URL('./fixtures/schema-v1.24.0.sql', import.meta.url), 'utf8'))
    store.sql(`INSERT INTO websites(name) VALUES('one'),('two');
INSERT INTO provider_accounts(provider,name) VALUES('vhost','SiteGround');
INSERT INTO provider_resources(account_id,provider,name,identifier) VALUES(1,'vhost','account placeholder','account:1');
INSERT INTO website_resources(website_id,resource_id,role,is_primary,memo) VALUES(1,1,'托管',1,'owner'),(2,1,'其他',0,'note');`)
    store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.25.0.sql', import.meta.url), 'utf8'))
    assert.deepEqual(store.sql('SELECT website_id,account_id,memo FROM website_accounts ORDER BY website_id'), [{website_id:1,account_id:1,memo:'owner'},{website_id:2,account_id:1,memo:'note'}])
    assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_resources')[0].n,0)
    assert.equal(store.sql('SELECT COUNT(*) AS n FROM provider_resources')[0].n,0)
    assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
  } finally { store.close() }
})

test('v1.26 removes retired structures while preserving canonical values and matching a fresh database', () => {
 const store=database();const fresh=database()
 try {
  store.init(fs.readFileSync(new URL('./fixtures/schema-v1.24.0.sql',import.meta.url),'utf8'))
  store.sql(`INSERT INTO websites(name,industry,wp_article_count,wp_calculator_count,page_count,computer_name) VALUES('kept','电气/工程',8,3,20,'Workstation');
INSERT INTO domains(website_id,domain,registrar,registrar_date,expiry_date,service_type,computer_name) VALUES(1,'example.com','r','2026-01-01','2027-01-01','网站','Old computer');
INSERT INTO website_monitor_checks(website_id,domain,checked_at,outcome,reason,response_ms,final_url,content_complete) VALUES(1,'example.com','2026-11-20T00:00:00Z','review','title_changed',10,'https://example.com',0);
UPDATE website_monitors SET status='review',reason='title_changed',consecutive_failures=2;
CREATE TABLE alertcfg(id INTEGER PRIMARY KEY,tg_token TEXT);`)
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.25.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.26.0.sql',import.meta.url),'utf8'))
  assert.deepEqual(store.sql('SELECT article_count,calculator_count,page_count,computer_name,industry FROM websites'),[{article_count:8,calculator_count:3,page_count:20,computer_name:'Workstation',industry:'其他'}])
  assert.equal(store.sql('SELECT COUNT(*) AS n FROM website_monitor_checks')[0].n,0)
  assert.deepEqual(store.sql('SELECT status,reason,consecutive_failures FROM website_monitors'),[{status:'unchecked',reason:null,consecutive_failures:0}])
  assert.equal(store.sql("SELECT count(*) AS n FROM sqlite_schema WHERE name='alertcfg' OR name LIKE 'trg_counts_%'")[0].n,0)
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.27.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.28.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.29.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.30.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.31.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.32.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.33.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.34.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.35.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.36.0.sql',import.meta.url),'utf8'))
  store.script('BEGIN IMMEDIATE;\n'+fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.37.0.sql',import.meta.url),'utf8')+'\nCOMMIT;')
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.39.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.40.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.41.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.42.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.43.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.44.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.45.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.46.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.47.0.sql',import.meta.url),'utf8'))
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.48.0.sql',import.meta.url),'utf8'))
  fresh.init()
  const structure=db=>db.sql("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(({name})=>({name,columns:db.sql(`PRAGMA table_info(${name})`).map(({cid,...column})=>column).sort((a,b)=>a.name.localeCompare(b.name)),foreignKeys:db.sql(`PRAGMA foreign_key_list(${name})`).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))}))
  assert.deepEqual(structure(store),structure(fresh))
  const indexes=db=>db.sql("SELECT name,tbl_name,sql FROM sqlite_schema WHERE type='index' AND sql IS NOT NULL ORDER BY name").map(row=>({...row,sql:canonicalSql(row.sql),columns:db.sql(`PRAGMA index_xinfo(${row.name})`),unique:db.sql(`PRAGMA index_list(${row.tbl_name})`).find(index=>index.name===row.name).unique}))
  assert.deepEqual(indexes(store),indexes(fresh))
  const triggers=db=>db.sql("SELECT name,sql FROM sqlite_schema WHERE type='trigger' ORDER BY name").map(row=>({...row,sql:canonicalSql(row.sql)}))
  assert.deepEqual(triggers(store),triggers(fresh))
  const automatic=db=>db.sql("SELECT name,tbl_name FROM sqlite_schema WHERE type='index' AND sql IS NULL ORDER BY tbl_name,name").map(row=>({table:row.tbl_name,columns:db.sql(`PRAGMA index_xinfo(${row.name})`).map(({seqno,cid,...column})=>column)})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))
  assert.deepEqual(automatic(store),automatic(fresh))
  for(const db of [store,fresh]){
   db.sql("INSERT INTO websites(id,name) VALUES(5000,'Constraint check')")
   assert.deepEqual(db.sql('SELECT status,domain FROM website_monitors WHERE website_id=5000'),[{status:'unchecked',domain:null}])
   for(const status of ['review','incomplete'])assert.throws(()=>db.sql('UPDATE website_monitors SET status=? WHERE website_id=5000',[status]),/CHECK constraint failed/)
   db.sql("INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(5000,5000,'behavior.test','local','2026-01-01','2027-01-01','网站')")
   db.sql("UPDATE website_monitors SET status='failure',reason='timeout',title='old',lease_token='lease' WHERE website_id=5000; INSERT INTO website_monitor_incidents(website_id,domain,reason,opened_at,last_seen_at) VALUES(5000,'behavior.test','timeout','2026-01-01','2026-01-01')")
   const version=db.sql('SELECT config_version FROM website_monitors WHERE website_id=5000')[0].config_version
   db.sql("UPDATE domains SET domain='changed.test' WHERE id=5000")
   assert.deepEqual(db.sql('SELECT status,domain,title,lease_token,config_version FROM website_monitors WHERE website_id=5000'),[{status:'unchecked',domain:'changed.test',title:null,lease_token:null,config_version:version+1}])
   assert.ok(db.sql('SELECT resolved_at FROM website_monitor_incidents WHERE website_id=5000')[0].resolved_at)
   assert.throws(()=>db.sql('DELETE FROM domains WHERE id=5000'),/website_requires_domain/)
   db.sql("INSERT INTO provider_accounts(id,provider,name) VALUES(5000,'github','Constraint'); INSERT INTO provider_credentials(account_id,label,ciphertext,is_default) VALUES(5000,'First','synthetic',1)")
   assert.throws(()=>db.sql("INSERT INTO provider_credentials(account_id,label,ciphertext,is_default) VALUES(5000,'Duplicate','synthetic',1)"),/UNIQUE constraint failed/)
   assert.deepEqual(db.sql('PRAGMA foreign_key_check'),[])
   assert.deepEqual(db.sql('PRAGMA integrity_check'),[{integrity_check:'ok'}])
  }
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 }finally{store.close();fresh.close()}
})

test('v1.29 adds maintenance destinations while preserving websites and encrypted credentials',()=>{
 const store=database()
 try{
  const current=fs.readFileSync(new URL('../schema.sql',import.meta.url),'utf8')
  store.init(current.replace('    github_push_url TEXT,\n    wp_login_url TEXT,\n',''))
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Keep'); INSERT INTO provider_accounts(id,provider,name) VALUES(1,'github','Main'); INSERT INTO provider_credentials(account_id,label,ciphertext,is_default) VALUES(1,'Default','encrypted-original',1)")
  store.script(fs.readFileSync(new URL('../scripts/migrations/schema-migration-v1.29.0.sql',import.meta.url),'utf8'))
  assert.deepEqual(store.sql('SELECT name,github_push_url,wp_login_url FROM websites'),[{name:'Keep',github_push_url:null,wp_login_url:null}])
  assert.equal(store.sql('SELECT ciphertext FROM provider_credentials')[0].ciphertext,'encrypted-original')
  assert.deepEqual(store.sql('PRAGMA foreign_key_check'),[])
 }finally{store.close()}
})
