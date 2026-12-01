import type {Env} from '../../../types'
import {checkAuth} from '../../../utils/auth'
import {siteSearchTarget,validateSiteSearch,type SiteSearchSnapshot} from '../../../../shared/site-search'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
const history=(db:D1Database,id:number)=>db.prepare(`SELECT id,domain,query,scope,estimated_count,source_url,captured_at,saved_at FROM website_search_snapshots WHERE website_id=? ORDER BY captured_at DESC,id DESC LIMIT 100`).bind(id).all()
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id);if(!Number.isSafeInteger(id)||id<1)return json(null,400,'网站编号无效')
 try{return json((await history(context.env.DB,id)).results||[])}catch(error){return json(null,500,(error as Error).message)}
}
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id);if(!Number.isSafeInteger(id)||id<1)return json(null,400,'网站编号无效')
 try{
  const body=await context.request.json() as SiteSearchSnapshot,error=validateSiteSearch(body)
  if(error)return json(null,400,error)
  const db=context.env.DB,target=siteSearchTarget(body.source_url)!,captured=new Date(body.captured_at).toISOString(),saved=new Date().toISOString()
  const domain=await db.prepare("SELECT id FROM domains WHERE website_id=? AND (lower(rtrim(domain,'.'))=? OR 'www.'||lower(rtrim(domain,'.'))=? OR lower(rtrim(domain,'.'))='www.'||?) LIMIT 1").bind(id,body.domain,body.domain,body.domain).first()
  if(!domain)return json(null,409,'查询域名不属于目标网站，请重新选择')
  // One conditional statement handles concurrent saves, unchanged counts and stale pages.
  const inserted=await db.prepare(`INSERT INTO website_search_snapshots(website_id,domain,query,scope,estimated_count,source_url,captured_at,saved_at)
   SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (
    SELECT 1 FROM website_search_snapshots WHERE id=(SELECT id FROM website_search_snapshots WHERE website_id=? AND domain=? AND scope=? ORDER BY captured_at DESC,id DESC LIMIT 1)
    AND (estimated_count=? OR captured_at>=?)
   ) AND EXISTS(SELECT 1 FROM domains WHERE website_id=? AND id=? AND (lower(rtrim(domain,'.'))=? OR 'www.'||lower(rtrim(domain,'.'))=? OR lower(rtrim(domain,'.'))='www.'||?))
   ON CONFLICT(website_id,domain,scope,captured_at) DO NOTHING RETURNING id`)
   .bind(id,body.domain,body.query,target.scope,body.estimated_count,body.source_url,captured,saved,id,body.domain,target.scope,body.estimated_count,captured,id,(domain as {id:number}).id,body.domain,body.domain,body.domain).first()
  return json({saved:Boolean(inserted),history:(await history(db,id)).results||[]},200,inserted?'查询记录已保存':'数量未变或采集较旧，已跳过')
 }catch(error){return json(null,error instanceof SyntaxError?400:500,(error as Error).message)}
}
