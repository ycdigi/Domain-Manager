import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quotaWindow, quotaLevel, storageLevel, sumMetrics } from '../scripts/cloudflare-budget-model.mjs'
test('UTC quota days reset at 08:00 Shanghai and partial days cannot be accepted',()=>{
 const w=quotaWindow('2026-12-01',new Date('2026-12-02T00:00:01Z'));assert.equal(w.complete,true);assert.equal(w.reset,'2026-12-02T00:00:00.000Z');assert.match(w.reset_shanghai,/08:00/)
 assert.equal(quotaWindow('2026-12-02',new Date('2026-12-02T01:00:00Z')).complete,false)
 assert.throws(()=>quotaWindow('2026-12-03',new Date('2026-12-02T01:00:00Z')))
})
test('missing account coverage is unknown rather than zero; thresholds use shared free limits',()=>{
 assert.equal(quotaLevel(null,5000000),'unknown');assert.equal(quotaLevel(3000000,5000000),'warning');assert.equal(quotaLevel(4000000,5000000),'high_risk')
 assert.equal(storageLevel(null),'unknown');assert.equal(storageLevel(undefined),'unknown');assert.equal(storageLevel(350000000),'warning');assert.equal(storageLevel(400000000),'action_required');assert.equal(sumMetrics([{sum:{rowsRead:50}},{sum:{rowsRead:60}}],'rowsRead'),110)
})
