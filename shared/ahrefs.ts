// Ahrefs estimated monthly search metrics are independent of GSC measurements.
export const ahrefsIntervalMs=15*86400000
export interface AhrefsMetrics { dr:number;referring_domains:number;organic_traffic:number;organic_keywords:number;health_score:number|null;crawl_status:string|null }
export interface AhrefsItem { domain_id:number;domain:string;metrics:AhrefsMetrics;captured_at:string }
export interface AhrefsReceipt { saved_at:string;organic_keywords:number }
export const ahrefsDecision=(latest:AhrefsReceipt|null|undefined,keywords:number,now=Date.now())=>{
 if(!latest)return {eligible:true,reason:'new',next_update_at:null}
 const next=new Date(Date.parse(latest.saved_at)+ahrefsIntervalMs+1).toISOString()
 if(keywords===latest.organic_keywords)return {eligible:false,reason:'unchanged',next_update_at:next}
 if(now<=Date.parse(latest.saved_at)+ahrefsIntervalMs)return {eligible:false,reason:'interval',next_update_at:next}
 return {eligible:true,reason:'changed',next_update_at:next}
}
export const validAhrefsMetrics=(value:any):value is AhrefsMetrics=>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false
 const keys=['dr','referring_domains','organic_traffic','organic_keywords','health_score','crawl_status']
 if(Object.keys(value).some(key=>!keys.includes(key)))return false
 return typeof value.dr==='number'&&Number.isFinite(value.dr)&&value.dr>=0&&value.dr<=100&&
 ['referring_domains','organic_traffic','organic_keywords'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0)&&
 (value.health_score===null||typeof value.health_score==='number'&&Number.isFinite(value.health_score)&&value.health_score>=0&&value.health_score<=100)&&
 (value.crawl_status===null||['Crawl error','Crawl failed'].includes(value.crawl_status))
}
export const validSeoTimestamp=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value
export const validateAhrefsItem=(item:any,now=Date.now())=>{
 if(!item||!Number.isSafeInteger(item.domain_id)||item.domain_id<1||typeof item.domain!=='string'||item.domain.length>253||!/^([a-z0-9][a-z0-9-]*\.)+[a-z0-9-]+$/.test(item.domain))return '域名格式无效'
 if(!validAhrefsMetrics(item.metrics))return 'Ahrefs 核心指标尚未加载或格式无效'
 if(!validSeoTimestamp(item.captured_at)||Date.parse(item.captured_at)>now+60000)return '采集时间无效'
 return null
}
export const matchAhrefsDomain=<T extends {id:number;domain:string}>(domains:T[],host:string):T|null=>{
 const key=(value:string)=>value.toLowerCase().replace(/\.$/,'')
 const exact=domains.filter(row=>key(row.domain)===key(host));if(exact.length)return exact.length===1?exact[0]!:null
 const alias=domains.filter(row=>key(row.domain).replace(/^www\./,'')===key(host).replace(/^www\./,''))
 return alias.length===1?alias[0]!:null
}
