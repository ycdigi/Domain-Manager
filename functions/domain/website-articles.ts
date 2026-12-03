import type {WebsiteArticleSummary,WebsiteArticleList} from '../../shared/website-articles'
export async function listArticles(db:D1Database,websiteId:number|undefined,before:number|undefined):Promise<WebsiteArticleList>{
 const filters:string[]=[],values:number[]=[]
 if(websiteId!==undefined){filters.push('website_id=?');values.push(websiteId)}
 if(before!==undefined){filters.push('id<?');values.push(before)}
 const rows=(await db.prepare('SELECT id,website_id,title,created_at FROM website_articles'+(filters.length?' WHERE '+filters.join(' AND '):'')+' ORDER BY id DESC LIMIT 21').bind(...values).all<WebsiteArticleSummary>()).results||[]
 return {items:rows.slice(0,20),has_more:rows.length>20}
}
export function articleQueryId(value:string|null):number|undefined {
 if(value===null)return undefined
 if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1)throw new Error('网站编号或分页编号无效')
 return Number(value)
}
