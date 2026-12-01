import { isValidDate } from '../../functions/utils/domain-validation'
export const recognizeRenewals=(text:string)=>{
 const lines=text.split(/\r?\n/),result:Array<{domain:string;expiry_date:string}>=[]
 const domains=(line:string)=>[...new Set((line.match(/\b[a-z0-9](?:[a-z0-9-]*\.)+[a-z]{2,}\b/gi)||[]).map(v=>v.toLowerCase()))]
 const dates=(line:string)=>[...line.matchAll(/(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})日?/g)].map(m=>`${m[1]}-${m[2]!.padStart(2,'0')}-${m[3]!.padStart(2,'0')}`).filter(isValidDate)
 const expiry=/到期|失效日期|expir(?:es|ation|y)?(?:\s*date)?/i
 let current:string|null=null,columns:{domain:number;expiry:number}|null=null
 const cells=(line:string)=>line.includes('\t')?line.split('\t'):line.includes('|')?line.trim().replace(/^\||\|$/g,'').split('|'):null
 for(const line of lines){
  if(!line.trim()){current=null;columns=null;continue}
  const found=domains(line),parts=cells(line)
  if(parts&&!found.length&&parts.some(v=>expiry.test(v))&&parts.some(v=>/域名|domain/i.test(v))){columns={domain:parts.findIndex(v=>/域名|domain/i.test(v)),expiry:parts.findIndex(v=>expiry.test(v))};continue}
  if(columns&&parts){
   const names=domains(parts[columns.domain]||''),values=dates(parts[columns.expiry]||'')
   if(names.length===1&&values.length===1)result.push({domain:names[0]!,expiry_date:values[0]!})
   continue
  }
  if(found.length)current=found.length===1?found[0]!:null
  if(!current||!expiry.test(line))continue
  const labeled=line.slice(line.search(expiry)),values=dates(labeled)
  if(values.length===1)result.push({domain:current,expiry_date:values[0]!})
 }
 return result.filter((item,index)=>result.findIndex(v=>v.domain===item.domain&&v.expiry_date===item.expiry_date)===index)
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
