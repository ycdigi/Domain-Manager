import {checkAuth} from '../utils/auth'
import {websiteOverview} from '../domain/website-overview'
import type {Env} from '../types'
export const onRequestGet:PagesFunction<Env>=async context=>{const denied=await checkAuth(context);if(denied)return denied;return Response.json({status:200,data:await websiteOverview(context.env.DB)})}
