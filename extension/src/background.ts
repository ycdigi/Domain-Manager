import {createBusinessReplica} from './business-replica'
import {createNotifications} from './notifications'
import { createNativeCache } from './native-cache'
import { createBridge } from './bridge'
import {createPanelSettings} from './panel-settings'
import {readBridgeRequest} from './protocol'
import {createKeywordAutomation} from './keyword-automation'
declare const chrome:any
const nativeCache=createNativeCache(chrome)
const businessReplica=createBusinessReplica(chrome)
chrome.runtime.onMessage.addListener((message:any,sender:any,reply:any)=>{
 if(message?.type!=='LOCAL_CACHE'||sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.url)return false
 const run=async()=>{
  const origin=new URL(sender.url).origin
  if(!/^https?:$/.test(new URL(origin).protocol)||!await chrome.permissions.contains({origins:[origin+'/*']}))throw new Error('工作区地址未授权')
  const available=await nativeCache.status()
  if(message.request?.type==='status')return {available,nativeVersion:nativeCache.version(),extensionVersion:chrome.runtime.getManifest().version,extensionId:chrome.runtime.id}
  if(message.request?.type==='replica-status')return businessReplica.status({origin,token:message.request.token})
  if(message.request?.type==='replica-sync')return businessReplica.sync({origin,token:message.request.token},true)
  if(message.request?.type==='replica-forget')return businessReplica.forget({origin,token:message.request.token})
  if(!available)throw new Error('本机共享缓存未连接')
  if(message.request?.replica!==undefined||message.request?.claim!==undefined)throw Error('此操作仅供插件通知使用');const request={...message.request,origin};const local=await businessReplica.read(request);if(local)return local;const result=await nativeCache.send(request);if(request.method!=='GET'&&result.status>=200&&result.status<300){void businessReplica.sync(request,true).catch(()=>{})}return result
 }
 void run().then(result=>reply({result})).catch(error=>reply({error:error.message}));return true
})
const handle=createBridge(chrome)
const notifications=createNotifications(chrome,handle)
const keywordAutomation=createKeywordAutomation(chrome,handle)
const panelSettings=createPanelSettings(chrome)
void panelSettings.ready.catch((error:Error)=>console.error('侧栏设置读取失败：',error.message))
void chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
chrome.runtime.onMessage.addListener((message:any,sender:any,reply:any)=>{
 if(message?.type==='COLLECTOR_STATE'&&sender.id===chrome.runtime.id&&sender.frameId===0&&sender.tab){keywordAutomation.changed(message.state,sender).then(()=>reply({ok:true})).catch((error:Error)=>reply({ok:false,error:error.message}));return true}
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('sidepanel.html'))return false
 const dispatch=async()=>{const request=readBridgeRequest(message);if(request.type==='NOTIFICATIONS')return notifications.command(request);if(request.type==='KEYWORD_AUTOMATION')return keywordAutomation.command(request);if(request.type==='LOGIN'||request.type==='LOGOUT')await keywordAutomation.stop();return request.type==='PANEL_SETTINGS'?request.value===undefined?panelSettings.read():panelSettings.save(request.value):handle(request)}
 dispatch().then(data=>reply({ok:true,data})).catch((error:any)=>reply({ok:false,error:error.message||'操作失败',data:error.data}))
 return true
})
chrome.tabs.onUpdated.addListener((tabId:number,change:any)=>{if(change.url)void keywordAutomation.navigated(tabId,change.url);if(change.status==='complete')void keywordAutomation.reinject(tabId)})
chrome.tabs.onRemoved.addListener((tabId:number)=>{void keywordAutomation.removed(tabId)})
chrome.permissions.onRemoved?.addListener(()=>{void chrome.permissions.contains({origins:['https://app.ahrefs.com/*']}).then((allowed:boolean)=>{if(!allowed)return keywordAutomation.stop()})})
const menus=()=>{chrome.contextMenus.removeAll(()=>{
 chrome.contextMenus.create({id:'dm-task',title:'为网站添加任务',contexts:['selection','page','link']})
 chrome.contextMenus.create({id:'dm-note',title:'为网站添加想法',contexts:['selection','page','link']})
 chrome.contextMenus.create({id:'dm-prompt',title:'收集为提示词',contexts:['selection']})
 chrome.contextMenus.create({id:'dm-quick',title:'添加到网站管理',contexts:['page','selection','link']})
})}
chrome.runtime.onInstalled.addListener(menus)
const openPanel=(tab:{id?:number;windowId:number})=>{void panelSettings.open(tab).then(()=>{void notifications.check();void chrome.action.setTitle({title:'打开网站管理助手'});return chrome.runtime.sendMessage({type:'PAGE_CONTEXT_CHANGED',windowId:tab.windowId}).catch(()=>{})}).catch((error:Error)=>{void chrome.action.setBadgeText({text:'!'});void chrome.action.setTitle({title:'侧栏打开失败：'+error.message});console.error('侧栏打开失败：',error.message)})}
chrome.action.onClicked.addListener((tab:any)=>{
 openPanel(tab)
 if(!tab.id||!/^https?:/.test(tab.url||''))return
 void chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({title:document.title,url:location.href,text:window.getSelection()?.toString()||''})}).then((results:any)=>{
  if(results[0]?.result?.text?.trim())return handle({type:'PENDING_CAPTURE',capture:{...results[0].result,id:crypto.randomUUID(),mode:'quick'}})
 }).catch(()=>{}) // Protected browser pages remain unavailable; the sidebar still supports paste.
})
chrome.contextMenus.onClicked.addListener((info:any,tab:any)=>{
 if(!tab?.windowId)return
 openPanel(tab)
 void handle({type:'PENDING_CAPTURE',capture:{id:crypto.randomUUID(),mode:info.menuItemId==='dm-prompt'?'prompts':info.menuItemId==='dm-task'?'task':info.menuItemId==='dm-note'?'note':'quick',text:info.selectionText||'',url:info.linkUrl||info.pageUrl||'',title:tab.title||''}})
})

const syncBusiness=async()=>{const {connection}=await chrome.storage.local.get('connection');if(connection&&await businessReplica.ready())try{await businessReplica.sync(connection)}catch{/* State keeps last complete copy and error for the UI. */}}
chrome.alarms.onAlarm.addListener((alarm:any)=>{if(alarm.name==='domain-manager-business-sync')void syncBusiness()})
chrome.runtime.onStartup.addListener(()=>{void chrome.alarms.create('domain-manager-business-sync',{periodInMinutes:60});void syncBusiness()})
chrome.storage.onChanged.addListener((changes:any,area:string)=>{if(area==='local'&&changes.connection?.newValue)void syncBusiness()})
void chrome.alarms.create('domain-manager-business-sync',{periodInMinutes:60})
