import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
after(() => server.close())
const { createReadCache } = await server.ssrLoadModule('/shared/read-cache.ts')
const setup = () => {
 let time=1000,calls=0,owner='one',fail=false
 const map=new Map(),listeners=[],locks=new Map()
 const storage={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)||null,setItem(k,v){map.set(k,v);for(const c of listeners)c.receive(k,v)},removeItem(k){map.delete(k);for(const c of listeners)c.receive(k,null)}}
 const options={scope:async()=>owner,now:()=>time,storage,read:async()=>{calls++;if(fail)throw Error('quota');return {n:calls}},lock:async(name,fn)=>{const before=locks.get(name)||Promise.resolve();const pending=before.catch(()=>{}).then(fn);locks.set(name,pending);try{return await pending}finally{if(locks.get(name)===pending)locks.delete(name)}}}
 const client=()=>{const c=createReadCache(options);listeners.push(c);return c}
 return {client,get calls(){return calls},set time(v){time=v},set owner(v){owner=v},set fail(v){fail=v},map}
}
test('six windows share one read and expired data refreshes once after five minutes',async()=>{
 const s=setup(),clients=Array.from({length:6},s.client)
 const values=await Promise.all(clients.map(c=>c.get('/api/websites')))
 assert.equal(s.calls,1);assert.ok(values.every(v=>v.n===1))
 s.time=301001;await Promise.all(clients.map(c=>c.get('/api/websites')));assert.equal(s.calls,2)
 await clients[0].get('/api/websites',true);assert.equal(s.calls,3)
})
test('invalidation crosses windows, save receipts replace data and failures preserve old values',async()=>{
 const s=setup(),a=s.client(),b=s.client();await a.get('/api/websites');await b.get('/api/websites')
 a.invalidate('/api/websites');await b.get('/api/websites');assert.equal(s.calls,2)
 await a.set('/api/websites',{n:99});assert.equal((await b.get('/api/websites')).n,99)
 s.fail=true;await assert.rejects(b.get('/api/websites',true),/quota/)
 assert.equal((await b.get('/api/websites')).n,99)
})
test('session switch and logout never reuse a previous account snapshot',async()=>{
 const s=setup(),c=s.client();await c.get('/api/websites');s.owner='two';assert.equal((await c.get('/api/websites')).n,2)
 c.clear();assert.equal((await c.get('/api/websites')).n,3)
 s.owner=null;await assert.rejects(c.get('/api/websites'),/登录/)
})
test('late reads cannot overwrite a save or an account change',async()=>{
 let finish,owner='one';const c=createReadCache({scope:async()=>owner,read:()=>new Promise(r=>{finish=r})})
 const pending=c.get('/api/websites');await new Promise(r=>setImmediate(r));await c.set('/api/websites',{n:9});assert.equal((await c.get('/api/websites')).n,9);finish({n:1});assert.deepEqual(await pending,{n:9})
 const second=c.get('/api/websites',true);await new Promise(r=>setImmediate(r));owner='two';finish({n:1});await assert.rejects(second,/会话/)
})

test('simultaneous save receipts preserve changes to different rows',async()=>{
 const s=setup(),a=s.client(),b=s.client();await a.set('/api/websites',[{id:1,n:0},{id:2,n:0}]);await b.get('/api/websites')
 await Promise.all([a.update('/api/websites',rows=>rows.map(row=>row.id===1?{...row,n:1}:row)),b.update('/api/websites',rows=>rows.map(row=>row.id===2?{...row,n:2}:row))])
 assert.deepEqual(await a.get('/api/websites'),[{id:1,n:1},{id:2,n:2}])
})

test('freshness follows snapshot time and failed reads back off without blocking manual refresh',async()=>{
 const s=setup(),c=s.client();await c.get('/api/websites');s.time=240000;assert.equal(c.expiresIn('/api/websites'),61000)
 s.time=302000;s.fail=true;await assert.rejects(c.get('/api/websites'),/quota/);assert.equal(c.expiresIn('/api/websites'),300000)
 const calls=s.calls;await assert.rejects(c.get('/api/websites'),/quota/);assert.equal(s.calls,calls)
 await assert.rejects(c.get('/api/websites',true),/quota/);assert.equal(s.calls,calls+1)
})
test('concurrent manual refreshes share the new server result across windows',async()=>{
 const s=setup(),clients=Array.from({length:6},s.client);await Promise.all(clients.map(c=>c.get('/api/websites')))
 await Promise.all(clients.map(c=>c.get('/api/websites',true)));assert.equal(s.calls,2)
})
