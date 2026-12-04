import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
import { database } from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const transport=()=>{
 const state={connection:{origin:'https://example.test',token:'session'}}
 const reads=[]
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async keys=>{for(const key of Array.isArray(keys)?keys:[keys])delete state[key]}}},tabs:{query:async()=>[{id:1,url:'https://example.test/article',title:'Example article'}]}}
 return {state,reads,browser,fetcher:async(url,options)=>{reads.push([url,options]);return Response.json({status:200,data:{id:1,name:'Example',tasks:[],domains:[]}})}}
}
test('prompt deletion is allowed only for a specific item and removes its local full copy and draft',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.state.draftOwner='owner';t.state.promptLibrary={owner:'owner',version:1,revision:'a'.repeat(64),checked_at:Date.now(),items:[{id:9,content:'remove'},{id:10,content:'keep'}]}
 t.state.toolDrafts={'prompts:global':{version:1,edits:{9:{content:'draft'},10:{content:'keep draft'}},selectedId:9}}
 const bridge=createBridge(t.browser,async()=>Response.json({data:null}))
 await bridge({type:'API',path:'/api/prompts/9',method:'DELETE'})
 assert.deepEqual(t.state.promptLibrary.items,[{id:10,content:'keep'}]);assert.equal(t.state.promptLibrary.checked_at,0)
 assert.equal(t.state.toolDrafts['prompts:global'].edits[9],undefined);assert.equal(t.state.toolDrafts['prompts:global'].edits[10].content,'keep draft');assert.equal(t.state.toolDrafts['prompts:global'].selectedId,null)
 await assert.rejects(bridge({type:'API',path:'/api/prompts',method:'DELETE'}),/不支持/)
})
test('stage options and successful stage edits stay cached without a website refetch',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),{siteOptions}=await server.ssrLoadModule('/extension/src/model.ts'),t=transport()
 assert.deepEqual(siteOptions([{id:1,domains:['example.test'],stage:'增长',name:'private'}]),[{id:1,domains:['example.test'],stage:'增长'}])
 t.state.sites={origin:'https://example.test',saved_at:Date.now(),items:[{id:1,domains:['example.test'],stage:'增长'},{id:2,domains:['second.test'],stage:'验证'}]}
 const bridge=createBridge(t.browser,t.fetcher)
 await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{stage:'下降'}})
 assert.equal((await bridge({type:'SITES'}))[0].stage,'下降')
 assert.equal(t.state.sites.items[1].stage,'验证');assert.equal(t.reads.length,1)
})
test('website cache accepts current string domains and rejects old objects without rewriting storage',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.state.sites={origin:'https://example.test',saved_at:Date.now(),items:[{id:1,domains:[{domain:'example.test',is_primary:1}]}]}
 const before=structuredClone(t.state.sites),bridge=createBridge(t.browser,t.fetcher)
 await assert.rejects(bridge({type:'SITES'}),/域名.*格式/)
 assert.deepEqual(t.state.sites,before);assert.equal(t.reads.length,0)
})
test('current website API format is required before caching; invalid responses preserve the last valid cache',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 let domains=['example.test'],reads=0
 const bridge=createBridge(t.browser,async()=>{reads++;return Response.json({data:[{id:1,domains}]})})
 assert.deepEqual(await bridge({type:'SITES',force:true}),[{id:1,domains:['example.test']}])
 for(const invalid of [[{domain:'example.test',is_primary:1}],[42]]){domains=invalid;await assert.rejects(bridge({type:'SITES',force:true}),/域名.*格式/)}
 assert.deepEqual(t.state.sites.items,[{id:1,domains:['example.test']}]);assert.equal(reads,3)
})
test('current site context is cached across sidebar reopen and refreshed only after its edits',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 assert.equal((await bridge({type:'CONTEXT',id:1})).name,'Example')
 await bridge({type:'CONTEXT',id:1});assert.equal(t.reads.length,1)
 await bridge({type:'API',path:'/api/websites/2',method:'PATCH',body:{stage:'维护'}})
 await bridge({type:'CONTEXT',id:1});assert.equal(t.reads.length,2)
 await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{stage:'维护'}})
 await bridge({type:'CONTEXT',id:1});assert.equal(t.reads.length,4)
 await bridge({type:'CONTEXT',id:1,force:true});assert.equal(t.reads.length,5)
 const current=await bridge({type:'CURRENT_PAGE'});assert.equal(current.url,'https://example.test/article')
})
test('upgrading the workbench refetches an old context cache without discarding local edits',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.state.cache={'context:1':{origin:'https://example.test',format:3,saved_at:Date.now(),value:{name:'Old context'}}}
 t.state.toolDrafts={'context:1':{action:{next_action:'Keep this draft'}}}
 const bridge=createBridge(t.browser,t.fetcher)
 assert.equal((await bridge({type:'CONTEXT',id:1})).name,'Example')
 await bridge({type:'CONTEXT',id:1});assert.equal(t.reads.length,1)
 assert.equal(t.state.toolDrafts['context:1'].action.next_action,'Keep this draft')
 await bridge({type:'TOOL_DRAFT',key:'site-settings:1',value:{version:1,editors:{name:{values:{value:'Changed'}}}}})
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'site-settings:1'})).editors.name.values.value,'Changed')
 assert.equal(await bridge({type:'TOOL_DRAFT',key:'site-settings:2'}),null)
})
test('per-site local drafts stay isolated and logout removes them without sending draft API requests',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 await bridge({type:'TOOL_DRAFT',key:'context:1',value:{next_action:'Review A'}})
 await bridge({type:'TOOL_DRAFT',key:'context:2',value:{next_action:'Review B'}})
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:1'})).next_action,'Review A')
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:2'})).next_action,'Review B')
 await bridge({type:'LOGOUT'});assert.equal(await bridge({type:'TOOL_DRAFT',key:'context:1'}),null);assert.equal(t.reads.length,0)
})
test('single-site context includes only that site and exposes no secret resource/account fields',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name,next_action) VALUES(1,'Example','Review title'),(2,'Other','Private'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'example.test','r','2026-01-01','2027-01-01','网站'); INSERT INTO website_tasks(website_id,title,task_type) VALUES(1,'Do this','SEO'),(2,'Other task','技术')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const mod=await server.ssrLoadModule('/functions/api/websites/[id]/extension-context.ts')
  const ctx=id=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id},request:new Request('https://example.test/api',{headers:{Authorization:'Bearer '+token}})})
  const response=await mod.onRequestGet(ctx('1'));assert.equal(response.status,200)
  const {data}=await response.json();assert.equal(data.website.next_action,'Review title');assert.equal(data.domains[0].domain,'example.test');assert.deepEqual(data.tasks.map(row=>row.title),['Do this'])
  assert.equal(data.website.potential,undefined);assert.equal(data.accounts,undefined);assert.equal(data.gsc,null)
  assert.equal(data.website.ownership,'自营网站');assert.equal(data.website.gsc_connected,'未知');assert.equal(data.website.lifecycle,'active')
  store.sql("UPDATE websites SET lifecycle='stopped' WHERE id=1")
  assert.equal((await (await mod.onRequestGet(ctx('1'))).json()).data.website.lifecycle,'stopped')
  store.sql("UPDATE websites SET lifecycle='active',platform='其他',platform_other='Custom',computer_name='Mac Mini YC',page_count=0,article_count=2,content_stats_updated_date='2026-12-01' WHERE id=1")
  const first={property:'sc-domain:example.test',preset:'3_months',period_start:'2026-08-01',period_end:'2026-11-01',search_type:'web',filters:[],sort:'clicks_desc',summary:{clicks:2,impressions:4,ctr:50,position:1},daily:[{date:'2026-11-01',clicks:2,impressions:4,ctr:50,position:1}]}
  const latest={...first,period_end:'2026-12-01',summary:{...first.summary,clicks:3}}
  for(const [date,gsc,saved] of [['2026-11-01',first,'2026-11-01T00:00:00.000Z'],['2026-12-01',latest,'2026-12-01T00:00:00.000Z']])store.sql('INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at) VALUES(1,?,?,?,?)',[date,'[]',JSON.stringify(gsc),saved])
  const updated=(await (await mod.onRequestGet(ctx('1'))).json()).data
  assert.equal(updated.website.page_count,0);assert.equal(updated.website.article_count,2);assert.equal(updated.website.platform_other,'Custom')
  assert.deepEqual(updated.gsc,{data:latest,saved_at:'2026-12-01T00:00:00.000Z'});assert.equal(updated.pages,undefined)
  assert.equal((await (await mod.onRequestGet(ctx('2'))).json()).data.gsc,null)
  assert.equal((await mod.onRequestGet(ctx('999'))).status,404)
 }finally{store.close()}
})
test('Dynadot routes to renewal for existing bindings without overriding explicit choices or matching lookalikes',async()=>{
 const {toolForPage}=await server.ssrLoadModule('/extension/src/tool-bindings.ts')
 const existing=[{pattern:'app.ahrefs.com',tool:'ahrefs',enabled:true}]
 for(const url of ['https://www.dynadot.com/','https://dynadot.com/account/domain/name.html?page=2'])assert.equal(toolForPage(url,existing),'renewal')
 for(const url of ['https://dynadot.com.evil.test/','https://evil.test/?next=https://dynadot.com/'])assert.equal(toolForPage(url,existing),'markdown')
 assert.equal(toolForPage('https://www.dynadot.com/account/',[{pattern:'dynadot.com',tool:'markdown',enabled:true}]),'markdown')
 assert.equal(toolForPage('https://www.dynadot.com/account/',[{pattern:'dynadot.com',tool:'renewal',enabled:false}]),'markdown')
})
test('reference lists cache independently, invalidate on relevant writes and retain the last good result after failure',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport();let failed=false
 const bridge=createBridge(t.browser,async(url,options)=>{t.reads.push([url,options]);return failed?Response.json({message:'fixture unavailable'},{status:500}):Response.json({data:options.method==='GET'?[{id:1}]:{id:1}})})
 const search=()=>bridge({type:'REFERENCE',kind:'site-search',id:1}),income=()=>bridge({type:'REFERENCE',kind:'website-income',id:1})
 assert.deepEqual(await search(),[{id:1}]);await search();assert.equal(t.reads.length,1)
 await income();await income();assert.equal(t.reads.length,2)
 await bridge({type:'REFERENCE',kind:'adsense-income',id:3});assert.equal(t.reads.length,3)
 await bridge({type:'API',path:'/api/websites/1/site-search',method:'POST',body:{}});await income();assert.equal(t.reads.length,4);await search();assert.equal(t.reads.length,5)
 await bridge({type:'API',path:'/api/websites/1/income',method:'POST',body:{}});await income();assert.equal(t.reads.length,7)
 await bridge({type:'API',path:'/api/adsense/income',method:'POST',body:{adsense_account_id:3}});await bridge({type:'REFERENCE',kind:'adsense-income',id:3});assert.equal(t.reads.length,9)
 failed=true;await assert.rejects(bridge({type:'REFERENCE',kind:'site-search',id:1,force:true}),/unavailable/);assert.deepEqual(await search(),[{id:1}])
 await assert.rejects(bridge({type:'REFERENCE',kind:'credentials',id:1}),/资料/);await assert.rejects(bridge({type:'REFERENCE',kind:'site-search',id:0}),/网站|编号/)
})
test('successful Site saves notify only the connected service tabs without transmitting credentials or snapshots',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),queries=[],scripts=[]
 t.browser.tabs.query=async options=>{queries.push(options);return [{id:1,url:'https://example.test/home'},{id:2,url:'https://example.test/other'},{id:3,url:'https://example.test.evil/home'},{id:4,url:'https://other.test/home'}]}
 t.browser.scripting={executeScript:async script=>{scripts.push(script);if(script.target.tabId===2)throw new Error('tab closed');return []}}
 let saved=true,failed=false
 const bridge=createBridge(t.browser,async()=>Response.json(failed?{message:'save failed'}:{data:{saved,history:[],next_update_at:null}},{status:failed?500:200}))
 const save=()=>bridge({type:'API',path:'/api/websites/1/site-search',method:'POST',body:{estimated_count:56}})
 assert.equal((await save()).saved,true)
 assert.deepEqual(queries,[{url:'https://example.test/*'}]);assert.deepEqual(scripts.map(script=>script.target.tabId),[1,2])
 for(const script of scripts)assert.deepEqual(script.args,['https://example.test',1])
 saved=false;await save();assert.equal(scripts.length,2)
 failed=true;await assert.rejects(save(),/save failed/);assert.equal(scripts.length,2)
})
test('AdSense edits and relationship changes invalidate derived website income histories, not Site histories',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,async(url,options)=>{t.reads.push([url,options]);return Response.json({data:options.method==='GET'?[]:{id:1}})})
 const website=()=>bridge({type:'REFERENCE',kind:'website-income',id:1}),search=()=>bridge({type:'REFERENCE',kind:'site-search',id:1})
 await website();await search()
 for(const [path,body] of [['/api/adsense/income',{adsense_account_id:3}],['/api/websites/2',{adsense_account_id:3}],['/api/websites/2',{adsense_account_id:null}]]){
  await bridge({type:'API',path,method:path.endsWith('/income')?'POST':'PATCH',body});const before=t.reads.length;await website();assert.equal(t.reads.length,before+1);await search();assert.equal(t.reads.length,before+1)
 }
})
test('reference reads reject malformed responses and cannot refill the cache after a later save',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport();let release,reads=0
 const bridge=createBridge(t.browser,async(_url,options)=>{
  if(options.method==='POST')return Response.json({data:{id:1}})
  reads++;if(reads===1)return new Promise(resolve=>{release=()=>resolve(Response.json({data:[{id:1,amount:1}]}))})
  return Response.json({data:[{id:1,amount:2}]})
 })
 const pending=bridge({type:'REFERENCE',kind:'website-income',id:1});while(!release)await new Promise(resolve=>setImmediate(resolve))
 await bridge({type:'API',path:'/api/websites/1/income',method:'POST',body:{amount:2}})
 assert.deepEqual(await bridge({type:'REFERENCE',kind:'website-income',id:1}),[{id:1,amount:2}]);release();await assert.rejects(pending,/变化/)
 assert.deepEqual(await bridge({type:'REFERENCE',kind:'website-income',id:1}),[{id:1,amount:2}])
 const invalid=transport(),malformed=createBridge(invalid.browser,async()=>Response.json({data:{secret:'not a history'}}))
 await assert.rejects(malformed({type:'REFERENCE',kind:'site-search',id:1}),/格式/);assert.equal(invalid.state.cache?.['reference:site-search:1'],undefined)
})
test('renewal recognition binds a labeled expiry to its own domain and never uses registration dates',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 assert.deepEqual(recognizeRenewals('Domain: example.test\nRegistration: 2026-01-01\nExpires: 2028-01-01'),[{domain:'example.test',registrar_date:'2026-01-01',expiry_date:'2028-01-01'}])
 assert.deepEqual(recognizeRenewals('example.test\nRegistered: 2026-01-01'),[])
 assert.deepEqual(recognizeRenewals('example.test other.test\nExpires: 2028-01-01'),[])
 assert.deepEqual(recognizeRenewals('域名\t到期日期\nexample.test\t2028-01-01\nother.test\t2029-01-01'),[{domain:'example.test',expiry_date:'2028-01-01'},{domain:'other.test',expiry_date:'2029-01-01'}])
})
test('concurrent draft writes for different sites are durable and failed authentication preserves local drafts',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.storage.local.get=async()=>structuredClone(t.state)
 const bridge=createBridge(t.browser,t.fetcher)
 await Promise.all([bridge({type:'TOOL_DRAFT',key:'context:1',value:{text:'A'}}),bridge({type:'TOOL_DRAFT',key:'context:2',value:{text:'B'}})])
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:1'})).text,'A');assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:2'})).text,'B')
})
test('retired prompt pagination messages do not fetch or expose an unapproved endpoint',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 await assert.rejects(bridge({type:'PROMPTS',q:'literal',page:1}),/未知操作/)
 await assert.rejects(bridge({type:'PROMPT',id:9}),/未知操作/)
 assert.equal(t.reads.length,0)
 await assert.rejects(bridge({type:'API',path:'/api/resources/credentials/1',method:'GET'}),/接口/)
})
test('full prompt library persists bodies, compares versions, retains failed syncs and isolates workspaces',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.state.draftOwner='https://example.test|fixture'
 let revision='a'.repeat(64),items=[{id:9,title:'Raw',category_name:'Ops',category_id:1,content:'\\- body\r\nC:\\tools',is_favorite:0,created_at:'2026-12-01',updated_at:'2026-12-01'}],fail=false,reads=0
 const fetcher=async url=>{reads++;if(fail)throw new Error('offline');return Response.json({data:new URL(url).searchParams.get('revision')===revision?{revision,unchanged:true}:{revision,unchanged:false,items}})}
 const bridge=createBridge(t.browser,fetcher)
 assert.equal(await bridge({type:'PROMPT_LIBRARY',localOnly:true}),null)
 const first=await bridge({type:'PROMPT_LIBRARY'});assert.equal(first.items[0].content,items[0].content);assert.equal(reads,1)
 await createBridge(t.browser,fetcher)({type:'PROMPT_LIBRARY'});assert.equal(reads,1)
 await bridge({type:'PROMPT_LIBRARY',force:true});assert.equal(reads,2)
 revision='b'.repeat(64);items=[{...items[0],content:'Changed body',category_name:'Renamed',is_favorite:1}]
 const updated=await bridge({type:'PROMPT_LIBRARY',force:true});assert.deepEqual(updated.items,items)
 fail=true;await assert.rejects(bridge({type:'PROMPT_LIBRARY',force:true}),/offline/);assert.deepEqual((await bridge({type:'PROMPT_LIBRARY',localOnly:true})).items,items)
 fail=false;revision='c'.repeat(64);items=[];assert.deepEqual((await bridge({type:'PROMPT_LIBRARY',force:true})).items,[])
 t.state.draftOwner='https://example.test|other';assert.equal(await bridge({type:'PROMPT_LIBRARY',localOnly:true}),null)
 await bridge({type:'LOGOUT'});assert.equal(t.state.promptLibrary,undefined)
})
test('prompt body edits send only body fields and update the complete local receipt',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 const original={id:9,title:'Keep title',category_name:'Ops',category_id:1,content:'old',is_favorite:1,created_at:'2026-12-01',updated_at:'2026-12-01'}
 t.state.draftOwner='owner';t.state.promptLibrary={version:1,owner:'owner',revision:'a'.repeat(64),checked_at:Date.now(),items:[original]}
 const saved={...original,content:'\\- 新正文\r\nC:\\tools'},requests=[]
 const bridge=createBridge(t.browser,async(url,options)=>{requests.push([url,options]);return Response.json({data:saved})})
 assert.deepEqual(await bridge({type:'API',path:'/api/prompts/9',method:'PATCH',body:{content:saved.content,expected_content:original.content}}),saved)
 assert.equal(requests[0][1].method,'PATCH');assert.deepEqual(JSON.parse(requests[0][1].body),{content:saved.content,expected_content:original.content});assert.equal(t.state.promptLibrary.items[0].content,saved.content);assert.equal(t.state.promptLibrary.checked_at,0)
 await assert.rejects(bridge({type:'API',path:'/api/prompts/9',method:'PUT'}),/接口/)
})
test('incomplete and late prompt sync responses never replace the complete local library',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport();t.state.draftOwner='owner'
 const original={version:1,owner:'owner',revision:'a'.repeat(64),checked_at:0,items:[]};t.state.promptLibrary=original
 const invalid=createBridge(t.browser,async()=>Response.json({data:{revision:'b'.repeat(64),items:[{id:1,title:'summary only'}]}}))
 await assert.rejects(invalid({type:'PROMPT_LIBRARY',force:true}),/格式|版本/);assert.deepEqual(t.state.promptLibrary,original)
 const syncResult={revision:'b'.repeat(64),unchanged:false,items:[]},set=t.browser.storage.local.set
 t.browser.storage.local.set=async values=>{if(values.promptLibrary)throw new Error('storage quota exceeded');return set(values)}
 const quota=createBridge(t.browser,async()=>Response.json({data:syncResult}))
 await assert.rejects(quota({type:'PROMPT_LIBRARY',force:true}),/quota/);assert.deepEqual(t.state.promptLibrary,original)
 t.browser.storage.local.set=set
 let release;const delayed=createBridge(t.browser,()=>new Promise(resolve=>release=resolve))
 const pending=delayed({type:'PROMPT_LIBRARY',force:true});while(!release)await new Promise(resolve=>setImmediate(resolve))
 t.state.draftOwner='other';t.state.connection={origin:'https://other.test',token:'new'}
 release(Response.json({data:{revision:'b'.repeat(64),unchanged:false,items:[]}}));await assert.rejects(pending,/切换|变化/);assert.deepEqual(t.state.promptLibrary,original)
})
test('maintenance links normalize GitHub subpages and remove WordPress secrets; monthly income never infers an estimate',async()=>{
 const {maintenanceAddress,recognizeIncome,recognizeCounts}=await server.ssrLoadModule('/extension/src/recognize.ts')
 assert.equal(maintenanceAddress('github','https://github.com/acme/demo/tree/main?token=SECRET'),'https://github.com/acme/demo.git')
 assert.equal(maintenanceAddress('wordpress','https://example.test/wp-admin/edit.php?token=SECRET'),'https://example.test/wp-admin/')
 assert.throws(()=>maintenanceAddress('github','https://evil.test/acme/demo'))
 assert.deepEqual(recognizeIncome('月份: 2026-11\n币种: USD\n月收入: 0.00'),{income_month:'2026-11',currency:'USD',amount:0})
 assert.throws(()=>recognizeIncome('月份: 2026-11\n币种: USD\n预计收入: 100.00'),/估算|明确/)
 assert.deepEqual(recognizeCounts('公开页面总量: 124\n文章数量: 30\n计算器数量: 18'),{page_count:124,article_count:30,calculator_count:18})
 assert.deepEqual(recognizeCounts('All (120) Draft (12) Showing 20 items'),{})
 assert.deepEqual(recognizeCounts('未发布文章数量: 12\n筛选后公开页面总量: 5'),{})
})
test('atomic project capture reuses a resource, isolates its account, and rolls back invalid bindings',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Example'); INSERT INTO provider_accounts(id,provider,name) VALUES(1,'cloudflare','CF'),(2,'github','GH')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const mod=await server.ssrLoadModule('/functions/api/websites/[id]/extension-resource.ts')
  const ctx=body=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id:'1'},request:new Request('https://example.test/api',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})})
  const body={account_id:1,provider:'cloudflare',name:'demo',resource_url:'https://dash.cloudflare.com/123/pages/view/demo',role:'托管',is_primary:true}
  assert.equal((await mod.onRequestPost(ctx(body))).status,201);assert.equal((await mod.onRequestPost(ctx(body))).status,201)
  assert.equal(store.sql('SELECT COUNT(*) n FROM provider_resources')[0].n,1);assert.equal(store.sql('SELECT COUNT(*) n FROM website_resources')[0].n,1)
  assert.equal((await mod.onRequestPost(ctx({...body,name:'wrong',role:'代码仓库'}))).status,400)
  assert.equal((await mod.onRequestPost(ctx({...body,name:'wrong',account_id:2}))).status,400)
  assert.equal(store.sql('SELECT COUNT(*) n FROM provider_resources')[0].n,1)
 }finally{store.close()}
})
test('quick forms keep the original target and values when moving between websites',async()=>{
 const {switchQuickWebsite,emptyQuickForm}=await server.ssrLoadModule('/extension/src/model.ts')
 const state={quick:{...emptyQuickForm('2026-12-01'),website_id:'1',kind:'task',title:'Only A'},quickDrafts:{}}
 switchQuickWebsite(state,'2','2026-12-01');assert.equal(state.quick.website_id,'2');assert.equal(state.quick.title,'')
 state.quick.title='Only B';switchQuickWebsite(state,'1','2026-12-01');assert.equal(state.quick.title,'Only A');assert.equal(state.quick.website_id,'1')
})
test('a concurrent conflicting resource cannot demote the existing primary or report false success',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Example'); INSERT INTO provider_accounts(id,provider,name) VALUES(1,'cloudflare','CF'); INSERT INTO provider_resources(id,account_id,provider,name,resource_url) VALUES(1,1,'cloudflare','old','https://dash.cloudflare.com/abc/pages/view/old'); INSERT INTO website_resources(website_id,resource_id,role,is_primary) VALUES(1,1,'托管',1)")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret'),mod=await server.ssrLoadModule('/functions/api/websites/[id]/extension-resource.ts')
  const db={...store.db,batch:async writes=>{store.sql("INSERT INTO provider_resources(account_id,provider,name,resource_url) VALUES(1,'cloudflare','demo','https://dash.cloudflare.com/abc/pages/view/different')");return store.db.batch(writes)}}
  const ctx={env:{DB:db,USER:'test',PASS:'secret'},params:{id:'1'},request:new Request('https://example.test/api',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({account_id:1,provider:'cloudflare',name:'demo',resource_url:'https://dash.cloudflare.com/abc/pages/view/demo',role:'托管',is_primary:true})})}
  assert.equal((await mod.onRequestPost(ctx)).status,409)
  assert.equal(store.sql('SELECT is_primary FROM website_resources WHERE resource_id=1')[0].is_primary,1)
 }finally{store.close()}
})
test('unauthorized saves retain local drafts and same-workspace reauthentication restores them',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.permissions={contains:async()=>true}
 const bridge=createBridge(t.browser,async url=>url.endsWith('/api/login')?Response.json({data:{token:'renewed'}}):Response.json({message:'登录失效'},{status:401}))
 await bridge({type:'TOOL_DRAFT',key:'context:1',value:{text:'unfinished'}})
 await assert.rejects(bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{stage:'维护'}}))
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:1'})).text,'unfinished')
 await bridge({type:'LOGIN',origin:'https://example.test',username:'same',password:'secret'})
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'context:1'})).text,'unfinished')
})
test('renewal columns choose expiry rather than registration and reject unlabelled trailing dates',async()=>{
 const {recognizeRenewals}=await server.ssrLoadModule('/extension/src/recognize.ts')
 assert.deepEqual(recognizeRenewals('Domain\tRegistration Date\tExpiration Date\nexample.test\t2026-01-01\t2028-01-01'),[{domain:'example.test',registrar_date:'2026-01-01',expiry_date:'2028-01-01'}])
 assert.deepEqual(recognizeRenewals('Domain\tExpiry\nexample.test\t2028-01-01\n\nother.test Registered: 2026-01-01'),[{domain:'example.test',expiry_date:'2028-01-01'}])
})
test('catalog excludes account secrets and income extension view preserves memos without altering the normal response',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name) VALUES(1,'Example'); INSERT INTO provider_accounts(id,provider,name,memo,login_email) VALUES(1,'github','GH','SECRET','private@example.test'); INSERT INTO website_income(website_id,income_month,source,currency,amount,memo) VALUES(1,'2026-11','Affiliate','USD',10,'keep')")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret')
  const ctx=path=>({env:{DB:store.db,USER:'test',PASS:'secret'},params:{id:'1'},request:new Request('https://example.test'+path,{headers:{Authorization:'Bearer '+token}})})
  const catalog=await server.ssrLoadModule('/functions/api/extension-catalog/index.ts'),income=await server.ssrLoadModule('/functions/api/websites/[id]/income/index.ts')
  const accounts=(await (await catalog.onRequestGet(ctx('/api/extension-catalog?kind=accounts'))).json()).data
  assert.deepEqual(accounts,[{id:1,name:'GH',provider:'github',status:'正常'}])
  const normal=(await (await income.onRequestGet(ctx('/api/websites/1/income'))).json()).data
  const extension=(await (await income.onRequestGet(ctx('/api/websites/1/income?view=extension'))).json()).data
  assert.equal(normal[0].memo,undefined);assert.equal(extension[0].memo,'keep')
  const unauthorized=ctx('/api/extension-catalog?kind=accounts');unauthorized.request=new Request('https://example.test/api/extension-catalog?kind=accounts')
  assert.equal((await catalog.onRequestGet(unauthorized)).status,401)
 }finally{store.close()}
})
test('missing GitHub catalog uses explicit push URLs and returns one primary domain per website without secrets',async()=>{
 const store=database();store.init()
 try{
  store.sql("INSERT INTO websites(id,name,github_push_url) VALUES(1,'Missing',NULL),(2,'Configured','https://github.com/acme/configured.git'),(3,'Blank','  '),(4,'No domain',NULL); INSERT INTO domains(id,website_id,domain,is_primary,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'alias.test',0,'r','2026-01-01','2027-01-01','网站'),(2,1,'primary.test',1,'r','2026-01-01','2027-01-01','网站'),(3,2,'configured.test',1,'r','2026-01-01','2027-01-01','网站'),(4,3,'blank.test',1,'r','2026-01-01','2027-01-01','网站'); INSERT INTO provider_accounts(id,provider,name,login_email) VALUES(1,'github','GH','private@example.test'); INSERT INTO provider_resources(id,account_id,provider,name,resource_url) VALUES(1,1,'github','Repository','https://github.com/acme/resource.git'); INSERT INTO website_resources(website_id,resource_id,role,is_primary) VALUES(1,1,'代码仓库',1)")
  const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('test','secret'),catalog=await server.ssrLoadModule('/functions/api/extension-catalog/index.ts')
  const context={env:{DB:store.db,USER:'test',PASS:'secret'},request:new Request('https://example.test/api/extension-catalog?kind=missing-github',{headers:{Authorization:'Bearer '+token}})}
  const response=await catalog.onRequestGet(context);assert.equal(response.status,200)
  const rows=(await response.json()).data
  assert.deepEqual([...rows].sort((first,second)=>first.id-second.id),[{id:1,name:'Missing',domain:'primary.test'},{id:3,name:'Blank',domain:'blank.test'},{id:4,name:'No domain',domain:null}])
  context.request=new Request(context.request.url);assert.equal((await catalog.onRequestGet(context)).status,401)
 }finally{store.close()}
})
test('missing GitHub catalog is cached, invalidated by relevant writes and preserved on failure',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport();let configured=false,failed=false
 const bridge=createBridge(t.browser,async(url,options)=>{
  t.reads.push([url,options])
  if(options.method!=='GET'){if(failed)return Response.json({message:'save failed'},{status:500});if(url.endsWith('/api/websites/1')&&'github_push_url' in JSON.parse(options.body))configured=Boolean(JSON.parse(options.body).github_push_url);return Response.json({data:{id:1}})}
  return Response.json({data:configured?[]:[{id:1,name:'Example',domain:'example.test'}]})
 })
 const read=()=>bridge({type:'CATALOG',kind:'missing-github'})
 assert.equal((await read()).length,1);await read();assert.equal(t.reads.length,1)
 assert.ok(await bridge({type:'CACHE_DEADLINE',keys:['catalog:missing-github']}))
 await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{stage:'增长'}});await read();assert.equal(t.reads.length,2)
 failed=true;await assert.rejects(bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{github_push_url:'https://github.com/acme/demo.git'}}),/save failed/);await read();assert.equal(t.reads.length,3)
 failed=false;await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{github_push_url:'https://github.com/acme/demo.git'}});assert.deepEqual(await read(),[]);assert.equal(t.reads.length,5)
 await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{github_push_url:null}});assert.equal((await read()).length,1)
 for(const [path,method,body] of [['/api/websites/1','PATCH',{name:'Renamed'}],['/api/domains/1','PATCH',{domain:'new.test'}],['/api/domains','POST',{}],['/api/websites','POST',{}]]){
  const before=t.reads.length;await bridge({type:'API',path,method,body});await read();assert.equal(t.reads.length,before+2)
 }
 const before=t.reads.length;await bridge({type:'CATALOG',kind:'missing-github',force:true});assert.equal(t.reads.length,before+1)
})
test('an old in-flight read cannot refill invalidated context or join a new session',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 let release,reads=0
 const bridge=createBridge(t.browser,async(_url,options)=>{
  if(options.method==='PATCH')return Response.json({data:{id:1}})
  reads++;if(reads===1)return new Promise(resolve=>{release=()=>resolve(Response.json({data:{name:'stale'}}))})
  return Response.json({data:{name:'fresh'}})
 })
 const pending=bridge({type:'CONTEXT',id:1});while(!release)await new Promise(resolve=>setImmediate(resolve))
 await bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{next_action:'changed'}})
 const newRead=bridge({type:'CONTEXT',id:1});await new Promise(resolve=>setImmediate(resolve));release();const fresh=await newRead;assert.equal(fresh.name,'fresh')
 release();await assert.rejects(pending,/变化|更新|失效/)
 assert.equal((await bridge({type:'CONTEXT',id:1})).name,'fresh');assert.equal(reads,2)
})
test('a delayed unauthorized response does not sign out a newly authenticated session',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.permissions={contains:async()=>true};let release
 const bridge=createBridge(t.browser,async url=>url.endsWith('/api/login')?Response.json({data:{token:'new-session'}}):new Promise(resolve=>{release=()=>resolve(Response.json({message:'old session'},{status:401}))}))
 const pending=bridge({type:'API',path:'/api/websites/1',method:'PATCH',body:{stage:'验证'}});while(!release)await new Promise(resolve=>setImmediate(resolve))
 await bridge({type:'LOGIN',origin:'https://example.test',username:'same',password:'secret'})
 release();await assert.rejects(pending,/重新登录/)
 assert.equal((await bridge({type:'STATE'})).authenticated,true);assert.equal(t.state.connection.token,'new-session')
})
test('changing login identity discards drafts belonging to the former workspace user',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.permissions={contains:async()=>true};t.state.draftOwner='https://example.test|former'
 const bridge=createBridge(t.browser,async()=>Response.json({data:{token:'new-user'}}))
 await bridge({type:'DRAFT',draft:{websiteId:'1',quick:{content:'former user private draft'}}})
 await bridge({type:'TOOL_DRAFT',key:'context:1',value:{text:'private'}})
 await bridge({type:'LOGIN',origin:'https://example.test',username:'new',password:'secret'})
 assert.equal((await bridge({type:'STATE'})).draft,null);assert.equal(await bridge({type:'TOOL_DRAFT',key:'context:1'}),null)
})
test('a delayed successful save cannot update the cache of a different login',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.permissions={contains:async()=>true};let release
 const bridge=createBridge(t.browser,async url=>url.endsWith('/api/login')?Response.json({data:{token:'new-session'}}):new Promise(resolve=>{release=()=>resolve(Response.json({data:{gsc_saved_at:'2026-12-01T00:00:00Z'}}))}))
 const pending=bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{pages:[]}});while(!release)await new Promise(resolve=>setImmediate(resolve))
 await bridge({type:'LOGIN',origin:'https://example.test',username:'new',password:'secret'})
 t.state.sites={items:[{id:1,name:'new user site'}]}
 release();await assert.rejects(pending,/会话|登录/);assert.equal(t.state.sites.items[0].gsc_saved_at,undefined)
})
test('website creation invalidates the catalog containing its newly created first domain',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 let domains=[]
 const bridge=createBridge(t.browser,async(url,options)=>{if(options.method==='POST')domains=[{id:1,domain:'new.test'}];return Response.json({data:domains})})
 assert.deepEqual(await bridge({type:'CATALOG',kind:'domains'}),[])
 await bridge({type:'API',path:'/api/websites',method:'POST',body:{name:'New',domain:{domain:'new.test'}}})
 assert.equal((await bridge({type:'CATALOG',kind:'domains'}))[0]?.domain,'new.test')
})

