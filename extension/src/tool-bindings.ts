import {siteSearchTarget} from '../../shared/site-search'
export const isPerplexityPage=(value:string)=>{try{return ['https://www.perplexity.ai','https://perplexity.ai'].includes(new URL(value).origin)}catch{return false}}
export const perplexityPromptReady=(value:string,text:string)=>{
 const normalize=(content:string)=>content.replace(/[\s，,]/g,'')
 return isPerplexityPage(value)&&normalize(text).includes(normalize('请阅读下面的文章,判断是否有价值。有价值才继续,把可复用的方法提炼成极简的通用提示词,并结合我的业务场景给出迁移方向。'))
}
export const bindingTools=[{key:'context',label:'网站'},{key:'site-search',label:'Site'},{key:'gsc',label:'GSC'},{key:'ahrefs',label:'Ahrefs'},{key:'quick',label:'录入 · 指标'},{key:'prompts',label:'提示词'},{key:'renewal',label:'续费'},{key:'maintenance',label:'维护'},{key:'income',label:'收入'},{key:'markdown',label:'MD'}] as const
export type BindingTool=typeof bindingTools[number]['key']
export type ToolBinding={pattern:string;tool:BindingTool;enabled:boolean}
export const registrarBinding:ToolBinding={pattern:'dynadot.com',tool:'renewal',enabled:true}
export const defaultToolBindings:ToolBinding[]=[{pattern:'perplexity.ai',tool:'markdown',enabled:true},{pattern:'search.google.com/search-console',tool:'gsc',enabled:true},{pattern:'app.ahrefs.com',tool:'ahrefs',enabled:true}]
function address(value:string){
 const url=new URL(value.includes('://')?value:'https://'+value)
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||!url.hostname)throw new Error('请输入域名或网址路径，不含账号、参数或锚点')
 return {host:url.host.replace(/^www\./,''),path:url.pathname.replace(/\/+$/,'')}
}
export function validateToolBindings(value:unknown):ToolBinding[]{
 if(!Array.isArray(value)||value.length>32)throw new Error('网址绑定最多 32 条')
 const seen=new Set<string>()
 return value.map(rule=>{
  if(!rule||typeof rule.pattern!=='string'||!rule.pattern.trim()||rule.pattern.length>1000)throw new Error('请输入有效网址')
  let target;try{target=address(rule.pattern.trim())}catch{throw new Error('请输入域名或网址路径，不含账号、参数或锚点')}
  if(!bindingTools.some(tool=>tool.key===rule.tool)||typeof rule.enabled!=='boolean')throw new Error('请选择有效工具')
  const pattern=target.host+target.path
  if(seen.has(pattern))throw new Error('网址绑定重复：'+pattern)
  seen.add(pattern);return {pattern,tool:rule.tool,enabled:rule.enabled}
 })
}
export function toolForPage(value:string,rules:ToolBinding[],matchedWebsite=false):BindingTool{
 let page:URL;try{page=new URL(value);if(!['https:','http:'].includes(page.protocol))return 'markdown'}catch{return 'markdown'}
 const host=page.host.replace(/^www\./,'')
 const matches=rules.filter(rule=>{if(!rule.enabled||rule.tool==='site-search'&&!siteSearchTarget(value))return false;const target=address(rule.pattern);return target.host===host&&(!target.path||page.pathname===target.path||page.pathname.startsWith(target.path+'/'))})
 matches.sort((a,b)=>address(b.pattern).path.length-address(a.pattern).path.length)
 const registrar=host===registrarBinding.pattern&&!rules.some(rule=>{const target=address(rule.pattern);return target.host===host&&(!target.path||page.pathname===target.path||page.pathname.startsWith(target.path+'/'))})
 return matches[0]?.tool??(registrar?'renewal':matchedWebsite?'context':'markdown')
}
