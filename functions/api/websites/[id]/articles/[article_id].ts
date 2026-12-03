import type {Env} from '../../../../types'
import {checkAuth} from '../../../../utils/auth'
import type {WebsiteArticle} from '../../../../../shared/website-articles'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id),articleId=Number(context.params.article_id)
 if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(articleId)||articleId<1)return json(null,400,'编号无效')
 try{
  const row=await context.env.DB.prepare('SELECT * FROM website_articles WHERE id=? AND website_id=?').bind(articleId,id).first<WebsiteArticle>()
  return row?json(row):json(null,404,'文章不存在')
 }catch(error){return json(null,500,error instanceof Error?error.message:'获取文章失败')}
}
