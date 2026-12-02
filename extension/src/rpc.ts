import type { BridgeRequest } from './protocol'
declare const chrome:any
let windowId:number|undefined
export const bindSidebarWindow=async()=>{windowId=(await chrome.windows.getCurrent()).id;return windowId}
export const rpc=async(message:BridgeRequest)=>{
 const kind=String((message as {type?:string})?.type||''),capture=kind.startsWith('CAPTURE_')||kind==='PREPARE_GSC'
 const context=windowId===undefined?{}:{windowId}
 // Snapshot the page at the click, rather than waiting for a tab event to update the UI.
 const page=capture?await chrome.runtime.sendMessage({type:'CURRENT_PAGE',...context}):null
 if(page&&!page.ok)throw new Error(page.error||'当前页面读取失败')
 const response=await chrome.runtime.sendMessage({...message as object,...context,...(page?{expectedPage:page.data}:{})})
 if(!response?.ok){const error=new Error(response?.error||'扩展后台没有响应') as Error&{data?:any};error.data=response?.data;throw error}
 return response.data
}
