// Only injected into authorized Domain Manager pages. Never uses extension credentials.
declare const chrome:any
window.addEventListener('message',async event=>{
 if(event.source!==window||event.origin!==location.origin||event.data?.type!=='domain-manager:local-request'||typeof event.data.id!=='string')return
 const {id,request}=event.data
 try{
  const result=await chrome.runtime.sendMessage({type:'LOCAL_CACHE',request})
  window.postMessage({type:'domain-manager:local-response',id,...result},location.origin)
 }catch(error){window.postMessage({type:'domain-manager:local-response',id,error:(error as Error).message},location.origin)}
})
