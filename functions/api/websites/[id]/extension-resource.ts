import type { Env } from '../../../types'
import { checkAuth } from '../../../utils/auth'
import { bindWebsiteResource, ResourceBindingError } from '../../../domain/resource-bindings'
import { resourceSupportsRole } from '../../../../shared/resource-roles'
import { maintenanceAddress } from '../../../../shared/extension-maintenance'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,data,message},{status})
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 try{
  const id=Number(context.params.id),db=context.env.DB,body=await context.request.json() as any
  if(!Number.isSafeInteger(id)||!await db.prepare('SELECT id FROM websites WHERE id=?').bind(id).first())return json(null,404,'网站不存在')
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['resource_id','account_id','provider','name','resource_url','role','is_primary'].includes(key)))return json(null,400,'资源字段无效')
  if(body.resource_id!==undefined){return json(await bindWebsiteResource(db,{websiteId:id,resourceId:body.resource_id,role:body.role,isPrimary:body.is_primary}),201)}
  if(!['github','cloudflare'].includes(body.provider)||!Number.isSafeInteger(body.account_id)||typeof body.name!=='string'||!body.name.trim()||body.name.length>120||!resourceSupportsRole(body.provider,body.role)||![true,false].includes(body.is_primary))return json(null,400,'资源账号、名称、用途或主要资源设置无效')
  const account=await db.prepare('SELECT provider,status FROM provider_accounts WHERE id=?').bind(body.account_id).first<{provider:string;status:string}>()
  if(!account||account.provider!==body.provider||account.status==='停用')return json(null,400,'账号不存在、已停用或服务商不匹配')
  let address:string;try{address=maintenanceAddress(body.provider,body.resource_url)}catch{return json(null,400,'资源地址无效')}
  const existing=await db.prepare('SELECT id,resource_url,status FROM provider_resources WHERE account_id=? AND name=?').bind(body.account_id,body.name.trim()).first<{id:number;resource_url:string;status:string}>()
  if(existing&&(existing.resource_url!==address||existing.status==='停用'))return json(null,409,'该账号下已有同名的不同资源，请选择已有资源或修改名称')
  // Reuse the identity only if it still denotes the same active resource.
  // A conflicting concurrent identity fails its NOT NULL constraint and rolls back the entire batch.
  const writes=[db.prepare(`INSERT INTO provider_resources(account_id,provider,name,resource_url,identifier,status) VALUES(?,?,?,?,?,'正常') ON CONFLICT(account_id,name) DO UPDATE SET name=CASE WHEN provider_resources.resource_url=excluded.resource_url AND provider_resources.provider=excluded.provider AND provider_resources.status<>'停用' THEN provider_resources.name ELSE NULL END`).bind(body.account_id,body.provider,body.name.trim(),address,address)]
  if(body.is_primary)writes.push(db.prepare('UPDATE website_resources SET is_primary=0 WHERE website_id=? AND role=?').bind(id,body.role))
  writes.push(db.prepare(`INSERT INTO website_resources(website_id,resource_id,role,is_primary,memo) SELECT ?,id,?,? ,'' FROM provider_resources WHERE account_id=? AND name=? AND resource_url=? AND status<>'停用' ON CONFLICT(website_id,resource_id,role) DO UPDATE SET is_primary=excluded.is_primary RETURNING *`).bind(id,body.role,body.is_primary?1:0,body.account_id,body.name.trim(),address))
  const results=await db.batch(writes);return json(results[results.length-1]?.results?.[0],201,'资源已关联')
 }catch(error){return json(null,error instanceof ResourceBindingError?400:409,error instanceof ResourceBindingError?error.message:'资源关联失败，请刷新并检查同名资源或账号')}
}
