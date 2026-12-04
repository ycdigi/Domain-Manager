import { setIncident } from './operations'
export type JobType = 'monitor_check' | 'favicon_refresh' | 'domain_check' | 'archive' | 'export_backup' | 'keyword_backfill' | 'notification'
export type Job = {
 id:string; type:JobType; owner:string; status:'queued'|'running'|'retry'|'succeeded'|'dead'; priority:number
 payload_json:string; result_json:string|null; resource_key:string; retry_of:string|null; available_at:string; next_dispatch_at:string
 lease_token:string; lease_until:string; attempt_count:number; max_attempts:number; trace_id:string
 last_error:string|null; created_at:string; started_at:string; finished_at:string|null
}
export class JobError extends Error {
 constructor(public code:string,public retryable=true,public status=400){super(code)}
}
export const after = (now:string,ms:number) => new Date(Date.parse(now)+ms).toISOString()
export const digest = async (value:string|Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):value)),b=>b.toString(16).padStart(2,'0')).join('')
export const enqueueJob = async (db:D1Database,input:{type:JobType;payload:Record<string,unknown>;owner:string;dedupeKey:string;resourceKey:string;priority?:number;maxAttempts?:number;traceId?:string;retryOf?:string},now=new Date().toISOString()):Promise<Job> => {
 const payload=JSON.stringify(input.payload)
 if(new TextEncoder().encode(payload).length>32768)throw new JobError('payload_too_large',false)
 const inserted=await db.prepare(`INSERT INTO jobs(id,type,owner,priority,dedupe_key,resource_key,payload_json,available_at,next_dispatch_at,max_attempts,trace_id,created_at,retry_of)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *`).bind(crypto.randomUUID(),input.type,input.owner,input.priority??2,input.dedupeKey,input.resourceKey,payload,now,now,input.maxAttempts??5,input.traceId||crypto.randomUUID(),now,input.retryOf??null).first<Job>()
 if(inserted)return inserted
 const existing=await db.prepare('SELECT * FROM jobs WHERE dedupe_key=?').bind(input.dedupeKey).first<Job>()
 if(existing){if(existing.type!==input.type||existing.owner!==input.owner||existing.payload_json!==payload)throw new JobError('idempotency_conflict',false,409);return existing}
 throw new JobError('resource_conflict',false,409)
}
export const claimJob = async (db:D1Database,id:string,now=new Date().toISOString()) => {
 const token=crypto.randomUUID(),until=after(now,120000)
 // The global execution budget protects the single D1 writer and bounds all hosts to one external job.
 const rows=await db.batch([
  db.prepare(`INSERT INTO job_locks(resource,lease_token,lease_until) VALUES('consumer',?,?) ON CONFLICT(resource) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until
   WHERE job_locks.lease_until<=?`).bind(token,until,now),
  db.prepare(`UPDATE jobs SET status='running',lease_token=?,lease_until=?,attempt_count=attempt_count+1,started_at=?
   WHERE id=? AND available_at<=? AND attempt_count<max_attempts AND (status IN ('queued','retry') OR status='running' AND lease_until<=?)
   AND EXISTS(SELECT 1 FROM job_locks WHERE resource='consumer' AND lease_token=?) RETURNING *`).bind(token,until,now,id,now,now,token),
  db.prepare(`UPDATE job_attempts SET finished_at=?,outcome='expired',error_code='lease_expired' WHERE job_id=? AND finished_at IS NULL
   AND EXISTS(SELECT 1 FROM jobs WHERE id=? AND lease_token=?)`).bind(now,id,id,token),
  db.prepare(`INSERT INTO job_attempts(job_id,attempt,lease_token,started_at) SELECT id,attempt_count,lease_token,? FROM jobs WHERE id=? AND lease_token=?`).bind(now,id,token),
  db.prepare(`DELETE FROM job_locks WHERE resource='consumer' AND lease_token=? AND NOT EXISTS(SELECT 1 FROM jobs WHERE id=? AND lease_token=?)`).bind(token,id,token)
 ])
 return (rows[1].results?.[0] as Job|undefined)||null
}
export const finishJob = async (db:D1Database,job:Job,result:unknown,now=new Date().toISOString()) => {
 const json=JSON.stringify(result??null)
 if(new TextEncoder().encode(json).length>512*1024)throw new JobError('result_too_large',false)
 const rows=await db.batch([
  db.prepare(`UPDATE jobs SET status='succeeded',result_json=?,last_error=NULL,finished_at=?,lease_token=NULL,lease_until=NULL
   WHERE id=? AND status='running' AND lease_token=? AND lease_until>? RETURNING id`).bind(json,now,job.id,job.lease_token,now),
  db.prepare(`UPDATE job_attempts SET outcome='succeeded',finished_at=?,duration_ms=? WHERE job_id=? AND lease_token=? AND outcome IS NULL
   AND EXISTS(SELECT 1 FROM jobs WHERE id=? AND status='succeeded' AND finished_at=?)`).bind(now,Math.max(0,Date.parse(now)-Date.parse(job.started_at)),job.id,job.lease_token,job.id,now),
  db.prepare("DELETE FROM job_locks WHERE resource='consumer' AND lease_token=?").bind(job.lease_token)
 ])
 return Boolean(rows[0].results?.length)
}
export const failJob = async (db:D1Database,job:Job,error:unknown,now=new Date().toISOString()) => {
 const code=error instanceof JobError&&/^[a-z_]{1,60}$/.test(error.code)?error.code:'task_failed'
 const dead=error instanceof JobError&&!error.retryable||job.attempt_count>=job.max_attempts
 const next=after(now,Math.min(900000,60000*2**(job.attempt_count-1)))
 const rows=await db.batch([
  db.prepare(`UPDATE jobs SET status=?,last_error=?,available_at=?,next_dispatch_at=?,finished_at=?,lease_token=NULL,lease_until=NULL
   WHERE id=? AND status='running' AND lease_token=? AND lease_until>? RETURNING id`).bind(dead?'dead':'retry',code,next,next,dead?now:null,job.id,job.lease_token,now),
  db.prepare(`UPDATE job_attempts SET outcome=?,error_code=?,finished_at=?,duration_ms=? WHERE job_id=? AND lease_token=? AND outcome IS NULL
   AND EXISTS(SELECT 1 FROM jobs WHERE id=? AND last_error=? AND status=?)`).bind(dead?'dead':'retry',code,now,Math.max(0,Date.parse(now)-Date.parse(job.started_at)),job.id,job.lease_token,job.id,code,dead?'dead':'retry'),
  db.prepare("DELETE FROM job_locks WHERE resource='consumer' AND lease_token=?").bind(job.lease_token)
 ])
 if(rows[0].results?.length&&dead)await setIncident(db,'job:'+job.id,'critical',true,now,job.type!=='notification')
}
export const jobReceipt = (job:Job) => Response.json({status:202,message:'已进入后台队列',data:{job_id:job.id,state:job.status}},{status:202,headers:{'Cache-Control':'no-store','Retry-After':'2'}})
export const queueFavicon = (db:D1Database,domainId:number,now=new Date().toISOString()) => enqueueJob(db,{type:'favicon_refresh',owner:'system',payload:{domain_id:domainId},dedupeKey:`favicon:${domainId}:${now.slice(0,10)}`,resourceKey:'favicon:'+domainId,priority:3},now).catch(error=>{if(!(error instanceof JobError&&error.status===409))throw error})
