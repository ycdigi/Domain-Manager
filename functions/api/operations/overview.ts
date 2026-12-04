import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 if(context.env.OPERATIONS_ENABLED!=='true')return Response.json({status:200,data:{enabled:false}},{headers:{'Cache-Control':'no-store'}})
 const [states,counts,incidents,jobs,archives]=await context.env.DB.batch([
  context.env.DB.prepare('SELECT name,last_started_at,last_completed_at,last_error,next_run_at FROM service_state ORDER BY name'),
  context.env.DB.prepare('SELECT status,COUNT(*) n,MIN(available_at) oldest FROM jobs GROUP BY status'),
  context.env.DB.prepare('SELECT id,dedupe_key,severity,opened_at,last_seen_at,resolved_at,read_at,notified_at FROM ops_incidents ORDER BY opened_at DESC,id DESC LIMIT 50'),
  context.env.DB.prepare('SELECT id,type,status,attempt_count,last_error,created_at,finished_at FROM jobs ORDER BY created_at DESC,id DESC LIMIT 30'),
  context.env.DB.prepare("SELECT source,COUNT(*) n,SUM(bytes) bytes FROM archive_objects WHERE status='verified' GROUP BY source")
 ])
 return Response.json({status:200,data:{enabled:true,states:states.results,counts:counts.results,incidents:incidents.results,jobs:jobs.results,archives:archives.results}},{headers:{'Cache-Control':'no-store'}})
}
