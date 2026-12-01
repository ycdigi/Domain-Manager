import { readGscPage } from './gsc-reader'
import { readAhrefsPage } from './ahrefs-reader'
declare const chrome:any
export type CollectorState={url:string;kind:'gsc'|'ahrefs';ready:boolean;mode?:'pages'|'daily';reason:string}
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
   state={url:location.href,kind:'gsc',mode:daily?'daily':'pages',ready,reason:result.error||(ready?(daily?'读取整站每日数据':'读取网页 Top 10'):'未找到已加载数据')}
  }else{
   const result=readAhrefsPage(),ready=Boolean(result.items?.length)
   state={url:location.href,kind:'ahrefs',ready,reason:result.error||(ready?'读取已加载的 Ahrefs 项目':'等待核心指标加载')}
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
