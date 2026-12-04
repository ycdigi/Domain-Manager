import type { Env } from '../../types'
import { verifyToken } from '../../utils/auth'
import type { Job } from '../../domain/jobs'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await verifyToken(context);if(!auth.success)return Response.json({status:401,message:'未授权访问',data:null},{status:401})
 const id=String(context.params.id)
 if(!/^[a-f0-9-]{36}$/.test(id))return Response.json({status:400,message:'任务编号无效',data:null},{status:400})
 const row=await context.env.DB.prepare('SELECT * FROM jobs WHERE id=? AND (owner=? OR owner=?)').bind(id,auth.userId,'system').first<Job>()
 if(!row)return Response.json({status:404,message:'任务不存在',data:null},{status:404})
 return Response.json({status:200,data:{id:row.id,type:row.type,state:row.status,attempt_count:row.attempt_count,last_error:row.last_error,created_at:row.created_at,finished_at:row.finished_at,result:row.status==='succeeded'?JSON.parse(row.result_json||'null'):null}},{headers:{'Cache-Control':'no-store'}})
}
