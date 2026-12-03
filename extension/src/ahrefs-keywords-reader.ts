export function readAhrefsKeywords(){
 try{
  const source_url=location.href,url=new URL(source_url),query=url.searchParams
  if(url.origin!=='https://app.ahrefs.com'||url.pathname!=='/site-explorer/organic-keywords')throw new Error('请打开 Ahrefs Organic keywords 关键词报告')
  if(!/^(?:allByLocation|[a-z]{2})$/.test(query.get('country')||'')||query.get('compareDate')!=='dontCompare'||query.get('volume_type')!=='monthly')throw new Error('请选择按国家／地区、月搜索量并关闭日期对比；暂不读取 Global 汇总')
  const target=new URL((query.get('target')||'').includes('://')?query.get('target')!:'https://'+query.get('target'))
  if(target.pathname!=='/'||!['subdomains','exact'].includes(query.get('mode')||''))throw new Error('请选择整域名报告，不读取目录或单页报告')
  const text=(element:Element|undefined|null)=>(element?.textContent||'').replace(/\s+/g,' ').trim()
  const tables=[...document.querySelectorAll('table')].filter(table=>table.getClientRects().length&&table.querySelector('a[href*="/keywords-explorer/google/"]'))
  if(tables.length!==1)throw new Error('未找到唯一的已加载关键词表格')
  const table=tables[0]!,header=[...table.querySelectorAll('tr')].find(row=>[...row.cells].some(cell=>text(cell)==='Keyword'))
  if(!header||table.closest('[aria-busy="true"]'))throw new Error('关键词表格尚未加载完成')
  const columns:string[]=[]
  for(const cell of header.cells)for(let span=0;span<cell.colSpan;span++)columns.push(text(cell))
  for(const required of ['Keyword','Position','URL'])if(!columns.includes(required))throw new Error('请显示 Keyword、Position 和 URL 列')
  const numeric=(element:Element|undefined,integer=false)=>{
   const raw=text(element).replace(/,/g,'')
   if(!raw||/^(?:N\/A|—|–|-)$/i.test(raw))return null
   const match=raw.match(/^(\d+(?:\.\d+)?)([KMB])?$/i)
   if(!match)throw new Error('关键词数值或排名未加载完整，请关闭日期对比后重读')
   const value=Number(match[1])*({K:1000,M:1000000,B:1000000000}[match[2]?.toUpperCase() as 'K']||1)
   if(!Number.isFinite(value)||integer&&!Number.isSafeInteger(value))throw new Error('关键词数值无效')
   return value
  }
  const rows:any[]=[],seen=new Set<string>()
  for(const element of table.querySelectorAll('tr')){
   if(!element.getClientRects().length)continue
   const links=[...element.querySelectorAll<HTMLAnchorElement>('a[href*="/keywords-explorer/google/"]')]
   if(!links.length)continue
   if(links.length!==1)throw new Error('关键词行结构不明确，请关闭展开行后重读')
   const link=links[0]!,country=new URL(link.href).pathname.match(/^\/keywords-explorer\/google\/([a-z]{2})\//)?.[1]
   if(!country)throw new Error('未识别关键词国家，暂不读取 Global 汇总')
   const cells:HTMLTableCellElement[]=[];for(const cell of element.cells)for(let span=0;span<cell.colSpan;span++)cells.push(cell)
   const cell=(name:string)=>cells[columns.indexOf(name)]
   const position=numeric(cell('Position'),true)
   if(position===null||position<1||position>100)throw new Error('排名缺失或不在 1–100 范围，请等待表格加载')
   const landing=[...(cell('URL')?.querySelectorAll<HTMLAnchorElement>('a[href]')||[])].find(anchor=>/^https?:/.test(anchor.href)&&!new URL(anchor.href).hostname.endsWith('ahrefs.com'))
   if(!landing)throw new Error('落地页未加载，请显示 URL 列后重读')
   const keyword=text(link),identity=JSON.stringify([country,keyword])
   if(seen.has(identity))throw new Error('同国家关键词重复，请关闭多 URL 展开后重读')
   seen.add(identity);rows.push({keyword,country,position,volume:numeric(cell('Volume'),true),kd:numeric(cell('KD')),cpc:numeric(cell('CPC')),traffic:numeric(cell('Est. organic traffic')),url:landing.href,intents:text(cell('Intents'))})
  }
  if(!rows.length||rows.length>1000)throw new Error('仅支持当前页的 1–1000 行关键词')
  const totalLabels=[...document.querySelectorAll('h4')].filter(element=>element.getClientRects().length).map(text).map(label=>label.match(/^([\d,]+) keywords$/i)).filter(Boolean)
  const limit=Number(query.get('limit')||50),offset=Number(query.get('offset')||0)
  if(totalLabels.length===1){const total=Number(totalLabels[0]![1]!.replace(/,/g,''));if(rows.length!==Math.min(limit,Math.max(0,total-offset)))throw new Error('关键词表格行数尚未加载完整')}
  const pageNumbers=[...document.querySelectorAll('[role="radio"]')].filter(element=>element.getClientRects().length&&/^\d+$/.test(text(element))&&(/(?:^|\s)[^\s]*buttonSelected(?:\s|$)/.test(element.className)||element.getAttribute('aria-checked')==='true')).map(text)
  if(pageNumbers.length&&pageNumbers.some(number=>Number(number)!==Math.floor(offset/limit)+1))throw new Error('页码与关键词表格尚未同步')
  const dateLabels=[...document.querySelectorAll('[role="radio"]')].filter(element=>element.getClientRects().length).map(text)
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const dates=dateLabels.flatMap(label=>{const english=label.match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/),chinese=label.match(/^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日$/);if(english&&months.includes(english[2]!))return [`${english[3]}-${String(months.indexOf(english[2]!)+1).padStart(2,'0')}-${english[1]!.padStart(2,'0')}`];if(chinese)return [`${chinese[1]}-${chinese[2]!.padStart(2,'0')}-${chinese[3]!.padStart(2,'0')}`];return []})
  if(dates.length!==1)throw new Error('未识别唯一报告日期，请关闭日期对比后重读')
  if(location.href!==source_url)throw new Error('报告已变化，请重新读取')
  return {source_url,report_date:dates[0]!,captured_at:new Date().toISOString(),rows}
 }catch(error){return {error:error instanceof Error?error.message:'关键词表格读取失败'}}
}
