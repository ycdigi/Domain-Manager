import type {Env} from '../../../../types'
import {checkAuth} from '../../../../utils/auth'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const websiteId=Number(context.params.id),snapshotId=Number(context.params.snapshot_id)
 if(!Number.isSafeInteger(websiteId)||websiteId<1||!Number.isSafeInteger(snapshotId)||snapshotId<1)return Response.json({status:400,message:'网站或快照编号无效',data:null},{status:400})
 try{
  const row=await context.env.DB.prepare('SELECT * FROM website_keyword_snapshots WHERE website_id=? AND id=?').bind(websiteId,snapshotId).first<Record<string,unknown>>()
  if(!row)return Response.json({status:404,message:'关键词快照不存在',data:null},{status:404})
  const {rows_json,content_hash,...summary}=row
  return Response.json({status:200,message:'成功',data:{...summary,rows:JSON.parse(rows_json as string)}})
 }catch{return Response.json({status:500,message:'关键词详情读取失败',data:null},{status:500})}
}
