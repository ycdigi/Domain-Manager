import {readSiteSearch} from './site-search-reader'
import {siteSearchTarget} from '../../shared/site-search'
import { readGscPage } from './gsc-reader'
import { readAhrefsPage } from './ahrefs-reader'
import { collectorRevision } from './collector-revision'
declare const chrome:any
export type CollectorState={url:string;kind:'gsc'|'ahrefs'|'site-search';ready:boolean;mode?:'pages'|'daily';reason:string;revision?:string;preparable?:boolean}
// Runs in Chrome's isolated world. Only availability metadata leaves the page.
const host=globalThis as typeof globalThis&{__dmCollector?:{stop:()=>void}}
host.__dmCollector?.stop()
{
 let last='',timer:ReturnType<typeof setTimeout>|undefined
 const refresh=()=>{
  let state:CollectorState
  if(location.origin==='https://search.google.com'){
   const daily=['date','day'].includes(new URL(location.href).searchParams.get('breakdown')||'')
   const result=readGscPage(daily?'daily':'pages')
   const ready='pages' in result&&Boolean(daily?result.daily?.length:result.pages?.length)
   const preparable=daily&&result.error==='每日数据未完整显示，请回到第一页并将每页行数设为 100'&&Boolean(document.querySelector('select[aria-label="每页行数"],select[aria-label="Rows per page"],[role="listbox"][aria-label="每页行数"],[role="listbox"][aria-label="Rows per page"]'))
   state={url:location.href,kind:'gsc',mode:daily?'daily':'pages',ready,preparable,revision:ready?collectorRevision('gsc',result):preparable?'prepare-daily':'',reason:result.error||(ready?(daily?'读取整站每日数据':'读取网页 Top 10'):'未找到已加载数据')}
  }else if(siteSearchTarget(location.href)){
   const result=readSiteSearch(),ready='estimated_count' in result
   state={url:location.href,kind:'site-search',ready,revision:ready?String(result.domain)+':'+result.estimated_count:'',reason:result.error||'读取 Site 数量'}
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
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-selected','aria-checked','aria-busy','aria-hidden','aria-sort','disabled','data-numeric-value','data-string-value','style','class']})
 const stop=()=>{observer.disconnect();clearTimeout(timer);window.removeEventListener('pageshow',schedule);document.removeEventListener('visibilitychange',schedule)}
 host.__dmCollector={stop}
 window.addEventListener('pageshow',schedule)
 document.addEventListener('visibilitychange',schedule)
 refresh()
}