test('toolbar opens the side panel without replacing pending content unless text is selected',async()=>{
 const {build}=await import('esbuild'),{runInNewContext}=await import('node:vm')
 const result=await build({entryPoints:['extension/src/background.ts'],bundle:true,format:'iife',platform:'browser',write:false})
 const t=transport(),opened=[],notifications=[];let clicked,contextClicked,selection='',inaccessible=false
 Object.assign(t.browser,{
  runtime:{id:'fixture',sendMessage:async message=>{notifications.push(message)},getURL:path=>'chrome-extension://fixture/'+path,onMessage:{addListener(){}} ,onInstalled:{addListener(){}},onStartup:{addListener(){}}},
  alarms:{onAlarm:{addListener(){}},clear:async()=>{},create:async()=>{}},
  action:{onClicked:{addListener:fn=>{clicked=fn}},setBadgeText:async()=>{},setTitle:async()=>{}},
  contextMenus:{onClicked:{addListener:fn=>{contextClicked=fn}}},
  sidePanel:{open:async options=>{opened.push(options)},setOptions:async()=>{}},
  permissions:{contains:async()=>true,onRemoved:{addListener(){}}},
  scripting:{executeScript:async()=>{if(inaccessible)throw new Error('Protected page');return [{result:{title:'Example article',url:'https://example.test/article',text:selection}}]}}
 })
 t.browser.storage.onChanged={addListener(){}}
 t.browser.storage.local.setAccessLevel=async()=>{}
 t.browser.tabs.onCreated={addListener(){}}
 t.browser.tabs.onUpdated={addListener(){}}
 t.browser.tabs.onRemoved={addListener(){}}
 runInNewContext(result.outputFiles[0].text,{TextEncoder,TextDecoder,URL,Request,Response,AbortSignal,chrome:t.browser,fetch:()=>{throw new Error('Opening must not call the API')},crypto:{randomUUID:()=> 'capture-id'}})
 const saved={id:'earlier',mode:'prompts',text:'Keep my pending text'};t.state.pendingCapture=saved
 clicked({id:1,windowId:3,url:'https://example.test/article'});await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(t.state.pendingCapture,saved)
 selection='  \n ';clicked({id:1,windowId:3,url:'https://example.test/article'});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(t.state.pendingCapture,saved)
 selection='\nSelected raw text  ';clicked({id:1,windowId:3,url:'https://example.test/article'});await new Promise(resolve=>setImmediate(resolve))
 assert.equal(t.state.pendingCapture.text,'\nSelected raw text  ');assert.equal(t.state.pendingCapture.mode,'quick')
 const selected=t.state.pendingCapture;inaccessible=true;clicked({id:1,windowId:3,url:'https://example.test/article'});await new Promise(resolve=>setImmediate(resolve));assert.equal(t.state.pendingCapture,selected)
 clicked({id:2,windowId:3,url:'chrome://extensions/'});await new Promise(resolve=>setImmediate(resolve));assert.equal(t.state.pendingCapture,selected)
 contextClicked({menuItemId:'dm-quick',pageUrl:'https://example.test/whole-page'},{windowId:3,title:'Whole page'});await new Promise(resolve=>setImmediate(resolve))
 assert.equal(t.state.pendingCapture.url,'https://example.test/whole-page');assert.equal(t.state.pendingCapture.text,'');assert.equal(opened.length,6);assert.equal(notifications.length,6);assert.equal(notifications[0].type,'PAGE_CONTEXT_CHANGED');assert.equal(notifications[0].windowId,3)
})

