import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>vite.close())
test('native transport combines frames, probes availability, and never retries writes',async()=>{
 const {createNativeCache}=await vite.ssrLoadModule('/extension/src/native-cache.ts')
 let sends=0,fail=false
 const browser={runtime:{connectNative(){let receive,disconnect;return {onMessage:{addListener:fn=>receive=fn},onDisconnect:{addListener:fn=>disconnect=fn},disconnect(){},postMessage(message){sends++;queueMicrotask(()=>{if(fail){disconnect();return}const text=JSON.stringify(message.type==='status'?{available:true}:{status:200,body:'{"status":200,"data":"中文"}'});receive({chunk:text.slice(0,8)});receive({chunk:text.slice(8)});receive({done:true})})}}}}}
 const cache=createNativeCache(browser)
 assert.equal(await cache.status(),true);assert.equal(await cache.status(),true);assert.equal(sends,1)
 assert.equal((await cache.send({path:'/api/websites'})).status,200)
 fail=true;await assert.rejects(cache.send({method:'PATCH'}),/中断/);assert.equal(sends,3)
})
test('missing native host is reported as unavailable',async()=>{
 const {createNativeCache}=await vite.ssrLoadModule('/extension/src/native-cache.ts')
 assert.equal(await createNativeCache({runtime:{}}).status(),false)
})
test('local session authentication never touches D1 and isolates invalid signatures',async()=>{
 const {onRequestGet}=await vite.ssrLoadModule('/functions/api/local-cache-session.ts')
 const {issueSessionToken}=await vite.ssrLoadModule('/functions/utils/auth.ts')
 const call=token=>onRequestGet({env:{USER:'owner',PASS:'secret',get DB(){throw Error('D1 must not be accessed')}},request:new Request('https://test/api/local-cache-session',{headers:{Authorization:'Bearer '+token}})})
 assert.deepEqual((await (await call(await issueSessionToken('owner','secret'))).json()).data,{workspace:'owner'})
 assert.equal((await call(await issueSessionToken('owner','wrong'))).status,401)
})
test('visible refresh reads on entry and foreground only, never on a timer',async()=>{
 const fs=await import('node:fs/promises'),vm=await import('node:vm'),ts=await import('typescript')
 const hooks={},listeners={},document={visibilityState:'visible',addEventListener:(name,fn)=>listeners[name]=fn,removeEventListener:name=>delete listeners[name]}
 const source=(await fs.readFile(new URL('../src/composables/useVisibleRefresh.ts',import.meta.url),'utf8')).replace(/import[^\n]+\n/,'').replace('export const useVisibleRefresh','globalThis.useVisibleRefresh')
 const context={document,setTimeout(){throw Error('Passive timers must not fetch')},...Object.fromEntries(['onMounted','onActivated','onDeactivated','onUnmounted'].map(name=>[name,fn=>hooks[name]=fn]))}
 vm.runInNewContext(ts.default.transpileModule(source,{compilerOptions:{target:ts.default.ScriptTarget.ES2022}}).outputText,context)
 let reads=0
 context.useVisibleRefresh(async()=>{reads++})
 hooks.onMounted();await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,1)
 document.visibilityState='hidden';listeners.visibilitychange();assert.equal(reads,1)
 document.visibilityState='visible';listeners.visibilitychange();await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2)
 hooks.onDeactivated();listeners.visibilitychange();assert.equal(reads,2)
 hooks.onUnmounted();assert.equal(listeners.visibilitychange,undefined)
})
test('multipart imports invalidate shared data before and after dispatch without replay',async()=>{
 const fs=await import('node:fs/promises'),vm=await import('node:vm'),ts=await import('typescript')
 const source=await fs.readFile(new URL('../src/utils/request.ts',import.meta.url),'utf8'),events=[]
 let fail=false
 const modules={
  './localCache':{sharedResponse:async()=>null,invalidateSharedCache:async()=>events.push('invalidate')},
  '../../shared/api-response':{readApiResponse:async response=>response.json()},
  './auth':{useAuth:()=>({getAuthToken:()=>({token:'token'}),clearAuth(){}})},
  '../router':{default:{push:async()=>{}}}
 }
 const exports={}
 vm.runInNewContext(ts.default.transpileModule(source,{compilerOptions:{target:ts.default.ScriptTarget.ES2022,module:ts.default.ModuleKind.CommonJS}}).outputText,{exports,require:name=>modules[name],Headers,FormData,Response,Error,fetch:async()=>{events.push('write');if(fail)throw Error('network lost');return Response.json({status:200,data:'saved'})}})
 assert.equal(await exports.api.upload('/api/backups',new FormData()),'saved')
 assert.deepEqual(events,['invalidate','write','invalidate'])
 events.length=0;fail=true
 await assert.rejects(exports.api.upload('/api/backups',new FormData()),/network lost/)
 assert.deepEqual(events,['invalidate','write','invalidate'])
})
