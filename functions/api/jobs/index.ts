import type { Env } from '../../types'
import { verifyToken } from '../../utils/auth'
import { digest, enqueueJob, JobError, jobReceipt, type JobType } from '../../domain/jobs'
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await verifyToken(context)
 if(!auth.success)return Response.json({status:401,message:'未授权访问',data:null},{status:401})
 if(context.env.OPERATIONS_ENABLED!=='true')return Response.json({status:503,message:'后台任务服务尚未启用',data:null},{status:503})
 try{
  const text=await context.request.text();if(text.length>16384)throw new JobError('payload_too_large',false,413)
  const input=JSON.parse(text) as {type?:JobType;website_id?:number;domain_id?:number;domain_ids?:number[]}
  if(!input||typeof input!=='object'||Array.isArray(input))throw new JobError('invalid_job_fields',false)
  if(!['monitor_check','favicon_refresh','domain_check','export_backup'].includes(input.type||''))throw new JobError('invalid_job_type',false)
  const fields=input.type==='monitor_check'?['type','website_id']:input.type==='export_backup'?['type']:input.type==='domain_check'?['type','domain_id','domain_ids']:['type','domain_id']
  if(Object.keys(input).some(key=>!fields.includes(key)))throw new JobError('invalid_job_fields',false)
  const type=input.type!,id=type==='monitor_check'?input.website_id:input.domain_id,payload:Record<string,unknown>={}
  if(input.domain_ids!==undefined){
   if(type!=='domain_check'||input.domain_id!==undefined||input.website_id!==undefined||!Array.isArray(input.domain_ids)||!input.domain_ids.length||input.domain_ids.length>5||input.domain_ids.some(id=>!Number.isSafeInteger(id)||id<1)||new Set(input.domain_ids).size!==input.domain_ids.length)throw new JobError('invalid_target',false)
   const ids=[...input.domain_ids].sort((a,b)=>a-b)
   const rows=(await context.env.DB.prepare('SELECT id FROM domains WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results||[]
   if(rows.length!==ids.length)throw new JobError('invalid_target',false,404)
   payload.domain_ids=ids
  }else if(type!=='export_backup'){
   if(!Number.isSafeInteger(id)||Number(id)<1)throw new JobError('invalid_target',false)
   const table=type==='monitor_check'?'websites':'domains'
   if(!await context.env.DB.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(id).first())throw new JobError('invalid_target',false,404)
   payload[type==='monitor_check'?'website_id':'domain_id']=id
   if(type==='favicon_refresh')payload.force=true
  }
  const raw=context.request.headers.get('Idempotency-Key')||crypto.randomUUID()
  if(!/^[a-zA-Z0-9._:-]{1,128}$/.test(raw))throw new JobError('invalid_idempotency_key',false)
  const owner=auth.userId!,key='request:'+await digest(owner+'|'+raw)
  const job=await enqueueJob(context.env.DB,{type,owner,payload,dedupeKey:key,resourceKey:payload.domain_ids?'domains:'+await digest(JSON.stringify(payload.domain_ids)):type==='export_backup'?'export:'+owner:(type==='monitor_check'?'monitor:':type==='favicon_refresh'?'favicon:':'domain:')+id,priority:2,traceId:(context.data as {traceId?:string})?.traceId})
  return jobReceipt(job)
 }catch(error){const status=error instanceof JobError?error.status:error instanceof SyntaxError?400:500;return Response.json({status,message:error instanceof JobError?error.code:'任务提交失败',data:null},{status})}
}