test('Perplexity prompt routing requires the requested sentence on the exact HTTPS host',async()=>{
 const {isPerplexityPage,perplexityPromptReady}=await server.ssrLoadModule('/extension/src/tool-bindings.ts')
 const phrase='请阅读下面的文章,判断是否有价值。有价值才继续,把可复用的方法提炼成极简的通用提示词,并结合我的业务场景给出迁移方向。'
 for(const url of ['https://www.perplexity.ai/search/article','https://perplexity.ai/search/article']){
  assert.equal(isPerplexityPage(url),true)
  assert.equal(perplexityPromptReady(url,phrase),true)
  assert.equal(perplexityPromptReady(url,'引言\n'+phrase.replaceAll(',','，\n')+'\n只完成以下任务'),true)
  assert.equal(perplexityPromptReady(url,'普通对话'),false)
  assert.equal(perplexityPromptReady(url,phrase.slice(0,-5)),false)
 }
 for(const url of ['https://www.perplexity.ai.evil.test/','https://evil.test/?url=https://www.perplexity.ai','https://app.perplexity.ai/','http://www.perplexity.ai/','invalid']){
  assert.equal(isPerplexityPage(url),false);assert.equal(perplexityPromptReady(url,phrase),false)
 }
})

test('collector watching injects only on supported granted report hosts and never calls the service',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),injected=[]
 let url='https://example.test/article',allowed=false
 t.browser.tabs.query=async()=>[{id:9,url}]
 t.browser.permissions={contains:async()=>allowed}
 t.browser.scripting={executeScript:async options=>{injected.push(options);return []}}
 const bridge=createBridge(t.browser,t.fetcher)
 assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:false,permissionRequired:true})
 url=undefined;assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:false,permissionRequired:true})
 url='https://app.ahrefs.com/dashboard?tab=overview'
 assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:false,permissionRequired:true});assert.equal(injected.length,0)
 allowed=true;assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:true})
 url='https://search.google.com/search-console/performance/search-analytics?breakdown=date'
 assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:true})
 for(const page of ['https://www.perplexity.ai/search/article','https://perplexity.ai/search/article']){url=page;assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:true})}
 for(const invalid of ['https://app.ahrefs.com/site-explorer/overview','https://app.ahrefs.com/dashboard-evil','https://search.google.com.evil.test/search-console/performance/search-analytics','https://www.perplexity.ai.evil.test/search/article','http://www.perplexity.ai/']){url=invalid;assert.deepEqual(await bridge({type:'WATCH_COLLECTOR'}),{watching:false})}
 assert.equal(injected.length,4);assert.deepEqual(injected[0],{target:{tabId:9},files:['collector-watch.js']});assert.equal(t.reads.length,0)
})

