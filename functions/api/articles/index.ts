import type {Env} from '../../types'
import {checkAuth} from '../../utils/auth'
import {articleQueryId,listArticles} from '../../domain/website-articles'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const query=new URL(context.request.url).searchParams
 let websiteId:number|undefined,before:number|undefined
 try{websiteId=articleQueryId(query.get('website_id'));before=articleQueryId(query.get('before'))}catch(error){return json(null,400,(error as Error).message)}
 try{return json(await listArticles(context.env.DB,websiteId,before))}catch(error){return json(null,500,error instanceof Error?error.message:'获取文章库失败')}
}
