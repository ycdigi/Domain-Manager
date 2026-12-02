import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const view=await server.ssrLoadModule('/extension/src/gsc-view.ts')
test('GSC labels shorten dates and display paths without changing href or query',()=>{
 assert.equal(view.gscShortDate('2026-08-30'),'08-30');assert.equal(view.gscUrlPath('https://www.example.test/tools/a?x=1#top'),'/tools/a?x=1#top');assert.equal(view.gscUrlPath('https://example.test/'),'/')
})
test('pending sites only include observed GSC resources, respect 20 days, and deduplicate aliases',()=>{
 const now=Date.parse('2026-12-02T00:00:00Z')
 const sites=[{id:1,domains:['one.test'],gsc_saved_at:null},{id:2,domains:['two.test'],gsc_saved_at:'2026-11-12T00:00:00Z'},{id:3,domains:['three.test'],gsc_saved_at:'2026-11-11T00:00:00Z'},{id:4,domains:['four.test']},{id:5,domains:['not-in-gsc.test']}]
 const rows=view.pendingGscSites(['https://one.test/','https://two.test/','https://www.three.test/','sc-domain:three.test','https://four.test/','https://foreign.test/'],sites,1,now)
 assert.deepEqual(rows.map(r=>r.id),[4,3]);assert.equal(rows[0].known,false);assert.equal(rows[1].known,true)
 assert.equal(view.pendingGscSites(['https://two.test/'],sites,1,now+1).length,1)
})
