// A page talks to its installed extension; no localhost port or shared secret in page storage.
let checked=0,available=false,pending:Promise<boolean>|undefined
const send=(request:unknown,timeout:number)=>new Promise<any>((resolve,reject)=>{
 const id=crypto.randomUUID()
 const done=(error?:Error,value?:unknown)=>{clearTimeout(timer);window.removeEventListener('message',receive);error?reject(error):resolve(value)}
 const receive=(event:MessageEvent)=>{if(event.source!==window||event.origin!==location.origin||event.data?.type!=='domain-manager:local-response'||event.data.id!==id)return;event.data.error?done(new Error(event.data.error)):done(undefined,event.data.result)}
 const timer=setTimeout(()=>done(new Error('未连接本机共享缓存')),timeout)
 window.addEventListener('message',receive)
 window.postMessage({type:'domain-manager:local-request',id,request},location.origin)
})
export const hasSharedCache=async()=>{
 if(typeof window==='undefined')return false
 if(checked&&Date.now()-checked<30000)return available
 if(pending)return pending
 pending=(async()=>{try{available=(await send({type:'status'},1500))?.available===true}catch{available=false}finally{checked=Date.now();pending=undefined}return available})()
 return pending
}
export const sharedResponse=async(url:string,init:RequestInit,token:string)=>{
 if(!token||!url.startsWith('/api/')||!await hasSharedCache())return null
 const result=await send({origin:location.origin,path:url,method:init.method||'GET',token,...(typeof init.body==='string'?{body:init.body}:{}),force:init.cache==='reload'},70000)
 return new Response(result.body,{status:result.status,headers:{'Content-Type':'application/json'}})
}

// Multipart imports bypass the JSON host transport, but must invalidate every profile.
export const invalidateSharedCache=async(token:string)=>{
 if(!token||!await hasSharedCache())return
 const result=await send({origin:location.origin,path:'/api/websites',method:'GET',token,invalidate:true},70000)
 if(result.status!==200)throw new Error('共享缓存失效失败，请重新登录后核对资料')
}

export const localInstallationStatus=()=>send({type:'status'},2000) as Promise<{available:boolean;nativeVersion:number;extensionVersion:string;extensionId:string}>
export const businessReplicaStatus=(token:string)=>send({type:'replica-status',token},5000)
export const syncBusinessReplica=(token:string)=>send({type:'replica-sync',token},30*60*1000)
export const forgetBusinessReplica=(token:string)=>send({type:'replica-forget',token},5000)
