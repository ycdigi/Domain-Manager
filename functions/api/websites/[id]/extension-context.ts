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
  const [sites,domains,tasks,gsc]=await context.env.DB.batch([
   context.env.DB.prepare(`SELECT id,name,stage,lifecycle,platform,platform_other,computer_name,ownership,new_site_override,
    page_count,calculator_count,article_count,content_stats_updated_date,gsc_connected,adsense_connected,adsense_account_id,adsense_opened_date,
    (SELECT name FROM adsense_accounts WHERE id=websites.adsense_account_id) adsense_account_name,
    next_action,next_action_due_date,next_action_status,github_push_url,wp_login_url,
    (SELECT MAX(gsc_saved_at) FROM website_top_page_snapshots WHERE website_id=websites.id) gsc_saved_at FROM websites WHERE id=?`).bind(id),
   context.env.DB.prepare('SELECT id,website_id,domain,registrar,registrar_date,expiry_date,is_primary FROM domains WHERE website_id=? ORDER BY is_primary DESC,id').bind(id),
   context.env.DB.prepare(`SELECT id,title,task_type,status,due_at,completion_summary,result_url,article_request_id FROM website_tasks WHERE website_id=? AND status<>'已完成' ORDER BY COALESCE(due_at,'9999-12-31'),id`).bind(id),
   context.env.DB.prepare(`SELECT gsc_json,gsc_saved_at FROM website_top_page_snapshots WHERE website_id=? AND gsc_saved_at IS NOT NULL AND gsc_json IS NOT NULL ORDER BY gsc_saved_at DESC LIMIT 1`).bind(id)
  ])
  const website=sites.results?.[0],snapshot=gsc.results?.[0] as {gsc_json:string;gsc_saved_at:string}|undefined
  return website?json({website:{...website,...(snapshot?{gsc_connected:'已开通'}:{})},domains:domains.results||[],tasks:tasks.results||[],gsc:snapshot?{data:JSON.parse(snapshot.gsc_json),saved_at:snapshot.gsc_saved_at}:null}):json(null,404,'网站不存在')
 }catch(error){return managementError(error)}
}
