import type {Env} from '../../../../types'
import {checkAuth} from '../../../../utils/auth'
import {articleHash,validateArticle,type WebsiteArticleSummary} from '../../../../../shared/website-articles'
import {articleQueryId,listArticles} from '../../../../domain/website-articles'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id);let before:number|undefined
 try{before=articleQueryId(new URL(context.request.url).searchParams.get('before'))}catch(error){return json(null,400,(error as Error).message)}
 if(!Number.isSafeInteger(id)||id<1)return json(null,400,'网站编号无效')
 try{
  if(!await context.env.DB.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  return json(await listArticles(context.env.DB,id,before))
 }catch(error){return json(null,500,error instanceof Error?error.message:'获取文章库失败')}
}
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const id=Number(context.params.id)
 if(!Number.isSafeInteger(id)||id<1)return json(null,400,'网站编号无效')
 try{
  const body=await context.request.json() as Record<string,unknown>,validation=validateArticle(body)
  if(validation)return json(null,400,validation)
  if(Object.keys(body).some(key=>!['title','markdown'].includes(key)))return json(null,400,'文章包含不支持的字段')
  if(!await context.env.DB.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  const hash=await articleHash(body.markdown as string)
  const inserted=await context.env.DB.prepare('INSERT INTO website_articles(website_id,title,markdown,content_hash) VALUES(?,?,?,?) ON CONFLICT(website_id,content_hash) DO NOTHING RETURNING id,website_id,title,created_at').bind(id,(body.title as string).trim(),body.markdown,hash).first<WebsiteArticleSummary>()
  const article=inserted||await context.env.DB.prepare('SELECT id,website_id,title,created_at FROM website_articles WHERE website_id=? AND content_hash=?').bind(id,hash).first<WebsiteArticleSummary>()
  if(!article)return json(null,500,'文章保存失败')
  return json({...article,created:Boolean(inserted)},inserted?201:200,inserted?'文章已保存':'文章已在库中')
 }catch(error){return json(null,error instanceof SyntaxError?400:500,error instanceof SyntaxError?'JSON 格式无效':error instanceof Error?error.message:'文章保存失败')}
}
