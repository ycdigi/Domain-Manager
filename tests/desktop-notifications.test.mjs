import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
test('notification feed includes due reviews and recovery, excludes completed and paused work',async()=>{
 const store=database();store.init()
 try{
 store.sql("INSERT INTO websites(id,name,stage) VALUES(1,'One','增长'),(2,'Paused','暂停'); INSERT INTO website_tasks(website_id,task_type,title,due_at,status) VALUES(1,'SEO复查','Review','2026-01-01','待做'),(1,'SEO复查','Done','2026-01-01','已完成'),(2,'SEO复查','Paused','2026-01-01','待做')")
 store.sql("INSERT INTO ops_incidents(id,dedupe_key,severity,opened_at,last_seen_at,resolved_at) VALUES('i','system:scheduler_stale','critical','2026-12-03','2026-12-03','2026-12-04')")
 const {notificationFeed}=await server.ssrLoadModule('/functions/domain/desktop-notifications.ts')
 const feed=await notificationFeed(store.db,'2026-12-04')
 assert.equal(feed.items.length,2);assert.ok(feed.items.some(x=>x.key==='incident:i:2026-12-04'));assert.ok(feed.items.some(x=>x.title==='SEO 复查到期'&&x.detail.includes('Review')))
 }finally{store.close()}
})
test('quiet hours span midnight and equal hours mean no quiet period',async()=>{
 const {quietNow}=await server.ssrLoadModule('/extension/src/notifications.ts')
 assert.equal(quietNow(23,22,8),true);assert.equal(quietNow(7,22,8),true);assert.equal(quietNow(12,22,8),false);assert.equal(quietNow(12,8,8),false)
})
test('notifications are opt-in, respect quiet hours, deduplicate alerts and clear badge on read',async()=>{
 const {createNotifications}=await server.ssrLoadModule('/extension/src/notifications.ts')
 let data={connection:{origin:'https://example.test',token:'session'},draftOwner:'one'},calls=0,alerts=[],badge='',alarm
 const event={addListener(){}}
 const browser={storage:{local:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,data[k]])),set:async value=>Object.assign(data,value)},onChanged:event},permissions:{contains:async()=>true},runtime:{onStartup:event,getURL:path=>'chrome-extension://test/'+path},alarms:{onAlarm:event,create:async()=>{alarm=true},clear:async()=>{alarm=false}},action:{setBadgeText:async({text})=>{badge=text}},notifications:{onClicked:event,create:async(id,value)=>alerts.push(value),clear:async()=>{}},tabs:{create:async()=>{}}}
 const feed={items:[{key:'one',title:'网站监控异常',detail:'private domain',path:'/monitor',at:'2026-12-04'}],truncated:false}
 const notificationApi=browser.notifications;delete browser.notifications
 const engine=createNotifications(browser,async()=>{calls++;return feed})
 browser.notifications=notificationApi
 await engine.check();assert.equal(calls,0)
 await engine.command({action:'save',value:{enabled:true,quietStart:0,quietEnd:0}})
 assert.equal(alarm,true);assert.equal(alerts.length,1);assert.equal(badge,'1');assert.ok(!alerts[0].message.includes('private domain'))
 await engine.check();assert.equal(alerts.length,1)
 await engine.command({action:'read'});assert.equal(badge,'')
 await engine.check();assert.equal(badge,'')
 const hour=new Date().getHours()
 await engine.command({action:'save',value:{enabled:true,quietStart:hour,quietEnd:(hour+1)%24}})
 feed.items=[{...feed.items[0],key:'two'}];await engine.check();assert.equal(alerts.length,1)
 await engine.command({action:'save',value:{enabled:true,quietStart:0,quietEnd:0}});assert.equal(alerts.length,2)
 await engine.command({action:'save',value:{enabled:false,quietStart:0,quietEnd:0}});const before=calls;await engine.check();assert.equal(calls,before);assert.equal(alarm,false)
})
test('installer files require authentication and only allow declared artifacts',async()=>{
 const {onRequestGet}=await server.ssrLoadModule('/functions/api/install/[file].ts')
 let gets=0
 const env={USER:'user',PASS:'secret',ARCHIVE:{get:async()=>{gets++;return {body:'test'}}}}
 assert.equal((await onRequestGet({env,params:{file:'extension.tar.gz'},request:new Request('https://test/api/install/extension.tar.gz')})).status,401);assert.equal(gets,0)
 const {issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts'),token=await issueSessionToken('user','secret')
 const request=new Request('https://test/api/install/anything',{headers:{Authorization:'Bearer '+token}})
 assert.equal((await onRequestGet({env,params:{file:'../private'},request})).status,404);assert.equal(gets,0)
 assert.equal((await onRequestGet({env,params:{file:'extension.tar.gz'},request})).status,200)
})
