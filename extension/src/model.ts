import {siteSearchTarget} from '../../shared/site-search'
import {isPerplexityPage} from './tool-bindings'
import { websiteStages,type WebsiteStage } from '../../shared/website-classification'
import { isValidDate } from '../../functions/utils/domain-validation'
import type {CollectorState} from './collector-watch'
export const collectorStateForPage=(message:any,sender:any,page:{tabId:number;url:string},extensionId:string):CollectorState|null=>{
 if(message?.type!=='COLLECTOR_STATE'||sender.id!==extensionId||sender.frameId!==0||sender.tab?.id!==page.tabId||sender.tab.url!==page.url||message.state?.url!==page.url)return null
 try{
  const current=new URL(page.url),source=new URL(sender.url)
  // MessageSender.url can retain the document's initial URL after same-document navigation.
  // The current tab URL and reported URL must still match the sidebar exactly.
  if(source.origin!==current.origin)return null
  const kind=current.origin==='https://search.google.com'&&current.pathname==='/search-console/performance/search-analytics'?'gsc':current.origin==='https://app.ahrefs.com'&&['/dashboard','/site-explorer/organic-keywords'].includes(current.pathname)?'ahrefs':siteSearchTarget(current.href)?'site-search':isPerplexityPage(current.href)?'prompts':null
  return kind&&message.state.kind===kind?message.state:null
 }catch{return null}
}
export interface SiteOption { id:number;domains:string[];stage?:WebsiteStage;gsc_saved_at?:string|null }
// The website picker uses the current API contract: ordered string domains.
export const siteOptions=(value:unknown):SiteOption[]=>{
 if(!Array.isArray(value))throw new Error('网站列表格式无效，请刷新网站资料')
 return value.map(site=>{
  if(!site||!Number.isSafeInteger(site.id)||site.id<1||!Array.isArray(site.domains))throw new Error('网站列表格式无效，请刷新网站资料')
  const domains=site.domains.map((domain:unknown)=>{
   if(typeof domain!=='string'||!domain.trim())throw new Error('网站域名格式无效，请刷新网站资料')
   return domain
  })
  return {id:site.id,domains,...(websiteStages.includes(site.stage)?{stage:site.stage}:{}),...(site.gsc_saved_at===null||typeof site.gsc_saved_at==='string'?{gsc_saved_at:site.gsc_saved_at}:{})}
 })
}
export const defaultOrigin='https://domain-manager-4j0.pages.dev'
export const expiringDomains=<Domain extends {expiry_date:string;website_lifecycle?:string|null}>(domains:Domain[],today:string)=>domains.filter(domain=>domain.website_lifecycle!=='stopped'&&isValidDate(domain.expiry_date)&&Date.parse(domain.expiry_date)-Date.parse(today)<=90*86400000).sort((first,second)=>first.expiry_date.localeCompare(second.expiry_date))
export const serviceOrigin=(value:string)=>{const url=new URL(value);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw new Error('请输入 HTTPS 服务根地址，本地测试可使用 localhost');return url.origin}
export const matchWebsite=(sites:SiteOption[],resource:string):number|null=>{
 try{
  const normalize=(value:string)=>value.toLowerCase().replace(/\.$/,'').replace(/^www\./,'')
  const host=normalize(resource.startsWith('sc-domain:')?resource.slice(10):new URL(resource).hostname)
  const matches=sites.map(site=>({id:site.id,length:Math.max(0,...site.domains.map(domain=>{const root=normalize(domain);return host===root||host.endsWith('.'+root)?root.length:0}))})).filter(site=>site.length>0)
  const longest=Math.max(0,...matches.map(site=>site.length)),best=matches.filter(site=>site.length===longest)
  return best.length===1?best[0]!.id:null
 }catch{return null}
}
export const gscBelongsToSite=(site:SiteOption|undefined,property:string)=>{
 try{const host=new URL(property.startsWith('sc-domain:')?'https://'+property.slice(10):property).hostname.toLowerCase();return Boolean(site?.domains.some(domain=>{const root=domain.toLowerCase().replace(/^www\./,'');return host===root||host.endsWith('.'+root)}))}catch{return false}
}
export type QuickKind='ahrefs'|'ahrefs-keywords'|'metrics'|'website'|'domain'|'work'|'task'|'note'
export interface QuickForm { kind:QuickKind;website_id:string;name:string;domain:string;registrar:string;registrar_date:string;expiry_date:string;page_count:string;calculator_count:string;article_count:string;daily_clicks:string;date:string;work_kind:string;title:string;content:string;task_type:string;request_id:string }
export const emptyQuickForm=(date:string):QuickForm=>({kind:'metrics',website_id:'',name:'',domain:'',registrar:'',registrar_date:'',expiry_date:'',page_count:'',calculator_count:'',article_count:'',daily_clicks:'',date,work_kind:'TDK调整',title:'',content:'',task_type:'SEO',request_id:crypto.randomUUID()})
export const quickRequest=(form:QuickForm)=>{
 if(form.kind==='ahrefs'||form.kind==='ahrefs-keywords')throw new Error('请在 Ahrefs 预览中确认保存')
 const id=Number(form.website_id),site=`/api/websites/${id}`
 if(!['website','domain'].includes(form.kind)&&(!Number.isSafeInteger(id)||id<1))throw new Error('请先选择网站')
 if(form.kind==='metrics'){
  const body:Record<string,unknown>={}
  for(const key of ['page_count','calculator_count','article_count','daily_clicks'] as const)if(form[key]!==''){if(!/^\d+$/.test(form[key])||!Number.isSafeInteger(Number(form[key])))throw new Error('数量必须为非负整数');body[key]=Number(form[key])}
  if(!Object.keys(body).length)throw new Error('请至少填写一个指标')
  if(!isValidDate(form.date))throw new Error('请填写统计日期')
  if('daily_clicks' in body){body.clicks_updated_date=form.date;body.daily_clicks_range=null}
  if(['page_count','calculator_count','article_count'].some(key=>key in body))body.content_stats_updated_date=form.date
  return {path:site,method:'PATCH',body}
 }
 if(form.kind==='work'){if(form.work_kind==='文章开发')throw new Error('请先记录文章标题，确认对应 URL 后完成文章开发');return {path:site+'/work-records',method:'POST',body:{kind:form.work_kind,request_id:form.request_id}}}
 if(form.kind==='task')return {path:site+'/tasks',method:'POST',body:{task_type:form.task_type,title:form.title,description:form.content}}
 if(form.kind==='note')return {path:site+'/ai-notes',method:'POST',body:{kind:'想法说明',content:form.content}}
 const domain={domain:form.domain.trim().toLowerCase(),registrar:form.registrar,registrar_date:form.registrar_date,expiry_date:form.expiry_date,status:'在线',service_type:'网站'}
 return form.kind==='website'?{path:'/api/websites',method:'POST',body:{name:form.name,domain}}:{path:'/api/domains',method:'POST',body:{...domain,website_id:id||null,domain_role:'备用域名'}}
}
export const switchQuickWebsite=(state:{quick:QuickForm;quickDrafts:Record<string,QuickForm>},id:string,date:string)=>{
 const kind=state.quick.kind
 state.quickDrafts[`${state.quick.website_id||'none'}:${kind}`]=JSON.parse(JSON.stringify(state.quick))
 const stored=state.quickDrafts[`${id||'none'}:${kind}`]
 state.quick=stored?JSON.parse(JSON.stringify(stored)):{...emptyQuickForm(date),kind,website_id:id}
}
export const switchQuickKind=(state:{quick:QuickForm;quickDrafts:Record<string,QuickForm>},previous:QuickKind,date:string)=>{
 const kind=state.quick.kind,id=state.quick.website_id
 state.quickDrafts[`${id||'none'}:${previous}`]={...JSON.parse(JSON.stringify(state.quick)),kind:previous}
 const stored=state.quickDrafts[`${id||'none'}:${kind}`]
 state.quick=stored?JSON.parse(JSON.stringify(stored)):{...emptyQuickForm(date),kind,website_id:id}
}
