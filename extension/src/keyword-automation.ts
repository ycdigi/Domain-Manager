import {readAhrefsKeywords} from './ahrefs-keywords-reader'
import {keywordReportTarget} from '../../shared/keyword-reports'
import {keywordCaptureHash,validateKeywordCapture,type KeywordCapture} from '../../shared/ahrefs-keywords'
import {matchWebsite} from './model'
type Session={status:'running'|'paused'|'stopped';tabId:number;websiteId:number;owner:string;origin:string;domain:string;scope:string;date:string;fingerprints:string[];keyword_count:number;page_count:number;error:string}
type Pending={websiteId:number;body:KeywordCapture;hash:string}
export function createKeywordAutomation(browser:any,bridge:(request:any)=>Promise<any>){
 let queue=Promise.resolve()
 const serial=<Result>(action:()=>Promise<Result>)=>{const task=queue.then(action);queue=task.then(()=>{},()=>{});return task}
 const local=()=>browser.storage.local.get(['connection','draftOwner','keywordOutbox'])
 const read=async()=>((await browser.storage.session.get(['keywordSession'])).keywordSession||null) as Session|null
 const publish=async(session:Session)=>{await browser.storage.session.set({keywordSession:session});try{await browser.action?.setBadgeText({tabId:session.tabId,text:session.status==='paused'&&session.error?'!':''});await browser.action?.setTitle({tabId:session.tabId,title:session.status==='running'?'关键词自动采集中':session.error?'关键词采集已暂停：'+session.error:'打开网站管理助手'})}catch{}try{await browser.runtime.sendMessage({type:'KEYWORD_AUTOMATION_CHANGED'})}catch{}}
 const ownerKey=(owner:string)=>JSON.stringify(owner)
 const outbox=async(owner:string)=>{const data=await local();return (data.keywordOutbox?.[ownerKey(owner)]||[]) as Pending[]}
 const storeOutbox=async(owner:string,items:Pending[])=>{const data=await local();await browser.storage.local.set({keywordOutbox:{...data.keywordOutbox,[ownerKey(owner)]:items}})}
 const valid=async(session:Session)=>{const data=await local();return Boolean(data.connection?.token&&data.draftOwner===session.owner&&data.connection.origin===session.origin)}
 const fail=async(session:Session,cause:unknown)=>{session.status='paused';session.error=cause instanceof Error?cause.message:String(cause);await publish(session)}
 const flush=async(session:Session)=>{
  for(;;){
   const items=await outbox(session.owner),item=items[0];if(!item)return
   if(!await valid(session))throw new Error('登录会话已切换，请重新开始')
   const receipt=await bridge({type:'API',path:`/api/websites/${item.websiteId}/ahrefs-keywords`,method:'POST',body:item.body})
   if(!await valid(session))throw new Error('登录会话已切换，请核对原工作区结果')
   await storeOutbox(session.owner,items.slice(1));session.fingerprints=[...session.fingerprints.filter(value=>value!==item.hash),item.hash].slice(-1000)
   if(item.websiteId===session.websiteId){session.keyword_count=receipt.keyword_count??session.keyword_count;session.page_count=receipt.page_count??session.page_count}
   await publish(session)
  }
 }
 const save=async(session:Session,data:KeywordCapture)=>{
  const validation=validateKeywordCapture(data);if(validation)throw new Error(validation)
  const target=keywordReportTarget(data.source_url)!
  if(target.domain!==session.domain||target.scope!==session.scope||data.report_date!==session.date)throw new Error('域名、报告日期或筛选范围已变化，请重新确认开始')
  const body:KeywordCapture={source_url:data.source_url,report_date:data.report_date,captured_at:data.captured_at,rows:data.rows},hash=await keywordCaptureHash(body)
  if(session.fingerprints.includes(hash))return
  const items=await outbox(session.owner)
  if(!items.some(item=>item.hash===hash&&item.websiteId===session.websiteId)){
   const next=[...items,{websiteId:session.websiteId,body,hash}]
   if(next.length>20||new TextEncoder().encode(JSON.stringify(next)).length>2*1024*1024)throw new Error('待发送队列已满，请先补传已有页面')
   await storeOutbox(session.owner,next)
  }
  await flush(session)
 }
 const capture=async(session:Session,expectedUrl?:string)=>{
  if(!await valid(session))throw new Error('登录状态已失效，请重新开始')
  if(!await browser.permissions.contains({origins:['https://app.ahrefs.com/*']}))throw new Error('Ahrefs 读取权限已撤销，请重新授权')
  const tab=await browser.tabs.get(session.tabId),target=keywordReportTarget(tab.url||'')
  if(!target||target.scope!==session.scope||target.domain!==session.domain)throw new Error('已离开当前报告或修改筛选范围，请重新开始')
  if(expectedUrl&&tab.url!==expectedUrl)return
  const result=await browser.scripting.executeScript({target:{tabId:session.tabId},func:readAhrefsKeywords}),data=result[0]?.result
  const current=await browser.tabs.get(session.tabId)
  if(current.url!==tab.url||data?.source_url!==tab.url)return
  if(data?.error)throw new Error(data.error)
  if(!data)throw new Error('关键词页面未返回内容')
  await save(session,data)
 }
 const stop=async()=>{const session=await read();if(session){session.status='stopped';session.error='';await publish(session)}}
 return {
  command:(request:{action:'status'|'start'|'pause'|'resume';websiteId?:number;report?:{source_url:string;report_date:string}})=>serial(async()=>{
   let session=await read()
   if(request.action==='status'){
    if(!session||!await valid(session))return {status:'stopped',keyword_count:0,page_count:0,error:''}
    return {...session,pending_count:(await outbox(session.owner)).length}
   }
   if(request.action==='pause'){if(session){session.status='paused';session.error='';await publish(session)}return session}
   if(request.action==='start'){
    const data=await local();if(!data.connection?.token||!data.draftOwner)throw new Error('请先登录')
    const page=await bridge({type:'CURRENT_PAGE'}),snapshot=await bridge({type:'CAPTURE_AHREFS_KEYWORDS',expectedPage:page}),target=keywordReportTarget(snapshot.source_url),sites=await bridge({type:'SITES'})
    if(!target||String(matchWebsite(sites,'https://'+target.domain))!==String(request.websiteId))throw new Error('报告域名与所属网站不一致')
    const expected=request.report?keywordReportTarget(request.report.source_url):null
    if(request.report&&(!expected||expected.domain!==target.domain||expected.scope!==target.scope||request.report.report_date!==snapshot.report_date))throw new Error('当前报告与预览不同，请重新读取后开始')
    session={status:'running',tabId:page.tabId,websiteId:request.websiteId!,owner:data.draftOwner,origin:data.connection.origin,domain:target.domain,scope:target.scope,date:snapshot.report_date,fingerprints:[],keyword_count:0,page_count:0,error:''}
    await browser.scripting.executeScript({target:{tabId:page.tabId},files:['collector-watch.js']})
    await publish(session)
    try{await flush(session);await save(session,snapshot)}catch(cause){await fail(session,cause)}
    return session
   }
   if(!session||session.status==='stopped')throw new Error('请确认当前网站并重新开始')
   if(!await valid(session))throw new Error('登录会话已切换，请重新开始')
   session.status='running';session.error='';await publish(session)
   try{await flush(session);await capture(session)}catch(cause){await fail(session,cause)}
   return session
  }),
  changed:(state:any,sender:any)=>serial(async()=>{
   const session=await read()
   if(!session||session.status!=='running'||!state||sender.id!==browser.runtime.id||sender.frameId!==0||sender.tab?.id!==session.tabId||sender.tab?.url!==state.url||state.kind!=='ahrefs'||state.report!=='keywords'||!state.ready)return
   try{await capture(session,state.url)}catch(cause){await fail(session,cause)}
  }),
  navigated:(tabId:number,url?:string)=>serial(async()=>{
   const session=await read();if(!session||session.tabId!==tabId||session.status!=='running'||!url)return
   const target=keywordReportTarget(url)
   if(!target){await stop();return}
   if(target.domain!==session.domain||target.scope!==session.scope){await fail(session,new Error('报告范围已变化，请重新确认开始'));return}
   const date=new URL(url).searchParams.get('currentDate')
   if(date&&date!=='today'&&date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')!==session.date)await fail(session,new Error('报告日期已变化，请重新确认开始'))
  }),
  removed:(tabId:number)=>serial(async()=>{if((await read())?.tabId===tabId)await stop()}),
  stop:()=>serial(stop),
  reinject:(tabId:number)=>serial(async()=>{const session=await read();if(session?.status==='running'&&session.tabId===tabId&&await valid(session))try{await browser.scripting.executeScript({target:{tabId},files:['collector-watch.js']})}catch(cause){await fail(session,cause)}})
 }
}
