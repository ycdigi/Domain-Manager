import type { Env } from '../../../types'
import { verifyToken } from '../../../utils/auth'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await verifyToken(context);if(!auth.success)return Response.json({status:401,message:'未授权访问'},{status:401})
 const row=await context.env.DB.prepare("SELECT result_json FROM jobs WHERE id=? AND owner=? AND type='export_backup' AND status='succeeded'").bind(context.params.id,auth.userId).first<{result_json:string}>()
 if(!row||!context.env.ARCHIVE)return Response.json({status:404,message:'导出不存在'},{status:404})
 const result=JSON.parse(row.result_json)
 if(Date.parse(result.expires_at)<=Date.now())return Response.json({status:410,message:'导出已过期，请重新生成'},{status:410})
 const object=await context.env.ARCHIVE.get(result.object_key)
 if(!object)return Response.json({status:404,message:'导出文件不可用'},{status:404})
 return new Response(object.body,{headers:{'Content-Type':'application/gzip','Content-Disposition':'attachment; filename="domain-manager-backup.ndjson.gz"','Cache-Control':'no-store'}})
}
