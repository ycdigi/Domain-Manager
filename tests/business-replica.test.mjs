import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
test('sync versions observe insert update delete and pages reject changing versions without leaking credentials',async()=>{
 const store=database();store.init()
 try{
 const {syncManifest,syncPage}=await server.ssrLoadModule('/functions/domain/business-sync.ts')
 let m=await syncManifest(store.db);assert.ok(!m.tables.provider_credentials)
 const v=m.tables.websites.version
 store.sql("INSERT INTO websites(id,name) VALUES(1,'One')")
 m=await syncManifest(store.db);assert.ok(m.tables.websites.version>v)
 const p=await syncPage(store.db,'websites',m.tables.websites.version,0)
 assert.equal(p.rows[0].name,'One');assert.equal(p.next,null)
 store.sql("UPDATE websites SET name='Two' WHERE id=1")
 await assert.rejects(()=>syncPage(store.db,'websites',m.tables.websites.version,0),/changed/)
 m=await syncManifest(store.db);store.sql('DELETE FROM websites WHERE id=1');assert.ok((await syncManifest(store.db)).tables.websites.version>m.tables.websites.version)
 await assert.rejects(()=>syncPage(store.db,'provider_credentials',1,0),/table/)
 store.sql("INSERT INTO provider_accounts(id,provider,name,memo) VALUES(1,'github','A','ghp_abcdefghijklmnopqrstuvwxyz123456')")
 m=await syncManifest(store.db);assert.equal((await syncPage(store.db,'provider_accounts',m.tables.provider_accounts.version,0)).rows[0].memo,'')
 }finally{store.close()}
})
test('overview includes zero GSC totals, excludes absent data and compares only current primary domain',async()=>{
 const store=database();store.init()
 try{
 store.sql("INSERT INTO websites(id,name) VALUES(1,'GSC zero'),(2,'No GSC'); INSERT INTO domains(id,website_id,domain,is_primary,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'example.test',1,'r','2026-01-01','2027-01-01','网站')")
 const gsc={property:'https://example.test/',period_start:'2026-11-01',period_end:'2026-11-28',summary:{clicks:0,impressions:0,ctr:0,position:null},daily:[]}
 store.sql("INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at) VALUES(1,'2026-12-04','[]',?,'2026-12-04T00:00:00Z')",[JSON.stringify(gsc)])
 for(const [id,domain,dr,words,date]of [[1,'example.test',10,100,'2026-11-01'],[2,'example.test',12,80,'2026-11-20'],[3,'old.test',99,999,'2026-12-01']])store.sql('INSERT INTO domain_seo_snapshots(id,domain_id,domain,source,organic_keywords,metrics_json,captured_at,saved_at) VALUES(?,1,?,\'ahrefs\',?,?,?,?)',[id,domain,words,JSON.stringify({dr}),date+'T00:00:00Z',date+'T00:00:00Z'])
 const {websiteOverview}=await server.ssrLoadModule('/functions/domain/website-overview.ts'),rows=await websiteOverview(store.db)
 assert.equal(rows.length,1);assert.equal(rows[0].gsc.summary.clicks,0);assert.equal(rows[0].seo.dr,12);assert.equal(rows[0].seo.previous_dr,10);assert.equal(rows[0].seo.keywords,80);assert.equal(rows[0].seo.previous_keywords,100)
 }finally{store.close()}
})
test('replica schema metadata stays aligned with exported business columns and foreign keys',async()=>{
 const store=database();store.init()
 try{const {syncManifest}=await server.ssrLoadModule('/functions/domain/business-sync.ts'),manifest=await syncManifest(store.db)
 for(const [name,info]of Object.entries(manifest.tables)){
  const actual=Object.fromEntries(store.sql(`PRAGMA table_info(${name})`).map(row=>[row.name,row.type]))
  assert.deepEqual(info.types,Object.fromEntries(info.columns.map(col=>[col,actual[col]])),name)
  assert.deepEqual(info.foreignKeys,store.sql(`PRAGMA foreign_key_list(${name})`).filter(f=>info.columns.includes(f.from)&&manifest.tables[f.table]).map(f=>({table:f.table,from:f.from,to:f.to})),name)
 }
 }finally{store.close()}
})
