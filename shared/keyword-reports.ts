import {ahrefsKeywordTarget,type AhrefsKeyword} from './ahrefs-keywords'
export const keywordIdentity=(keyword:string)=>keyword.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
export function keywordReportTarget(source:string){
 const target=ahrefsKeywordTarget(source);if(!target)return null
 const scope=new URLSearchParams(target.scope)
 scope.delete('sort');scope.delete('sortDirection');scope.sort()
 return {...target,scope:scope.toString()}
}
export interface KeywordReport {id:number;website_id:number;domain:string;scope:string;report_date:string;country:string;keyword_count:number;page_count:number;created_at:string;updated_at:string}
export interface KeywordEntry extends AhrefsKeyword {keyword_key:string;captured_at:string;source_hash:string;change:number|null;previous_position:number|null;previous_url:string|null}
