import { isValidDate } from '../../functions/utils/domain-validation'
import { isRenewalCurrency,normalizeRenewalDns,renewalColumn,renewalLabels,type RenewalCandidate,type RenewalField } from '../../shared/domain-renewal'
const renewalDates=(value:string)=>{
 const numeric=[...value.matchAll(/\b(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})(?!\d)日?/g)].map(match=>`${match[1]}-${match[2]!.padStart(2,'0')}-${match[3]!.padStart(2,'0')}`)
 const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
 const english=[...value.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/g)].flatMap(match=>{const month=months.indexOf(match[1]!.slice(0,3).toLowerCase());return month<0?[]:[`${match[3]}-${String(month+1).padStart(2,'0')}-${match[2]!.padStart(2,'0')}`]})
 return [...new Set([...numeric,...english])].filter(isValidDate)
}
const renewalPeriod=(value:string)=>{
 const match=value.match(/(?:^|[\s/（(])(?:(\d+)\s*)?(years?|yrs?|年|months?|mos?|月)\b/i)||value.match(/(?:(\d+)\s*)?(年|月)/)
 if(!match)return undefined
 const count=Number(match[1]||1),months=/^(?:year|yr|年)/i.test(match[2]!)?count*12:count
 return months>=1&&months<=120?months:undefined
}
export const recognizeRenewals=(text:string):RenewalCandidate[]=>{
 const result:RenewalCandidate[]=[],domains=(value:string)=>[...new Set((value.match(/\b[a-z0-9](?:[a-z0-9-]*\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)\b(?![a-z0-9-])/gi)||[]).map(name=>name.toLowerCase()))]
 let current:RenewalCandidate|null=null,columns:Array<ReturnType<typeof renewalColumn>>|null=null,headers:string[]=[]
 const issues=(row:RenewalCandidate,message:string)=>{row.issues=[...row.issues||[],message]}
 const assign=(row:RenewalCandidate,field:RenewalField,value:string|number)=>{if(row[field]!=null&&row[field]!==value)issues(row,renewalLabels[field]+'存在多个值，请核对原文');else row[field]=value}
 const apply=(row:RenewalCandidate,key:NonNullable<ReturnType<typeof renewalColumn>>,value:string,label='')=>{
  value=value.trim();if(!value||/^(?:[-—–]+|n\/?a)$/i.test(value))return
  if(key==='registrar_date'||key==='expiry_date'){
   const dates=renewalDates(value)
   if(dates.length!==1)issues(row,(key==='registrar_date'?'注册':'到期')+'日期无效或不唯一')
   else assign(row,key,dates[0]!)
  }else if(key==='dns_config'||key==='registrar'){
   assign(row,key,key==='dns_config'?normalizeRenewalDns({domain:row.domain,dns_config:value}).dns_config as string:value)
   if(key==='dns_config'&&/(?:\.{3,}|…)/.test(value))issues(row,'DNS 设置显示截断：IP 或首条名称服务器不完整，请补齐或清空以跳过')
  }
  else if(key==='renewal_price'){
   const combined=label+' '+value,currencies=[...new Set((combined.match(/\b[A-Z]{3}\b/g)||[]).filter(isRenewalCurrency))],currency=currencies.length===1?currencies[0]:undefined,amount=value.replace(/(?:\/|per\s+)\s*(?:\d+\s*)?(?:years?|yrs?|年|months?|mos?|月).*$/i,'').match(/\d[\d,]*(?:\.\d+)?/g)
   if(!currency){issues(row,'续费报价缺少明确币种，请填写三位代码');return}
   if(amount?.length!==1){issues(row,'续费报价不唯一');return}
   assign(row,'renewal_price',Number(amount[0]!.replace(/,/g,'')));assign(row,'renewal_currency',currency)
   const period=renewalPeriod(combined);if(period)assign(row,'renewal_period_months',period)
  }else if(key==='renewal_currency'){
   if(isRenewalCurrency(value))assign(row,'renewal_currency',value)
   else issues(row,'币种须为有效的三位大写货币代码')
  }else if(key==='renewal_period_months'){
   const period=renewalPeriod(value);if(period)assign(row,'renewal_period_months',period);else issues(row,'续费期限不明确')
  }
 }
 const flush=()=>{if(current?.expiry_date)result.push(current);current=null}
 for(const line of text.split(/\r?\n/)){
  if(!line.trim()){flush();columns=null;continue}
  const parts=line.includes('\t')?line.split('\t'):line.includes('|')?line.trim().replace(/^\||\|$/g,'').split('|'):null
  if(parts){
   const mapped=parts.map(renewalColumn)
   if(mapped.includes('domain')&&mapped.includes('expiry_date')){flush();columns=mapped;headers=parts;continue}
   if(columns){
    const names=domains(parts[columns.indexOf('domain')]||'');if(names.length!==1)continue
    const row:RenewalCandidate={domain:names[0]!},currencyIndex=columns.indexOf('renewal_currency'),periodIndex=columns.indexOf('renewal_period_months')
    columns.forEach((key,index)=>{if(!key||key==='domain')return;const extra=key==='renewal_price'?' '+(parts[currencyIndex]||'')+' '+(parts[periodIndex]||''):'';apply(row,key,parts[index]||'',(headers[index]||'')+extra)})
    result.push(row);continue
   }
  }
  const labeled=line.match(/^\s*([^:：\t]+)\s*[:：\t]\s*(.*)$/),key=labeled?renewalColumn(labeled[1]!):null
  if(key&&key!=='domain'){if(current)apply(current,key,labeled![2]!);continue}
  const found=domains(labeled&&key==='domain'?labeled[2]!:line)
  if(found.length){flush();current=found.length===1?{domain:found[0]!}:null}
 }
 flush()
 return result.filter((row,index)=>result.findIndex(other=>JSON.stringify(other)===JSON.stringify(row))===index).map(normalizeRenewalDns)
}
export { maintenanceAddress } from '../../shared/extension-maintenance'
export const recognizeIncome=(text:string)=>{
 if(/预计|估算|estimated|estimate/i.test(text))throw new Error('估算收入不能直接识别为月收入，请核对已确认的月度报表')
 const month=text.match(/(?:月份|month|统计月份)\s*[:：\t]\s*(\d{4}-(?:0[1-9]|1[0-2]))/i)?.[1]
 const currency=text.match(/(?:币种|currency)\s*[:：\t]\s*([A-Z]{3})\b/i)?.[1]?.toUpperCase()
 const amount=text.match(/(?:月收入|已结算收入|monthly income|finalized earnings|金额|amount)\s*[:：\t]\s*([\d,]+(?:\.\d{1,2})?)\s*(?:$|\n|\r)/i)?.[1]
 if(!month||!currency||!amount)throw new Error('请提供明确的月份、币种和月收入；可直接填写下方表单')
 const value=Number(amount.replace(/,/g,''));if(!Number.isFinite(value)||value<0)throw new Error('收入金额无效')
 return {income_month:month,currency,amount:value}
}
export const recognizeCounts=(text:string)=>{
 const fields={page_count:/公开页面总量|public pages/i,article_count:/文章数量|已发布文章|published posts/i,calculator_count:/计算器数量|calculators count/i}
 const result:Record<string,number>={}
 for(const line of text.split(/\r?\n/))for(const [key,label] of Object.entries(fields)){
  const match=line.match(new RegExp(`^\\s*(?:${label.source})\\s*[:：\\t]\\s*([\\d,]+)\\s*$`,'i'))
  if(match){const n=Number(match[1]!.replace(/,/g,''));if(Number.isSafeInteger(n))result[key]=n}
 }
 return result
}
