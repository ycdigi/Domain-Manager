// Serialized into the page's isolated world. Unknown filters fail closed.
export function readGscQueries(){
 try{
  const u=new URL(location.href),p=u.searchParams
  if(u.origin!=='https://search.google.com'||u.pathname!=='/search-console/performance/search-analytics'||p.get('breakdown')!=='query')throw Error('请打开 GSC 查询标签')
  const allowed=new Set(['resource_id','hl','authuser','breakdown','start_date','end_date','type','page','page_filter','country','device','metrics','time_granularity'])
  if([...p.keys()].some(key=>!allowed.has(key))||!p.get('start_date')||!p.get('end_date'))throw Error('请使用明确起止日期的自定义报告，关闭对比与额外筛选')
  if(p.has('type')&&p.get('type')!=='web')throw Error('仅支持 Web 搜索报告')
  const visible=(el:Element)=>el.getClientRects().length>0&&!el.closest('[aria-hidden="true"]')
  const text=(el:Element)=>((el as HTMLElement).innerText||el.textContent||'').trim()
  if([...document.querySelectorAll('[role="progressbar"],[aria-busy="true"]')].some(visible))throw Error('GSC 正在加载')
  const controls=[...document.querySelectorAll('button,[role="button"]')].filter(visible).map(text)
  if(!controls.some(value=>/^(搜索类型|Search type).*?(网页|Web)/i.test(value)))throw Error('无法确认 Web 搜索类型')
  if(![...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some(el=>visible(el)&&/^(查询|查询数|Queries)$/i.test(text(el))))throw Error('查询标签尚未就绪')
  if(controls.some(value=>/^(查询|Query|搜索结果呈现|Search appearance)\s*[:：]/i.test(value)))throw Error('请清除额外查询或搜索呈现筛选')
  const page=p.get('page')
  if(page&&p.get('page_filter')!=='exact')throw Error('网页筛选必须是精确网址；无法确认时请用网站端核对导入')
  const table=[...document.querySelectorAll('table')].find(el=>visible(el)&&el.querySelector('th[data-label="QUERIES"]'))
  if(!table)throw Error('未找到可见 Query 表格')
  const root=table.parentElement!
  if([...root.querySelectorAll('[data-filter-value],[data-filter-expression],[jsname="BbxQOb"]')].some(el=>visible(el)&&text(el)))throw Error('请清除表格行筛选')
  const numeric=(row:Element,key:string,optional=false)=>{const cell=row.querySelector(`[data-label="${key}"]`);if(!cell){if(optional)return null;throw Error('请显示点击、展示列')}const raw=(cell.getAttribute('data-numeric-value')||text(cell)).replace(/,/g,'');if(optional&&/^[—-]$/.test(raw))return null;if(!/^\d+(\.\d+)?$/.test(raw))throw Error('请显示精确数值');return Number(raw)}
  const rows=[...table.querySelectorAll('tbody tr')].filter(visible).map(row=>{const cell=row.querySelector('[data-label="QUERIES"]');if(!cell)throw Error('缺少 Query');return {query:cell.getAttribute('data-string-value')||text(cell),clicks:numeric(row,'CLICKS'),impressions:numeric(row,'IMPRESSIONS'),position:numeric(row,'POSITION',true)}})
  return {property:p.get('resource_id'),period_start:p.get('start_date'),period_end:p.get('end_date'),search_type:'web',country:p.get('country')||'',device:p.get('device')||'',page,page_filter:page?'exact':null,coverage:'partial',captured_at:new Date().toISOString(),rows}
 }catch(error){return {error:(error as Error).message}}
}
