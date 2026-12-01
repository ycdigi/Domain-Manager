// Self-contained: Chrome serializes this function into an isolated page context.
// Read only visible DOM; never consume hidden RPC responses, cookies or page scripts.
export function readGscPage(mode:'pages'|'daily'='pages') {
 try{
 const url=new URL(location.href)
 if(url.origin!=='https://search.google.com'||url.pathname!=='/search-console/performance/search-analytics')throw new Error('请打开 GSC 搜索结果表现报告')
 const visible=(el:Element)=>el.getClientRects().length>0&&!el.closest('[aria-hidden="true"]')
 const all=(selector:string,root:ParentNode=document)=>Array.from(root.querySelectorAll(selector)).filter(visible)
 const text=(el:Element)=>((el as HTMLElement).innerText||el.textContent||'').trim()
 if(url.searchParams.has('page')||all('button,[role="button"]').some(el=>/^(网页|Page)\s*[:：]/i.test(text(el))))throw new Error('当前仍有网页筛选，请点击 GSC 顶部「网页」筛选右侧 × 移除，再读取整站数据')
 const allowed=new Set(['resource_id','hl','breakdown','time_granularity','num_of_months','type','metrics','authuser'])
 if(Array.from(url.searchParams.keys()).some(key=>!allowed.has(key))||url.searchParams.get('num_of_months')!=='3'||url.searchParams.has('type')&&!/^(web)$/i.test(url.searchParams.get('type')||''))throw new Error('请设置近 3 个月、Web、无过滤条件且关闭日期对比')
 const resource=url.searchParams.get('resource_id');if(!resource)throw new Error('未识别到 GSC 资源')
 if(!all('[role="radio"][aria-checked="true"]').some(el=>/3\s*(个月|months)/i.test(text(el))))throw new Error('请等待近 3 个月报告加载完成')
 const dailyMode=mode==='daily'
 if(!all('[role="tab"][aria-selected="true"]').some(el=>(dailyMode?/^(天|日期|Date|Dates)$/:/^(网页|Pages)$/i).test(text(el)))||!(dailyMode?['date','day']:['page']).includes(url.searchParams.get('breakdown')||''))throw new Error(dailyMode?'请切换到「日期 / Dates」标签，并将每页行数设为 100':'请切换到「网页 / Pages」标签')
 if(dailyMode&&url.searchParams.has('time_granularity')&&url.searchParams.get('time_granularity')!=='DAY')throw new Error('请切换到按天显示')
 if(all('[role="progressbar"],[aria-busy="true"]').length)throw new Error('GSC 正在加载，请完成后重试')
 const searchType=all('button,[role="button"]').find(el=>/^(搜索类型|Search type)/i.test(text(el)))
 if(!searchType||!/(网页|Web)/i.test(text(searchType)))throw new Error('请切换至 Web 搜索类型')
 const table=all('table').find(el=>dailyMode?el.querySelector('th[data-label="DATE"],th[data-label="DATES"]')||/^(日期|天|Dates?)$/im.test(text(el.querySelector('thead th')||el)):el.querySelector('th[data-label="PAGES"]')||/排名靠前的网页|Top pages/.test(text(el.querySelector('thead')||el)))
 if(!table)throw new Error(dailyMode?'未找到日期表格，可改用粘贴识别':'未找到网页榜单，可改用粘贴识别')
 const headers=Array.from(table.querySelectorAll('thead th'))
 const clicks=headers.find(el=>el.getAttribute('data-label')==='CLICKS'||/^(点击次数|Clicks)$/i.test(el.getAttribute('data-name')||text(el)))
 if(!dailyMode&&clicks?.getAttribute('aria-sort')!=='descending')throw new Error('请将网页表按点击次数降序排列')
 const root=table.closest('[data-initial-page-size]')||table.parentElement!.parentElement!.parentElement!
 const previous=all('button,[role="button"]',root).find(el=>/^(上一页|Previous page)$/i.test(el.getAttribute('aria-label')||text(el)))
 if(!previous||!(previous.hasAttribute('disabled')||previous.getAttribute('aria-disabled')==='true'))throw new Error('请回到网页表第一页，确认未启用表格行过滤')
 // GSC renders active table filters as removable chips inside the table control area.
 if(all('[jsname="BbxQOb"]',root).some(el=>text(el)!=='')||all('[data-filter-value],[data-filter-expression],[aria-label]',root).some(el=>/移除.*过滤|Remove.*filter|清除.*过滤|Clear.*filter/i.test(el.getAttribute('aria-label')||'')||el.hasAttribute('data-filter-expression')||el.hasAttribute('data-filter-value')))throw new Error('请清除表格行过滤条件')
 const numeric=(value:string,integer=false)=>{
  const clean=value.replace(/[,\s\u00a0]/g,'').replace(/%$/,'')
  if(!/^\d+(\.\d+)?$/.test(clean))throw new Error('数值不完整或为缩写，请显示精确数值后重试')
  const n=Number(clean);if(!Number.isFinite(n)||integer&&!Number.isSafeInteger(n))throw new Error('指标数值无效');return n
 }
 const tableRows=Array.from(table.querySelectorAll('tbody tr')).filter(visible)
 const pagination=text(root).match(/(?:第\s*)?(\d+)\s*[-–]\s*(\d+)\s*(?:行，?\s*共|of)\s*([\d,]+)/i)
 const total=pagination?Number(pagination[3]!.replace(/,/g,'')):-1
 if(!pagination||Number(pagination[1])>1||tableRows.length<(dailyMode?total:Math.min(10,total))||dailyMode&&total>100)throw new Error(dailyMode?'每日数据未完整显示，请回到第一页并将每页行数设为 100':'榜单未完整加载，或每页不足 10 行，请检查分页')
 const cell=(row:Element,key:string)=>row.querySelector(`[data-label="${key}"]`)
 const metric=(row:Element,key:string,optional=false)=>{
  const el=cell(row,key)
  if(!el){if(optional)return null;throw new Error('请显示点击和展示列')}
  // CTR's sortable raw value can be a fraction; the visible percent is already in percentage points.
  const value=key==='CTR'&&text(el).includes('%')?text(el):el.getAttribute('data-numeric-value')||text(el)
  return optional&&/^[—-]$/.test(value)?null:numeric(value,!optional)
 }
 const pages=dailyMode?[]:tableRows.slice(0,10).map(row=>{
  const page=cell(row,'PAGES');if(!page)throw new Error('请显示网页列')
  return {url:page.getAttribute('data-string-value')||text(page),clicks:metric(row,'CLICKS'),impressions:metric(row,'IMPRESSIONS')}
 })
 const daily=dailyMode?tableRows.map(row=>{
  const el=cell(row,'DATE')||cell(row,'DATES')||row.querySelector('td')
  const value=el?.getAttribute('data-string-value')||text(el!)
  const match=value.match(/^(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})日?$/)
  let date:string
  if(match)date=`${match[1]}-${match[2]!.padStart(2,'0')}-${match[3]!.padStart(2,'0')}`
  else{const months=['january','february','march','april','may','june','july','august','september','october','november','december'];const english=value.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);const month=english?months.findIndex(v=>v.startsWith(english[1]!.toLowerCase())):-1;if(!english||month<0)throw new Error('无法识别每日日期，可粘贴补齐');date=`${english[3]}-${String(month+1).padStart(2,'0')}-${english[2]!.padStart(2,'0')}`}
  return {date,clicks:metric(row,'CLICKS'),impressions:metric(row,'IMPRESSIONS'),ctr:metric(row,'CTR',true),position:metric(row,'POSITION',true)}
 }).sort((a,b)=>a.date.localeCompare(b.date)):undefined
 const cards=all('button,[role="button"]')
 const readCard=(label:RegExp,integer=false)=>{
  const card=cards.find(el=>label.test(text(el)));if(!card)throw new Error('未找到整站汇总卡片，请显示全部四项指标')
  const precise=Array.from(card.querySelectorAll('[title]')).map(el=>el.getAttribute('title')||'').find(value=>/^\d[\d,.\s]*%?$/.test(value))
  const value=precise||text(card).replace(label,'').replace(/^[^\d—-]+/,'')
  if(/^[—-]$/.test(value))return null
  return numeric(value,integer)
 }
 const summary={clicks:readCard(/总点击次数|Total clicks/i,true),impressions:readCard(/总曝光次数|总展示次数|Total impressions/i,true),ctr:readCard(/平均点击率|Average CTR/i),position:readCard(/平均排名|Average position/i)}
 const chart=all('[aria-label="chart"],[role="img"],[role="application"]').find(el=>/\d{4}年|\b\d{4}\b/.test(text(el.querySelector('[aria-live]')||el)))
 const description=chart?text(chart.querySelector('[aria-live]')||chart):''
 const dates:string[]=[]
 for(const match of description.matchAll(/(\d{4})[年/\-](\d{1,2})[月/\-](\d{1,2})日?/g))dates.push(`${match[1]}-${match[2]!.padStart(2,'0')}-${match[3]!.padStart(2,'0')}`)
 if(dates.length<2){const months=['january','february','march','april','may','june','july','august','september','october','november','december'];for(const m of description.matchAll(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/g)){const month=months.findIndex(v=>v.startsWith(m[1]!.toLowerCase()));if(month>=0)dates.push(`${m[3]}-${String(month+1).padStart(2,'0')}-${m[2]!.padStart(2,'0')}`)}}
 if(dates.length<2)throw new Error('未识别实际统计起止日期，可使用侧栏粘贴补齐')
 return {pages,...(dailyMode?{daily}:{}),gsc:{property:resource,period_start:dates[0],period_end:dates[dates.length-1],preset:'3_months',search_type:'web',filters:[],sort:'clicks_desc',summary}}
 }catch(error){return {error:error instanceof Error?error.message:'读取 GSC 失败，请在报告加载完成后重试'}}
}
