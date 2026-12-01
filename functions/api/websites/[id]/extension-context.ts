import type { Env } from '../../../types'
import { checkAuth } from '../../../utils/auth'
import { managementJson as json, managementError, positiveId } from '../../../domain/website-management'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id);if(!positiveId(id))return json(null,400,'网站编号无效')
 try{
  if(new URL(context.request.url).searchParams.get('view')==='gsc'){
   const site=await context.env.DB.prepare('SELECT (SELECT MAX(gsc_saved_at) FROM website_top_page_snapshots WHERE website_id=websites.id) gsc_saved_at FROM websites WHERE id=?').bind(id).first()
   return site?json(site):json(null,404,'网站不存在')
  }
  const [sites,domains,tasks]=await context.env.DB.batch([
   context.env.DB.prepare(`SELECT id,name,stage,platform,next_action,next_action_due_date,next_action_status,github_push_url,wp_login_url,
    (SELECT MAX(gsc_saved_at) FROM website_top_page_snapshots WHERE website_id=websites.id) gsc_saved_at FROM websites WHERE id=?`).bind(id),
   context.env.DB.prepare('SELECT id,website_id,domain,registrar,registrar_date,expiry_date,is_primary FROM domains WHERE website_id=? ORDER BY is_primary DESC,id').bind(id),
   context.env.DB.prepare(`SELECT id,title,task_type,status,due_at,completion_summary,result_url FROM website_tasks WHERE website_id=? AND status<>'已完成' ORDER BY COALESCE(due_at,'9999-12-31'),id`).bind(id)
  ])
  const website=sites.results?.[0];return website?json({website,domains:domains.results||[],tasks:tasks.results||[]}):json(null,404,'网站不存在')
 }catch(error){return managementError(error)}
}
