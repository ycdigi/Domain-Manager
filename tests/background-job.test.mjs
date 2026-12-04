import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>vite.close())
test('background receipt polling waits for visibility, returns the result and never repeats the original write',async()=>{
 const {resolveJob}=await vite.ssrLoadModule('/shared/background-job.ts'),calls=[];let visible=false,waited=0
 const result=await resolveJob({job_id:'one',state:'queued'},async path=>{calls.push(path);return {state:calls.length===1?'running':'succeeded',result:{saved:true}}},{visible:()=>visible,waitVisible:async()=>{waited++;visible=true},sleep:async()=>{}})
 assert.deepEqual(result,{saved:true});assert.equal(waited,1);assert.deepEqual(calls,['/api/jobs/one','/api/jobs/one'])
})
test('dead tasks stop polling and expose the safe error code',async()=>{
 const {resolveJob}=await vite.ssrLoadModule('/shared/background-job.ts')
 await assert.rejects(resolveJob({job_id:'one'},async()=>({state:'dead',last_error:'upstream_timeout'}),{visible:()=>true,waitVisible:async()=>{},sleep:async()=>{}}),/upstream_timeout/)
})
test('website paging collects each cursor once and rejects a repeated server cursor',async()=>{
 const {readWebsitePages}=await vite.ssrLoadModule('/shared/website-pages.ts'),calls=[]
 const result=await readWebsitePages(async path=>{calls.push(path);return calls.length===1?{items:[{id:1}],next_cursor:'1'}:{items:[{id:2}],next_cursor:null}})
 assert.deepEqual(result,[{id:1},{id:2}]);assert.match(calls[1],/cursor=1/)
 await assert.rejects(readWebsitePages(async()=>({items:[{id:1}],next_cursor:'1'})),/分页/)
})
test('extension sidepanel resolves a task receipt through read-only RPC without resending the write',async()=>{
 const calls=[],previous=globalThis.chrome
 globalThis.chrome={runtime:{sendMessage:async request=>{calls.push(request);return {ok:true,data:request.method==='GET'?{state:'succeeded',result:{saved:true}}:{job_id:'one',state:'queued'}}}}}
 try{const {rpc}=await vite.ssrLoadModule('/extension/src/rpc.ts');assert.deepEqual(await rpc({type:'API',path:'/api/jobs',method:'POST',body:{type:'export_backup'}}),{saved:true});assert.equal(calls.length,2);assert.equal(calls[1].method,'GET')}
 finally{globalThis.chrome=previous}
})
