import type {Env} from '../../../types'
import {checkAuth} from '../../../utils/auth'
import {validateArticleTitles,articleTitleKey} from '../../../../shared/article-development'
import {articleHash} from '../../../../shared/website-articles'
import {managementJson as json,managementError,positiveId} from '../../../domain/website-management'
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 try{
  const id=Number(context.params.id),body=await context.request.json() as Record<string,unknown>
  let titles:string[]
  try{if(!body||Object.keys(body).some(key=>key!=='titles'))throw new Error('文章待办格式无效');titles=validateArticleTitles(body.titles)}catch(error){return json(null,400,(error as Error).message)}
  if(!positiveId(id)||!await context.env.DB.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  const requests=await Promise.all(titles.map(async title=>({title,request:'article_'+await articleHash(articleTitleKey(title))})))
  const rows=await context.env.DB.batch(requests.map(({title,request})=>context.env.DB.prepare(`INSERT INTO website_tasks(website_id,task_type,title,article_request_id)
   SELECT ?,'内容',?,? WHERE NOT EXISTS(SELECT 1 FROM website_tasks WHERE website_id=? AND article_request_id=?) ON CONFLICT DO NOTHING RETURNING *`).bind(id,title,request,id,request)))
  const items=rows.flatMap(row=>row.results||[])
  return json({created:items.length,skipped:titles.length-items.length,items},200,'文章待办已保存')
 }catch(error){return managementError(error)}
}
