import { createBridge } from './bridge'
declare const chrome:any
const handle=createBridge(chrome)
void chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
chrome.runtime.onMessage.addListener((message:any,sender:any,reply:any)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('sidepanel.html'))return false
 handle(message).then(data=>reply({ok:true,data})).catch((error:any)=>reply({ok:false,error:error.message||'操作失败',data:error.data}))
 return true
})
const menus=()=>{chrome.contextMenus.removeAll(()=>{
 chrome.contextMenus.create({id:'dm-task',title:'为网站添加任务',contexts:['selection','page','link']})
 chrome.contextMenus.create({id:'dm-note',title:'为网站添加想法',contexts:['selection','page','link']})
 chrome.contextMenus.create({id:'dm-prompt',title:'收集为提示词',contexts:['selection']})
 chrome.contextMenus.create({id:'dm-quick',title:'添加到网站管理',contexts:['page','selection','link']})
})}
chrome.runtime.onInstalled.addListener(menus)
const openPanel=(windowId:number)=>{void chrome.sidePanel.open({windowId}).then(()=>chrome.runtime.sendMessage({type:'PAGE_CONTEXT_CHANGED',windowId}).catch(()=>{/* A newly opening sidebar reads the current page on mount. */})).catch(()=>{})}
chrome.action.onClicked.addListener((tab:any)=>{
 openPanel(tab.windowId)
 if(!tab.id||!/^https?:/.test(tab.url||''))return
 void chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>({title:document.title,url:location.href,text:window.getSelection()?.toString()||''})}).then((results:any)=>{
  if(results[0]?.result?.text?.trim())return handle({type:'PENDING_CAPTURE',capture:{...results[0].result,id:crypto.randomUUID(),mode:'quick'}})
 }).catch(()=>{}) // Protected browser pages remain unavailable; the sidebar still supports paste.
})
chrome.contextMenus.onClicked.addListener((info:any,tab:any)=>{
 if(!tab?.windowId)return
 openPanel(tab.windowId)
 void handle({type:'PENDING_CAPTURE',capture:{id:crypto.randomUUID(),mode:info.menuItemId==='dm-prompt'?'prompts':info.menuItemId==='dm-task'?'task':info.menuItemId==='dm-note'?'note':'quick',text:info.selectionText||'',url:info.linkUrl||info.pageUrl||'',title:tab.title||''}})
})
