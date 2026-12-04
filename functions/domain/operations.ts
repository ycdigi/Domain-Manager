import { after, enqueueJob } from './jobs'
export const maintenanceAllowed = async (db:D1Database,now:string) => {
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(new Date(now)))
 if(hour<2||hour>=5)return false
 const state=await db.prepare("SELECT last_activity_at FROM service_state WHERE name='api'").first<{last_activity_at:string|null}>()
 return !state?.last_activity_at||state.last_activity_at<=after(now,-300000)
}
export const recordActivity = (db:D1Database,now=new Date().toISOString()) => db.prepare(`INSERT INTO service_state(name,last_activity_at) VALUES('api',?) ON CONFLICT(name) DO UPDATE SET last_activity_at=excluded.last_activity_at
 WHERE service_state.last_activity_at IS NULL OR service_state.last_activity_at<?`).bind(now,after(now,-60000)).run()
export const setIncident = async (db:D1Database,key:string,severity:'info'|'warning'|'critical',active:boolean,now:string,notify=true) => {
 if(!/^[a-zA-Z0-9_:.-]{1,180}$/.test(key))throw new Error('invalid_incident_key')
 const row=active?await db.prepare(`INSERT INTO ops_incidents(id,dedupe_key,severity,opened_at,last_seen_at) VALUES(?,?,?,?,?)
  ON CONFLICT(dedupe_key) WHERE resolved_at IS NULL DO UPDATE SET last_seen_at=excluded.last_seen_at,severity=excluded.severity RETURNING *`).bind(crypto.randomUUID(),key,severity,now,now).first<any>():
 await db.prepare('UPDATE ops_incidents SET resolved_at=?,last_seen_at=? WHERE dedupe_key=? AND resolved_at IS NULL RETURNING *').bind(now,now,key).first<any>()
 if(!row||!notify||severity==='info')return
 const event=active?'open':'recovered'
 // A notification payload is immutable so provider idempotency remains valid across retries.
 const slot=active?Math.floor((Date.parse(now)-Date.parse(row.opened_at))/3600000):0
 await enqueueJob(db,{type:'notification',owner:'system',payload:{incident_id:row.id,key,severity,event,opened_at:row.opened_at},dedupeKey:`notify:${row.id}:${event}:${slot}`,resourceKey:`notify:${row.id}:${event}:${slot}`,priority:1,maxAttempts:5},now)
}
export const evaluateOperations = async (db:D1Database,now:string) => {
 const [old,dead,runner]=await db.batch([
  db.prepare("SELECT COUNT(*) n FROM jobs WHERE (status IN ('queued','retry') OR status='running' AND lease_until<=?) AND available_at<? AND type<>'notification' AND priority<4").bind(now,after(now,-300000)),
  db.prepare("SELECT COUNT(*) n FROM jobs j WHERE status='dead' AND type<>'notification' AND finished_at>=? AND NOT EXISTS(SELECT 1 FROM jobs r WHERE r.retry_of=j.id AND r.status='succeeded')").bind(after(now,-86400000)),
  db.prepare("SELECT last_completed_at FROM service_state WHERE name='consumer'")
 ])
 await setIncident(db,'system:queue_backlog','warning',Number((old.results?.[0] as any)?.n)>0,now)
 await setIncident(db,'system:dead_jobs','critical',Number((dead.results?.[0] as any)?.n)>0,now)
 const heartbeat=(runner.results?.[0] as any)?.last_completed_at
 await setIncident(db,'system:consumer_stale','critical',Number((old.results?.[0] as any)?.n)>0&&(!heartbeat||heartbeat<after(now,-600000)),now)
}
export const syncWebsiteIncidents = async (db:D1Database,now:string) => {
 const rows=(await db.prepare(`SELECT i.id,i.resolved_at FROM website_monitor_incidents i
 LEFT JOIN ops_incidents o ON o.dedupe_key='website:'||i.id
 WHERE (i.resolved_at IS NULL AND o.id IS NULL) OR (i.resolved_at IS NOT NULL AND o.id IS NOT NULL AND o.resolved_at IS NULL)
 ORDER BY i.id LIMIT 2`).all<{id:number;resolved_at:string|null}>()).results||[]
 for(const row of rows)await setIncident(db,'website:'+row.id,'critical',!row.resolved_at,now)
}
// Runs in a separately deployed Worker: a stopped scheduler cannot report its own outage.
export const watchdog = async (env:import('./job-runner').OperationsEnv,now=new Date().toISOString()) => {
 if(env.OPERATIONS_ENABLED!=='true')return
 const row=await env.DB.prepare("SELECT last_completed_at FROM service_state WHERE name='scheduler'").first<{last_completed_at:string}>()
 await setIncident(env.DB,'system:scheduler_stale','critical',!row?.last_completed_at||row.last_completed_at<after(now,-600000),now)
 await evaluateOperations(env.DB,now)
 const errors=await env.DB.prepare("SELECT last_activity_at FROM service_state WHERE name='runtime_errors'").first<{last_activity_at:string}>()
 if(errors?.last_activity_at&&errors.last_activity_at<after(now,-600000))await setIncident(env.DB,'system:runtime_errors','critical',false,now)
 const {mailConfigured,sendNotification}=await import('./notifications')
 if(!mailConfigured(env))return
 // Bypass a stalled queue, retaining the exact same provider idempotency key and payload.
 const notifications=(await env.DB.prepare(`SELECT * FROM jobs WHERE type='notification' AND status IN ('queued','retry') AND available_at<=? ORDER BY created_at LIMIT 3`).bind(now).all<import('./jobs').Job>()).results||[]
 const {claimJob,finishJob,failJob}=await import('./jobs')
 for(const row of notifications){const job=await claimJob(env.DB,row.id,now);if(!job)continue;try{const result=await sendNotification(env,job);await finishJob(env.DB,job,result,new Date().toISOString())}catch(error){await failJob(env.DB,job,error,new Date().toISOString())}}
}
