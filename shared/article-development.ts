export const articleTitleKey=(title:string)=>title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase()
export function validateArticleTitles(value:unknown):string[]{
 if(!Array.isArray(value)||!value.length||value.length>50)throw new Error('每次记录 1 到 50 个文章标题')
 const titles=new Map<string,string>()
 for(const title of value){if(typeof title!=='string'||!title.trim()||title.trim().length>200)throw new Error('文章标题必填且不能超过 200 个字符');titles.set(articleTitleKey(title),title.trim())}
 return [...titles.values()]
}
export function recognizeArticleTitles(raw:string):string[]{
 const lines=raw.split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean)
 const table=lines.findIndex(line=>line.includes('|')&&line.split('|').some(cell=>/^(?:标题|文章标题|title|article title)$/i.test(cell.trim())))
 const cells=(line:string)=>line.replace(/^\|/,'').replace(/\|$/,'').split('|').map(cell=>cell.trim())
 const titleColumn=table<0?-1:cells(lines[table]!).findIndex(cell=>/^(?:标题|文章标题|title|article title)$/i.test(cell))
 const values=titleColumn<0?lines:lines.slice(table+1).filter(line=>!/^\|?[\s:|-]+$/.test(line)).map(line=>cells(line)[titleColumn]||'')
 return validateArticleTitles(values.map(line=>line.replace(/^#{1,6}\s+|^(?:[-*+]\s+|\d+[.、)）]\s*)/,'').replace(/^\*\*(.*)\*\*$/,'$1').trim()).filter(Boolean))
}
export function matchArticleTitles(items:Array<{id:number;title:string}>,title:string,heading:string):number[]{
 const candidates=[title,heading].filter(Boolean).flatMap(value=>[value,...value.split(/\s+[|–—-]\s+/)]).map(articleTitleKey)
 return items.filter(item=>candidates.includes(articleTitleKey(item.title))).map(item=>item.id)
}
export function articleUrlBelongs(value:unknown,domains:string[]):boolean{
 try{const url=new URL(String(value));if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port||String(value).length>2000)return false;const host=url.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');return domains.some(domain=>host===domain.toLowerCase().replace(/^www\./,'').replace(/\.$/,''))}catch{return false}
}
