import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
const sql:Record<string,string>={
 domains:'SELECT id,website_id,domain,registrar,registrar_date,expiry_date,is_primary FROM domains ORDER BY domain',
 accounts:'SELECT id,name,provider,status FROM provider_accounts ORDER BY provider,name',
 adsense:'SELECT id,name,currency,status FROM adsense_accounts ORDER BY name',
 resources:'SELECT id,account_id,provider,name,resource_url,identifier,status FROM provider_resources ORDER BY provider,name',
 'missing-github':"SELECT w.id,w.name,(SELECT domain FROM domains WHERE website_id=w.id ORDER BY is_primary DESC,domain LIMIT 1) AS domain FROM websites w WHERE w.github_push_url IS NULL OR trim(w.github_push_url)='' ORDER BY domain,w.id"
}
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const query=sql[new URL(context.request.url).searchParams.get('kind')||''];if(!query)return Response.json({message:'资料类型无效'},{status:400})
 try{return Response.json({status:200,data:(await context.env.DB.prepare(query).all()).results||[]})}catch{return Response.json({message:'读取资料失败'},{status:500})}
}
