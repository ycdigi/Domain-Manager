import {isValidDate} from '../functions/utils/domain-validation'
import {gscPropertyContains} from './gsc'
export interface QueryRow {query:string;clicks:number;impressions:number;position:number|null}
export interface QueryReport {property:string;period_start:string;period_end:string;search_type:'web';country:string;device:''|'desktop'|'mobile'|'tablet';page:string|null;page_filter:'exact'|null;coverage:'partial';captured_at:string;rows:QueryRow[]}
export const queryReportScope=(report:QueryReport)=>JSON.stringify([report.property,report.period_start,report.period_end,report.search_type,report.country,report.device,report.page,report.page_filter])
export function validateQueryReport(raw:unknown):string|null {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return 'Query 报告格式无效'
 const r=raw as QueryReport
 if(typeof r.property!=='string'||r.property.length>4096||!(r.property.startsWith('sc-domain:')?/^sc-domain:[a-z0-9.-]+$/i.test(r.property):/^https?:\/\//.test(r.property)))return 'GSC 资源无效'
 try{if(!r.property.startsWith('sc-domain:')){const u=new URL(r.property);if(u.username||u.password)throw Error()}}catch{return 'GSC 资源无效'}
 if(!isValidDate(r.period_start)||!isValidDate(r.period_end)||r.period_end<r.period_start)return '报告日期无效'
 if(r.search_type!=='web'||typeof r.country!=='string'||r.country!==''&&!/^[a-z]{3}$/.test(r.country)||!['','desktop','mobile','tablet'].includes(r.device))return '搜索类型、国家或设备口径无效'
 if(r.page!==null&&(typeof r.page!=='string'||r.page.length>4096||r.page_filter!=='exact'||!gscPropertyContains(r.property,r.page)))return '单页 Query 必须来自资源内精确 URL 筛选'
 if(r.page===null&&r.page_filter!==null)return '整站 Query 不接受网页筛选'
 if(r.coverage!=='partial')return '查询报告按已采集样本保存，不声明完整覆盖匿名查询'
 if(typeof r.captured_at!=='string'||!/^\d{4}-\d\d-\d\dT/.test(r.captured_at)||!Number.isFinite(Date.parse(r.captured_at)))return '采集时间无效'
 if(!Array.isArray(r.rows)||!r.rows.length||r.rows.length>1000)return '每次采集 1–1000 条 Query'
 const seen=new Set<string>()
 for(const row of r.rows){
  if(!row||typeof row.query!=='string'||!row.query.trim()||row.query.length>500||seen.has(row.query))return 'Query 为空、重复或过长'
  seen.add(row.query)
  if(!Number.isSafeInteger(row.clicks)||!Number.isSafeInteger(row.impressions)||row.clicks<0||row.impressions<row.clicks||row.position!==null&&(!Number.isFinite(row.position)||row.position<=0))return 'Query 指标无效'
 }
 return null
}
export function parseQueryTable(text:string):QueryRow[]{
 const lines=text.trim().split(/\r?\n/),head=lines.shift()!.split('\t').map(s=>s.trim())
 const find=(pattern:RegExp)=>head.findIndex(s=>pattern.test(s))
 const q=find(/^(Query|Top queries|查询|查询数|热门查询|排名靠前的查询)$/i),c=find(/^(Clicks|点击|点击次数)$/i),i=find(/^(Impressions|展示|展示次数|曝光次数)$/i),p=find(/^(Position|Average position|排名|平均排名)$/i)
 if([q,c,i].some(n=>n<0))throw Error('请粘贴含 Query、点击、展示列的制表符表格')
 const number=(v:string|undefined,optional=false)=>{if(optional&&(!v||/^[—-]$/.test(v)))return null;const clean=(v||'').replace(/,/g,'').trim();if(!/^\d+(\.\d+)?$/.test(clean))throw Error('指标必须为精确数值，不能用 K 等缩写');return Number(clean)}
 return lines.map(line=>{const cells=line.split('\t');return {query:cells[q]!.trim(),clicks:number(cells[c])!,impressions:number(cells[i])!,position:p<0?null:number(cells[p],true)}})
}
