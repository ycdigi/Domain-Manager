export interface DomainMetadata {
 dns_config?:string|null
 renewal_price?:number|null
 renewal_currency?:string|null
 renewal_period_months?:number|null
 renewal_price_checked_date?:string|null
}
export const renewalFields=['registrar','registrar_date','expiry_date','dns_config','renewal_price','renewal_currency','renewal_period_months'] as const
export type RenewalField=typeof renewalFields[number]
export const renewalColumnPatterns:Array<{field:RenewalField|'domain';source:string}>=[
 {field:'domain',source:'^(?:domains?(?:\\s*\\(\\d+\\))?|域名)$'},
 {field:'expiry_date',source:'^(?:expir(?:es|ation|y)(?:\\s*(?:date|time))?|到期(?:日期|时间)?|失效日期)$'},
 {field:'registrar_date',source:'^(?:regist(?:ered|ration)(?:\\s*(?:date|time))?|created(?:\\s*(?:date|on))?|注册(?:日期|时间)?|创建(?:日期|时间))$'},
 {field:'dns_config',source:'^(?:dns(?:\\s*(?:settings?|servers?))?|name\\s*servers?|ns|DNS设置|名称服务器|域名服务器)$'},
 {field:'renewal_price',source:'^(?:renewal\\s*(?:price|cost|fee)(?:\\b|$)|续费(?:价格|报价|费用))'},
 {field:'renewal_currency',source:'^(?:currency|币种)$'},
 {field:'renewal_period_months',source:'^(?:renewal\\s*(?:period|term)|续费(?:期限|周期))$'},
 {field:'registrar',source:'^(?:registrar|注册商)$'}
]
export const renewalColumn=(label:string)=>renewalColumnPatterns.find(pattern=>new RegExp(pattern.source,'i').test(label.trim().replace(/[?？:：↑↓\uE000-\uF8FF]/g,'').trim()))?.field||null
export type RenewalValues=Partial<Record<RenewalField,string|number|null>>
export interface RenewalCandidate extends RenewalValues {domain:string;issues?:string[];edited_fields?:RenewalField[]}
export interface RenewalAsset extends DomainMetadata {id:number;domain:string;registrar?:string;registrar_date?:string;expiry_date?:string}
export interface RenewalComparison {
 domain:string;id?:number;kind:'create'|'update'|'unchanged'|'incomplete'|'conflict';values:RenewalValues;changes:RenewalValues;expected:RenewalValues;issues:string[]
}
export const renewalLabels:Record<RenewalField,string>={registrar:'注册商',registrar_date:'注册日期',expiry_date:'到期日期',dns_config:'DNS 设置',renewal_price:'续费报价',renewal_currency:'币种',renewal_period_months:'续费月数'}
export const normalizeRenewalDomain=(value:string)=>value.trim().toLowerCase().replace(/\.$/,'')
const renewalCurrencies=new Set((Intl as typeof Intl&{supportedValuesOf(key:string):string[]}).supportedValuesOf('currency'))
export const isRenewalCurrency=(value:string)=>renewalCurrencies.has(value)
export const normalizeRenewalDns=(candidate:RenewalCandidate):RenewalCandidate=>{
 if(typeof candidate.dns_config!=='string'||candidate.edited_fields?.includes('dns_config'))return candidate
 const token=candidate.dns_config.trim().replace(/^(?:Dynadot\s+DNS|NS)\s*[:：]\s*/i,'').split(/[\s,;，；]+/)[0]||''
 const ipv4=/^(?:\d{1,3}\.){3}\d{1,3}$/.test(token)&&token.split('.').every(part=>Number(part)<=255)
 const hostname=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)\.?$/i.test(token)
 if(!ipv4&&!hostname)return candidate
 return {...candidate,dns_config:token.toLowerCase().replace(/\.$/,''),issues:(candidate.issues||[]).filter(issue=>!issue.startsWith('DNS 设置显示截断'))}
}
export const completeRenewals=(candidates:RenewalCandidate[],observed:RenewalCandidate[]):RenewalCandidate[]=>{
 const byDomain=new Map<string,RenewalCandidate>()
 for(const observation of observed.map(normalizeRenewalDns)){
  const domain=normalizeRenewalDomain(observation.domain),source=byDomain.get(domain)||{domain,issues:[]}
  source.issues=[...source.issues||[],...observation.issues||[]]
  for(const field of renewalFields)if(observation[field]!=null&&observation[field]!==''){
   if(source[field]!=null&&source[field]!==observation[field])source.issues.push(renewalLabels[field]+'存在多个值，请核对原文')
   else source[field]=observation[field]
  }
  byDomain.set(domain,source)
 }
 return candidates.map(normalizeRenewalDns).map(candidate=>{
  const source=byDomain.get(normalizeRenewalDomain(candidate.domain)),row={...candidate,issues:[...candidate.issues||[]]}
  if(!source)return row
  for(const field of renewalFields)if(!candidate.edited_fields?.includes(field)&&(row[field]==null||row[field]==='')){
   if(source[field]!=null)row[field]=source[field]
   row.issues.push(...(source.issues||[]).filter(issue=>issue.includes(renewalLabels[field])||field==='renewal_price'&&issue.includes('币种')))
  }
  row.issues=[...new Set(row.issues)];return row
 })
}
export const validateDomainMetadata=(data:DomainMetadata)=>{
 if(data.dns_config!=null&&(typeof data.dns_config!=='string'||data.dns_config.length>2000))return 'DNS 设置须为最多 2000 字符的文本'
 const price=data.renewal_price,currency=data.renewal_currency,period=data.renewal_period_months
 if(price!=null&&(typeof price!=='number'||!Number.isFinite(price)||price<0||price>1000000||Math.abs(price*100-Math.round(price*100))>0.000001))return '续费报价须为 0–1000000 且最多两位小数'
 if(currency!=null&&(typeof currency!=='string'||!isRenewalCurrency(currency)))return '币种须为有效的三位大写货币代码'
 if((price!=null)!==(currency!=null))return '续费报价和币种须同时填写或同时清空'
 if(period!=null&&(!Number.isInteger(period)||period<1||period>120||price==null))return '续费月数须为 1–120，且须填写报价和币种'
 return null
}
export const compareRenewals=(candidates:RenewalCandidate[],assets:RenewalAsset[]):RenewalComparison[]=>{
 const grouped=new Map<string,{values:RenewalValues;issues:string[];conflict:boolean}>()
 for(const candidate of candidates.map(normalizeRenewalDns)){
  const domain=normalizeRenewalDomain(candidate.domain),item=grouped.get(domain)||{values:{},issues:[],conflict:false}
  const quoteEdited=candidate.edited_fields?.some(field=>field==='renewal_price'||field==='renewal_currency'),hasPrice=candidate.renewal_price!=null&&candidate.renewal_price!=='',hasCurrency=Boolean(candidate.renewal_currency)
  if(quoteEdited&&hasPrice!==hasCurrency)item.issues.push('续费报价和币种须同时填写或同时清空')
  for(const field of renewalFields){
   if(quoteEdited&&!hasPrice&&!hasCurrency&&field.startsWith('renewal_'))continue
   const value=candidate[field]
   if(value==null||value==='')continue
   if(item.values[field]!=null&&item.values[field]!==value){item.conflict=true;item.issues.push(renewalLabels[field]+'存在多个值，请核对原文')}
   else item.values[field]=value
  }
  item.issues.push(...candidate.issues||[]);if(candidate.issues?.some(issue=>issue.includes('存在多个值')))item.conflict=true;grouped.set(domain,item)
 }
 const byDomain=new Map(assets.map(asset=>[normalizeRenewalDomain(asset.domain),asset]))
 return [...grouped].map(([domain,item])=>{
  const existing=byDomain.get(domain),changes:RenewalValues={},expected:RenewalValues={}
  if(item.values.renewal_price!=null&&item.values.renewal_currency&&item.values.renewal_period_months===undefined)item.values.renewal_period_months=null
  for(const field of renewalFields)if(item.values[field]!==undefined&&(item.values[field]??null)!==(existing?.[field as keyof RenewalAsset]??null)){changes[field]=item.values[field];expected[field]=(existing as RenewalValues|undefined)?.[field]??null}
  if(existing&&['renewal_price','renewal_currency','renewal_period_months'].some(field=>Object.prototype.hasOwnProperty.call(changes,field)))for(const field of ['renewal_price','renewal_currency','renewal_period_months'] as const)expected[field]=existing[field]??null
  if(!existing)for(const field of ['registrar','registrar_date','expiry_date'] as const)if(!item.values[field])item.issues.push('缺少'+renewalLabels[field])
  const validation=validateDomainMetadata({...existing,...item.values} as DomainMetadata);if(validation)item.issues.push(validation)
  const issues=[...new Set(item.issues)]
  return {domain,id:existing?.id,kind:item.conflict?'conflict':issues.length?'incomplete':!existing?'create':Object.keys(changes).length?'update':'unchanged',values:item.values,changes,expected,issues}
 })
}
export const renewalCostSummary=(rows:Array<DomainMetadata>)=>{
 const totals=new Map<string,{currency:string;amount:number;count:number}>();let unknown=0
 for(const row of rows){
  if(row.renewal_price==null||!row.renewal_currency||!row.renewal_period_months||validateDomainMetadata(row)){unknown++;continue}
  const total=totals.get(row.renewal_currency)||{currency:row.renewal_currency,amount:0,count:0}
  total.amount+=row.renewal_price*12/row.renewal_period_months;total.count++;totals.set(row.renewal_currency,total)
 }
 return {totals:[...totals.values()].sort((left,right)=>left.currency.localeCompare(right.currency)),unknown}
}
