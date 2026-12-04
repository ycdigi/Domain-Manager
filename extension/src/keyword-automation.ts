import {readAhrefsKeywords} from './ahrefs-keywords-reader'
import {keywordIdentity,keywordReportTarget} from '../../shared/keyword-reports'
import {keywordCaptureHash,validateKeywordCapture,type KeywordCapture} from '../../shared/ahrefs-keywords'
import {matchWebsite} from './model'
type Pending={websiteId:number;body:KeywordCapture;hash:string}
type Collection={version:1;collectionId:string;status:'collecting'|'paused'|'submitting'|'submitted';tabId:number;websiteId:number;owner:string;origin:string;domain:string;scope:string;date:string;pages:Pending[];submitted:string[];error:string;report_id?:number}
type Command={action:'status'|'start'|'pause'|'resume'|'submit';websiteId?:number;report?:{source_url:string;report_date:string};collectionId?:string;windowId?:number}
export function createKeywordAutomation(browser:any,bridge:(request:any)=>Promise<any>){
 let queue=Promise.resolve()
 const serial=<Result>(action:()=>Promise<Result>)=>{const task=queue.then(action);queue=task.then(()=>{},()=>{});return task}
 const local=()=>browser.storage.local.get(['connection','draftOwner','keywordOutbox','keywordCollections'])
 const ownerKey=(owner:string)=>JSON.stringify(owner)
 const valid=async(collection:Collection)=>{const data=await local();return Boolean(data.connection?.token&&data.draftOwner===collection.owner&&data.connection.origin===collection.origin)}
 const persist=async(collection:Collection)=>{
  if(!await valid(collection))throw new Error('登录会话已切换，本机采集已保留')
  const data=await local();await browser.storage.local.set({keywordCollections:{...data.keywordCollections,[ownerKey(collection.owner)]:collection}})
 }
 const publish=async(collection:Collection)=>{
  await persist(collection)
  try{await browser.action?.setBadgeText({tabId:collection.tabId,text:collection.error?'!':''});await browser.action?.setTitle({tabId:collection.tabId,title:collection.status==='collecting'?'关键词采集中，仅存本机':collection.status==='submitted'?'关键词已提交':'关键词待确认提交'})}catch{}
  try{await browser.runtime.sendMessage({type:'KEYWORD_AUTOMATION_CHANGED'})}catch{}
 }
 const summarize=(collection:Collection)=>({collectionId:collection.collectionId,status:collection.status,websiteId:collection.websiteId,domain:collection.domain,date:collection.date,scope:collection.scope,keyword_count:new Set(collection.pages.flatMap(page=>page.body.rows.map(row=>JSON.stringify([row.country,keywordIdentity(row.keyword)])))).size,page_count:new Set(collection.pages.map(page=>{const target=keywordReportTarget(page.body.source_url)!;return target.offset+':'+target.limit})).size,pending_count:collection.pages.filter(page=>!collection.submitted.includes(page.hash)).length,error:collection.error,report_id:collection.report_id,preview:collection.pages[collection.pages.length-1]?.body})
 const fail=async(collection:Collection,cause:unknown)=>{collection.status='paused';collection.error=cause instanceof Error?cause.message:String(cause);await publish(collection)}
 const importPending=async()=>{
  const data=await local(),items:Pending[]=data.keywordOutbox?.[ownerKey(data.draftOwner)]||[],first=items[0]
  if(!data.connection?.token||!data.draftOwner||!first)return null
  const target=keywordReportTarget(first.body.source_url)
  if(!target||validateKeywordCapture(first.body))throw new Error('旧关键词待提交数据格式无效，原数据已保留')
  const pages=items.filter(item=>{const other=keywordReportTarget(item.body.source_url);return item.websiteId===first.websiteId&&other?.domain===target.domain&&other.scope===target.scope&&item.body.report_date===first.body.report_date})
  const collection:Collection={version:1,collectionId:crypto.randomUUID(),status:'paused',tabId:-1,websiteId:first.websiteId,owner:data.draftOwner,origin:data.connection.origin,domain:target.domain,scope:target.scope,date:first.body.report_date,pages,submitted:[],error:'已恢复旧版未提交页面，请核对后确认提交'}
  if(pages.some(page=>validateKeywordCapture(page.body)))throw new Error('旧关键词待提交数据格式无效，原数据已保留')
  if(!await valid(collection))throw new Error('登录会话已切换，原数据已保留')
  const latest=await local()
  await browser.storage.local.set({keywordCollections:{...latest.keywordCollections,[ownerKey(data.draftOwner)]:collection},keywordOutbox:{...latest.keywordOutbox,[ownerKey(data.draftOwner)]:items.filter(item=>!pages.includes(item))}})
  return collection
 }
 const read=async()=>{
  const data=await local();if(!data.connection?.token||!data.draftOwner)return null
  let collection:Collection|null=data.keywordCollections?.[ownerKey(data.draftOwner)]||null
  if(!collection)collection=await importPending()
  if(!collection||!await valid(collection))return null
  const marker=(await browser.storage.session.get(['keywordCollectionSession'])).keywordCollectionSession
  if(collection.status==='submitting'||collection.status==='collecting'&&marker!==collection.collectionId){collection.status='paused';collection.error='采集已停止，本机数据已保留，可确认提交或继续采集';await persist(collection)}
  return collection
 }
 const collect=async(collection:Collection,data:KeywordCapture)=>{
  const validation=validateKeywordCapture(data);if(validation)throw new Error(validation)
  const target=keywordReportTarget(data.source_url)!
  if(target.domain!==collection.domain||target.scope!==collection.scope||data.report_date!==collection.date)throw new Error('域名、报告日期或筛选范围已变化，本机采集已保留')
  const body:KeywordCapture={source_url:data.source_url,report_date:data.report_date,captured_at:data.captured_at,rows:data.rows},hash=await keywordCaptureHash(body)
  if(collection.pages.some(page=>page.hash===hash))return
  const identities=(capture:KeywordCapture)=>JSON.stringify(capture.rows.map(row=>JSON.stringify([row.country,keywordIdentity(row.keyword)])).sort())
  const keys=identities(body)
  const pages=[...collection.pages.filter(page=>{const old=keywordReportTarget(page.body.source_url)!;return old.offset!==target.offset||old.limit!==target.limit||identities(page.body)!==keys}),{websiteId:collection.websiteId,body,hash}]
  if(pages.length>20||new TextEncoder().encode(JSON.stringify(pages)).length>2*1024*1024)throw new Error('本机采集已满，请先确认提交已有页面')
  collection.pages=pages;await publish(collection)
 }
 const capture=async(collection:Collection,expectedUrl?:string)=>{
  if(!await valid(collection))throw new Error('登录状态已失效，本机采集已保留')
  if(!await browser.permissions.contains({origins:['https://app.ahrefs.com/*']}))throw new Error('Ahrefs 读取权限已撤销，请重新授权')
  const tab=await browser.tabs.get(collection.tabId),target=keywordReportTarget(tab.url||'')
  if(!target||target.scope!==collection.scope||target.domain!==collection.domain)throw new Error('当前页面不属于这次采集，请回到原报告或确认提交已有数据')
  if(expectedUrl&&tab.url!==expectedUrl)return
  const result=await browser.scripting.executeScript({target:{tabId:collection.tabId},func:readAhrefsKeywords}),data=result[0]?.result,current=await browser.tabs.get(collection.tabId)
  if(current.url!==tab.url||data?.source_url!==tab.url)return
  if(data?.error)throw new Error(data.error)
  if(!data)throw new Error('关键词页面未返回内容')
  await collect(collection,data)
 }
 const stop=async()=>{const collection=await read();if(collection&&collection.status!=='submitted'){collection.status='paused';collection.error='采集已停止，本机数据已保留';await publish(collection)}}
 return {
  command:(request:Command)=>serial(async()=>{
   let collection=await read()
   if(request.action==='status')return collection?summarize(collection):{status:'stopped',keyword_count:0,page_count:0,pending_count:0,error:''}
   if(request.action==='start'){
    if(collection&&summarize(collection).pending_count)throw new Error('请先确认提交已有本机采集，再开始新报告')
    const restored=await importPending();if(restored)return summarize(restored)
    const data=await local();if(!data.connection?.token||!data.draftOwner)throw new Error('请先登录')
    const page=await bridge({type:'CURRENT_PAGE',windowId:request.windowId}),snapshot=await bridge({type:'CAPTURE_AHREFS_KEYWORDS',windowId:request.windowId,expectedPage:page}),target=keywordReportTarget(snapshot.source_url),sites=await bridge({type:'SITES'})
    if(!target||String(matchWebsite(sites,'https://'+target.domain))!==String(request.websiteId))throw new Error('报告域名与所属网站不一致')
    const expected=request.report?keywordReportTarget(request.report.source_url):null
    if(request.report&&(!expected||expected.domain!==target.domain||expected.scope!==target.scope||request.report.report_date!==snapshot.report_date))throw new Error('当前报告与预览不同，请重新读取后开始')
    collection={version:1,collectionId:crypto.randomUUID(),status:'collecting',tabId:page.tabId,websiteId:request.websiteId!,owner:data.draftOwner,origin:data.connection.origin,domain:target.domain,scope:target.scope,date:snapshot.report_date,pages:[],submitted:[],error:''}
    await browser.scripting.executeScript({target:{tabId:page.tabId},files:['collector-watch.js']})
    await browser.storage.session.set({keywordCollectionSession:collection.collectionId})
    await publish(collection)
    try{await collect(collection,snapshot)}catch(cause){await fail(collection,cause)}
    return summarize(collection)
   }
   if(!collection||request.collectionId!==collection.collectionId)throw new Error('采集已变化，请刷新后核对再操作')
   if(collection.status==='submitted')return summarize(collection)
   if(request.action==='submit'){
    if(!collection.pages.length)throw new Error('没有待提交关键词')
    collection.status='submitting';collection.error='';await publish(collection)
    try{
     for(const page of collection.pages){
      if(collection.submitted.includes(page.hash))continue
      if(!await valid(collection))throw new Error('登录会话已切换，本机采集已保留')
      const receipt=await bridge({type:'API',path:`/api/websites/${collection.websiteId}/ahrefs-keywords`,method:'POST',body:page.body})
      if(!Number.isSafeInteger(receipt?.report_id)||!Number.isSafeInteger(receipt?.keyword_count)||!Number.isSafeInteger(receipt?.page_count))throw new Error('提交回执不完整，请重试核对')
      collection.submitted.push(page.hash);collection.report_id=receipt.report_id;await publish(collection)
     }
     collection.status='submitted';await publish(collection)
    }catch(cause){await fail(collection,cause)}
    return summarize(collection)
   }
   if(request.action==='pause'){collection.status='paused';collection.error='';await publish(collection);return summarize(collection)}
   const page=await bridge({type:'CURRENT_PAGE',windowId:request.windowId}),target=keywordReportTarget(page.url)
   if(!target||target.domain!==collection.domain||target.scope!==collection.scope)throw new Error('请回到原报告继续采集，或确认提交已有数据')
   collection.tabId=page.tabId;collection.status='collecting';collection.error=''
   await browser.storage.session.set({keywordCollectionSession:collection.collectionId})
   await publish(collection)
   try{await capture(collection);await browser.scripting.executeScript({target:{tabId:page.tabId},files:['collector-watch.js']})}catch(cause){await fail(collection,cause)}
   return summarize(collection)
  }),
  changed:(state:any,sender:any)=>serial(async()=>{
   const collection=await read()
   if(!collection||collection.status!=='collecting'||!state||sender.id!==browser.runtime.id||sender.frameId!==0||sender.tab?.id!==collection.tabId||sender.tab?.url!==state.url||state.kind!=='ahrefs'||state.report!=='keywords'||!state.ready)return
   try{await capture(collection,state.url)}catch(cause){await fail(collection,cause)}
  }),
  navigated:(tabId:number,url?:string)=>serial(async()=>{
   const collection=await read();if(!collection||collection.tabId!==tabId||collection.status!=='collecting'||!url)return
   const target=keywordReportTarget(url)
   if(!target||target.domain!==collection.domain||target.scope!==collection.scope){await fail(collection,new Error('报告范围已变化，本机采集已保留，可确认提交'));return}
   const date=new URL(url).searchParams.get('currentDate')
   if(date&&date!=='today'&&date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')!==collection.date)await fail(collection,new Error('报告日期已变化，本机采集已保留，可确认提交'))
  }),
  removed:(tabId:number)=>serial(async()=>{if((await read())?.tabId===tabId)await stop()}),
  stop:()=>serial(stop),
  reinject:(tabId:number)=>serial(async()=>{const collection=await read();if(collection?.status==='collecting'&&collection.tabId===tabId&&await valid(collection))try{await browser.scripting.executeScript({target:{tabId},files:['collector-watch.js']})}catch(cause){await fail(collection,cause)}})
 }
}
