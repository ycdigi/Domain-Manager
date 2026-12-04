import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {createServer} from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const source='https://app.ahrefs.com/site-explorer/organic-keywords?target=example.test&mode=subdomains&country=allByLocation&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=100&offset=0'
const sample=()=>({source_url:source,report_date:'2026-12-03',captured_at:new Date().toISOString(),rows:[{keyword:'word',country:'us',position:3,volume:0,kd:0,cpc:null,traffic:0,url:'https://example.test/',intents:'I'}]})
const setup=async()=>{
 const {createKeywordAutomation}=await server.ssrLoadModule('/extension/src/keyword-automation.ts')
 const local={connection:{origin:'https://example.test',token:'test'},draftOwner:'workspace'},session={},writes=[],messages=[]
 const storage=data=>({get:async keys=>structuredClone(Object.fromEntries(keys.map(key=>[key,data[key]]))),set:async value=>Object.assign(data,structuredClone(value)),remove:async key=>delete data[key]})
 const tab={id:1,url:source,windowId:1},page={value:sample()},failure={value:false}
 const browser={runtime:{id:'extension',sendMessage:async value=>messages.push(value)},storage:{local:storage(local),session:storage(session)},permissions:{contains:async()=>true},tabs:{get:async()=>({...tab})},scripting:{executeScript:async()=>[{result:structuredClone(page.value)}]}}
 const bridge=async request=>{
  if(request.type==='CURRENT_PAGE')return {...tab,tabId:tab.id}
  if(request.type==='SITES')return [{id:1,domains:['example.test']}]
  if(request.type==='CAPTURE_AHREFS_KEYWORDS')return {...page.value,tab_id:tab.id}
  if(request.type==='API'){if(failure.value)throw new Error('offline');writes.push(request.body);return {created:true,keyword_count:writes.length,page_count:writes.length,report_id:1}}
 }
 return {browser,bridge,automation:createKeywordAutomation(browser,bridge),local,session,tab,page,writes,failure,createKeywordAutomation}
}
test('collects pages locally and completes only after explicit confirmation',async()=>{
 const env=await setup();const started=await env.automation.command({action:'start',websiteId:1})
 assert.equal(env.writes.length,0);assert.equal(started.status,'collecting');assert.equal(started.keyword_count,1)
 env.tab.url=source.replace('offset=0','offset=100');env.page.value={...sample(),source_url:env.tab.url,rows:[{...sample().rows[0],keyword:'second'}]}
 const next=env.createKeywordAutomation(env.browser,env.bridge),sender={id:'extension',frameId:0,tab:{...env.tab}}
 await next.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},sender)
 const collected=await next.command({action:'status'});assert.equal(collected.keyword_count,2);assert.equal(collected.page_count,2);assert.equal(env.writes.length,0)
 const submitted=await next.command({action:'submit',collectionId:collected.collectionId});assert.equal(submitted.status,'submitted');assert.equal(submitted.pending_count,0);assert.equal(env.writes.length,2)
 await next.command({action:'submit',collectionId:collected.collectionId});await next.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},sender);assert.equal(env.writes.length,2)
})
test('start and resume read the active report in the requesting sidebar window',async()=>{
 const env=await setup(),other={tabId:2,windowId:2,url:'https://elsewhere.test/'},calls=[]
 const bridge=async request=>{
  calls.push(request)
  if(request.type==='CURRENT_PAGE'&&request.windowId!==1)return other
  if(request.type==='CAPTURE_AHREFS_KEYWORDS'&&(request.windowId!==1||request.expectedPage.tabId!==1))throw new Error('wrong window')
  return env.bridge(request)
 }
 const automation=env.createKeywordAutomation(env.browser,bridge),started=await automation.command({action:'start',websiteId:1,windowId:1})
 await automation.command({action:'pause',collectionId:started.collectionId})
 await automation.command({action:'resume',collectionId:started.collectionId,windowId:1})
 assert.equal((await automation.command({action:'status'})).status,'collecting')
 assert.ok(calls.filter(request=>request.type==='CURRENT_PAGE').every(request=>request.windowId===1));assert.equal(env.writes.length,0)
})
test('pause and resume collect locally; sender, scope and stale collection identifiers remain isolated',async()=>{
 const env=await setup();const started=await env.automation.command({action:'start',websiteId:1})
 await env.automation.command({action:'pause',collectionId:started.collectionId});env.page.value.rows[0].position=4
 const state={url:source,kind:'ahrefs',report:'keywords',ready:true},sender={id:'extension',frameId:0,tab:env.tab}
 await env.automation.changed(state,sender);assert.equal((await env.automation.command({action:'status'})).preview.rows[0].position,3)
 await env.automation.command({action:'resume',collectionId:started.collectionId});assert.equal((await env.automation.command({action:'status'})).preview.rows[0].position,4)
 env.page.value.rows[0].position=2;await env.automation.changed(state,{...sender,id:'evil'});assert.equal((await env.automation.command({action:'status'})).preview.rows[0].position,4)
 env.tab.url=source+'&keywordRules=changed';env.page.value.source_url=env.tab.url;await env.automation.navigated(1,env.tab.url)
 assert.equal((await env.automation.command({action:'status'})).status,'paused');assert.equal(env.writes.length,0)
 await assert.rejects(env.automation.command({action:'submit',collectionId:'stale'}),/采集已变化/);assert.equal(env.writes.length,0)
 await env.automation.command({action:'submit',collectionId:started.collectionId});assert.equal(env.writes.length,1)
})
test('partial submission keeps acknowledgments and retries only unfinished pages after worker restart',async()=>{
 const env=await setup();const started=await env.automation.command({action:'start',websiteId:1})
 env.tab.url=source.replace('offset=0','offset=100');env.page.value={...sample(),source_url:env.tab.url,rows:[{...sample().rows[0],keyword:'second'}]}
 await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},{id:'extension',frameId:0,tab:env.tab})
 let attempts=0
 const bridge=async request=>{if(request.type==='API'&&++attempts===2)throw new Error('offline');return env.bridge(request)}
 const worker=env.createKeywordAutomation(env.browser,bridge),failed=await worker.command({action:'submit',collectionId:started.collectionId})
 assert.equal(failed.status,'paused');assert.equal(failed.pending_count,1);assert.equal(env.writes.length,1);assert.match(failed.error,/offline/)
 const next=env.createKeywordAutomation(env.browser,env.bridge);delete env.session.keywordCollectionSession
 const saved=await next.command({action:'submit',collectionId:started.collectionId});assert.equal(saved.status,'submitted');assert.equal(env.writes.length,2)
 assert.deepEqual(env.writes.map(body=>body.rows[0].keyword),['word','second'])
})
test('closing report or browser pauses without losing data and submission does not require the original tab',async()=>{
 const env=await setup();const started=await env.automation.command({action:'start',websiteId:1});delete env.session.keywordCollectionSession
 const next=env.createKeywordAutomation(env.browser,env.bridge)
 const stopped=await next.command({action:'status'});assert.equal(stopped.status,'paused');assert.equal(stopped.keyword_count,1);assert.equal(env.writes.length,0)
 await next.removed(1);env.browser.tabs.get=async()=>{throw new Error('tab closed')}
 const submitted=await next.command({action:'submit',collectionId:started.collectionId});assert.equal(submitted.status,'submitted');assert.equal(env.writes.length,1)
})
test('local capacity preserves all collected pages and prevents replacing a pending report',async()=>{
 const env=await setup();const started=await env.automation.command({action:'start',websiteId:1})
 for(let index=1;index<=20;index++){
  env.tab.url=source.replace('offset=0','offset='+index*100);env.page.value={...sample(),source_url:env.tab.url,rows:[{...sample().rows[0],keyword:'word '+index}]}
  await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},{id:'extension',frameId:0,tab:env.tab})
 }
 const full=await env.automation.command({action:'status'});assert.equal(full.status,'paused');assert.equal(full.page_count,20);assert.equal(full.keyword_count,20);assert.match(full.error,/采集已满/);assert.equal(env.writes.length,0)
 await assert.rejects(env.automation.command({action:'start',websiteId:1}),/先确认提交/)
 env.local.draftOwner='different';assert.equal((await env.automation.command({action:'status'})).status,'stopped');await assert.rejects(env.automation.command({action:'submit',collectionId:started.collectionId}),/采集已变化/);assert.equal(env.writes.length,0)
 env.local.draftOwner='workspace';assert.equal((await env.automation.command({action:'status'})).page_count,20)
})
test('recapturing a page replaces its local values while keyword counts deduplicate across pages',async()=>{
 const env=await setup();await env.automation.command({action:'start',websiteId:1})
 env.tab.url=source.replace('offset=0','offset=100');env.page.value={...sample(),source_url:env.tab.url,rows:[{...sample().rows[0],keyword:' WORD '}]}
 const sender={id:'extension',frameId:0,tab:env.tab};await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},sender)
 let current=await env.automation.command({action:'status'});assert.equal(current.keyword_count,1);assert.equal(current.page_count,2)
 env.page.value.rows[0].position=7;await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true},sender)
 current=await env.automation.command({action:'status'});assert.equal(current.page_count,2);assert.equal(current.preview.rows[0].position,7);assert.equal(env.writes.length,0)
})
test('changing sort on the same pagination keeps previously collected keywords',async()=>{
 const env=await setup();await env.automation.command({action:'start',websiteId:1})
 env.page.value.rows[0].keyword='different keyword'
 await env.automation.changed({url:source,kind:'ahrefs',report:'keywords',ready:true},{id:'extension',frameId:0,tab:env.tab})
 const current=await env.automation.command({action:'status'});assert.equal(current.keyword_count,2);assert.equal(current.page_count,1)
 await env.automation.command({action:'submit',collectionId:current.collectionId});assert.deepEqual(env.writes.map(body=>body.rows[0].keyword),['word','different keyword'])
})
test('old unsent pages recover for review without replaying previously saved records',async()=>{
 const env=await setup();env.local.keywordOutbox={[JSON.stringify('workspace')]:[{websiteId:1,body:sample(),hash:'legacy-pending'}]}
 const restored=await env.automation.command({action:'status'});assert.equal(restored.status,'paused');assert.equal(restored.keyword_count,1);assert.equal(env.writes.length,0)
 const submitted=await env.automation.command({action:'submit',collectionId:restored.collectionId});assert.equal(submitted.status,'submitted');assert.equal(env.writes.length,1)
 assert.equal(env.local.keywordOutbox[JSON.stringify('workspace')].length,0)
})
test('protocol requires an explicit collection identifier for mutations',async()=>{
 const {readBridgeRequest}=await server.ssrLoadModule('/extension/src/protocol.ts')
 for(const action of ['submit','pause','resume']){assert.throws(()=>readBridgeRequest({type:'KEYWORD_AUTOMATION',action}),/参数/);assert.equal(readBridgeRequest({type:'KEYWORD_AUTOMATION',action,collectionId:'reviewed'}).collectionId,'reviewed')}
})
test('revoked permission pauses collection but preserves the explicit submission of existing local data',async()=>{
 const env=await setup(),started=await env.automation.command({action:'start',websiteId:1})
 env.browser.permissions.contains=async()=>false
 await env.automation.changed({url:source,kind:'ahrefs',report:'keywords',ready:true},{id:'extension',frameId:0,tab:env.tab})
 const paused=await env.automation.command({action:'status'});assert.equal(paused.status,'paused');assert.match(paused.error,/权限已撤销/);assert.equal(paused.keyword_count,1);assert.equal(env.writes.length,0)
 assert.equal((await env.automation.command({action:'submit',collectionId:started.collectionId})).status,'submitted');assert.equal(env.writes.length,1)
})
test('incomplete receipts keep pending pages and local storage failures retain the previous collection',async()=>{
 const env=await setup(),started=await env.automation.command({action:'start',websiteId:1})
 const broken=env.createKeywordAutomation(env.browser,async request=>request.type==='API'?{}:env.bridge(request))
 const response=await broken.command({action:'submit',collectionId:started.collectionId});assert.equal(response.status,'paused');assert.equal(response.pending_count,1);assert.match(response.error,/回执不完整/)
 const set=env.browser.storage.local.set;env.browser.storage.local.set=async()=>{throw new Error('quota')}
 env.page.value.rows[0].position=9
 await assert.rejects(env.automation.command({action:'resume',collectionId:started.collectionId}),/quota/)
 env.browser.storage.local.set=set
 assert.equal((await env.automation.command({action:'status'})).preview.rows[0].position,3);assert.equal(env.writes.length,0)
})
