import {readKeywordLibrary} from '../domain/keyword-library'
import type {Env} from '../types'
import {checkAuth} from '../utils/auth'
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestGet:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 const params=new URL(context.request.url).searchParams,site=params.get('website_id'),before=params.get('before')
 if([site,before].some(value=>value!==null&&!/^[1-9]\d*$/.test(value)||value!==null&&!Number.isSafeInteger(Number(value))))return json(null,400,'筛选或分页编号无效')
 if(params.get('view')==='library'){try{return json(await readKeywordLibrary(context.env.DB,params))}catch(error){return json(null,/参数|游标/.test((error as Error).message)?400:500,'关键词读取失败：'+(error as Error).message)}}
 const clauses:string[]=[],values:number[]=[]
 if(site){clauses.push('website_id=?');values.push(Number(site))}if(before){clauses.push('(report_date,id)<(SELECT report_date,id FROM website_keyword_reports WHERE id=?)');values.push(Number(before))}
 try{
  const items=(await context.env.DB.prepare(`SELECT id,website_id,domain,scope,report_date,country,keyword_count,page_count,created_at,updated_at FROM website_keyword_reports ${clauses.length?'WHERE '+clauses.join(' AND '):''} ORDER BY report_date DESC,id DESC LIMIT 21`).bind(...values).all()).results||[]
  return json({items:items.slice(0,20),has_more:items.length>20})
 }catch{return json(null,500,'关键词报告读取失败，请确认已应用 v1.41 迁移')}
}
