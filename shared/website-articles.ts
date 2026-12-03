export interface WebsiteArticleSummary {id:number;website_id:number;title:string;created_at:string}
export interface WebsiteArticle extends WebsiteArticleSummary {markdown:string;content_hash:string}
export interface WebsiteArticleReceipt extends WebsiteArticleSummary {created:boolean}
export interface WebsiteArticleList {items:WebsiteArticleSummary[];has_more:boolean}
export function articleDate(createdAt=new Date().toISOString()):string {
 const timestamp=createdAt.replace(' ','T')+(/[zZ]$|[+-]\d{2}:\d{2}$/.test(createdAt)?'':'Z')
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp))
}
export function validateArticle(value:unknown):string|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return '文章格式无效'
 const body=value as Record<string,unknown>
 if(typeof body.title!=='string'||!body.title.trim()||body.title.length>200)return '文章标题必填且不能超过 200 个字符'
 if(typeof body.markdown!=='string'||!body.markdown.trim())return '文章正文不能为空'
 if(body.markdown.length>500000)return '文章正文不能超过 500000 个字符'
 return null
}
export async function articleHash(markdown:string):Promise<string>{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(markdown))
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}
