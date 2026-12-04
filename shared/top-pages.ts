import { validateGsc, type GscContext, type GscDay } from './gsc'
import { isValidDate } from '../functions/utils/domain-validation'
export interface TopPage { url:string; impressions:number|null; clicks:number|null }
export interface TopPageSnapshot { recorded_date:string; pages:TopPage[]; gsc?:GscContext|null; gsc_saved_at?:string|null }
export interface TopPageRow extends TopPage { change:'新增'|'下降'|'在榜'|'历史'; changed_date:string }
const number = (value:string):number|null => {
 const text=value.trim();if(!text || text==='—' || text==='-')return null
 if(!/^\d+$/.test(text) && !/^\d{1,3}(,\d{3})+$/.test(text))throw new Error('展示和点击须为非负整数，未知可留空')
 const result=Number(text.replace(/,/g,''));if(!Number.isSafeInteger(result))throw new Error('数值过大');return result
}
export const recognizeTopPages = (text:string):TopPage[] => {
 let order=['url','impressions','clicks']
 const pages:TopPage[]=[]
 for(const line of text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)) {
  const cells=line.includes('|')?line.replace(/^\||\|$/g,'').split('|').map(v=>v.trim()):line.includes('\t')?line.split('\t').map(v=>v.trim()):line.split(/\s+/)
  const header=cells.map(v=>v.toLowerCase().replace(/[*：:]/g,''))
  if(header.some(v=>['url','网页','页面'].includes(v))){order=header.map(v=>['url','网页','页面'].includes(v)?'url':['展示','展示次数','impressions'].includes(v)?'impressions':['点击','点击次数','clicks'].includes(v)?'clicks':'');continue}
  const link=cells.findIndex(v=>/^https?:\/\//i.test(v))
  if(link<0)continue
  const metric=(key:string)=>{const index=order.indexOf(key);return number(index<0?'':cells[index] || '')}
  pages.push({url:cells[link]!,impressions:metric('impressions'),clicks:metric('clicks')})
 }
 if(!pages.length)throw new Error('未识别到 URL，请每行填写 URL、展示、点击，可粘贴表格')
 return pages
}
export const validateTopPageSnapshot = (raw:unknown):string|null => {
 if(!raw || typeof raw!=='object')return '记录无效'
 const data=raw as TopPageSnapshot
 if(data.gsc!=null){const error=validateGsc(data.gsc);if(error)return error}
 if(!isValidDate(data.recorded_date))return '请选择有效日期'
 if(!Array.isArray(data.pages) || (!data.pages.length && !(data.gsc && data.gsc.summary.impressions===0)) || data.pages.length>10)return '每次请提供完整的 Top 10（1–10 条）'
 const seen=new Set<string>()
 for(const page of data.pages){
  if(!page || typeof page.url!=='string' || page.url.length>4096)return 'URL 无效'
  try{const url=new URL(page.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password) return '只支持 HTTP(S) URL';if(seen.has(url.href))return '存在重复 URL';seen.add(url.href)}catch{return 'URL 无效'}
  for(const key of ['impressions','clicks'] as const)if(page[key]!==null && (!Number.isSafeInteger(page[key]) || Number(page[key])<0))return '展示和点击须为非负整数，未知可留空'
 }
 return null
}
export const topPageTimeline = (snapshots:TopPageSnapshot[]):TopPageRow[] => {
 const rows=new Map<string,TopPageRow>();let previous=new Set<string>();let previousScope:string|undefined
 for(const snapshot of [...snapshots].sort((a,b)=>a.recorded_date.localeCompare(b.recorded_date))){
  const scope=snapshot.gsc ? `gsc:${snapshot.gsc.property}` : 'manual'
  const baseline=scope!==previousScope && Boolean(snapshot.gsc)
  if(previousScope!==undefined && scope!==previousScope){for(const [url,row] of rows)rows.set(url,{...row,change:'历史'});previous=new Set()}
  const current=new Set(snapshot.pages.map(page=>page.url))
  for(const [url,row] of rows)if(previous.has(url)&&!current.has(url))rows.set(url,{...row,change:'下降',changed_date:snapshot.recorded_date})
  for(const page of snapshot.pages)rows.set(page.url,{...page,change:baseline||previous.has(page.url)?'在榜':'新增',changed_date:snapshot.recorded_date})
  previous=current;previousScope=scope
 }
 return [...rows.values()].sort((a,b)=>(a.change==='历史'?2:a.change==='下降'?1:0)-(b.change==='历史'?2:b.change==='下降'?1:0) || (b.clicks??-1)-(a.clicks??-1) || a.url.localeCompare(b.url))
}

// Report summaries retain their original three-month scope. The chart has a separate rolling window.
export const rollingGscDays = (snapshots:TopPageSnapshot[], today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())):GscDay[] => {
 const ordered=[...snapshots].sort((a,b)=>(a.gsc_saved_at||a.recorded_date).localeCompare(b.gsc_saved_at||b.recorded_date))
 const property=[...ordered].reverse().find(row=>row.gsc)?.gsc?.property
 const cutoff=new Date(Date.parse(today+'T00:00:00Z')-179*86400000).toISOString().slice(0,10),days=new Map<string,GscDay>()
 for(const row of ordered)if(row.gsc?.property===property)for(const day of row.gsc?.daily||[])if(day.date>=cutoff&&day.date<=today)days.set(day.date,day)
 return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date))
}
