import type {QueryRow,QueryReport} from './gsc-query'
export type QueryOpportunity='all'|'near_top10'|'no_clicks'|'click_drop'|'weak_ctr'
export const queryDays=(r:Pick<QueryReport,'period_start'|'period_end'>)=>(Date.parse(r.period_end)-Date.parse(r.period_start))/86400000+1
export const comparableQueryReports=(current:Omit<QueryReport,'rows'>,previous:Omit<QueryReport,'rows'>,today=new Date().toISOString().slice(0,10))=>current.property===previous.property&&current.search_type===previous.search_type&&current.country===previous.country&&current.device===previous.device&&current.page===previous.page&&current.page_filter===previous.page_filter&&current.period_start>previous.period_end&&current.period_end<today&&queryDays(current)===queryDays(previous)
export function queryOpportunity(row:QueryRow,kind:QueryOpportunity,minImpressions:number,previous?:QueryRow|null){
 if(kind==='all')return true
 if(row.impressions<minImpressions)return false
 if(kind==='near_top10')return row.position!==null&&row.position>10&&row.position<=20
 if(kind==='no_clicks')return row.clicks===0
 if(!previous)return false
 if(kind==='click_drop')return row.clicks<previous.clicks
 return row.position!==null&&row.position<=10&&previous.impressions>0&&row.impressions>0&&row.clicks/row.impressions<previous.clicks/previous.impressions
}
