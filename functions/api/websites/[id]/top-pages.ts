import { collectionCutoff } from '../../../domain/collection-retention'
import type { Env } from '../../../types'
import { checkAuth, checkApiToken } from '../../../utils/auth'
import { todayShanghaiDate } from '../../../utils/domain-validation'
import { managementJson as json, managementError, positiveId } from '../../../domain/website-management'
import { validateTopPageSnapshot, type TopPageSnapshot } from '../../../../shared/top-pages'
import { gscIntervalMs, gscNextUpdate, gscPropertyContains, validateGsc } from '../../../../shared/gsc'
const authorize = async(context:EventContext<Env, any, any>) => await checkApiToken(context) && await checkAuth(context)
export const onRequestGet:PagesFunction<Env> = async context => {
 const auth=await authorize(context);if(auth)return auth
 try{
  const id=Number(context.params.id)
  if(!positiveId(id)||!await context.env.DB.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  const rows=await context.env.DB.prepare('SELECT recorded_date,pages_json,gsc_json,gsc_saved_at FROM website_top_page_snapshots WHERE website_id=? ORDER BY recorded_date').bind(id).all<{recorded_date:string;pages_json:string;gsc_json:string|null;gsc_saved_at:string|null}>()
  return json((rows.results||[]).map(row=>({recorded_date:row.recorded_date,pages:JSON.parse(row.pages_json),...(row.gsc_json?{gsc:JSON.parse(row.gsc_json),gsc_saved_at:row.gsc_saved_at}:{})})))
 }catch(error){return managementError(error)}
}
export const onRequestPost:PagesFunction<Env> = async context => {
 const auth=await authorize(context);if(auth)return auth
 try{
  const id=Number(context.params.id)
  if(!positiveId(id)||!await context.env.DB.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  const text=await context.request.text();if(text.length>100000)return json(null,413,'内容过长')
  const body=JSON.parse(text) as TopPageSnapshot
  const error=validateTopPageSnapshot(body);if(error)return json(null,400,error)
  if(body.recorded_date<collectionCutoff())return json(null,400,'仅保留最近 180 天的采集记录')
  const pages=body.pages.map(page=>({url:new URL(page.url).href,clicks:page.clicks,impressions:page.impressions}))
  const domains=await context.env.DB.prepare('SELECT domain FROM domains WHERE website_id=?').bind(id).all<{domain:string}>()
  const belongs=(url:string)=>(domains.results||[]).some(row=>{const host=row.domain.toLowerCase().replace(/^www\./,'');return new URL(url).hostname===host||new URL(url).hostname.endsWith('.'+host)})
  if(pages.some(page=>!belongs(page.url)))return json(null,400,'URL 不属于当前网站')
  if(body.gsc){
   const dailyError=validateGsc(body.gsc,true);if(dailyError)return json(null,400,dailyError)
   const resource=body.gsc.property.startsWith('sc-domain:')?'https://'+body.gsc.property.slice(10)+'/':body.gsc.property
   if(!belongs(resource)||pages.some(page=>!gscPropertyContains(body.gsc!.property,page.url)))return json(null,400,'GSC 资源与网站或网页不匹配')
   body.gsc.daily=body.gsc.daily?.filter(day=>day.date>=collectionCutoff()&&day.date<=todayShanghaiDate())
   const savedAt=new Date().toISOString(),date=todayShanghaiDate(),cutoff=new Date(Date.now()-gscIntervalMs).toISOString()
   const writes=await context.env.DB.batch([context.env.DB.prepare(`INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json,gsc_json,gsc_saved_at)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM website_top_page_snapshots WHERE website_id=? AND gsc_saved_at>=?)
    ON CONFLICT(website_id,recorded_date) DO UPDATE SET pages_json=excluded.pages_json,gsc_json=excluded.gsc_json,gsc_saved_at=excluded.gsc_saved_at RETURNING recorded_date`)
    .bind(id,date,JSON.stringify(pages),JSON.stringify(body.gsc),savedAt,id,cutoff),
    context.env.DB.prepare(`UPDATE websites SET gsc_connected='已开通' WHERE id=? AND gsc_connected<>'已开通' AND EXISTS(SELECT 1 FROM website_top_page_snapshots WHERE website_id=? AND gsc_saved_at=? AND gsc_json IS NOT NULL)`).bind(id,id,savedAt)])
   const saved=writes[0].results?.[0]
   if(!saved){const latest=await context.env.DB.prepare('SELECT MAX(gsc_saved_at) saved FROM website_top_page_snapshots WHERE website_id=?').bind(id).first<{saved:string|null}>();return json({next_update_at:gscNextUpdate(latest?.saved)},429,'GSC 距上次更新须超过 20 天')}
   return json({recorded_date:date,pages,gsc:body.gsc,gsc_saved_at:savedAt},201,'GSC 已保存')
  }
  // Manual input cannot replace a server-protected GSC snapshot and erase its receipt time.
  const saved=await context.env.DB.prepare(`INSERT INTO website_top_page_snapshots(website_id,recorded_date,pages_json) VALUES(?,?,?) ON CONFLICT(website_id,recorded_date) DO UPDATE SET pages_json=excluded.pages_json WHERE website_top_page_snapshots.gsc_json IS NULL RETURNING recorded_date`).bind(id,body.recorded_date,JSON.stringify(pages)).first()
  return saved?json({recorded_date:body.recorded_date,pages},201,'Top 10 已添加'):json(null,409,'该日期已有 GSC 记录，请保留其统计口径')
 }catch(error){return managementError(error)}
}
