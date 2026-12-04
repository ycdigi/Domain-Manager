import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const environment = process.argv[2] || 'production'
assert(['production', 'preview'].includes(environment), 'Use production or preview')
const database = environment === 'production' ? 'domains-db' : 'domains-db-preview'
const requiredTables = [...fs.readFileSync('schema.sql', 'utf8').matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(match => match[1])
const queries = [
  "SELECT name FROM sqlite_schema WHERE type='table'",
  'PRAGMA table_info(websites)', 'PRAGMA table_info(prompts)', 'PRAGMA table_info(prompt_categories)',
  'PRAGMA index_list(prompts)', 'PRAGMA foreign_key_check',
  'SELECT (SELECT COUNT(*) FROM websites) AS websites, (SELECT COUNT(*) FROM domains) AS domains, (SELECT COUNT(*) FROM provider_credentials) AS credentials, (SELECT COUNT(*) FROM prompts) AS prompts, (SELECT COUNT(*) FROM prompt_categories) AS prompt_categories',
  'PRAGMA table_info(website_top_page_snapshots)', 'PRAGMA index_list(website_top_page_snapshots)', 'PRAGMA table_info(domain_seo_snapshots)', 'PRAGMA index_list(domain_seo_snapshots)', 'PRAGMA table_info(website_search_snapshots)', 'PRAGMA index_list(website_search_snapshots)', 'PRAGMA table_info(monitor_runner)', 'PRAGMA index_list(website_monitors)', 'PRAGMA index_list(websites)',
  "SELECT sql FROM sqlite_schema WHERE type='index' AND name='idx_monitor_attention'",
  'PRAGMA table_info(website_ai_notes)', 'PRAGMA table_info(website_ai_note_versions)',
  "SELECT name,sql FROM sqlite_schema WHERE name IN ('website_ai_notes','website_ai_note_versions','idx_website_ai_notes_site','idx_website_ai_note_versions_note') ORDER BY name",
  'PRAGMA table_info(website_articles)', 'PRAGMA index_list(website_articles)', 'PRAGMA index_info(idx_website_articles_history)', 'PRAGMA index_info(idx_website_articles_all)',
  'PRAGMA table_info(website_keyword_snapshots)', 'PRAGMA index_list(website_keyword_snapshots)', 'PRAGMA index_info(idx_website_keywords_history)',
  'PRAGMA table_info(website_keyword_reports)', 'PRAGMA table_info(website_keyword_entries)',
  'SELECT COUNT(*) pending FROM website_keyword_snapshots WHERE report_id IS NULL',
  'SELECT COUNT(*) invalid FROM website_keyword_reports report WHERE keyword_count<>(SELECT COUNT(*) FROM website_keyword_entries WHERE report_id=report.id) OR page_count<>(SELECT COUNT(*) FROM (SELECT page_offset,page_limit FROM website_keyword_snapshots WHERE report_id=report.id GROUP BY page_offset,page_limit))',
  'PRAGMA table_info(domains)', 'PRAGMA table_info(website_tasks)', 'PRAGMA index_list(website_tasks)',
  "SELECT name FROM sqlite_schema WHERE type='trigger' AND (name LIKE 'guard_%' OR name LIKE 'deduplicate_gsc_days_%' OR name='clear_inactive_collections')"
]
queries.push("SELECT name FROM sqlite_schema WHERE name IN ('jobs','job_attempts','job_locks','ops_incidents','archive_objects','service_state','idx_jobs_live_resource','idx_jobs_dispatch','idx_keyword_reports_retention')",'PRAGMA table_info(website_gsc_query_reports)')
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', database, '--remote', '--config', 'wrangler.monitor.jsonc', '--env', environment, '--command', queries.join(';'), '--json', '--yes'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 })
if (result.status !== 0) { process.stderr.write(result.stderr || result.stdout); process.exit(result.status || 1) }
const rows = JSON.parse(result.stdout)
assert.equal(rows.length, queries.length, 'D1 did not return all verification results')
const tables = new Set(rows[0].results.map(row => row.name))
for (const name of requiredTables) assert(tables.has(name), `Missing table: ${name}`)
for (const [index, names] of [[1, ['github_push_url', 'wp_login_url', 'stage', 'new_site_override']], [2, ['id', 'category_id', 'title', 'content', 'is_favorite', 'created_at', 'updated_at']], [3, ['id', 'name', 'created_at', 'updated_at']], [7, ['website_id', 'recorded_date', 'pages_json', 'gsc_json', 'gsc_saved_at']]]) {
  const actual = new Set(rows[index].results.map(row => row.name))
  for (const name of names) assert(actual.has(name), `Missing column: ${name}`)
}
assert(rows[4].results.some(row => row.name === 'idx_prompts_category_title' && row.unique === 1), 'Prompt identity unique index missing')
assert.deepEqual(rows[5].results, [], 'Foreign key violations found')
assert(rows[8].results.some(row => row.name === 'idx_top_pages_gsc_saved'), 'GSC receipt index missing')
assert(rows[10].results.some(row=>row.name==='idx_domain_seo_latest'),'Ahrefs latest index missing')
for(const column of ['domain_id','domain','source','organic_keywords','metrics_json','captured_at','saved_at'])assert(rows[9].results.some(row=>row.name===column),`Ahrefs column missing: ${column}`)
for(const column of ['website_id','domain','query','scope','estimated_count','source_url','captured_at','saved_at'])assert(rows[11].results.some(row=>row.name===column),`Site history column missing: ${column}`)
for(const name of ['idx_website_search_latest','idx_website_search_history'])assert(rows[12].results.some(row=>row.name===name),`Site history index missing: ${name}`)
for (const name of ['next_favicon_scan_at','next_prune_at']) assert(rows[13].results.some(row=>row.name===name), `Runner field missing: ${name}`)
assert(rows[14].results.some(row=>row.name==='idx_monitor_attention'), 'Monitor attention index missing')
assert(rows[15].results.some(row=>row.name==='idx_websites_due_action'), 'Due action index missing')
assert(/WHERE\s+status\s*=\s*'failure'\s*$/i.test(rows[16].results[0]?.sql || ''), 'Monitor attention predicate differs from v1.37')
for (const [index, names] of [[17, ['created_at','updated_at']], [18, ['created_at']]]) {
  for (const name of names) assert.equal(rows[index].results.find(row=>row.name===name)?.dflt_value?.toUpperCase(), 'CURRENT_TIMESTAMP', `AI timestamp default missing: ${name}; apply v1.38`)
}
for (const name of ['idx_website_ai_notes_site','idx_website_ai_note_versions_note']) assert(rows[19].results.some(row=>row.name===name), `AI index missing: ${name}; apply v1.38`)
for (const name of ['website_ai_notes','website_ai_note_versions']) assert(/CHECK\s*\(\s*kind\s+IN\s*\(\s*'AI提示词'\s*,\s*'想法说明'\s*\)\s*\)/i.test(rows[19].results.find(row=>row.name===name)?.sql || ''), `AI kind CHECK missing: ${name}; apply v1.38`)
for(const name of ['id','website_id','title','markdown','content_hash','created_at'])assert(rows[20].results.some(row=>row.name===name),`Article column missing: ${name}; apply v1.39`)
assert(rows[21].results.some(row=>row.name==='idx_website_articles_history'),'Article history index missing; apply v1.39')
assert(rows[21].results.some(row=>row.unique===1),'Article deduplication index missing; apply v1.39')
assert.deepEqual(rows[22].results.map(row=>row.name),['website_id','id','title','created_at'],'Article site covering index missing; apply v1.39')
assert.deepEqual(rows[23].results.map(row=>row.name),['id','website_id','title','created_at'],'Article global covering index missing; apply v1.39')
for(const name of ['id','website_id','domain','scope','report_date','country','row_count','page_offset','page_limit','source_url','rows_json','content_hash','captured_at','saved_at'])assert(rows[24].results.some(row=>row.name===name),`Keyword snapshot column missing: ${name}; apply v1.40`)
assert(rows[25].results.some(row=>row.unique===1),'Keyword snapshot deduplication index missing; apply v1.40')
assert.deepEqual(rows[26].results.map(row=>row.name),['website_id','id','domain','report_date','country','row_count','page_offset','page_limit','captured_at','saved_at'],'Keyword metadata covering index missing; apply v1.40')
assert(rows[24].results.some(row=>row.name==='report_id'),'Keyword snapshot report association missing; apply v1.41')
for(const name of ['website_id','domain','scope','report_date','keyword_count','page_count'])assert(rows[27].results.some(row=>row.name===name),'Keyword report column missing: '+name)
for(const name of ['report_id','country','keyword_key','position','captured_at','source_hash'])assert(rows[28].results.some(row=>row.name===name),'Keyword entry column missing: '+name)
assert.equal(rows[29].results[0].pending,0,'Keyword backfill pending; rerun v1.41')
assert.equal(rows[30].results[0].invalid,0,'Keyword aggregate counts differ')
for(const name of ['dns_config','renewal_price','renewal_currency','renewal_period_months','renewal_price_checked_date'])assert(rows[31].results.some(row=>row.name===name),'Domain renewal column missing: '+name+'; apply v1.42 before deployment')
assert(rows[32].results.some(row=>row.name==='article_request_id'),'Article task identity missing; apply v1.43 before deployment')
assert(rows[33].results.some(row=>row.name==='idx_website_article_task'&&row.unique===1),'Article task deduplication index missing; apply v1.43 before deployment')
for(const name of ['clear_inactive_collections','deduplicate_gsc_days_insert','deduplicate_gsc_days_update',...['website_keyword_snapshots','website_keyword_reports','website_keyword_entries','website_top_page_snapshots','website_search_snapshots','domain_seo_snapshots'].flatMap(table=>['insert','update'].map(op=>'guard_'+table+'_'+op))])assert(rows[34].results.some(row=>row.name===name),'Collection guard missing: '+name+'; apply v1.44 before deployment')
for(const name of ['jobs','job_attempts','job_locks','ops_incidents','archive_objects','service_state','idx_jobs_live_resource','idx_jobs_dispatch','idx_keyword_reports_retention'])assert(rows[35].results.some(row=>row.name===name),'Operational schema missing: '+name+'; apply v1.47')
for(const name of ['seo_evidence_json','target_url'])assert(rows[32].results.some(row=>row.name===name),'Query task evidence missing: '+name+'; apply v1.46')
for(const name of ['scope','period_start','period_end'])assert(rows[36].results.some(row=>row.name===name),'GSC Query schema missing: '+name+'; apply v1.45')
const expectedSync=[...fs.readFileSync('schema.sql','utf8').matchAll(/CREATE TRIGGER IF NOT EXISTS (sync_\w+)/g)].map(match=>match[1])
const syncCheck=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','execute',database,'--remote','--config','wrangler.monitor.jsonc','--env',environment,'--command',"SELECT name FROM sqlite_schema WHERE type='trigger' AND name LIKE 'sync_%'",'--json','--yes'],{encoding:'utf8'})
assert.equal(syncCheck.status,0,'Replica trigger inspection failed');const actualSync=new Set(JSON.parse(syncCheck.stdout)[0].results.map(row=>row.name));for(const name of expectedSync)assert(actualSync.has(name),'Replica trigger missing: '+name)
console.log(JSON.stringify({ schema_version:'1.48.0', environment, database, required_tables: requiredTables.length, schema: 'ok', foreign_keys: 'ok', counts: rows[6].results[0] }, null, 2))
