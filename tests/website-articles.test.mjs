import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const setup=async()=>{
 const store=database();store.init();store.sql("INSERT INTO websites(id,name) VALUES(1,'First'),(2,'Second')")
 const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
 const list=await server.ssrLoadModule('/functions/api/websites/[id]/articles/index.ts'),detail=await server.ssrLoadModule('/functions/api/websites/[id]/articles/[article_id].ts')
 const ctx=(id='1',body,articleId='1',query='')=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id,article_id:articleId},request:new Request('https://example.test/api'+query,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})})})
 return {store,list,detail,ctx}
}
test('articles keep full raw Markdown, deduplicate retries per website and isolate history',async()=>{
 const {store,list,detail,ctx}=await setup()
 try{
  const body={title:'Article',markdown:'  # Article\n\n原文 [22]\n'+'body '.repeat(1500)}
  const started=Date.now(),created=await list.onRequestPost(ctx('1',body));assert.equal(created.status,201)
  const saved=(await created.json()).data;assert.equal(saved.markdown,undefined);assert.equal(saved.char_count,undefined)
  assert.equal(store.sql('SELECT markdown FROM website_articles WHERE id=?',[saved.id])[0].markdown,body.markdown)
  const confirmed=Date.parse(saved.created_at.replace(' ','T')+'Z');assert.ok(confirmed>=started-1000&&confirmed<=Date.now())
  assert.equal((await list.onRequestPost(ctx('1',body))).status,200)
  assert.equal((await list.onRequestPost(ctx('2',body))).status,201)
  const page=(await (await list.onRequestGet(ctx())).json()).data
  assert.equal(page.items.length,1);assert.equal(page.items[0].markdown,undefined);assert.equal(page.has_more,false)
  assert.equal((await (await detail.onRequestGet(ctx('1',undefined,String(saved.id)))).json()).data.markdown,body.markdown)
  assert.equal((await detail.onRequestGet(ctx('2',undefined,String(saved.id)))).status,404)
  assert.equal(store.sql('SELECT COUNT(*) n FROM website_articles')[0].n,2)
  store.sql('DELETE FROM websites WHERE id=1')
  assert.equal(store.sql('SELECT COUNT(*) n FROM website_articles WHERE website_id=1')[0].n,0)
  assert.equal(store.sql('SELECT COUNT(*) n FROM website_articles WHERE website_id=2')[0].n,1)
 }finally{store.close()}
})
test('article boundaries reject malformed input, missing websites and unauthorized requests',async()=>{
 const {store,list,ctx}=await setup()
 try{
  for(const body of [null,[],{title:'',markdown:'x'},{title:'x',markdown:' '},{title:'x',markdown:'x'.repeat(500001)},{title:'x',markdown:'x',website_id:2},{title:'x',markdown:'x',created_at:'2000-01-01'},{title:'x',markdown:'x',recorded_date:'2000-01-01'}])assert.equal((await list.onRequestPost(ctx('1',body))).status,400,JSON.stringify(body)?.slice(0,60))
  assert.equal((await list.onRequestPost(ctx('1','{broken'))).status,400)
  assert.equal((await list.onRequestPost(ctx('999',{title:'x',markdown:'x'}))).status,404)
  assert.equal((await list.onRequestGet(ctx('1',undefined,'1','?before=oops'))).status,400)
  const unsigned=ctx();unsigned.request=new Request('https://example.test/api');assert.equal((await list.onRequestGet(unsigned)).status,401)
  assert.equal(store.sql('SELECT COUNT(*) n FROM website_articles')[0].n,0)
 }finally{store.close()}
})
test('article dates use the confirmation timestamp in Shanghai, not the browser timezone or article text',async()=>{
 const {articleDate}=await server.ssrLoadModule('/shared/website-articles.ts')
 assert.equal(articleDate('2026-12-02 15:59:59'),'2026-12-02')
 assert.equal(articleDate('2026-12-02 16:00:00'),'2026-12-03')
 assert.equal(articleDate('2026-12-02T16:00:00Z'),'2026-12-03')
 assert.equal(articleDate('2026-12-03T00:00:00+08:00'),'2026-12-03')
})
test('article history uses a bounded cursor without loading full bodies',async()=>{
 const {store,list,ctx}=await setup()
 try{
  for(let index=1;index<=23;index++)await list.onRequestPost(ctx('1',{title:'Article '+index,markdown:'# '+index}))
  const first=(await (await list.onRequestGet(ctx())).json()).data
  assert.equal(first.items.length,20);assert.equal(first.has_more,true)
  assert.deepEqual(Object.keys(first.items[0]).sort(),['created_at','id','title','website_id'])
  const second=(await (await list.onRequestGet(ctx('1',undefined,'1','?before='+first.items.at(-1).id))).json()).data
  assert.equal(second.items.length,3);assert.equal(second.has_more,false)
  assert.equal(new Set([...first.items,...second.items].map(row=>row.id)).size,23)
 }finally{store.close()}
})
test('global article listing filters websites and pages using covering indexes without reading bodies',async()=>{
 const {store,list,ctx}=await setup()
 try{
  const global=await server.ssrLoadModule('/functions/api/articles/index.ts')
  for(let index=1;index<=23;index++)await list.onRequestPost(ctx(index%2?'1':'2',{title:'Article '+index,markdown:'# '+index}))
  const context=ctx(),queries=[],prepare=store.db.prepare
  context.env.DB={...store.db,prepare(sql){queries.push(sql);return prepare(sql)}}
  const first=(await (await global.onRequestGet(context)).json()).data
  assert.equal(first.items.length,20);assert.equal(first.has_more,true)
  assert.deepEqual(Object.keys(first.items[0]).sort(),['created_at','id','title','website_id'])
  const next=(await (await global.onRequestGet(ctx('1',undefined,'1','?before='+first.items.at(-1).id))).json()).data
  assert.equal(next.items.length,3);assert.equal(next.has_more,false)
  assert.equal(new Set([...first.items,...next.items].map(row=>row.id)).size,23)
  const filtered=(await (await global.onRequestGet(ctx('1',undefined,'1','?website_id=2'))).json()).data
  assert.equal(filtered.items.length,11);assert.ok(filtered.items.every(row=>row.website_id===2))
  for(const sql of queries){assert.doesNotMatch(sql,/markdown|content_hash|COUNT\s*\(/i);assert.match(sql,/LIMIT 21/)}
  for(const [sql,values] of [[queries[0],[]],['SELECT id,website_id,title,created_at FROM website_articles WHERE website_id=? AND id<? ORDER BY id DESC LIMIT 21',[2,100]]]){
   const plan=store.sql('EXPLAIN QUERY PLAN '+sql,values).map(row=>row.detail).join(' ')
   assert.match(plan,/COVERING INDEX/);assert.doesNotMatch(plan,/TEMP B-TREE/)
  }
  for(const query of ['?website_id=0','?website_id=no','?before=-1','?before=1.5','?before=9007199254740992'])assert.equal((await global.onRequestGet(ctx('1',undefined,'1',query))).status,400)
  const unsigned=ctx();unsigned.request=new Request('https://example.test/api/articles');assert.equal((await global.onRequestGet(unsigned)).status,401)
 }finally{store.close()}
})
test('article migration matches the fresh schema and preserves history through backup restore',async()=>{
 const store=database();store.init()
 try{
  const expected=store.sql('PRAGMA table_info(website_articles)');assert.ok(expected.length)
  const expectedIndexes=store.sql("SELECT name,sql FROM sqlite_master WHERE type='index' AND tbl_name='website_articles' ORDER BY name")
  store.sql('DROP TABLE website_articles');store.script(readFileSync('scripts/migrations/schema-migration-v1.39.0.sql','utf8'))
  assert.deepEqual(store.sql('PRAGMA table_info(website_articles)'),expected)
  assert.deepEqual(store.sql("SELECT name,sql FROM sqlite_master WHERE type='index' AND tbl_name='website_articles' ORDER BY name"),expectedIndexes)
  const {restoreBackup,exportBackup}=await server.ssrLoadModule('/functions/domain/backup-restore.ts')
  const {articleHash}=await server.ssrLoadModule('/shared/website-articles.ts'),markdown='# Saved\n\n**Full** [22]'
  const row={id:5,website_id:1,title:'Saved',markdown,content_hash:await articleHash(markdown),created_at:'2026-12-03T00:00:00Z'}
  const input={format_version:1,websites:[{id:1,name:'First'}],domains:[{id:1,website_id:1,domain:'example.test',registrar:'r',registrar_date:'2026-01-01',expiry_date:'2027-01-01',service_type:'网站',is_primary:1}],website_articles:[row]}
  for(let attempt=0;attempt<2;attempt++)assert.equal((await restoreBackup(store.db,input)).status,200)
  store.script(readFileSync('scripts/migrations/schema-migration-v1.39.0.sql','utf8'))
  assert.deepEqual((await exportBackup(store.db)).website_articles,[row])
  store.init();assert.equal((await restoreBackup(store.db,{...input,website_articles:[{...row,content_hash:'bad'}]})).status,400)
  assert.equal(store.sql('SELECT COUNT(*) n FROM websites')[0].n,0)
 }finally{store.close()}
})
test('extension bridge allows only article listing, cursor, detail and explicit creation',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),state={connection:{origin:'https://example.test',token:'session'}},requests=[]
 const bridge=createBridge({storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values)}}},async(url,options)=>{requests.push([url,options]);return Response.json({data:{items:[],has_more:false}})})
 for(const path of ['/api/websites/1/articles','/api/websites/1/articles?before=20','/api/websites/1/articles/5'])await bridge({type:'API',method:'GET',path})
 await bridge({type:'API',method:'POST',path:'/api/websites/1/articles',body:{title:'Title',markdown:'# Full'}})
 assert.equal(requests.length,4)
 for(const [method,path] of [['DELETE','/api/websites/1/articles/5'],['POST','/api/websites/1/articles/5'],['GET','/api/websites/1/articles?website_id=2'],['GET','/api/websites/1/articles/5/other']])await assert.rejects(bridge({type:'API',method,path}),/不支持的接口/)
})
