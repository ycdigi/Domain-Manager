export interface SiteSearchSnapshot {
 domain:string;query:string;estimated_count:number;source_url:string;captured_at:string
}
export const siteSearchIntervalMs=20*86400000
export const siteSearchNextUpdate=(savedAt:string|null|undefined)=>savedAt&&Number.isFinite(Date.parse(savedAt))?new Date(Date.parse(savedAt)+siteSearchIntervalMs+1).toISOString():null
export const siteSearchCanUpdate=(savedAt:string|null|undefined,now=Date.now())=>!siteSearchNextUpdate(savedAt)||now>=Date.parse(siteSearchNextUpdate(savedAt)!)
export const siteSearchChange=(current:number|null|undefined,previous:number|null|undefined)=>typeof current==='number'&&typeof previous==='number'&&current>0&&previous>0?current-previous:null
export function siteSearchTarget(value:string):{domain:string;query:string;scope:string}|null {
 try {
  const url=new URL(value)
  if(url.username||url.password||url.port||url.searchParams.getAll('q').length!==1||url.protocol!=='https:'||! /^(?:www\.)?google\.(?:com|com\.hk|com\.tw|co\.uk|com\.au|de|fr|ca|co\.jp)$/.test(url.hostname)||url.pathname!=='/search'||['tbm','tbs','udm'].some(key=>url.searchParams.has(key))||Array.from(url.searchParams.keys()).some(key=>key.startsWith('as_')))return null
  const query=(url.searchParams.get('q')||'').trim(),match=/^site:(?:https?:\/\/)?([a-z0-9.-]+)\/?$/i.exec(query)
  if(!match)return null
  const domain=match[1]!.toLowerCase().replace(/\.$/,'')
  if(!domain.includes('.')||domain.split('.').some(label=>! /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)))return null
  const normalized=query.toLowerCase().replace(/\/$/,'').replace(/\.$/,'')
  return {domain,query:normalized,scope:JSON.stringify([url.origin,normalized,...['hl','gl','filter','safe','lr','cr'].map(key=>url.searchParams.get(key)||'')])}
 }catch{return null}
}
export function searchEstimate(text:string):number|null {
 const normalized=text.replace(/[\u00a0\u202f]/g,' ').trim()
 const match=/(?:about\s+)?([\d][\d,.\s]*)\s+results?\b/i.exec(normalized)||/(?:约有?|大約|約)?\s*([\d][\d,.\s]*)\s*(万|萬|亿|億)?\s*(?:条|條|項|个|個)?(?:结果|結果)/.exec(normalized)
 if(!match)return null
 const raw=match[1]!.trim(),multiplier=match[2]?['万','萬'].includes(match[2])?10000:100000000:1
 if(multiplier===1&&!/^\d+(?:[, .]\d{3})*$/.test(raw))return null
 const count=Number(multiplier===1?raw.replace(/[, .]/g,''):raw.replace(/,/g,''))*multiplier
 return Number.isSafeInteger(count)&&count>=0?count:null
}
export function validateSiteSearch(value:any,now=Date.now()):string|null {
 if(typeof value?.source_url!=='string'||value.source_url.length>4096||typeof value.captured_at!=='string'||value.captured_at.length>40)return '查询来源或时间格式无效'
 const target=siteSearchTarget(value.source_url)
 if(!target||target.domain!==value.domain||target.query!==value.query)return '请使用纯 site:域名 的 Google 网页搜索'
 if(!Number.isSafeInteger(value.estimated_count)||value.estimated_count<0)return '搜索结果数量无效'
 const captured=Date.parse(value.captured_at)
 if(!Number.isFinite(captured)||captured>now+300000)return '采集时间无效'
 return null
}
