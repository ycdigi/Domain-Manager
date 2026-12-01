// Self-contained: Chrome serializes this function into the existing report's isolated world.
export async function prepareGscPage(mode:'pages'|'daily',timeoutMs=20000){
 const host=globalThis as typeof globalThis&{__dmGscPreparation?:AbortController},controller=new AbortController()
 host.__dmGscPreparation?.abort();host.__dmGscPreparation=controller
 try{
 const start=Date.now(),initial=new URL(location.href)
 const report=(url:URL)=>{const next=new URL(url);next.searchParams.delete('breakdown');next.searchParams.delete('time_granularity');next.searchParams.sort();return next.href}
 const expected=report(initial)
 const visible=(el:Element)=>el.getClientRects().length>0&&!el.closest('[aria-hidden="true"]')
 const all=(selector:string,root:ParentNode=document)=>Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(visible)
 const text=(el:Element)=>((el as HTMLElement).innerText||el.textContent||'').trim()
 const disabled=(el:Element)=>el.hasAttribute('disabled')||el.getAttribute('aria-disabled')==='true'
 const guard=()=>{
  const url=new URL(location.href)
  if(controller.signal.aborted||document.hidden)throw new Error('当前标签已切换，请重新读取')
  if(url.origin!=='https://search.google.com'||url.pathname!=='/search-console/performance/search-analytics'||report(url)!==expected)throw new Error('当前报告已变化，请重新读取')
  if(url.searchParams.has('page')||all('button,[role="button"]').some(el=>/^(网页|Page)\s*[:：]/i.test(text(el))))throw new Error('当前仍有网页筛选，请点击 GSC 顶部「网页」筛选右侧 × 移除，再读取整站数据')
  const allowed=new Set(['resource_id','hl','breakdown','time_granularity','num_of_months','type','metrics','authuser'])
  if(!url.searchParams.get('resource_id')||url.searchParams.get('num_of_months')!=='3'||Array.from(url.searchParams.keys()).some(key=>!allowed.has(key))||url.searchParams.has('type')&&!/^web$/i.test(url.searchParams.get('type')||''))throw new Error('请设置近 3 个月、Web、无筛选且关闭日期对比')
 }
 const wait=<T,>(check:()=>T,action?:()=>void):Promise<NonNullable<T>>=>new Promise((resolve,reject)=>{
  let timer:ReturnType<typeof setTimeout>|undefined,observer:MutationObserver|undefined
  const end=(error?:unknown,value?:T)=>{clearTimeout(timer);observer?.disconnect();window.removeEventListener('popstate',scan);document.removeEventListener('visibilitychange',scan);controller.signal.removeEventListener('abort',scan);error?reject(error):resolve(value as NonNullable<T>)}
  const scan=()=>{try{guard();const value=check();if(value)end(undefined,value)}catch(error){end(error)}}
  observer=new MutationObserver(scan);observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true})
  window.addEventListener('popstate',scan);document.addEventListener('visibilitychange',scan);controller.signal.addEventListener('abort',scan)
  timer=setTimeout(()=>end(new Error('GSC 页面准备超时，请检查报告加载及每页行数设为 100 后重试')),Math.max(0,timeoutMs-(Date.now()-start)))
  try{if(action)action();scan()}catch(error){end(error)}
 })
 guard()
 const label=mode==='daily'?/^(天|日期|Dates?)$/i:/^(网页|Pages)$/i
 const tab=all('[role="tab"]').find(el=>label.test(text(el)))
 if(!tab)throw new Error('未找到 GSC '+(mode==='daily'?'天':'网页')+'标签')
 await wait(()=>all('[role="tab"][aria-selected="true"]').some(el=>label.test(text(el)))&&['date','day','page'].includes(new URL(location.href).searchParams.get('breakdown')||'')&&(mode==='daily'?['date','day']:['page']).includes(new URL(location.href).searchParams.get('breakdown')||''),()=>{if(tab.getAttribute('aria-selected')!=='true')tab.click()})
 if(mode==='daily'&&initial.searchParams.has('time_granularity')&&new URL(location.href).searchParams.get('time_granularity')!=='DAY'){
  const granularity=all('button,[role="button"]').find(el=>/时间粒度|time granularity/i.test(el.getAttribute('aria-label')||''))
  if(!granularity)throw new Error('未找到时间粒度，请手动选择每日')
  const option=await wait(()=>all('[role="option"],[role="menuitem"],[role="menuitemradio"]').find(el=>/^(每日|天|Daily|Day)$/i.test(text(el))),()=>granularity.click())
  await wait(()=>new URL(location.href).searchParams.get('time_granularity')==='DAY',()=>option.click())
 }
 const table=await wait(()=>all('table').find(el=>el.querySelector(mode==='daily'?'th[data-label="DATE"],th[data-label="DATES"]':'th[data-label="PAGES"]')||(mode==='daily'?/^(天|日期|Dates?)$/im:/排名靠前的网页|Top pages/i).test(text(el.querySelector('thead')||el))))
 const root=table.closest('[data-initial-page-size]')||table.parentElement!.parentElement!.parentElement!
 if(all('[jsname="BbxQOb"]',root).some(el=>text(el)!=='')||all('[data-filter-value],[data-filter-expression],[aria-label]',root).some(el=>/移除.*过滤|Remove.*filter|清除.*过滤|Clear.*filter/i.test(el.getAttribute('aria-label')||'')||el.hasAttribute('data-filter-value')||el.hasAttribute('data-filter-expression')))throw new Error('请清除表格行过滤条件')
 const rowControl=all('select,[role="listbox"],[role="combobox"]').find(el=>/每页行数|Rows per page/i.test(el.getAttribute('aria-label')||''))
 if(rowControl instanceof HTMLSelectElement){
  if(rowControl.value!=='100'){
   if(!Array.from(rowControl.options).some(option=>option.value==='100'))throw new Error('未找到每页 100 行选项')
   rowControl.value='100';rowControl.dispatchEvent(new Event('input',{bubbles:true}));rowControl.dispatchEvent(new Event('change',{bubbles:true}))
  }
 }else if(rowControl){
  const selected=rowControl.querySelector('[role="option"][aria-selected="true"]')
  if(text(selected||rowControl)!=='100'){
   // Closed GSC options still have layout boxes inside a clipped trigger. Open
   // through its selected option, then choose from the separate expanded menu.
   const trigger=selected&&Array.from(rowControl.children).find(child=>child.contains(selected))
   await wait(()=>rowControl.getAttribute('aria-expanded')!=='false',()=>((selected||rowControl) as HTMLElement).click())
   const option=await wait(()=>all('[role="option"]').find(el=>text(el)==='100'&&(!trigger||!trigger.contains(el))))
   option.click()
  }
 }else if(mode==='daily'&&root.getAttribute('data-initial-page-size')!=='100')throw new Error('未找到每页行数控件，请手动设为 100')
 await wait(()=>!all('[role="progressbar"],[aria-busy="true"]').length)
 const currentTable=()=>all('table').find(el=>el.querySelector(mode==='daily'?'th[data-label="DATE"],th[data-label="DATES"]':'th[data-label="PAGES"]'))||table
 const currentRoot=()=>currentTable().closest('[data-initial-page-size]')||currentTable().parentElement!.parentElement!.parentElement!
 const previous=all('button,[role="button"]',currentRoot()).find(el=>/^(上一页|Previous page)$/i.test(el.getAttribute('aria-label')||text(el)))
 if(previous&&!disabled(previous))await wait(()=>all('button,[role="button"]',currentRoot()).some(el=>/^(上一页|Previous page)$/i.test(el.getAttribute('aria-label')||text(el))&&disabled(el)),()=>previous.click())
 if(mode==='pages'){
  const clicks=()=>Array.from(currentTable().querySelectorAll<HTMLElement>('thead th')).find(el=>el.getAttribute('data-label')==='CLICKS'||/^(点击次数|Clicks)$/i.test(el.getAttribute('data-name')||text(el)))
  for(let i=0;i<2&&clicks()?.getAttribute('aria-sort')!=='descending';i++){
   const header=clicks();if(!header)throw new Error('请显示点击次数列')
   const before=header.getAttribute('aria-sort')
   await wait(()=>clicks()?.getAttribute('aria-sort')!==before,()=>((header.querySelector('[role="button"],button')||header) as HTMLElement).click())
  }
 }
 // Require settled rows; the existing reader still validates completeness, scope and exact values.
 await wait(()=>{if(all('[role="progressbar"],[aria-busy="true"]').length)return false;const rows=all('tbody tr',currentTable()).length;if(mode==='pages')return rows;const pagination=text(currentRoot()).match(/(?:第\s*)?(\d+)\s*[-–]\s*(\d+)\s*(?:行，?\s*共|of)\s*([\d,]+)/i);return pagination&&Number(pagination[1])===1&&rows===Number(pagination[3]!.replace(/,/g,''))})
 guard();return {url:location.href}
 }catch(error){return {error:error instanceof Error?error.message:'GSC 页面准备失败，请重试'}}
 finally{if(host.__dmGscPreparation===controller)delete host.__dmGscPreparation}
}
