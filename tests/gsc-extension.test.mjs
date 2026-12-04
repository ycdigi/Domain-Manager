import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const gsc=()=>server.ssrLoadModule('/shared/gsc.ts')
const context=()=>({property:'https://example.test/',period_start:'2026-08-29',period_end:'2026-11-28',preset:'3_months',search_type:'web',filters:[],sort:'clicks_desc',summary:{clicks:20,impressions:1000,ctr:2,position:12.4}})
test('GSC uses three calendar months and forbids filters or a 28 day preset',async()=>{
 const {validateGsc}=await gsc();assert.equal(validateGsc(context()),null)
 for(const c of [{...context(),preset:'28_days'},{...context(),property:'https://???'},{...context(),filters:['country:USA']},{...context(),period_start:'2026-02-30'},{...context(),summary:{...context().summary,clicks:null}}])assert.ok(validateGsc(c))
})
test('GSC cannot update at 20 days or earlier; never captured is eligible',async()=>{
 const {gscNextUpdate,gscCanUpdate}=await gsc();const saved='2026-11-01T10:00:00.000Z'
 assert.equal(gscNextUpdate(saved),'2026-11-21T10:00:00.001Z')
 assert.equal(gscCanUpdate(saved,Date.parse('2026-11-21T10:00:00.000Z')),false)
 assert.equal(gscCanUpdate(saved,Date.parse('2026-11-21T10:00:00.001Z')),true)
 assert.equal(gscCanUpdate(null,0),true)
})
test('manual unknown-scope records do not produce GSC additions or drops',async()=>{
 const {topPageTimeline}=await server.ssrLoadModule('/shared/top-pages.ts');const page=url=>({url,clicks:1,impressions:10})
 const result=topPageTimeline([{recorded_date:'2026-11-01',pages:[page('https://example.test/a')]},{recorded_date:'2026-12-01',pages:[page('https://example.test/b')],gsc:context()}])
 assert.equal(result.find(row=>row.url.endsWith('/a')).change,'历史')
 assert.equal(result.find(row=>row.url.endsWith('/b')).change,'在榜')
 assert.equal(result[0].url,'https://example.test/b')
})
test('unique website matching does not silently choose overlapping domain properties',async()=>{
 const {matchWebsite}=await server.ssrLoadModule('/extension/src/model.ts')
 assert.equal(matchWebsite([{id:1,domains:['example.test']}],'https://example.test/a'),1)
 assert.equal(matchWebsite([{id:1,domains:['example.test']},{id:2,domains:['www.example.test']}],'sc-domain:example.test'),null)
 assert.equal(matchWebsite([{id:1,domains:['example.test']}],'https://shop.example.test/article'),1)
 assert.equal(matchWebsite([{id:1,domains:['example.test']},{id:2,domains:['shop.example.test']}],'https://www.shop.example.test/article'),2)
 assert.equal(matchWebsite([{id:1,domains:['example.test']}],'https://example.test.evil.test/'),null)
 assert.equal(matchWebsite([{id:1,domains:['example.test']}],'https://otherexample.test/'),null)
 assert.equal(matchWebsite([{id:1,domains:['example.test']}],'https://EXAMPLE.test./article'),1)
})
test('extension cache makes repeated website lookups local and rejects premature GSC save before fetching',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts');let reads=0
 const state={connection:{origin:'https://example.test',token:'session'},sites:{origin:'https://example.test',saved_at:Date.now(),items:[{id:1,name:'Example',domains:['example.test'],gsc_saved_at:new Date().toISOString()}]}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async key=>{delete state[key]}}}}
 const bridge=createBridge(browser,async()=>{reads++;return Response.json({status:200,data:[]})})
 assert.equal((await bridge({type:'SITES'})).length,1);assert.equal((await bridge({type:'SITES'})).length,1)
 await assert.rejects(bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}}),/20 天/)
 assert.equal(reads,0)
 await assert.rejects(bridge({type:'API',path:'https://attacker.test/api/prompts',method:'POST',body:{}}),/接口/)
 assert.equal(reads,0)
})
test('metric edits send only explicitly entered counts and prompt body is not rewritten',async()=>{
 const {emptyQuickForm,quickRequest}=await server.ssrLoadModule('/extension/src/model.ts')
 const form={...emptyQuickForm('2026-12-01'),website_id:'1',page_count:'0'}
 assert.deepEqual(quickRequest(form),{path:'/api/websites/1',method:'PATCH',body:{page_count:0,content_stats_updated_date:'2026-12-01'}})
 const {parsePromptPaste}=await server.ssrLoadModule('/shared/prompts.ts');assert.equal(parsePromptPaste('运营.检查\n\\- 原文\nC:\\tools').content,'\\- 原文\nC:\\tools')
})
test('another computer capture returns one rejection, then the cached cooldown prevents repeated requests',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts');let calls=0
 const next=new Date(Date.now()+86400000).toISOString()
 const state={connection:{origin:'https://example.test',token:'session'},sites:{origin:'https://example.test',saved_at:Date.now(),items:[{id:1,domains:['example.test'],gsc_saved_at:null}]}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}}
 const bridge=createBridge(browser,async()=>{calls++;return Response.json({message:'GSC 距上次更新须超过 20 天',data:{next_update_at:next}},{status:429})})
 const message={type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}}
 await assert.rejects(bridge(message));await assert.rejects(bridge(message));assert.equal(calls,1)
 assert.ok((await bridge({type:'SITES'}))[0].gsc_saved_at)
})
test('new GSC captures require per-day data; legacy snapshots remain readable and invalid day records fail',async()=>{
 const {validateGsc,recognizeGscDays}=await gsc()
 assert.ok(validateGsc(context(),true))
 const daily=[{date:'2026-11-27',clicks:2,impressions:100,ctr:2,position:12},{date:'2026-11-28',clicks:0,impressions:0,ctr:null,position:null}]
 assert.equal(validateGsc({...context(),daily},true),null)
 assert.ok(validateGsc({...context(),daily:[daily[0],daily[0]]},true))
 assert.ok(validateGsc({...context(),daily:[{...daily[0],date:'2026-12-01'}]},true))
 assert.deepEqual(recognizeGscDays('日期\t点击\t展示\tCTR\t平均排名\n2026-11-27\t2\t100\t2%\t12\n2026-11-28\t0\t0\t—\t—'),daily)
})

