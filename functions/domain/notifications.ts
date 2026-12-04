import { JobError, type Job } from './jobs'
export type MailEnv={DB:D1Database;ALERT_EMAIL_ENABLED?:string;RESEND_API_KEY?:string;ALERT_FROM?:string;ALERT_TO?:string}
export const mailConfigured = (env:MailEnv) => env.ALERT_EMAIL_ENABLED==='true'&&Boolean(env.RESEND_API_KEY&&env.ALERT_FROM&&env.ALERT_TO)
export const sendNotification = async (env:MailEnv,job:Pick<Job,'id'|'payload_json'>,fetcher:typeof fetch=fetch) => {
 if(!mailConfigured(env))throw new JobError('mail_not_configured',false)
 const payload=JSON.parse(job.payload_json) as {incident_id:string;key:string;severity:string;event:string;opened_at:string}
 const response=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'operations/'+job.id},body:JSON.stringify({from:env.ALERT_FROM,to:[env.ALERT_TO],subject:`Domain Manager · ${payload.event==='recovered'?'已恢复':payload.severity} · ${payload.key}`,text:`事件：${payload.key}\n级别：${payload.severity}\n状态：${payload.event}\n首次发现：${payload.opened_at}\n请在网站监控的系统运行状态中查看。`})})
 if(!response.ok){void response.body?.cancel();throw new JobError(response.status===429?'mail_rate_limited':'mail_delivery_failed',response.status===429||response.status>=500)}
 const result=await response.json() as {id?:string}
 if(typeof result.id!=='string')throw new JobError('mail_invalid_receipt')
 await env.DB.prepare('UPDATE ops_incidents SET notified_at=? WHERE id=?').bind(new Date().toISOString(),payload.incident_id).run()
 return {sent:true}
}