test('all page readers explain missing host grants without changing drafts or calling D1',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.state.draft={tab:'renewal',raw:'keep my content'}
 t.browser.scripting={executeScript:async()=>{throw new Error('Cannot access contents of the page. Extension manifest must request permission to access the respective host.')}}
 const bridge=createBridge(t.browser,t.fetcher)
 for(const type of ['CAPTURE_PAGE','CAPTURE_TEXT','CAPTURE_COUNTS','CAPTURE_GSC'])await assert.rejects(bridge({type}),/当前网页尚未授权.*工具栏/)
 t.browser.tabs.query=async()=>[{id:1}]
 await assert.rejects(bridge({type:'CAPTURE_TEXT'}),/尚未授权/)
 t.browser.tabs.query=async()=>[{id:1,url:'chrome://extensions/'}]
 await assert.rejects(bridge({type:'CAPTURE_PAGE'}),/此页面不支持读取/)
 assert.deepEqual(t.state.draft,{tab:'renewal',raw:'keep my content'});assert.equal(t.reads.length,0)
})

test('consuming a prior capture preserves a newer pending capture',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 t.state.pendingCapture={id:'new',text:'Keep newer text'}
 assert.equal(await bridge({type:'CONSUME_CAPTURE',id:'old'}),false)
 assert.equal(t.state.pendingCapture.text,'Keep newer text')
 assert.equal(await bridge({type:'CONSUME_CAPTURE',id:'new'}),true)
 assert.equal(t.state.pendingCapture,undefined);assert.equal(t.reads.length,0)
})
test('delayed local writes cannot recreate another account drafts',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 t.state.draftOwner='service|new';t.state.draft={text:'New owner'}
 await assert.rejects(bridge({type:'DRAFT',owner:'service|old',draft:{text:'Old owner'}}),/工作区/)
 await assert.rejects(bridge({type:'TOOL_DRAFT',key:'context:1',owner:'service|old',value:{text:'Old owner'}}),/工作区/)
 assert.equal(t.state.draft.text,'New owner')
})
test('page reads and collector injection stay in the sidebar window',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),queries=[]
 t.browser.tabs.query=async query=>{queries.push(query);return [{id:9,windowId:12,url:'https://example.test/'}]}
 const bridge=createBridge(t.browser,t.fetcher),page=await bridge({type:'CURRENT_PAGE',windowId:12})
 assert.equal(page.windowId,12);assert.deepEqual(queries,[{active:true,windowId:12}])
})

