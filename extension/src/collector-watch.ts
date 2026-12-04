import {readSiteSearch} from './site-search-reader'
import {siteSearchTarget} from '../../shared/site-search'
import { readGscPage } from './gsc-reader'
import { readAhrefsPage } from './ahrefs-reader'
import {readAhrefsKeywords} from './ahrefs-keywords-reader'
import { collectorRevision } from './collector-revision'
import {isPerplexityPage,perplexityPromptReady} from './tool-bindings'
declare const chrome:any
export type CollectorState={url:string;kind:'gsc'|'ahrefs'|'site-search'|'prompts';ready:boolean;report?:'keywords';mode?:'pages'|'daily';reason:string;revision?:string;preparable?:boolean;account?:string;pairReady?:boolean;resourcesReady?:boolean}
// Runs in Chrome's isolated world. Only availability metadata leaves the page.
const host=globalThis as typeof globalThis&{__dmCollector?:{stop:()=>void;keyword:{url:string;rows:string;blocked:string}}}
const keyword=host.__dmCollector?.keyword||{url:'',rows:'',blocked:''}
host.__dmCollector?.stop()
{
 let last='',timer:ReturnType<typeof setTimeout>|undefined
 const refresh=()=>{
  let state:CollectorState
  if(isPerplexityPage(location.href)){
   const content=document.querySelector<HTMLElement>('main,[role="main"]')||document.body
   state={url:location.href,kind:'prompts',ready:perplexityPromptReady(location.href,content?.getClientRects().length?content.innerText:''),reason:'匹配提示词收集场景'}
  }else if(location.origin==='https://search.google.com'){
   const daily=['date','day'].includes(new URL(location.href).searchParams.get('breakdown')||'')
   const result=readGscPage(daily?'daily':'pages')
   const ready='pages' in result&&Boolean(daily?result.daily?.length:result.pages?.length)
   const dailyPreparable=daily&&result.error==='每日数据未完整显示，请回到第一页并将每页行数设为 100'&&Boolean(document.querySelector('select[aria-label="每页行数"],select[aria-label="Rows per page"],[role="listbox"][aria-label="每页行数"],[role="listbox"][aria-label="Rows per page"]'))
   const pagesPreparable=result.error==='请切换到「网页 / Pages」标签'&&Boolean(document.querySelector('[role="tab"]'))
   const preparable=dailyPreparable||pagesPreparable
   const account=[...document.querySelectorAll('[aria-label]')].find(el=>/^(Google 账号|Google Account):?[：\s]/i.test(el.getAttribute('aria-label')||''))?.getAttribute('aria-label')||''
   const labels=[...document.querySelectorAll<HTMLElement>('[role="tab"]')].filter(el=>el.getClientRects().length>0).map(el=>(el.innerText||el.textContent||'').trim())
   const pairReady=labels.some(label=>/^(网页|Pages)$/i.test(label))&&labels.some(label=>/^(天|日期|Dates?)$/i.test(label))
   const resourcesReady=[...document.querySelectorAll('[role="combobox"][aria-controls]')].some(el=>el.getClientRects().length>0&&el.getAttribute('aria-label')===new URL(location.href).searchParams.get('resource_id'))
   state={pairReady,resourcesReady,...(account?{account}:{}),url:location.href,kind:'gsc',mode:daily?'daily':'pages',ready,preparable,revision:ready?collectorRevision('gsc',result):preparable?(daily?'prepare-daily':'prepare-pages'):'',reason:result.error||(ready?(daily?'读取整站每日数据':'读取网页 Top 10'):'未找到已加载数据')}
  }else if(siteSearchTarget(location.href)){
   const result=readSiteSearch(),ready='estimated_count' in result
   state={url:location.href,kind:'site-search',ready,revision:ready?String(result.domain)+':'+result.estimated_count:'',reason:result.error||'读取 Site 数量'}
  }else if(location.pathname==='/site-explorer/organic-keywords'){
   const result=readAhrefsKeywords(),rows=result.rows?JSON.stringify(result.rows):''
   if(keyword.url&&keyword.url!==location.href)keyword.blocked=keyword.rows
   keyword.url=location.href
   if(rows&&rows!==keyword.blocked)keyword.blocked=''
   const ready=Boolean(rows&&!keyword.blocked)
   if(ready)keyword.rows=rows
   state={url:location.href,kind:'ahrefs',report:'keywords',ready,revision:ready?collectorRevision('keywords',result):'',reason:result.error||'读取当前页关键词表格'}
  }else{
   const result=readAhrefsPage(),ready=Boolean(result.items?.length)
   state={url:location.href,kind:'ahrefs',ready,revision:ready?collectorRevision('ahrefs',result):'',reason:result.error||(ready?'读取已加载的 Ahrefs 项目':'等待核心指标加载')}
  }
  const value=JSON.stringify(state)
  if(value!==last){last=value;try{void chrome.runtime.sendMessage({type:'COLLECTOR_STATE',state}).catch(()=>{})}catch{stop()}}
 }
 // Coalesce DOM updates; no polling, API calls or background site navigation.
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(refresh,200)}
 const observer=new MutationObserver(schedule)
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','aria-selected','aria-checked','aria-busy','aria-hidden','aria-sort','disabled','data-numeric-value','data-string-value','style','class','hidden']})
 const stop=()=>{observer.disconnect();clearTimeout(timer);window.removeEventListener('pageshow',schedule);window.removeEventListener('popstate',schedule);document.removeEventListener('visibilitychange',schedule)}
 host.__dmCollector={stop,keyword}
 window.addEventListener('pageshow',schedule)
 window.addEventListener('popstate',schedule)
 document.addEventListener('visibilitychange',schedule)
 refresh()
}
