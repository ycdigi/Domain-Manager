import {comparableQueryReports} from '../../shared/gsc-query-analysis'
import {validateQueryReport, type QueryReport} from '../../shared/gsc-query'
import {todayShanghaiDate} from '../utils/domain-validation'
export async function reviewQueryTask(db:D1Database,websiteId:number,taskId:number,body:Record<string,unknown>){
 const fail=(message:string,status=400)=>({status,message,data:null})
 if(Object.keys(body).some(key=>!['query_review'].includes(key)))return fail('复查请求包含额外字段')
 const input=body.query_review as {report_id?:number;conclusion?:string;note?:string}
 if(!input||!Number.isSafeInteger(input.report_id)||!['提升','持平','下降','数据不足'].includes(input.conclusion||'')||typeof input.note!=='string'||!input.note.trim()||input.note.length>2000)return fail('请提供报告、结论和复查依据')
 const task=await db.prepare('SELECT * FROM website_tasks WHERE id=? AND website_id=?').bind(taskId,websiteId).first<Record<string,any>>()
 if(!task||task.task_type!=='SEO复查'||!task.seo_evidence_json)return fail('没有 Query 复查证据',404)
 if(task.status==='已完成')return fail('此复查已完成，请保留原始复查记录',409)
 if(!task.due_at||task.due_at>todayShanghaiDate())return fail('尚未到复查日期')
 const parent=await db.prepare('SELECT completed_at,status FROM website_tasks WHERE id=? AND website_id=?').bind(task.review_of_task_id,websiteId).first<{completed_at:string;status:string}>()
 let before
 try{before=JSON.parse(task.seo_evidence_json)}catch{return fail('优化前 Query 证据损坏，无法复查')}
 if(!before?.report||!before?.row||validateQueryReport({...before.report,rows:[before.row]}))return fail('优化前 Query 证据无效，无法复查')
 const report=await db.prepare('SELECT * FROM website_gsc_query_reports WHERE id=? AND website_id=?').bind(input.report_id,websiteId).first<Record<string,any>>()
 if(!report||!parent?.completed_at||parent.status!=='已完成'||report.period_start<=parent.completed_at||!comparableQueryReports(report as QueryReport,before.report))return fail('复查须使用修改后已结束、等长且同口径的报告')
 const row=await db.prepare('SELECT query,clicks,impressions,position FROM website_gsc_query_entries WHERE report_id=? AND query=?').bind(input.report_id,before.row.query).first()
 if(!row&&input.conclusion!=='数据不足')return fail('对照 Query 未采集，不能认定流失或下降')
 const basis=JSON.stringify({source:'gsc_query',before,after:{report,row},note:input.note,attribution:'前后变化不单独证明修改的因果效果'})
 const result=await db.prepare("UPDATE website_tasks SET review_conclusion=?,review_basis=?,status=?,updated_at=? WHERE id=? AND website_id=? AND status<>'已完成' RETURNING *").bind(input.conclusion,basis,input.conclusion==='数据不足'?'待跟进':'已完成',new Date().toISOString(),taskId,websiteId).first()
 if(!result)return fail('此复查已完成，请刷新任务',409)
 return {status:200,message:'Query 复查已保存',data:result}
}
