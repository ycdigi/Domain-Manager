import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
test('JSON response reader diagnoses HTML fallback without exposing response body',async()=>{
 const {readApiResponse}=await server.ssrLoadModule('/shared/api-response.ts')
 await assert.rejects(readApiResponse(new Response('<!doctype html><title>PRIVATE</title>',{headers:{'Content-Type':'text/html'}}),'/api/extension-catalog?kind=domains'),error=>error.message.includes('/api/extension-catalog')&&error.message.includes('HTML')&&!error.message.includes('PRIVATE'))
 for(const body of ['','not json','null','[]','{}'])await assert.rejects(readApiResponse(new Response(body,{headers:{'Content-Type':'application/json'}}),'/api/domains'),/响应|格式/)
 assert.deepEqual(await readApiResponse(Response.json({status:200,data:[]}),'/api/domains'),{status:200,data:[]})
 assert.deepEqual(await readApiResponse(Response.json({message:'字段错误'},{status:400}),'/api/domains'),{message:'字段错误'})
})
test('missing API routes return JSON rather than the SPA, including unknown extension endpoints',async()=>{
 const {onRequest}=await server.ssrLoadModule('/functions/[[path]].ts')
 for(const path of ['/api/extension-catalog?kind=domains','/api/websites/1/extension-context','/api/unknown']){
  const response=await onRequest({request:new Request('https://example.test'+path,{headers:{Authorization:'Bearer probe'}}),env:{},next:async()=>new Response('<!doctype html>SPA',{headers:{'Content-Type':'text/html'}})})
  assert.equal(response.status,404);assert.equal((await response.json()).status,404);assert.equal(response.headers.get('Cache-Control'),'no-store')
 }
 const valid=await onRequest({request:new Request('https://example.test/api/domains',{headers:{Authorization:'Bearer probe'}}),env:{},next:async()=>Response.json({status:200,data:[]})})
 assert.deepEqual(await valid.json(),{status:200,data:[]})
})
test('all extension reads and login reject HTML with actionable endpoint errors and never cache it',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),state={draftOwner:'fixture',connection:{origin:'https://example.test',token:'session'},toolDrafts:{'renewal:all':{raw:'keep'}}}
 const browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value),remove:async keys=>{for(const key of keys)delete state[key]}}},permissions:{contains:async()=>true}}
 const bridge=createBridge(browser,async()=>new Response('<!doctype html>SPA',{headers:{'Content-Type':'text/html'}}))
 for(const message of [{type:'CATALOG',kind:'domains'},{type:'CATALOG',kind:'accounts'},{type:'SITES'},{type:'CONTEXT',id:1},{type:'GSC_STATUS',id:1},{type:'PROMPT_LIBRARY'},{type:'LOGIN',origin:'https://example.test',username:'a',password:'b'}])await assert.rejects(bridge(message),/接口.*HTML/)
 assert.equal(state.cache,undefined);assert.equal(state.sites,undefined);assert.equal(state.toolDrafts['renewal:all'].raw,'keep')
})
test('HTML 401 clears only the rejected session while preserving local drafts',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),state={connection:{origin:'https://example.test',token:'session'},toolDrafts:{'renewal:all':{raw:'keep'}}}
 const browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value),remove:async keys=>{for(const key of keys)delete state[key]}}}}
 await assert.rejects(createBridge(browser,async()=>new Response('<html>login</html>',{status:401,headers:{'Content-Type':'text/html'}}))({type:'CATALOG',kind:'domains'}),/重新登录/)
 assert.equal(state.connection,undefined);assert.equal(state.toolDrafts['renewal:all'].raw,'keep')
})
