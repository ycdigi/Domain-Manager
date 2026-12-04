import { isValidDate } from '../functions/utils/domain-validation'
export interface GscDay { date:string; clicks:number; impressions:number; ctr:number|null; position:number|null }
export interface GscContext {
 property:string; period_start:string; period_end:string; preset:'3_months'; search_type:'web'; filters:never[]; sort:'clicks_desc'
 summary:{clicks:number;impressions:number;ctr:number|null;position:number|null}
 daily?:GscDay[]
}
export const gscIntervalMs=20*86400000
export const gscNextUpdate=(saved:string|null|undefined)=>saved?new Date(Date.parse(saved)+gscIntervalMs+1).toISOString():null
export const gscCanUpdate=(saved:string|null|undefined,now=Date.now())=>!saved||now>Date.parse(saved)+gscIntervalMs
export const gscCompactCount=(value:number)=>value<10_000?String(value):value>=999_950?Number((value/1_000_000).toFixed(1))+'M':Number((value/1_000).toFixed(1))+'K'
export const gscPropertyContains=(property:string,url:string)=>{
 try { const page=new URL(url);if(property.startsWith('sc-domain:')){const host=property.slice(10).toLowerCase();return page.hostname===host||page.hostname.endsWith('.'+host)}const resource=new URL(property);return page.origin===resource.origin&&page.pathname.startsWith(resource.pathname) }catch{return false}
}
export const validateGsc=(raw:unknown,requireDaily=false):string|null=>{
 if(!raw||typeof raw!=='object')return 'GSC 统计口径无效'
 const g=raw as GscContext
 if(g.preset!=='3_months'||g.search_type!=='web'||g.sort!=='clicks_desc'||!Array.isArray(g.filters)||g.filters.length)return 'GSC 请使用近 3 个月、Web、无筛选、按点击降序'
 if(typeof g.property!=='string'||g.property.length>4096||!(g.property.startsWith('sc-domain:')?/^[a-z0-9.-]+$/i.test(g.property.slice(10)):/^https?:\/\//i.test(g.property)))return 'GSC 资源无效'
 if(!g.property.startsWith('sc-domain:')){try{const url=new URL(g.property);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return 'GSC 资源无效'}catch{return 'GSC 资源无效'}}
 if(!isValidDate(g.period_start)||!isValidDate(g.period_end)||g.period_start>g.period_end)return 'GSC 统计起止日期无效'
 const s=g.summary
 if(!s||!Number.isSafeInteger(s.clicks)||s.clicks<0||!Number.isSafeInteger(s.impressions)||s.impressions<0)return 'GSC 整站点击和展示需要精确整数'
 if(s.ctr!==null&&(!Number.isFinite(s.ctr)||s.ctr<0||s.ctr>100)||s.position!==null&&(!Number.isFinite(s.position)||s.position<0)||s.impressions>0&&(s.ctr===null||s.position===null))return 'GSC 点击率或平均排名无效'
 if(requireDaily&&(!Array.isArray(g.daily)||!g.daily.length))return '请补齐整站每日数据，用于绘制曲线'
 if(g.daily!==undefined){
  if(!Array.isArray(g.daily)||g.daily.length>100)return '每日数据最多 100 条'
  const dates=new Set<string>()
  for(const day of g.daily){
   if(!day||!isValidDate(day.date)||day.date<g.period_start||day.date>g.period_end||dates.has(day.date))return '每日日期须在统计范围内且不能重复'
   dates.add(day.date)
   if(!Number.isSafeInteger(day.clicks)||day.clicks<0||!Number.isSafeInteger(day.impressions)||day.impressions<0)return '每日点击与展示须为精确非负整数'
   if(day.ctr!==null&&(!Number.isFinite(day.ctr)||day.ctr<0||day.ctr>100)||day.position!==null&&(!Number.isFinite(day.position)||day.position<0))return '每日点击率或排名无效'
  }
 }
 return null
}

// Paste the date table directly; unreported optional metrics remain unknown, never zero.
export const recognizeGscDays=(raw:string):GscDay[]=>{
 let order=['date','clicks','impressions','ctr','position']
 const result:GscDay[]=[]
 for(const line of raw.split(/\r?\n/).filter(line=>line.trim())){
  const cells=(line.includes('\t')?line.split('\t'):line.includes('|')?line.trim().replace(/^\||\|$/g,'').split('|'):line.trim().split(/\s+/)).map(value=>value.trim())
  if(cells.some(value=>/^(日期|天|Date|Dates)$/i.test(value))){order=cells.map(value=>/^(日期|天|Date|Dates)$/i.test(value)?'date':/^(点击|点击次数|Clicks)$/i.test(value)?'clicks':/^(展示|展示次数|曝光次数|Impressions)$/i.test(value)?'impressions':/^(CTR|点击率)$/i.test(value)?'ctr':/^(平均排名|排名|Position|Average position)$/i.test(value)?'position':'');continue}
  if(cells.every(value=>/^[-:]*$/.test(value)))continue
  const value=(key:string)=>cells[order.indexOf(key)]||''
  const match=value('date').match(/^(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})日?$/)
  if(!match)throw new Error('每日表格须包含日期、点击、展示列')
  const number=(key:string,optional=false)=>{
   const v=value(key).replace(/,/g,'').replace(/%$/,'')
   if(optional&&(!v||/^[—-]$/.test(v)))return null
   if(!/^\d+(\.\d+)?$/.test(v))throw new Error('每日指标须为精确数值，不能使用 K 等缩写')
   return Number(v)
  }
  result.push({date:`${match[1]}-${match[2]!.padStart(2,'0')}-${match[3]!.padStart(2,'0')}`,clicks:number('clicks')!,impressions:number('impressions')!,ctr:number('ctr',true),position:number('position',true)})
 }
 if(!result.length)throw new Error('未识别到整站每日数据')
 return result.sort((a,b)=>a.date.localeCompare(b.date))
}

export type GscMetric='clicks'|'impressions'|'ctr'|'position'
export const gscDailyPlot=(days:GscDay[],metric:GscMetric)=>{
 const sorted=[...days].sort((a,b)=>a.date.localeCompare(b.date))
 const peak=Math.max(0,...sorted.map(day=>day[metric]??0)),step=Math.max(metric==='clicks'||metric==='impressions'?1:0,10**(Math.floor(Math.log10(peak||1))-1))
 const max=peak?Number((Math.ceil(peak/step*11/10)*step).toPrecision(12)):1,start=Date.parse(sorted[0]?.date||''),end=Date.parse(sorted[sorted.length-1]?.date||'')
 const points=sorted.map(day=>({...day,x:end===start?332:38+(Date.parse(day.date)-start)/(end-start)*588,y:day[metric]===null?null:150-day[metric]/max*130}))
 const path=points.map((point,index)=>point.y===null?'':`${!index||points[index-1]!.y===null||Date.parse(point.date)-Date.parse(points[index-1]!.date)>86400000?'M':'L'}${point.x},${point.y}`).filter(Boolean).join(' ')
 return {max,points,path}
}
