import {checkAuth} from '../../utils/auth'
import {syncManifest,syncPage} from '../../domain/business-sync'
import type {Env} from '../../types'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const denied=await checkAuth(context);if(denied)return denied
 try{const p=new URL(context.request.url).searchParams,table=p.get('table');const data=table?await syncPage(context.env.DB,table,Number(p.get('version')),Number(p.get('after')||0)):await syncManifest(context.env.DB);return Response.json({status:200,data},{headers:{'Cache-Control':'no-store'}})}catch(error){const message=(error as Error).message,status=message==='sync version changed'?409:message.startsWith('invalid')?400:503;return Response.json({status,message},{status})}
}
