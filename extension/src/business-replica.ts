import {createNativeCache,type LocalRequest} from './native-cache'
import {issueSessionToken} from '../../functions/utils/auth'
import {replicaRoutes} from './replica-routes'
export function createBusinessReplica(browser:any){
 const native=createNativeCache(browser),flights=new Map<string,Promise<any>>()
 const message=(connection:{origin:string;token:string},replica:string,extra:any={})=>({...connection,path:'/api/business-sync',method:'GET',replica,...extra})
 const send=(value:any)=>native.send(value)
 const ready=async()=>await native.status()&&native.version()>=3
 const status=async(connection:any)=>await ready()?send(message(connection,'status')):null
 const sync=async(connection:any,force=false)=>{
  const key=connection.origin+'|'+connection.token;if(flights.has(key))return flights.get(key)
  const work=(async()=>{if(!await ready())throw Error('完整本地副本需要本机服务 v3');let result=await send(message(connection,'sync',{force}));let pages=0;while(!result.complete){if(++pages>100000)throw Error('同步页数异常');result=await send(message(connection,'sync'))}return result})()
  flights.set(key,work);try{return await work}finally{flights.delete(key)}
 }
 const read=async(request:LocalRequest)=>{
  if(request.method!=='GET'||!await ready())return null
  const url=new URL(request.path,request.origin),route=replicaRoutes.find(entry=>entry.pattern.test(url.pathname));if(!route)return null
  let state=await send(message(request,'status'))
  if(!state.available){void sync(request).catch(()=>{});return null}
  if(state.dirty||request.force){await sync(request,Boolean(request.force));state=await send(message(request,'status'))}
  else {const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());if(state.checkedDay!==day&&(!state.retryAt||state.retryAt*1000<Date.now()))void sync(request).catch(()=>{})}
  const generation=state.generation
  const batch=async(statements:any[])=>{const result=await send(message(request,'query',{generation,queries:statements.map(s=>({sql:s.sql,params:s.values}))}));return result.batches.map((results:any)=>({results,success:true,meta:{changes:0}}))}
  const db:any={prepare:(sql:string)=>{
   const statement:any={sql,values:[],bind(...values:any[]){return {...statement,values}},async all(){return (await batch([this]))[0]},async first(column?:string){const row=(await this.all()).results[0]??null;return column&&row?row[column]:row},async run(){throw Error('本地副本只允许读取，请联网保存')}}
   return statement
  },batch}
  // Reuse trusted read handlers without exposing the real session to their local auth shim.
  const secret=crypto.randomUUID(),token=await issueSessionToken('local-replica',secret),matched=url.pathname.match(route.pattern)!
  const params=Object.fromEntries(route.keys.map((key,i)=>[key,matched[i+1]]))
  const response=await (route.read as any)({env:{DB:db,USER:'local-replica',PASS:secret},request:new Request(url,{headers:{Authorization:'Bearer '+token}}),params,data:{},waitUntil:()=>{throw Error('本地读取不支持后台写入')}})
  if(response.status>=500)throw Error('本地业务读取失败：'+(await response.json()).message)
  let body=await response.text()
  if(url.pathname==='/api/website-overview'){const local=await send(message(request,'gsc-read'));const payload=JSON.parse(body);for(const site of payload.data||[]){const item=local.items.find((r:any)=>r.websiteId===site.id&&r.snapshot.gsc?.property===site.gsc.property&&r.savedAt*1000>Date.parse(site.saved_at));if(item){site.gsc=item.snapshot.gsc;site.daily=item.snapshot.gsc.daily;site.local_saved_at=new Date(item.savedAt*1000).toISOString()}}body=JSON.stringify(payload)}
  return {status:response.status,body,replica:true,syncedAt:state.syncedAt}
 }
 const forget=async(connection:any)=>{if(await ready())await send(message(connection,'forget'))}
 const gsc=async(connection:any,snapshot?:unknown,websiteId?:number)=>{if(!await ready())throw Error('本地 GSC 需要本机服务 v3');return send(message(connection,snapshot?'gsc-save':'gsc-read',{snapshot,websiteId}))}
 return {ready,status,sync,read,forget,gsc}
}
