import type { Env } from '../types'
import { verifyToken } from '../utils/auth'
// Authenticate local-cache sharing without querying D1. Never trust a client-supplied owner.
export const onRequestGet:PagesFunction<Env> = async context => {
 const result=await verifyToken(context)
 return Response.json({status:result.success?200:401,message:result.success?'成功':'登录状态无效',data:result.success?{workspace:result.userId}:null},{status:result.success?200:401,headers:{'Cache-Control':'no-store'}})
}
