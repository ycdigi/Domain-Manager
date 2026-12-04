import {checkAuth} from '../utils/auth'
import {todayShanghaiDate} from '../utils/domain-validation'
import {notificationFeed} from '../domain/desktop-notifications'
import type {Env} from '../types'
export const onRequestGet:PagesFunction<Env>=async context=>{
 const denied=await checkAuth(context);if(denied)return denied
 return Response.json({status:200,data:await notificationFeed(context.env.DB,todayShanghaiDate())},{headers:{'Cache-Control':'no-store'}})
}
