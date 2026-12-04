const host='com.domain_manager.cache'
export type LocalRequest={origin:string;path:string;method:string;token:string;body?:string;force?:boolean;invalidate?:boolean;localOnly?:boolean;claim?:string[]}
export const createNativeCache=(browser:any)=>{
 const send=(message:unknown):Promise<any>=>new Promise((resolve,reject)=>{
  let port:any,settled=false,text=''
  const finish=(error?:Error,value?:unknown)=>{if(settled)return;settled=true;clearTimeout(timer);port?.disconnect();error?reject(error):resolve(value)}
  const timer=setTimeout(()=>finish(new Error('本机服务请求超时，请核对操作结果后重试')),70000)
  try{
   port=browser.runtime.connectNative(host)
   port.onMessage.addListener((frame:any)=>{
    if(frame.error)return finish(new Error(frame.error))
    if(typeof frame.chunk==='string'){text+=frame.chunk;if(text.length>100*1024*1024)finish(new Error('本机服务响应过大'));return}
    if(frame.done){try{finish(undefined,JSON.parse(text))}catch{finish(new Error('本机服务响应格式无效'))}}
   })
   port.onDisconnect.addListener(()=>{const error=browser.runtime.lastError;finish(new Error(error?.message||'本机服务连接中断'))})
   port.postMessage(message)
  }catch(error){finish(error as Error)}
 })
 let lastError='',version=0
 let checked=0,available=false,pending:Promise<boolean>|undefined
 const status=async()=>{
  if(!browser.runtime?.connectNative)return false
  if(checked&&Date.now()-checked<30000)return available
  if(pending)return pending
  pending=(async()=>{try{const info=await send({type:'status'});available=info.available===true;version=info.version||0}catch(error){available=false;lastError=(error as Error).message}finally{checked=Date.now();pending=undefined}return available})()
  return pending
 }
 return {status,version:()=>version,error:()=>lastError,send:(message:LocalRequest)=>send(message)}
}