test('GSC count labels compact five digits while preserving four-digit and rounding boundaries',async()=>{
 const {gscCompactCount}=await gsc()
 for(const [value,expected] of [[0,'0'],[1214,'1214'],[9999,'9999'],[10000,'10K'],[190123,'190.1K'],[999949,'999.9K'],[999950,'1M'],[1250000,'1.3M'],[123456789,'123.5M']])assert.equal(gscCompactCount(value),expected)
})

test('daily axes add roughly ten percent headroom with readable limits without changing data',async()=>{
 const {gscDailyPlot}=await gsc()
 for(const [peak,expected] of [[0,1],[1,2],[10,11],[37,41],[100,110],[3678,4100],[10000,11000]]){
  const plot=gscDailyPlot([{date:'2026-11-28',clicks:peak,impressions:peak,ctr:null,position:null}],'clicks')
  assert.equal(plot.max,expected)
  assert.equal(plot.points[0].clicks,peak)
  assert.ok(plot.points[0].y>20)
  assert.equal(plot.points[0].y,150-peak/expected*130)
 }
})

test('daily curve uses real date spacing and leaves missing dates disconnected',async()=>{
 const {gscDailyPlot}=await gsc()
 const day=(date,clicks)=>({date,clicks,impressions:clicks*10,ctr:null,position:null})
 const plot=gscDailyPlot([day('2026-11-28',10),day('2026-11-25',0),day('2026-11-26',5)],'clicks')
 const middle=150-5/11*130,top=150-10/11*130
 assert.equal(plot.max,11);assert.equal(plot.points[0].x,38);assert.equal(plot.points[0].y,150)
 assert.equal(plot.points[1].x,234);assert.equal(plot.points[1].y,middle);assert.equal(plot.points[2].x,626);assert.equal(plot.points[2].y,top)
 assert.equal(plot.path,`M38,150 L234,${middle} M626,${top}`)
 assert.equal(gscDailyPlot([day('2026-11-28',0)],'clicks').points[0].x,332)
})