test('a failed local draft write stays retryable and a newer edit wins in order',async()=>{
 const {createDraftWriter}=await server.ssrLoadModule('/extension/src/local-draft.ts'),stored=[]
 let fail=true,release
 const writer=createDraftWriter(async value=>{if(fail)throw new Error('disk full');stored.push(value);if(value.text==='second')await new Promise(resolve=>release=resolve)},()=>{})
 writer.update({text:'first'});await assert.rejects(writer.flush(),/disk full/);assert.deepEqual(stored,[])
 fail=false;await writer.flush();assert.deepEqual(stored,[{text:'first'}])
 writer.update({text:'second'});while(!release)await new Promise(resolve=>setImmediate(resolve))
 writer.update({text:'third'});release();await writer.flush();assert.deepEqual(stored,[{text:'first'},{text:'second'},{text:'third'}])
})

test('global tools only read their exact current key; retired per-site drafts stay untouched',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 t.state.toolDrafts={'renewal:1':{id:'7',raw:'A'},'renewal:2':{id:'8',raw:'B'},'income:1':{scope:'website',amount:'12'}}
 const before=structuredClone(t.state.toolDrafts)
 assert.deepEqual(await bridge({type:'TOOL_DRAFT',key:'renewal:global',withOwner:true}),{value:null,owner:null})
 assert.deepEqual(await bridge({type:'TOOL_DRAFT',key:'income:global',withOwner:true}),{value:null,owner:null})
 assert.deepEqual(t.state.toolDrafts,before)
})

