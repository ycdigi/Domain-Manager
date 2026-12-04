import {createNativeCache} from './native-cache'
export const quietNow=(hour:number,start:number,end:number)=>start===end?false:start<end?hour>=start&&hour<end:hour>=start||hour<end
export type NotificationSettings={enabled:boolean;quietStart:number;quietEnd:number}
export const defaultNotifications:NotificationSettings={enabled:false,quietStart:22,quietEnd:8}
type Item={key:string;title:string;detail:string;path:string;at:string}
export function validateNotificationSettings(value:any):asserts value is NotificationSettings{
 if(!value||typeof value.enabled!=='boolean'||![value.quietStart,value.quietEnd].every(n=>Number.isInteger(n)&&n>=0&&n<=23))throw Error('通知设置无效')
}
export function createNotifications(browser:any,handle:(message:any)=>Promise<any>){
 const native=createNativeCache(browser),store=browser.storage.local,alarm='domain-manager-notifications'
 let pending:Promise<void>|undefined
 const scope=(data:any)=>data.connection?.token?`${data.connection.origin}|${data.draftOwner||''}`:''
 const current=async(token:string)=>(await store.get('connection')).connection?.token===token
 const read=async()=>{const data=await store.get(['connection','draftOwner','notificationSettings','notificationState']);return {settings:data.notificationSettings||defaultNotifications,state:data.notificationState?.scope===scope(data)?data.notificationState:{items:[],read:[],seen:[]}}}
 const check=async()=>{
  if(pending)return pending
  pending=(async()=>{
   const data=await store.get(['connection','draftOwner','notificationSettings','notificationState']),settings=data.notificationSettings||defaultNotifications,token=data.connection?.token
   if(!token||!settings.enabled){await browser.action.setBadgeText({text:''});return}
   const prior=data.notificationState?.scope===scope(data)?data.notificationState:{seen:[],read:[]}
   try{
    const feed=await handle({type:'API',path:'/api/notifications'});if(!await current(token))return
    const items:Item[]=feed.items,unread=items.filter(item=>!prior.read.includes(item.key)),fresh=items.filter(item=>!prior.seen.includes(item.key))
    const state={...prior,scope:scope(data),items,truncated:feed.truncated,error:'',checkedAt:Date.now()}
    await store.set({notificationState:state});await browser.action.setBadgeText({text:unread.length?String(unread.length):''})
    if(!fresh.length||quietNow(new Date().getHours(),settings.quietStart,settings.quietEnd)||!await browser.permissions.contains({permissions:['notifications']}))return
    let eligible=fresh
    const shared=await native.status()
    if(shared){const result=await native.send({origin:data.connection.origin,path:'/api/notifications',method:'GET',token,claim:fresh.map(x=>x.key)});if(!Array.isArray(result.claimed))throw Error('请更新本机服务后启用跨配置通知去重');eligible=fresh.filter(x=>result.claimed.includes(x.key))}
    if(!await current(token))return
    if(eligible.length)await browser.notifications.create('domain-manager-summary',{type:'basic',iconUrl:browser.runtime.getURL('icons/icon-128.png'),title:'网站管理助手',message:`${eligible.length} 条新提醒：${eligible.slice(0,3).map(x=>x.title).join('、')}。打开插件设置查看通知。`})
    if(!await current(token))return
    await store.set({notificationState:{...state,shared,seen:[...new Set([...prior.seen,...fresh.map(x=>x.key)])].slice(-500)}})
   }catch(error){if(await current(token))await store.set({notificationState:{...prior,scope:scope(data),error:(error as Error).message}})}
  })().finally(()=>{pending=undefined});return pending
 }
 const sync=async()=>{const {settings}=await read();if(settings.enabled){await browser.alarms.create(alarm,{periodInMinutes:5});await check()}else{await browser.alarms.clear(alarm);await browser.action.setBadgeText({text:''})}}
 const command=async(message:any)=>{
  if(pending)await pending
  if(message.action==='save'){validateNotificationSettings(message.value);if(message.value.enabled&&!await browser.permissions.contains({permissions:['notifications']}))throw Error('请先允许 Chrome 通知');await store.set({notificationSettings:message.value});await sync()}
  if(message.action==='refresh')await check()
  if(message.action==='read'){const {state}=await read();await store.set({notificationState:{...state,read:[...new Set([...(state.read||[]),...(state.items||[]).map((x:Item)=>x.key)])].slice(-500),seen:[...new Set([...(state.seen||[]),...(state.items||[]).map((x:Item)=>x.key)])].slice(-500)}});await browser.action.setBadgeText({text:''})}
  return read()
 }
 browser.alarms.onAlarm.addListener((event:any)=>{if(event.name===alarm)void check()})
 browser.runtime.onStartup.addListener(()=>{void sync()})
 let listening=false
 const listen=()=>{if(listening||!browser.notifications)return;listening=true;browser.notifications.onClicked.addListener(async(id:string)=>{if(id!=='domain-manager-summary')return;const {connection}=await store.get('connection');if(connection?.token)await browser.tabs.create({url:connection.origin+'/monitor'});await browser.notifications.clear(id)})}
 listen()
 browser.permissions.onAdded?.addListener(listen)
 browser.storage.onChanged.addListener((changes:any,area:string)=>{if(area==='local'&&changes.connection)void sync()})
 void sync().catch(()=>{})
 return {command,check}
}
