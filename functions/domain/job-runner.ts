import { after, claimJob, enqueueJob, failJob, finishJob, JobError, type Job } from './jobs'
import { maintenanceAllowed, setIncident, syncWebsiteIncidents } from './operations'
import { archiveChunk, archiveSources, expireArchives, putVerifiedArchive, type ArchiveSource } from './archives'
import { checkOne, getMonitorDetail, MonitorError } from './monitor'
import { cacheDomainFavicon } from './favicons'
import { checkSiteOnline } from '../utils/site-check'
import { exportBackup } from './backup-restore'
import { backfillKeywordReports } from './keyword-reports'
import { logEvent } from '../utils/observability'
import { mailConfigured, sendNotification, type MailEnv } from './notifications'
export type OperationsEnv=MailEnv&{OPERATIONS_ENABLED?:string;MONITOR_ENABLED?:string;JOBS?:Queue<{job_id:string}>;ARCHIVE?:R2Bucket}
const stateWrite=(db:D1Database,name:string,now:string,error:string|null=null)=>db.prepare(`INSERT INTO service_state(name,last_completed_at,last_error) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET last_completed_at=excluded.last_completed_at,last_error=excluded.last_error`).bind(name,now,error).run()
export const executeJob = async (env:OperationsEnv,job:Job,now:string):Promise<unknown> => {
 const db=env.DB,payload=JSON.parse(job.payload_json)
 switch(job.type){
  case 'monitor_check': {
   if(payload.automatic){
    const due=await db.prepare("SELECT m.website_id FROM website_monitors m JOIN websites w ON w.id=m.website_id WHERE m.website_id=? AND m.enabled=1 AND m.domain IS NOT NULL AND m.next_check_at<=? AND w.lifecycle='active' AND w.stage<>'暂停'").bind(payload.website_id,now).first()
    if(!due)return {skipped:true}
   }
   try{await checkOne(db,Number(payload.website_id),{automatic:Boolean(payload.automatic)});return await getMonitorDetail(db,Number(payload.website_id))}
   catch(error){if(error instanceof MonitorError)throw new JobError(error.status===409?'monitor_busy':'invalid_target',error.status===409,error.status);throw error}
  }
  case 'domain_check': {
   if(Array.isArray(payload.domain_ids)){
    const items=[]
    // Five serial ten-second checks fit comfortably inside the execution lease.
    for(const id of payload.domain_ids){
     const domain=await db.prepare('SELECT domain FROM domains WHERE id=?').bind(id).first<{domain:string}>()
     if(!domain)throw new JobError('invalid_target',false,404)
     items.push({domain_id:id,status:await checkSiteOnline(domain.domain)?'在线':'离线'})
    }
    return {items}
   }
   const domain=await db.prepare('SELECT domain FROM domains WHERE id=?').bind(payload.domain_id).first<{domain:string}>()
   if(!domain)throw new JobError('invalid_target',false,404)
   return {status:await checkSiteOnline(domain.domain)?'在线':'离线'}
  }
  case 'favicon_refresh': {
   const domain=await db.prepare('SELECT id FROM domains WHERE id=?').bind(payload.domain_id).first()
   if(!domain)throw new JobError('invalid_target',false,404)
   await cacheDomainFavicon(db,Number(payload.domain_id),Boolean(payload.force)||job.attempt_count>1)
   const row=await db.prepare('SELECT status,last_error FROM domain_favicons WHERE domain_id=?').bind(payload.domain_id).first<any>()
   if(!row||row.status!=='success')throw new JobError('favicon_unavailable')
   return row
  }
  case 'archive': {
   if(!env.ARCHIVE)throw new JobError('archive_not_configured',false)
   const result=await archiveChunk(db,env.ARCHIVE,payload.source as ArchiveSource,now)
   await db.prepare(`INSERT INTO service_state(name,next_run_at) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET next_run_at=excluded.next_run_at`).bind('archive:'+payload.source,after(now,result.more?60000:86400000)).run()
   await expireArchives(db,env.ARCHIVE,now)
   return result
  }
  case 'export_backup': {
   if(!env.ARCHIVE)throw new JobError('archive_not_configured',false)
   // Large exports are cold objects; API readers never receive the archive bucket credentials.
   const snapshot=await exportBackup(db),key=await putVerifiedArchive(db,env.ARCHIVE,'backups',[snapshot],now,7)
   return {object_key:key,download_path:'/api/jobs/'+job.id+'/download',format:'ndjson.gz',expires_at:after(now,7*86400000)}
  }
  case 'keyword_backfill':return {processed:await backfillKeywordReports(db,1)}
  case 'notification':return sendNotification(env,job)
 }
}
export const consumeJob = async (env:OperationsEnv,id:string,now=new Date().toISOString(),execute=executeJob) => {
 if(env.OPERATIONS_ENABLED!=='true')return
 const row=await env.DB.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first<Job>()
 if(!row||['succeeded','dead'].includes(row.status))return
 if(row.type==='notification'&&!mailConfigured(env))return
 if(row.priority>=4){
  const foreground=await env.DB.prepare("SELECT id FROM jobs WHERE status IN ('queued','retry','running') AND priority<4 AND available_at<=? AND type<>'notification' LIMIT 1").bind(now).first()
  if(foreground||!await maintenanceAllowed(env.DB,now))return
 }
 const started=performance.now()
 const job=await claimJob(env.DB,id,now)
 if(!job)return
 logEvent({level:'info',service:'consumer',job_id:job.id,trace_id:job.trace_id,retry_count:job.attempt_count-1})
 try{
  const result=await execute(env,job,now),completed=after(now,Math.round(performance.now()-started))
  const saved=await finishJob(env.DB,job,result,completed)
  if(saved){await setIncident(env.DB,'job:'+job.id,'critical',false,completed);if(job.retry_of)await setIncident(env.DB,'job:'+job.retry_of,'critical',false,completed)}
  await stateWrite(env.DB,'consumer',completed)
  logEvent({level:'info',service:'consumer',job_id:job.id,trace_id:job.trace_id,duration_ms:Date.parse(completed)-Date.parse(now),status:saved?200:409})
 }catch(error){
  // Use the execution clock for production and deterministic injected clocks for local verification.
  const completed=after(now,Math.round(performance.now()-started))
  await failJob(env.DB,job,error,completed)
  await stateWrite(env.DB,'consumer',completed,error instanceof JobError?error.code:'task_failed')
  logEvent({level:'error',service:'consumer',job_id:job.id,trace_id:job.trace_id,error_code:error instanceof JobError?error.code:'task_failed'})
 }
}
export const dispatchJobs = async (env:OperationsEnv,now:string) => {
 if(!env.JOBS)throw new JobError('queue_not_configured',false)
 const expired=(await env.DB.prepare(`UPDATE jobs SET status='dead',last_error='lease_expired',finished_at=?,lease_token=NULL,lease_until=NULL WHERE status='running' AND lease_until<=? AND attempt_count>=max_attempts AND id IN (SELECT id FROM jobs WHERE status='running' AND lease_until<=? AND attempt_count>=max_attempts LIMIT 1) RETURNING id,type`).bind(now,now,now).all<{id:string;type:string}>()).results||[]
 for(const row of expired){await env.DB.prepare("UPDATE job_attempts SET finished_at=?,outcome='dead',error_code='lease_expired' WHERE job_id=? AND finished_at IS NULL").bind(now,row.id).run();await setIncident(env.DB,'job:'+row.id,'critical',true,now,row.type!=='notification')}
 const rows=(await env.DB.prepare(`SELECT id,type,priority FROM jobs WHERE status IN ('queued','running','retry') AND available_at<=? AND next_dispatch_at<=? AND (?=1 OR type<>'notification') AND (status<>'running' OR lease_until<=?) ORDER BY CASE WHEN owner<>'system' AND priority<4 AND available_at<=? THEN -1 ELSE priority END,created_at,id LIMIT 4`).bind(now,now,mailConfigured(env)?1:0,now,after(now,-60000)).all<{id:string;type:string;priority:number}>()).results||[]
 const quiet=await maintenanceAllowed(env.DB,now),messages=[]
 for(const row of rows){
  if(row.priority>=4&&!quiet||row.type==='notification'&&!mailConfigured(env))continue
  const claimed=await env.DB.prepare(`UPDATE jobs SET next_dispatch_at=? WHERE id=? AND next_dispatch_at<=? AND status IN ('queued','running','retry') RETURNING id`).bind(after(now,60000),row.id,now).first()
  if(claimed)messages.push({body:{job_id:row.id}})
 }
 if(messages.length)await env.JOBS.sendBatch(messages)
}
export const scheduleOperations = async (env:OperationsEnv,now=new Date().toISOString()) => {
 if(env.OPERATIONS_ENABLED!=='true')return
 const token=crypto.randomUUID(),claim=await env.DB.prepare(`INSERT INTO service_state(name,last_started_at,lease_token,lease_until) VALUES('scheduler',?,?,?) ON CONFLICT(name) DO UPDATE SET last_started_at=excluded.last_started_at,lease_token=excluded.lease_token,lease_until=excluded.lease_until WHERE service_state.lease_until IS NULL OR service_state.lease_until<=? RETURNING name`).bind(now,token,after(now,55000),now).first()
 if(!claim)return
 try{
  if(env.MONITOR_ENABLED==='true'){
   const due=(await env.DB.prepare(`SELECT m.website_id,m.next_check_at,m.status FROM website_monitors m JOIN websites w ON w.id=m.website_id WHERE m.enabled=1 AND m.domain IS NOT NULL AND m.next_check_at<=? AND w.lifecycle='active' AND w.stage<>'暂停' AND (m.lease_until IS NULL OR m.lease_until<=?) AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.resource_key='monitor:'||m.website_id AND (j.status IN ('queued','retry','running') OR j.dedupe_key='monitor:'||m.website_id||':'||m.next_check_at)) ORDER BY (m.status='pending') DESC,m.next_check_at,m.website_id LIMIT 4`).bind(now,now).all<{website_id:number;next_check_at:string;status:string}>()).results||[]
   for(const row of due){try{await enqueueJob(env.DB,{type:'monitor_check',owner:'system',payload:{website_id:row.website_id,automatic:true},dedupeKey:`monitor:${row.website_id}:${row.next_check_at}`,resourceKey:'monitor:'+row.website_id,priority:row.status==='pending'?0:3},now)}catch(error){if(!(error instanceof JobError&&error.status===409))throw error}}
   const favicon=await env.DB.prepare(`SELECT d.id FROM domains d JOIN websites w ON w.id=d.website_id LEFT JOIN domain_favicons f ON f.domain_id=d.id WHERE d.is_primary=1 AND w.lifecycle='active' AND w.stage<>'暂停' AND (f.domain_id IS NULL OR f.source_domain<>d.domain OR f.image_data IS NULL AND (f.retry_after IS NULL OR f.retry_after<=?)) ORDER BY d.id LIMIT 1`).bind(now).first<{id:number}>()
   if(favicon)await enqueueJob(env.DB,{type:'favicon_refresh',owner:'system',payload:{domain_id:favicon.id},dedupeKey:`favicon:${favicon.id}:${now.slice(0,10)}`,resourceKey:'favicon:'+favicon.id,priority:3},now)
  }
  if(await maintenanceAllowed(env.DB,now)){
   const states=(await env.DB.prepare("SELECT name,next_run_at FROM service_state WHERE name LIKE 'archive:%'").all<{name:string;next_run_at:string}>()).results||[]
   const blocked=(await env.DB.prepare("SELECT resource_key FROM jobs j WHERE type='archive' AND (status IN ('queued','retry','running') OR status='dead' AND NOT EXISTS(SELECT 1 FROM jobs r WHERE r.retry_of=j.id AND r.status='succeeded'))").all<{resource_key:string}>()).results||[]
   const pending=archiveSources.filter(source=>!blocked.some(row=>row.resource_key==='archive:'+source)).map(source=>({source,next:states.find(row=>row.name==='archive:'+source)?.next_run_at||''})).filter(row=>!row.next||row.next<=now).sort((a,b)=>a.next.localeCompare(b.next)||archiveSources.indexOf(a.source)-archiveSources.indexOf(b.source))
   const source=pending[0]
   if(source)await enqueueJob(env.DB,{type:'archive',owner:'system',payload:{source:source.source},dedupeKey:`archive:${source.source}:${source.next||now.slice(0,10)}`,resourceKey:'archive:'+source.source,priority:4},now)
  }
  await dispatchJobs(env,now)
  await syncWebsiteIncidents(env.DB,now)
  await stateWrite(env.DB,'scheduler',now)
  // Existing monitoring UI continues to see an idle scheduler heartbeat at most every five minutes.
  await env.DB.prepare(`INSERT INTO monitor_runner(id,last_completed_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_completed_at=excluded.last_completed_at,last_error=NULL WHERE monitor_runner.last_completed_at IS NULL OR monitor_runner.last_completed_at<?`).bind(now,after(now,-300000)).run()
 }catch(error){await stateWrite(env.DB,'scheduler',now,'scheduler_failed');logEvent({level:'error',service:'scheduler',error_code:'scheduler_failed'});throw error}
 finally{await env.DB.prepare("UPDATE service_state SET lease_token=NULL,lease_until=NULL WHERE name='scheduler' AND lease_token=?").bind(token).run()}
}