test('current draft validation rejects unsupported versions and unresolved copies without conversion',async()=>{
 const {requireDraftVersion}=await server.ssrLoadModule('/extension/src/draft-format.ts')
 for(const value of [{},{version:1},{version:3},{version:2,legacy:{old:{raw:'keep'}}},{version:2,unassignedGsc:{gsc:{}}}]){
  const before=structuredClone(value);assert.throws(()=>requireDraftVersion(value,2),/草稿格式|待处理/);assert.deepEqual(value,before)
 }
 for(const value of [{version:2},{version:2,legacy:{}},{version:1}])assert.doesNotThrow(()=>requireDraftVersion(value,value.version))
})

test('a capture completing after the active page changed cannot return stale data',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 let url='https://example.test/one'
 t.browser.tabs.query=async()=>[{id:1,url}]
 t.browser.scripting={executeScript:async()=>{url='https://example.test/two';return [{result:{url:'https://example.test/one',text:'Old content'}}]}}
 const bridge=createBridge(t.browser,t.fetcher)
 await assert.rejects(bridge({type:'CAPTURE_TEXT',expectedPage:{tabId:1,url}}),/页面已变化/)
})

test('GSC preview ownership permits owned subdomains but rejects other websites',async()=>{
 const {gscBelongsToSite}=await server.ssrLoadModule('/extension/src/model.ts')
 const site={id:1,domains:['example.test']}
 assert.equal(gscBelongsToSite(site,'sc-domain:example.test'),true)
 assert.equal(gscBelongsToSite(site,'https://www.example.test/tools/'),true)
 assert.equal(gscBelongsToSite(site,'https://example.test.evil.test/'),false)
 assert.equal(gscBelongsToSite({id:2,domains:['other.test']},'https://example.test/'),false)
 assert.equal(gscBelongsToSite(undefined,'https://example.test/'),false)
})

