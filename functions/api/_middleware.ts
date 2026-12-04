import { JobError } from '../domain/jobs'
import type { Env } from '../types'
import { verifyToken } from '../utils/auth'
import { logEvent } from '../utils/observability'
import { recordActivity } from '../domain/operations'
export const onRequest:PagesFunction<Env>=async context=>{
 const trace=crypto.randomUUID(),started=performance.now(),route=new URL(context.request.url).pathname
 context.data.traceId=trace
 let response:Response
 try{
  if(context.env.OPERATIONS_ENABLED==='true'&&!/^\/api\/(jobs|operations|local-cache-session)(\/|$)/.test(route)&&(await verifyToken(context)).success){
   // Activity is operational evidence, not a business write; a failed sample never blocks a user save.
   const sample=recordActivity(context.env.DB).catch(()=>logEvent({level:'warn',service:'api',trace_id:trace,error_code:'activity_sample_failed'}))
   if(context.waitUntil)context.waitUntil(sample);else await sample
  }
  response=await context.next()
 }catch(error){
  const status=error instanceof JobError?error.status:500
  response=Response.json({status,error_code:error instanceof JobError?error.code:'internal_error',message:error instanceof JobError?error.code:'服务请求失败，请凭追踪编号核对',data:null},{status})
 }
 let errorCode:string|undefined
 if(response.status>=400&&(response.headers.get('Content-Type')||'').includes('application/json')){
  const body=await response.json() as Record<string,unknown>
  const fallback:Record<number,string>={400:'invalid_request',401:'unauthorized',403:'forbidden',404:'not_found',409:'conflict',413:'payload_too_large',429:'rate_limited',503:'service_unavailable'}
  const declared=typeof body.error_code==='string'?body.error_code:body.message
  errorCode=typeof declared==='string'&&/^[a-z][a-z_]{1,59}$/.test(declared)?declared:fallback[response.status]||'internal_error'
  if(response.status>=500&&!fallback[response.status]){body.message='服务请求失败，请凭追踪编号核对';body.data=null}
  response=Response.json({...body,error_code:errorCode,trace_id:trace},{status:response.status,headers:response.headers})
 }
 const headers=new Headers(response.headers)
 headers.set('X-Trace-Id',trace);headers.set('Cache-Control','no-store');headers.set('Access-Control-Expose-Headers','X-Trace-Id,Retry-After')
 headers.set('X-Content-Type-Options','nosniff')
 const duration=Math.round(performance.now()-started),level=response.status>=500?'error':response.status===429||duration>1000?'warn':'info'
 // Full errors, headers, query strings and bodies are deliberately excluded.
 if(level!=='info'||Math.random()<0.1)logEvent({level,service:'api',route,trace_id:trace,status:response.status,duration_ms:duration,error_code:errorCode})
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers})
}
