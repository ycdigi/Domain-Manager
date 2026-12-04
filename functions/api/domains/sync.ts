import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
import { normalizeDomain, todayShanghaiDate, validateDomain, type DomainInput } from '../../utils/domain-validation'
import { renewalFields, type RenewalValues } from '../../../shared/domain-renewal'
import { domainWebsiteStatements } from '../../domain/domain-websites'

type Row=Record<string,unknown>
const json=(data:unknown,status=200,message='成功')=>Response.json({status,message,data},{status})
export const onRequestPost:PagesFunction<Env>=async context=>{
 const auth=await checkAuth(context);if(auth)return auth
 try{
  const body=await context.request.json() as {items?:unknown}
  if(!body||!Array.isArray(body.items)||!body.items.length||body.items.length>100)return json(null,400,'一次确认 1–100 个域名')
  const items:Array<{domain:string;id?:number;changes:RenewalValues;expected:RenewalValues}>=[],names=new Set<string>()
  for(const raw of body.items){
   if(!raw||typeof raw!=='object'||typeof raw.domain!=='string'||!raw.changes||typeof raw.changes!=='object'||Array.isArray(raw.changes))return json(null,400,'域名变更格式无效')
   const domain=normalizeDomain(raw.domain),keys=Object.keys(raw.changes)
   if(names.has(domain))return json(null,400,'同一域名只能确认一次')
   names.add(domain)
   if(!keys.length||keys.some(key=>!renewalFields.includes(key as never)))return json(null,400,'包含不支持的域名字段')
   if(raw.id!==undefined&&(!Number.isSafeInteger(raw.id)||raw.id<=0||!raw.expected||typeof raw.expected!=='object'||Array.isArray(raw.expected)||keys.some(key=>!Object.prototype.hasOwnProperty.call(raw.expected,key))))return json(null,400,'更新须包含域名 ID 和每个字段的原值')
   if(Object.keys(raw.expected||{}).some(key=>!renewalFields.includes(key as never)))return json(null,400,'原值包含不支持的字段')
   if(raw.id&&keys.some(key=>key.startsWith('renewal_'))&&['renewal_price','renewal_currency','renewal_period_months'].some(key=>!Object.prototype.hasOwnProperty.call(raw.expected,key)))return json(null,400,'报价更新须同时核对原金额、币种和期限')
   if(Object.values(raw.changes).some(value=>value!==null&&!['string','number'].includes(typeof value))||Object.values(raw.expected||{}).some(value=>value!==null&&!['string','number'].includes(typeof value)))return json(null,400,'域名字段只能是文本、数值或 null')
   items.push({domain,id:raw.id,changes:raw.changes,expected:raw.expected||{}})
  }
  const db=context.env.DB,current=(await db.prepare(`SELECT * FROM domains WHERE lower(rtrim(domain,'.')) IN (${items.map(()=>'?').join(',')})`).bind(...items.map(item=>item.domain)).all<Row>()).results||[]
  const byDomain=new Map(current.map(row=>[normalizeDomain(String(row.domain)),row])),writes:D1PreparedStatement[]=[],indices:Array<{write:number;website?:number;linked?:number}>=[],date=todayShanghaiDate()
  for(const item of items){
   const index:{write:number;website?:number;linked?:number}={write:writes.length};indices.push(index)
   const existing=byDomain.get(item.domain)
   if(item.id&&(!existing||existing.id!==item.id)){writes.push(db.prepare('SELECT * FROM domains WHERE 0'));continue}
   const owner=item.id&&existing?.website_id?await db.prepare('SELECT ownership FROM websites WHERE id=?').bind(existing.website_id).first<{ownership:string}>():null
   const validation=validateDomain({domain:item.domain,registrar:'',registrar_date:'',expiry_date:'',service_type:'网站',status:'离线',...(item.id?existing:{}),...item.changes} as DomainInput,owner?.ownership==='企业客户网站')
   if(validation)return json(null,400,item.domain+'：'+validation)
   const entries=Object.entries(item.changes),quoteChanged=entries.some(([key])=>key.startsWith('renewal_'))
   if(item.id){
    const assignments=entries.map(([key])=>`${key}=?`),values=entries.map(([,value])=>value)
    if(quoteChanged){assignments.push('renewal_price_checked_date=?');values.push(item.changes.renewal_price===null?null:date)}
    const expected=Object.entries(item.expected)
    writes.push(db.prepare(`UPDATE domains SET ${assignments.join(',')} WHERE id=? AND lower(rtrim(domain,'.'))=? AND ${expected.map(([key])=>`(${key} IS ? OR ${key} IS ?)`).join(' AND ')} AND (${entries.map(([key])=>`${key} IS NOT ?`).join(' OR ')}) RETURNING *`)
     .bind(...values,item.id,item.domain,...expected.flatMap(([key,value])=>[value,Object.prototype.hasOwnProperty.call(item.changes,key)?item.changes[key as keyof RenewalValues]:value]),...entries.map(([,value])=>value)))
   }else{
    const columns=['domain',...entries.map(([key])=>key),'website_id','is_primary','domain_role','service_type','status','renewal_price_checked_date'],values=[item.domain,...entries.map(([,value])=>value),null,0,'备用域名','网站','离线',item.changes.renewal_price!=null?date:null]
    writes.push(db.prepare(`INSERT INTO domains (${columns.join(',')}) VALUES (${values.map(()=>'?').join(',')}) ON CONFLICT DO NOTHING RETURNING *`).bind(...values))
   }
   index.website=writes.length;index.linked=writes.length+1
   writes.push(...domainWebsiteStatements(db,item.domain,{...item.expected,...item.changes},item.id))
  }
  const results=await db.batch(writes),receipts=[]
  for(const [index,item] of items.entries()){
   const position=indices[index]!,saved=results[position.write]!.results[0] as Row|undefined,linked=position.linked===undefined?undefined:results[position.linked]!.results[0] as Row|undefined
   if(saved||linked){receipts.push({domain:item.domain,status:saved&&!item.id?'created':'updated',record:linked||saved,website_created:position.website!==undefined&&Boolean(results[position.website]!.results.length)});continue}
   const latest=await db.prepare("SELECT * FROM domains WHERE lower(rtrim(domain,'.'))=?").bind(item.domain).first<Row>()
   const unchanged=latest&&(!item.id||latest.id===item.id)&&Object.entries(item.changes).every(([key,value])=>latest[key]===value)&&Object.entries(item.expected).every(([key,value])=>Object.prototype.hasOwnProperty.call(item.changes,key)||latest[key]===value)
   receipts.push({domain:item.domain,status:unchanged?'unchanged':'conflict',record:latest,message:unchanged?'数据已一致':'数据库资料已变化，请刷新后核对；未覆盖'})
  }
  return json(receipts)
 }catch(error){return json(null,error instanceof SyntaxError?400:500,error instanceof SyntaxError?'请求 JSON 无效':error instanceof Error?error.message:'域名同步失败')}
}