test('generic GSC capture chooses daily data from the report URL at the click',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport()
 t.browser.tabs.query=async()=>[{id:1,url:'https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Aexample.test&breakdown=date'}]
 t.browser.scripting={executeScript:async options=>[{result:{mode:options.args[0]}}]}
 assert.equal((await createBridge(t.browser,t.fetcher)({type:'CAPTURE_GSC'})).mode,'daily')
})


test('collector updates follow SPA URLs while rejecting stale frames, tabs and origins',async()=>{
 const {collectorStateForPage}=await server.ssrLoadModule('/extension/src/model.ts')
 const old='https://search.google.com/search-console?resource_id=sc-domain%3Aexample.test',url='https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Aexample.test&breakdown=page'
 const page={tabId:9,url},state={url,kind:'gsc',mode:'pages',ready:true,reason:'读取网页 Top 10'},message={type:'COLLECTOR_STATE',state},sender={id:'extension',frameId:0,url:old,tab:{id:9,url}}
 assert.deepEqual(collectorStateForPage(message,sender,page,'extension'),state)
 for(const invalid of [{...sender,id:'other'}, {...sender,frameId:1}, {...sender,tab:{id:10,url}}, {...sender,tab:{id:9,url:old}}, {...sender,url:'https://example.test/'}])assert.equal(collectorStateForPage(message,invalid,page,'extension'),null)
 assert.equal(collectorStateForPage({...message,state:{...state,url:old}},sender,page,'extension'),null)
 assert.equal(collectorStateForPage({...message,state:{...state,kind:'ahrefs'}},sender,page,'extension'),null)
 const ahrefs='https://app.ahrefs.com/dashboard?tab=overview&page=2',ahrefsState={url:ahrefs,kind:'ahrefs',ready:true,reason:'Ready'}
 assert.deepEqual(collectorStateForPage({type:'COLLECTOR_STATE',state:ahrefsState},{...sender,url:'https://app.ahrefs.com/dashboard?page=1',tab:{id:9,url:ahrefs}},{tabId:9,url:ahrefs},'extension'),ahrefsState)
 const perplexity='https://www.perplexity.ai/search/two',promptState={url:perplexity,kind:'prompts',ready:true,reason:'匹配提示词收集场景'}
 const promptSender={...sender,url:'https://www.perplexity.ai/search/one',tab:{id:9,url:perplexity}},promptMessage={type:'COLLECTOR_STATE',state:promptState},promptPage={tabId:9,url:perplexity}
 assert.deepEqual(collectorStateForPage(promptMessage,promptSender,promptPage,'extension'),promptState)
 assert.equal(collectorStateForPage(promptMessage,{...promptSender,frameId:1},promptPage,'extension'),null)
 assert.equal(collectorStateForPage(promptMessage,{...promptSender,url:'https://example.test/'},promptPage,'extension'),null)
})


