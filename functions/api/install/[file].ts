import {checkAuth} from '../../utils/auth'
import type {Env} from '../../types'
const allowed=new Set(['release.json','extension.tar.gz','native-macos.tar.gz'])
export const onRequestGet:PagesFunction<Env>=async context=>{
 const denied=await checkAuth(context);if(denied)return denied
 const name=String(context.params.file)
 if(!allowed.has(name))return Response.json({status:404,message:'安装文件不存在'},{status:404})
 if(!context.env.ARCHIVE)return Response.json({status:503,message:'安装下载尚未配置'},{status:503})
 const file=await context.env.ARCHIVE.get('installation/current/'+name)
 if(!file)return Response.json({status:404,message:'安装包尚未发布'},{status:404})
 return new Response(file.body,{headers:{'Content-Type':name.endsWith('.json')?'application/json':'application/gzip','Content-Disposition':`attachment; filename="domain-manager-${name}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
}
