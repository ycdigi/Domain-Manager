import type { Env } from '../../../types'
import { verifyToken } from '../../../utils/auth'
import { enqueueJob, digest, jobReceipt, JobError, type Job } from '../../../domain/jobs'
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await verifyToken(context)
 if(!auth.success)return Response.json({status:401,message:'未授权访问'},{status:401})
 if(context.env.OPERATIONS_ENABLED!=='true')return Response.json({status:503,message:'后台任务服务尚未启用'},{status:503})
 try{
  const row=await context.env.DB.prepare("SELECT * FROM jobs WHERE id=? AND (owner=? OR owner='system') AND status='dead'").bind(context.params.id,auth.userId).first<Job>()
  if(!row)throw new JobError('task_not_retryable',false,409)
  // Retrying mail after the provider's idempotency window can duplicate a delivered message.
  if(row.type==='notification')throw new JobError('mail_requires_delivery_review',false,409)
  const raw=context.request.headers.get('Idempotency-Key')||crypto.randomUUID()
  if(!/^[a-zA-Z0-9._:-]{1,128}$/.test(raw))throw new JobError('invalid_idempotency_key',false)
  const next=await enqueueJob(context.env.DB,{type:row.type,owner:row.owner,payload:JSON.parse(row.payload_json),resourceKey:row.resource_key,dedupeKey:'retry:'+await digest(row.id+'|'+raw),priority:row.priority,retryOf:row.id})
  return jobReceipt(next)
 }catch(error){const status=error instanceof JobError?error.status:500;return Response.json({status,message:error instanceof JobError?error.code:'任务重试失败'},{status})}
}