test('GSC local status reuses context receipts without a server read and reports unknown explicitly',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 assert.deepEqual(await bridge({type:'GSC_STATUS',id:1,localOnly:true}),{known:false})
 t.state.cache={'context:1':{origin:'https://example.test',saved_at:Date.now(),value:{website:{gsc_saved_at:'2026-12-02T00:00:00Z'}}}}
 assert.equal((await bridge({type:'GSC_STATUS',id:1})).gsc_saved_at,'2026-12-02T00:00:00Z');assert.equal(t.reads.length,0)
 t.state.cooldowns={1:'2027-01-01T00:00:00Z'}
 const status=await bridge({type:'GSC_STATUS',id:1,localOnly:true});assert.equal(status.known,true);assert.ok(status.gsc_saved_at);assert.equal(t.reads.length,0)
})


test('a newer workbench receipt supersedes an older GSC status cache',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 const now=Date.now(),saved=new Date(now).toISOString()
 t.state.cache={'gsc:1':{origin:'https://example.test',saved_at:now-60000,value:{gsc_saved_at:null}},'context:1':{origin:'https://example.test',saved_at:now,value:{website:{gsc_saved_at:saved}}}}
 assert.equal((await bridge({type:'GSC_STATUS',id:1,localOnly:true})).gsc_saved_at,saved);assert.equal(t.reads.length,0)
})

test('tool bindings match exact hosts and path boundaries without reading page content',async()=>{
 const {defaultToolBindings,toolForPage,validateToolBindings}=await server.ssrLoadModule('/extension/src/tool-bindings.ts')
 assert.equal(toolForPage('https://www.perplexity.ai/search/a',defaultToolBindings),'markdown')
 assert.equal(toolForPage('https://search.google.com/search-console/settings?resource_id=x',defaultToolBindings),'gsc')
 assert.equal(toolForPage('https://app.ahrefs.com/dashboard?page=2',defaultToolBindings),'ahrefs')
 for(const url of ['https://perplexity.ai.evil.test/','https://evil.test/?next=https://perplexity.ai','https://search.google.com/search-console-other','chrome://extensions/',''])assert.equal(toolForPage(url,defaultToolBindings),'markdown')
 const rules=validateToolBindings([{pattern:'https://example.test/wp-admin/',tool:'quick',enabled:true},{pattern:'example.test',tool:'context',enabled:true}])
 assert.equal(toolForPage('https://www.example.test/wp-admin/edit.php',rules),'quick')
 assert.equal(toolForPage('https://example.test/wp-administrator',rules),'context')
 assert.equal(toolForPage('https://www.perplexity.ai/',[{...defaultToolBindings[0],enabled:false}]),'markdown')
 assert.equal(toolForPage('https://managed.test/article',defaultToolBindings,true),'context')
 assert.equal(toolForPage('https://managed.test/article',defaultToolBindings,false),'markdown')
 assert.equal(toolForPage('https://managed.test/article',[{pattern:'managed.test',tool:'markdown',enabled:true}],true),'markdown')
 assert.equal(toolForPage('chrome://extensions/',defaultToolBindings,true),'markdown')
 for(const pattern of ['https://user:pass@example.test/','example.test/?token=secret','example.test/#hash','chrome://extensions/'])assert.throws(()=>validateToolBindings([{pattern,tool:'gsc',enabled:true}]),/网址/)
 assert.throws(()=>validateToolBindings([{pattern:'example.test',tool:'unknown',enabled:true}]),/工具/)
 assert.throws(()=>validateToolBindings([{pattern:'example.test',tool:'gsc',enabled:true},{pattern:'https://www.example.test/',tool:'markdown',enabled:true}]),/重复/)
})

test('URL bindings reuse owner-scoped local storage and never query D1',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 t.state.draftOwner='owner-a'
 await bridge({type:'TOOL_DRAFT',key:'bindings:global',value:{version:2,rules:[]},owner:'owner-a'})
 assert.deepEqual((await bridge({type:'TOOL_DRAFT',key:'bindings:global',withOwner:true})).value,{version:2,rules:[]})
 await assert.rejects(bridge({type:'TOOL_DRAFT',key:'bindings:global',value:{version:2,rules:[]},owner:'owner-b'}),/工作区已切换/)
 assert.equal(t.reads.length,0)
})


test('collection lookups can use local catalogs and receipts without contacting D1',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),t=transport(),bridge=createBridge(t.browser,t.fetcher)
 assert.deepEqual(await bridge({type:'CATALOG',kind:'domains',localOnly:true}),[])
 const item={domain_id:7,domain:'example.test',metrics:{dr:3,referring_domains:389,organic_traffic:404,organic_keywords:28,health_score:null,crawl_status:null},captured_at:new Date().toISOString()}
 const [preview]=await bridge({type:'AHREFS_PREVIEW',items:[item],localOnly:true})
 assert.equal(preview.reason,'unverified');assert.equal((await bridge({type:'AHREFS_PREVIEW',items:[item]}))[0].reason,'unverified');assert.equal(t.reads.length,0)
 t.state.cache={'catalog:domains':{origin:'https://example.test',saved_at:0,value:[{id:7,domain:'example.test'}]}}
 assert.equal((await bridge({type:'CATALOG',kind:'domains',localOnly:true}))[0].id,7);assert.equal(t.reads.length,0)
 delete t.state.cache;t.state.ahrefsReceipts={7:{domain:'example.test',latest:{saved_at:new Date().toISOString(),organic_keywords:28}}}
 assert.equal((await bridge({type:'CATALOG',kind:'domains',localOnly:true}))[0].domain,'example.test');assert.equal((await bridge({type:'AHREFS_PREVIEW',items:[item],localOnly:true}))[0].reason,'unchanged');assert.equal(t.reads.length,0)
})


test('collector content revisions ignore timestamps and change only with report data',async()=>{
 const {collectorRevision}=await server.ssrLoadModule('/extension/src/collector-revision.ts')
 const first={items:[{domain:'example.test',metrics:{organic_keywords:28},captured_at:'first'}],captured_at:'first',skipped:[]}
 const later={...first,captured_at:'later',items:[{...first.items[0],captured_at:'later'}]}
 assert.equal(collectorRevision('ahrefs',first),collectorRevision('ahrefs',later))
 assert.notEqual(collectorRevision('ahrefs',first),collectorRevision('ahrefs',{...later,items:[{...later.items[0],metrics:{organic_keywords:29}}]}))
 assert.notEqual(collectorRevision('gsc',{pages:[{clicks:1}]}),collectorRevision('gsc',{pages:[{clicks:2}]}))
})
