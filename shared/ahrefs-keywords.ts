import {isValidDate} from '../functions/utils/domain-validation'
export interface AhrefsKeyword {keyword:string;country:string;position:number;volume:number|null;kd:number|null;cpc:number|null;traffic:number|null;url:string;intents:string}
export interface KeywordCapture {source_url:string;report_date:string;captured_at:string;rows:AhrefsKeyword[]}
export interface KeywordSummary {id:number;website_id:number;domain:string;report_date:string;country:string;row_count:number;page_offset:number;page_limit:number;captured_at:string;saved_at:string}
export interface KeywordSnapshot extends KeywordSummary {scope:string;source_url:string;rows:AhrefsKeyword[]}
export function ahrefsKeywordTarget(value:string){
 try{
  const url=new URL(value),query=url.searchParams
  if(url.origin!=='https://app.ahrefs.com'||url.pathname!=='/site-explorer/organic-keywords'||url.username||url.password||url.hash||url.href.length>8192)return null
  if([...query.keys()].some(key=>query.getAll(key).length!==1))return null
  const target=new URL((query.get('target')||'').includes('://')?query.get('target')!:'https://'+query.get('target'))
  if(!['http:','https:'].includes(target.protocol)||target.pathname!=='/'||target.username||target.password||target.search||target.hash||target.port||!target.hostname.includes('.'))return null
  const domain=target.hostname.toLowerCase(),mode=query.get('mode'),country=query.get('country')||''
  if(!['subdomains','exact'].includes(mode||'')||!/^([a-z]{2}|allByLocation)$/.test(country)||query.get('volume_type')!=='monthly'||query.get('compareDate')!=='dontCompare')return null
  const offsetText=query.get('offset')||'0',limitText=query.get('limit')||'50'
  if(!/^\d+$/.test(offsetText)||!/^\d+$/.test(limitText))return null
  const offset=Number(offsetText),limit=Number(limitText)
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000)return null
  const scope=new URLSearchParams()
  for(const [key,item] of [...query.entries()].sort(([first],[second])=>first.localeCompare(second))){
   if(['target','offset','limit','currentDate','compareDate','projectId','hiddenColumns'].includes(key)||key.startsWith('chart')||key.startsWith('performanceChart'))continue
   scope.set(key,item)
  }
  scope.set('target',domain);scope.sort()
  return {domain,mode:mode as 'subdomains'|'exact',country,offset,limit,scope:scope.toString()}
 }catch{return null}
}
export function keywordUrlMatches(domain:string,value:string,mode='subdomains'){
 try{const url=new URL(value),host=url.hostname.toLowerCase();return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&(host===domain||mode==='subdomains'&&host.endsWith('.'+domain))}catch{return false}
}
export function validateKeywordCapture(value:unknown):string|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return '关键词采集格式无效'
 const body=value as KeywordCapture,target=typeof body.source_url==='string'?ahrefsKeywordTarget(body.source_url):null
 if(!target)return '请使用整域名、按国家／地区、月搜索量且关闭日期对比的 Ahrefs Organic keywords 报告'
 if(!isValidDate(body.report_date)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(body.captured_at)||!Number.isFinite(Date.parse(body.captured_at)))return '报告日期或采集时间无效'
 const declaredDate=new URL(body.source_url).searchParams.get('currentDate')
 if(declaredDate&&declaredDate!=='today'&&declaredDate.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')!==body.report_date)return '报告日期与来源地址不一致'
 if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>target.limit||JSON.stringify(body).length>200000)return '仅保存当前页的 1–1000 行，采集内容不能超过 200000 字符'
 const identities=new Set<string>()
 for(const row of body.rows){
  if(row&&Object.keys(row).some(key=>!['keyword','country','position','volume','kd','cpc','traffic','url','intents'].includes(key)))return '关键词包含不支持的字段'
  if(!row||typeof row.keyword!=='string'||!row.keyword.trim()||row.keyword.length>500||!/^([a-z]{2})$/.test(row.country)||target.country!=='allByLocation'&&row.country!==target.country||!Number.isInteger(row.position)||row.position<1||row.position>100||typeof row.intents!=='string'||row.intents.length>100||typeof row.url!=='string'||row.url.length>4000||!keywordUrlMatches(target.domain,row.url,target.mode))return '关键词、国家、排名或落地页无效，请检查当前表格'
  for(const key of ['volume','kd','cpc','traffic'] as const){const number=row[key];if(number!==null&&(typeof number!=='number'||!Number.isFinite(number)||number<0||key==='volume'&&!Number.isSafeInteger(number)||key==='kd'&&number>100))return '关键词数值无效，未提供的指标必须保留为空'}
  const identity=JSON.stringify([row.country,row.keyword]);if(identities.has(identity))return '同国家的关键词重复，请关闭多 URL 展开后重新读取';identities.add(identity)
 }
 return null
}
export async function keywordCaptureHash(body:KeywordCapture){
 const target=ahrefsKeywordTarget(body.source_url)!
 const rows=body.rows.map(({keyword,country,position,volume,kd,cpc,traffic,url,intents})=>({keyword,country,position,volume,kd,cpc,traffic,url,intents})).sort((first,second)=>JSON.stringify([first.country,first.keyword]).localeCompare(JSON.stringify([second.country,second.keyword])))
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({scope:target.scope,date:body.report_date,offset:target.offset,limit:target.limit,rows})))
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}
export function compareKeywordPages(current:Pick<KeywordSnapshot,'scope'|'domain'|'report_date'|'rows'>,previous?:Pick<KeywordSnapshot,'scope'|'domain'|'report_date'|'rows'>){
 const comparable=Boolean(previous&&previous.scope===current.scope&&previous.domain===current.domain&&previous.report_date<current.report_date)
 const old=new Map(comparable?previous!.rows.map(row=>[JSON.stringify([row.country,row.keyword]),row]):[])
 return {comparable,rows:current.rows.map(row=>{const before=old.get(JSON.stringify([row.country,row.keyword]));return {...row,change:before?before.position-row.position:null,previous_position:before?.position??null,previous_url:before?.url??null,status:!comparable?'无可比基线':before?'已对比':'未在对照页出现'}})}
}
