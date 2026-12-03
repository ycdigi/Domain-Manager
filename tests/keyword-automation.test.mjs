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
 const storage=data=>({get:async keys=>Object.fromEntries(keys.map(key=>[key,data[key]])),set:async value=>Object.assign(data,structuredClone(value)),remove:async key=>delete data[key]})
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
test('one start persists current page; pagination works without panel and survives worker recreation',async()=>{
 const env=await setup();await assert.rejects(env.automation.command({action:'start',websiteId:1,report:{source_url:source,report_date:'2026-12-01'}}),/预览不同/);assert.equal(env.writes.length,0)
 await env.automation.command({action:'start',websiteId:1});assert.equal(env.writes.length,1)
 env.tab.url=source.replace('offset=0','offset=100');env.page.value={...sample(),source_url:env.tab.url,rows:[{...sample().rows[0],keyword:'second'}]}
 const next=env.createKeywordAutomation(env.browser,env.bridge)
 const sender={id:'extension',frameId:0,tab:{...env.tab}}
 await next.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true,revision:'second'},sender)
 assert.equal(env.writes.length,2)
 await next.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true,revision:'cosmetic'},sender);assert.equal(env.writes.length,2)
 await next.command({action:'pause'});env.page.value.rows[0].position=4
 await next.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true,revision:'new'},sender);assert.equal(env.writes.length,2)
})
test('failures preserve outbox and resume flushes it before current page; scope changes and untrusted senders cannot write',async()=>{
 const env=await setup();env.failure.value=true;await env.automation.command({action:'start',websiteId:1});assert.equal((await env.automation.command({action:'status'})).status,'paused');assert.equal(env.local.keywordOutbox[JSON.stringify('workspace')].length,1)
 env.failure.value=false;await env.automation.command({action:'resume'});assert.equal(env.writes.length,1);assert.equal(env.local.keywordOutbox[JSON.stringify('workspace')].length,0)
 env.page.value.rows[0].position=2
 await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true,revision:'x'},{id:'evil',frameId:0,tab:env.tab});assert.equal(env.writes.length,1)
 env.tab.url=source+'&keywordRules=changed';env.page.value.source_url=env.tab.url
 await env.automation.changed({url:env.tab.url,kind:'ahrefs',report:'keywords',ready:true,revision:'filter'},{id:'extension',frameId:0,tab:env.tab});assert.equal(env.writes.length,1);assert.equal((await env.automation.command({action:'status'})).status,'paused')
})
test('browser session loss never restarts automatic capture; closing tab and losing credentials stop writes',async()=>{
 const env=await setup();await env.automation.command({action:'start',websiteId:1});delete env.session.keywordSession
 const next=env.createKeywordAutomation(env.browser,env.bridge);await next.changed({url:source,kind:'ahrefs',report:'keywords',ready:true,revision:'x'},{id:'extension',frameId:0,tab:env.tab});assert.equal(env.writes.length,1)
 assert.equal((await next.command({action:'status'})).status,'stopped')
 await next.command({action:'start',websiteId:1});await next.removed(1);assert.equal((await next.command({action:'status'})).status,'stopped')
})
test('outbox limits never overwrite pending pages; identity and permission changes cannot send queued records',async()=>{
 const env=await setup();await env.automation.command({action:'start',websiteId:1})
 const pending={websiteId:1,body:sample(),hash:'pending'}
 env.local.keywordOutbox[JSON.stringify('workspace')]=Array.from({length:20},(_,index)=>({...pending,hash:'pending-'+index}))
 env.page.value.rows[0].keyword='new page'
 await env.automation.changed({url:source,kind:'ahrefs',report:'keywords',ready:true,revision:'changed'},{id:'extension',frameId:0,tab:env.tab})
 assert.equal(env.writes.length,1);assert.equal(env.local.keywordOutbox[JSON.stringify('workspace')].length,20);assert.match((await env.automation.command({action:'status'})).error,/队列已满/)
 env.local.draftOwner='different';env.page.value.rows[0].position=9
 await env.automation.changed({url:source,kind:'ahrefs',report:'keywords',ready:true,revision:'changed'},{id:'extension',frameId:0,tab:env.tab});assert.equal(env.writes.length,1)
 assert.equal((await env.automation.command({action:'status'})).status,'stopped')
})