test('optional daily metrics leave unknown values and date gaps disconnected',async()=>{
 const {gscDailyPlot}=await gsc()
 const days=[{date:'2026-11-25',clicks:0,impressions:0,ctr:0,position:1},{date:'2026-11-26',clicks:0,impressions:0,ctr:null,position:null},{date:'2026-11-27',clicks:2,impressions:10,ctr:20,position:5},{date:'2026-11-29',clicks:1,impressions:10,ctr:10,position:3}]
 const plot=gscDailyPlot(days,'ctr')
 assert.equal(plot.max,22);assert.equal(plot.points[0].y,150);assert.equal(plot.points[1].y,null)
 assert.equal(plot.path,`M38,150 M332,${150-20/22*130} M626,${150-10/22*130}`);assert.ok(!plot.path.includes('NaN'))
 assert.equal(gscDailyPlot(days,'position').max,5.5)
 const missing=gscDailyPlot(days.map(day=>({...day,ctr:null})),'ctr');assert.equal(missing.path,'');assert.equal(missing.max,1)
})

test('domain-only picker loads a cached single-site GSC status before blocking premature saves',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts');let reads=0
 const saved=new Date().toISOString(),state={connection:{origin:'https://example.test',token:'session'},sites:{origin:'https://example.test',saved_at:Date.now(),items:[{id:1,domains:['example.test']}]}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}}
 const bridge=createBridge(browser,async(url,options)=>{reads++;assert.equal(options.method,'GET');assert.match(url,/websites\/1\/extension-context\?view=gsc$/);return Response.json({data:{gsc_saved_at:saved}})})
 assert.equal((await bridge({type:'GSC_STATUS',id:1})).gsc_saved_at,saved)
 await bridge({type:'GSC_STATUS',id:1})
 await assert.rejects(bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}}),/20 天/)
 assert.equal(reads,1)
})
test('an older service response cannot be mistaken for a site with no previous GSC capture',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={connection:{origin:'https://example.test',token:'session'}},browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}}
 const bridge=createBridge(browser,async()=>Response.json({data:{website:{id:1,gsc_saved_at:new Date().toISOString()}}}))
 await assert.rejects(bridge({type:'GSC_STATUS',id:1}),/服务|更新时间/)
})
test('successful GSC saves clear old cooldowns and forced status reads consult the server',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const old=new Date(Date.now()-21*86400000).toISOString(),saved=new Date().toISOString()
 const state={connection:{origin:'https://example.test',token:'session'},sites:{origin:'https://example.test',saved_at:Date.now(),items:[{id:1,domains:['example.test'],gsc_saved_at:old}]},cooldowns:{1:new Date(Date.now()-86400000).toISOString()}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}};let reads=0
 const bridge=createBridge(browser,async(_url,options)=>{if(options.method==='GET')reads++;return Response.json({data:{gsc_saved_at:saved}})})
 await bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}})
 assert.equal(state.cooldowns[1],undefined)
 state.cooldowns[1]=new Date(Date.now()+86400000).toISOString()
 assert.equal((await bridge({type:'GSC_STATUS',id:1})).gsc_saved_at,saved)
 assert.equal((await bridge({type:'GSC_STATUS',id:1,force:true})).gsc_saved_at,saved);assert.equal(reads,1)
})
test('expired cooldowns do not skip unknown receipt checks for a domain-only website list',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={connection:{origin:'https://example.test',token:'session'},sites:{items:[{id:1,domains:['example.test']}]},cooldowns:{1:new Date(Date.now()-86400000).toISOString()}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}};let reads=0
 const bridge=createBridge(browser,async(_url,options)=>{reads++;assert.equal(options.method,'GET');return Response.json({data:{gsc_saved_at:new Date().toISOString()}})})
 await assert.rejects(bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}}),/20 天/);assert.equal(reads,1)
})
test('a forced GSC receipt refresh remains effective after reopening and before any save',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts'),old=new Date(Date.now()-21*86400000).toISOString(),saved=new Date().toISOString()
 const state={connection:{origin:'https://example.test',token:'session'},sites:{items:[{id:1,domains:['example.test'],gsc_saved_at:old}]}}
 const browser={storage:{local:{get:async()=>state,set:async values=>Object.assign(state,values),remove:async()=>{}}}};let reads=0
 const bridge=createBridge(browser,async(_url,options)=>{reads++;assert.equal(options.method,'GET');return Response.json({data:{gsc_saved_at:saved}})})
 assert.equal((await bridge({type:'GSC_STATUS',id:1,force:true})).gsc_saved_at,saved)
 assert.equal((await bridge({type:'GSC_STATUS',id:1})).gsc_saved_at,saved)
 await assert.rejects(bridge({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:context()}}),/20 天/);assert.equal(reads,1)
})
