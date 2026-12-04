import {createPromptOutbox} from './prompt-outbox'
import {createBusinessReplica} from './business-replica'
import {readGscQueries} from './gsc-query-reader'
import { createNativeCache } from './native-cache'
import {siteSearchTarget} from '../../shared/site-search'
import {isPerplexityPage} from './tool-bindings'
import { websiteStages } from '../../shared/website-classification'
import { readAhrefsPage } from './ahrefs-reader'
import {readAhrefsKeywords} from './ahrefs-keywords-reader'
import { ahrefsDecision, validateAhrefsItem } from '../../shared/ahrefs'
import { readApiResponse } from '../../shared/api-response'
import { defaultOrigin, serviceOrigin, siteOptions } from './model'
import {gscBelongsToSite} from './model'
import {validateGsc} from '../../shared/gsc'
import { gscCanUpdate, gscNextUpdate, gscIntervalMs } from '../../shared/gsc'
import {readRenewalPage} from './renewal-reader'
import {renewalColumnPatterns} from '../../shared/domain-renewal'
import { readContentCounts } from './content-reader'
import { readGscPage } from './gsc-reader'
import { readGscResources } from './gsc-resources'
import { prepareGscPage } from './gsc-prepare'
import { readBridgeRequest, type BridgeRequest } from './protocol'
import type {LocalPromptLibrary,Prompt,PromptLibrarySync} from '../../shared/prompts'

const pageAccessMessage='当前网页尚未授权读取。请在该网页点击 Chrome 工具栏中的「网站管理助手」图标后重试，或直接粘贴内容。'

// Browser API and fetch are the two external boundaries; UI messages never receive tokens.
export const createBridge=(browser:any,fetcher:typeof fetch=fetch)=>{
 const nativeCache=createNativeCache(browser)
 const replica=createBusinessReplica(browser)
 const store=browser.storage.local
 const state=()=>store.get(['connection','sites','cooldowns','pendingCapture','draft','cache','toolDrafts','draftOwner','ahrefsReceipts'])
 let storageQueue=Promise.resolve()
 const change=async(edit:(data:any)=>Promise<void>)=>{
  const pending=storageQueue.then(async()=>edit(await state()));storageQueue=pending.catch(()=>{});return pending
 }
 const activeTab=(message:BridgeRequest)=>browser.tabs.query(message.windowId!==undefined?{active:true,windowId:message.windowId}:{active:true,currentWindow:true})
 const verifyPage=async(message:BridgeRequest,tab:any)=>{const [current]=await activeTab(message);if(current?.id!==tab.id||current.url!==tab.url)throw new Error('当前页面已变化，请重新读取')}
 let generation=0
 const inFlight=new Map<string,Promise<any>>()
 const cached=async(key:string,ttl:number,force:boolean,load:(force?:boolean)=>Promise<any>,format?:number)=>{
  const {connection,cache={}}=await state();if(!connection?.token)throw new Error('请先登录')
  if(await nativeCache.status())return load(force)
  const entry=cache[key]
  if(!force&&entry?.origin===connection.origin&&entry.format===format&&Date.now()-entry.saved_at<ttl)return entry.value
  const version=generation,flightKey=connection.token+'|'+version+'|'+key
  if(inFlight.has(flightKey))return inFlight.get(flightKey)
  const pending=(async()=>{const value=await load();await change(async latest=>{if(latest.connection?.token!==connection.token||generation!==version)throw new Error('资料已变化，请重新读取');const entries=Object.entries(latest.cache||{}).slice(-49);await store.set({cache:{...Object.fromEntries(entries),[key]:{origin:connection.origin,saved_at:Date.now(),value,...(format===undefined?{}:{format})}}})});return value})()
  inFlight.set(flightKey,pending);try{return await pending}finally{inFlight.delete(flightKey)}
 }
 // A refreshed per-site receipt supersedes metadata retained by an older site-list cache.
 const storedGscReceipt=(data:any,id:number)=>{
  const entries=[data.cache?.[`gsc:${id}`],data.cache?.[`context:${id}`]].filter(entry=>entry?.origin===data.connection?.origin&&Date.now()-entry.saved_at<86400000)
  const values=entries.map(entry=>Object.prototype.hasOwnProperty.call(entry.value?.website||{},'gsc_saved_at')?entry.value.website.gsc_saved_at:entry.value?.gsc_saved_at).filter(value=>value===null||typeof value==='string')
  const site=data.sites?.items.find((site:any)=>site.id===id)
  if(site&&Object.prototype.hasOwnProperty.call(site,'gsc_saved_at'))values.push(site.gsc_saved_at)
  const dates=values.filter(value=>typeof value==='string'&&Number.isFinite(Date.parse(value))).sort()
  return dates.length?dates[dates.length-1]:values.includes(null)?null:undefined
 }
 const readGscStatus=(id:number,force=false)=>cached(`gsc:${id}`,86400000,force,async(force)=>{
  const data=await api(`/api/websites/${id}/extension-context?view=gsc`,'GET',undefined,force)
  if(!data||!Object.prototype.hasOwnProperty.call(data,'gsc_saved_at')||data.gsc_saved_at!==null&&(typeof data.gsc_saved_at!=='string'||!Number.isFinite(Date.parse(data.gsc_saved_at))))throw new Error('GSC 更新时间格式不匹配，请更新网站管理服务')
  return data
 })
 const api=async(path:string,method='GET',body?:unknown,force=false):Promise<any>=>{
  const {connection}=await state();if(!connection?.token)throw new Error('请先登录网站管理系统')
  const route=method+' '+path
  const articleRoute=/^(GET \/api\/websites\/\d+\/articles(?:\/\d+|\?before=\d+)?|POST \/api\/websites\/\d+\/articles)$/.test(route)
  const keywordRoute=/^(GET \/api\/websites\/\d+\/ahrefs-keywords(?:\/\d+|\?before=\d+)?|POST \/api\/websites\/\d+\/ahrefs-keywords)$/.test(route)
  const renewalRoute=route==='POST /api/domains/sync'
  const promptDelete=method==='DELETE'&&/^\/api\/prompts\/\d+$/.test(path),articleTasks=method==='POST'&&/^\/api\/websites\/\d+\/article-tasks$/.test(path)
  if(route!=='GET /api/batches'&&route!=='GET /api/website-overview'&&route!=='GET /api/notifications'&&route!=='POST /api/jobs'&&!/^GET \/api\/jobs\/[a-f0-9-]{36}$/.test(route)&&!/^(GET|POST) \/api\/websites\/\d+\/gsc-queries$/.test(route)&&!articleRoute&&!keywordRoute&&!renewalRoute&&!promptDelete&&!articleTasks&&!/^(GET \/api\/domain-seo\?ids=\d+(?:,\d+)*|POST \/api\/domain-seo|GET \/api\/websites\?view=extension|GET \/api\/prompts\/\d+|GET \/api\/prompts\?[^#]*|PATCH \/api\/prompts\/\d+|GET \/api\/extension-catalog\?kind=(domains|accounts|adsense|resources|missing-github)|PATCH \/api\/domains\/\d+|GET \/api\/websites\/\d+\/(site-search|extension-context(?:\?view=gsc)?|income(?:\?view=extension)?)|GET \/api\/adsense\/income\?account_id=\d+|POST \/api\/adsense\/income|PUT \/api\/websites\/\d+\/tasks\/\d+|POST \/api\/(prompts|websites|domains)|POST \/api\/websites\/\d+\/(top-pages|work-records|tasks|ai-notes|extension-resource|income|site-search)|PATCH \/api\/websites\/\d+)$/.test(route))throw new Error('不支持的接口')
  const id=path.match(/^\/api\/websites\/(\d+)\/top-pages$/)?.[1]
  if(method==='POST'&&id&&(body as any)?.gsc&&!await nativeCache.status()){
   const local=await state(),{cooldowns}=local;let saved=storedGscReceipt(local,Number(id))
   if(saved===undefined&&!(cooldowns?.[id]&&Date.now()<Date.parse(cooldowns[id])))saved=(await readGscStatus(Number(id))).gsc_saved_at
   const next=[gscNextUpdate(saved),cooldowns?.[id]].filter(Boolean).sort().pop()
   if(!gscCanUpdate(saved)||next&&Date.now()<Date.parse(next))throw new Error('GSC 距上次更新须超过 20 天，下次可更新：'+next)
  }
  const replicaResponse=method==='GET'?await replica.read({origin:serviceOrigin(connection.origin),path,method,token:connection.token,force}):null
  const localResponse=replicaResponse||(await nativeCache.status()?await nativeCache.send({origin:serviceOrigin(connection.origin),path,method,token:connection.token,...(body===undefined?{}:{body:JSON.stringify(body)}),force}):null)
  const response=localResponse?new Response(localResponse.body,{status:localResponse.status,headers:{'Content-Type':'application/json'}}):await fetcher(serviceOrigin(connection.origin)+path,{method,headers:{Authorization:`Bearer ${connection.token}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(20000)})
  if(response.status===401){await change(async latest=>{if(latest.connection?.token===connection.token){generation++;await store.remove(['connection','cache','sites','cooldowns'])}});throw new Error('登录状态无效，请重新登录')}
  const result=await readApiResponse<any>(response,path)
  if(!response.ok||(result.status??0)>=400){
   if(response.status===429&&id&&result.data?.next_update_at){
    await change(async latest=>{if(latest.connection?.token!==connection.token)return;const {cooldowns={},sites}=latest,next=result.data.next_update_at
    await store.set({cooldowns:{...cooldowns,[id]:next},...(sites?{sites:{...sites,items:sites.items.map((site:any)=>site.id===Number(id)?{...site,gsc_saved_at:new Date(Date.parse(next)-gscIntervalMs-1).toISOString()}:site)}}:{})})})
   }
   const error=new Error(result.message||'保存失败，请重试') as Error&{data?:unknown};error.data=result.data;throw error
  }
  if((await state()).connection?.token!==connection.token)throw new Error('会话已切换，请检查原工作区的保存结果后继续')
  if(method!=='GET'){generation++;await change(async latest=>{
   if(latest.connection?.token!==connection.token)throw new Error('登录会话已切换')
   const {cache={},sites}=latest
   if(id&&result.data?.gsc_saved_at){const cooldowns={...latest.cooldowns};delete cooldowns[id];await store.set({cooldowns,...(sites?{sites:{...sites,items:sites.items.map((site:any)=>site.id===Number(id)?{...site,gsc_saved_at:result.data.gsc_saved_at}:site)}}:{})})}
   if(method==='POST'&&['/api/websites','/api/domains','/api/domains/sync'].includes(path))await store.remove('sites')
   const siteId=path.match(/^\/api\/websites\/(\d+)(?:\/|$)/)?.[1]
   if(method==='PATCH'&&siteId&&path===`/api/websites/${siteId}`&&websiteStages.includes((body as any)?.stage)&&sites)await store.set({sites:{...sites,items:sites.items.map((site:any)=>site.id===Number(siteId)?{...site,stage:(body as any).stage}:site)}})
   const githubChanged=path==='/api/websites'||path.startsWith('/api/domains')||method==='PATCH'&&path===`/api/websites/${siteId}`&&['github_push_url','name'].some(key=>Object.prototype.hasOwnProperty.call(body||{},key))
   if(method==='PATCH'&&path===`/api/websites/${siteId}`&&['name','lifecycle'].some(key=>Object.prototype.hasOwnProperty.call(body||{},key)))delete cache['catalog:domains']
   const referenceKey=path.endsWith('/site-search')?`reference:site-search:${siteId}`:path.endsWith('/income')?path==='/api/adsense/income'?`reference:adsense-income:${(body as any)?.adsense_account_id}`:`reference:website-income:${siteId}`:''
   const derivedIncomeChanged=path==='/api/adsense/income'||(path==='/api/websites'||method==='PATCH'&&path===`/api/websites/${siteId}`)&&Object.prototype.hasOwnProperty.call(body||{},'adsense_account_id')
   const keep=(key:string)=>!(key===referenceKey||derivedIncomeChanged&&key.startsWith('reference:website-income:')||githubChanged&&key==='catalog:missing-github'||siteId&&(key===`context:${siteId}`||key===`gsc:${siteId}`)||path.startsWith('/api/prompts')&&key.startsWith('prompt')||path.startsWith('/api/domains')&&(key.startsWith('context:')||key==='catalog:domains')||path.endsWith('/extension-resource')&&key==='catalog:resources'||path==='/api/websites'&&key==='catalog:domains')
   await store.set({cache:Object.fromEntries(Object.entries(cache).filter(([key])=>keep(key)))})
   if(path.startsWith('/api/prompts')){
    const {promptLibrary}=await store.get('promptLibrary')
    if(promptLibrary&&promptLibrary.owner===latest.draftOwner){const saved=result.data,items=promptDelete?promptLibrary.items.filter((item:Prompt)=>item.id!==Number(path.split('/').pop())):typeof saved?.content==='string'?[...promptLibrary.items.filter((item:Prompt)=>item.id!==saved.id),saved]:promptLibrary.items;await store.set({promptLibrary:{...promptLibrary,items,checked_at:0}})}
    if(promptDelete){const id=Number(path.split('/').pop()),draft=latest.toolDrafts?.['prompts:global'];if(draft){const edits={...draft.edits};delete edits[id];await store.set({toolDrafts:{...latest.toolDrafts,'prompts:global':{...draft,edits,selectedId:draft.selectedId===id?null:draft.selectedId}}})}}
   }
  })}
  if(method==='POST'&&/^\/api\/websites\/\d+\/site-search$/.test(path)&&result.data?.saved){
   try{
    const origin=serviceOrigin(connection.origin),websiteId=Number(path.split('/')[3]),tabs=await browser.tabs.query({url:origin+'/*'})
    const notifications=await Promise.allSettled(tabs.filter((tab:any)=>tab.id&&tab.url&&new URL(tab.url).origin===origin).map((tab:any)=>browser.scripting.executeScript({target:{tabId:tab.id},func:(expectedOrigin:string,id:number)=>{if(location.origin===expectedOrigin)window.postMessage({type:'domain-manager:site-search-saved',websiteId:id},expectedOrigin)},args:[origin,websiteId]})))
    if(notifications.some(result=>result.status==='rejected'))console.warn('Site 已保存，部分后台页面未收到更新通知')
   }catch{console.warn('Site 已保存，后台页面更新通知失败')}
  }
  if(method!=='GET'&&await replica.ready()){try{await replica.sync(connection,true)}catch{/* The cloud write is confirmed; replica stays dirty until synchronization succeeds. */}}
  return result.data
 }
 const handle=async(input:unknown):Promise<any>=>{
  const message=readBridgeRequest(input)
  if(message.type==='LOCAL_GSC'){const {connection}=await state();if(!connection?.token)throw Error('请先登录');if(message.snapshot){const snapshot=message.snapshot as any;const validation=validateGsc(snapshot.gsc,true);if(validation)throw Error(validation);const sites=await api('/api/websites?view=extension');const site=sites.find((s:any)=>s.id===message.id);if(!site||!gscBelongsToSite(site,snapshot.gsc.property))throw Error('GSC 网站不匹配')}return replica.gsc(connection,message.snapshot,message.id)}
  if(message.type==='REPLICA'){const {connection}=await state();if(!connection?.token)throw Error('请先登录');return message.action==='sync'?replica.sync(connection,true):replica.status(connection)}
  if(message.type==='STATE'){await storageQueue;const data=await state();return {origin:data.connection?.origin||defaultOrigin,owner:data.draftOwner??null,authenticated:Boolean(data.connection?.token),sharedCache:await nativeCache.status(),sharedCacheError:nativeCache.error(),pendingCapture:data.pendingCapture||null,draft:data.draft||null}}
  if(message.type==='LOGIN'){
   const origin=serviceOrigin(message.origin)
   if(!await browser.permissions.contains({origins:[origin+'/*']}))throw new Error('请先允许访问此服务地址')
   const response=await fetcher(origin+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:message.username,password:message.password}),redirect:'error',signal:AbortSignal.timeout(20000)})
   const result=await readApiResponse<{token:string}>(response,'/api/login');if(!response.ok||(result.status??0)>=400||!result.data?.token)throw new Error(result.message||'登录失败')
   const token=result.data.token
   if(browser.scripting?.registerContentScripts&&origin!==defaultOrigin){
    const scripts=await browser.scripting.getRegisteredContentScripts({ids:['domain-manager-cache']})
    const config={id:'domain-manager-cache',matches:[origin+'/*'],js:['cache-page.js'],runAt:'document_start'}
    if(scripts.length)await browser.scripting.updateContentScripts([config]);else await browser.scripting.registerContentScripts([config])
   }
   generation++;await change(async previous=>{
    const owner=previous.draftOwner,identity=origin+'|'+message.username
    if(owner&&owner!==identity)await store.remove(['toolDrafts','draft','pendingCapture','ahrefsReceipts','promptLibrary'])
    await store.set({connection:{origin,token},draftOwner:identity})
    await store.remove(['sites','cooldowns','cache'])
   });return {origin}
  }
  if(message.type==='LOGOUT'){const {connection}=await state();if(connection)await replica.forget(connection);generation++;await change(async()=>{await store.remove(['connection','sites','cooldowns','draft','pendingCapture','cache','toolDrafts','draftOwner','ahrefsReceipts','promptLibrary'])});return null}
  if(message.type==='AHREFS_PREVIEW'||message.type==='AHREFS_SAVE'){
   const local=await state(),connection=local.connection
   if(!connection?.token)throw new Error('请先登录')
   const items=message.items
   const seen=new Set<number>()
   for(const item of items){const error=validateAhrefsItem(item);if(error||seen.has(item.domain_id))throw new Error(error||'域名重复');seen.add(item.domain_id)}
   const receipts={...local.ahrefsReceipts}
   const receipt=(item:any)=>{const entry=receipts[item.domain_id];return entry?.domain===item.domain?entry:undefined}
   const remember=async(rows:any[])=>change(async latest=>{
    if(latest.connection?.token!==connection.token)throw new Error('登录会话已切换')
    const values={...latest.ahrefsReceipts}
    for(const row of rows)values[row.domain_id]={domain:row.domain,latest:row.latest,checked_at:Date.now()}
    await store.set({ahrefsReceipts:values});Object.assign(receipts,values)
   })
   if(message.type==='AHREFS_PREVIEW'){
    return items.map(item=>({domain_id:item.domain_id,domain:item.domain,latest:receipt(item)?.latest||null,...(receipt(item)?ahrefsDecision(receipt(item)?.latest,item.metrics.organic_keywords):{reason:'unverified',eligible:true})}))
   }
   const pending=items.filter(item=>ahrefsDecision(receipt(item)?.latest,item.metrics.organic_keywords).eligible)
   const skipped=items.filter(item=>!pending.includes(item)).map(item=>({domain_id:item.domain_id,domain:item.domain,latest:receipt(item)?.latest,...ahrefsDecision(receipt(item)?.latest,item.metrics.organic_keywords)}))
   if(!pending.length)return skipped
   const rows=await api('/api/domain-seo','POST',{items:pending});await remember(rows);return [...skipped,...rows]
  }
  if(message.type==='CAPTURE_AHREFS'||message.type==='CAPTURE_AHREFS_KEYWORDS'){
   const [tab]=await activeTab(message);if(!tab?.id)throw new Error('未找到当前标签页')
   if(message.expectedPage&&(message.expectedPage.tabId!==tab.id||message.expectedPage.url!==(tab.url||'')))throw new Error('当前页面已变化，请重新读取')
   const keywords=message.type==='CAPTURE_AHREFS_KEYWORDS'
   if(!(keywords?/^https:\/\/app\.ahrefs\.com\/site-explorer\/organic-keywords(?:[?#]|$)/:/^https:\/\/app\.ahrefs\.com\/dashboard(?:[?#]|$)/).test(tab.url||''))throw new Error(keywords?'请切换到 Ahrefs Organic keywords 报告后重新读取':'请切换到 Ahrefs Dashboard 概览页后重新读取')
   let result
   try{result=await browser.scripting.executeScript({target:{tabId:tab.id},func:keywords?readAhrefsKeywords:readAhrefsPage})}
   catch(error){const message=error instanceof Error?error.message:String(error);if(/Cannot access contents|permission to access|Missing host permission/i.test(message))throw new Error('Ahrefs 页面访问权限已失效，请再次点击读取并允许访问 app.ahrefs.com。');throw error}
   await verifyPage(message,tab)
   const data=result[0]?.result;if(!data)throw new Error('页面未返回内容');if(data.error)throw new Error(data.error);return {...data,tab_id:tab.id}
  }
  if(message.type==='CURRENT_PAGE'){
   const [tab]=await activeTab(message);return {windowId:tab?.windowId??message.windowId??0,tabId:tab?.id||0,url:tab?.url||'',title:tab?.title||''}
  }
  if(message.type==='GSC_RESOURCES'||message.type==='SWITCH_GSC_RESOURCE'){
   const [tab]=await activeTab(message)
   if(!tab?.id||!/^https:\/\/search\.google\.com\/search-console\/performance\/search-analytics(?:[?#]|$)/.test(tab.url||''))throw new Error('请打开 GSC 效果报告')
   const result=await browser.scripting.executeScript({target:{tabId:tab.id},func:readGscResources,args:[Boolean(message.force)]})
   await verifyPage(message,tab)
   const resources=result[0]?.result
   if(resources?.error)throw new Error(resources.error)
   if(!resources?.properties)throw new Error('未识别到 GSC 资源列表')
   if(message.type==='GSC_RESOURCES')return resources
   if(!resources.properties.includes(message.property))throw new Error('该资源不在当前 GSC 账号列表中')
   const source=new URL(tab.url),next=new URL('https://search.google.com/search-console/performance/search-analytics')
   for(const key of ['authuser','hl'])if(source.searchParams.has(key))next.searchParams.set(key,source.searchParams.get(key)!)
   next.searchParams.set('resource_id',message.property);next.searchParams.set('num_of_months','3');next.searchParams.set('breakdown','page');next.searchParams.set('time_granularity','DAY')
   await browser.tabs.update(tab.id,{url:next.href});return null
  }
  if(message.type==='PREPARE_GSC'){
   const [tab]=await activeTab(message)
   if(!tab?.id||message.expectedPage?.tabId!==tab.id||message.expectedPage?.url!==tab.url)throw new Error('当前页面已变化，请重新读取')
   const cancel=(info:any)=>{if(info.windowId===(tab.windowId??message.windowId)&&info.tabId!==tab.id)void browser.scripting.executeScript({target:{tabId:tab.id},func:()=>{(globalThis as typeof globalThis&{__dmGscPreparation?:AbortController}).__dmGscPreparation?.abort()}}).catch(()=>{/* The original document may already have closed. */})}
   browser.tabs.onActivated?.addListener(cancel)
   let results
   try{results=await browser.scripting.executeScript({target:{tabId:tab.id},func:prepareGscPage,args:[message.mode]})}finally{browser.tabs.onActivated?.removeListener(cancel)}
   const prepared=results[0]?.result
   if(prepared?.error)throw new Error(prepared.error)
   if(!prepared?.url)throw new Error('GSC 页面未准备完成')
   const [current]=await activeTab(message)
   if(current?.id!==tab.id||current.url!==prepared.url)throw new Error('当前页面已变化，请重新读取')
   const result=await browser.scripting.executeScript({target:{tabId:tab.id},func:readGscPage,args:[message.mode]})
   await verifyPage(message,current)
   if(!result[0]?.result||result[0].result.error)throw new Error(result[0]?.result?.error||'页面未返回可识别内容')
   return result[0].result
  }
  if(message.type==='WATCH_COLLECTOR'){
   const [tab]=await activeTab(message)
   // Chrome withholds tab.url before the optional host grant; keep authorization reachable.
   const permission=await browser.permissions.contains({origins:['https://app.ahrefs.com/*']})?{}:{permissionRequired:true}
   if(!tab?.id||!isPerplexityPage(tab.url||'')&&!siteSearchTarget(tab.url||'')&&!/^https:\/\/(?:search\.google\.com\/search-console\/performance\/search-analytics|app\.ahrefs\.com\/(?:dashboard|site-explorer\/organic-keywords))(?:[?#]|$)/.test(tab.url||''))return {watching:false,...permission}
   if(tab.url.startsWith('https://app.ahrefs.com/')&&permission.permissionRequired)return {watching:false,...permission}
   await browser.scripting.executeScript({target:{tabId:tab.id},files:['collector-watch.js']})
   return {watching:true,...permission}
  }
  if(message.type==='GSC_STATUS'){
   if(await nativeCache.status()){
    if(!message.localOnly)return readGscStatus(message.id,Boolean(message.force))
    const {connection}=await state();if(!connection?.token)return {known:false}
    const response=await nativeCache.send({origin:connection.origin,path:`/api/websites/${message.id}/extension-context?view=gsc`,method:'GET',token:connection.token,localOnly:true})
    return response.status===200?{known:true,...JSON.parse(response.body).data}:{known:false}
   }
   const local=await state(),{cooldowns={}}=local,saved=storedGscReceipt(local,message.id)
   const cooldown=Date.parse(cooldowns[message.id]||'')
   if(!message.force&&Date.now()<cooldown&&(!saved||Date.parse(saved)<cooldown-gscIntervalMs-1))return {...(message.localOnly?{known:true}:{}),gsc_saved_at:new Date(cooldown-gscIntervalMs-1).toISOString()}
   if(!message.force&&saved!==undefined)return {...(message.localOnly?{known:true}:{}),gsc_saved_at:saved}
   if(message.localOnly)return {known:false}
   return readGscStatus(message.id,Boolean(message.force))
  }
  if(message.type==='CACHE_DEADLINE'){
   const local=await state();if(!local.connection?.token)throw new Error('请先登录')
   return Math.min(300000,...message.keys.map((key:string)=>{const item=key==='sites'?local.sites:local.cache?.[key];return item?.origin===local.connection.origin?Math.max(0,item.saved_at+300000-Date.now()):300000}))
  }
  if(message.type==='CONTEXT'){
   return cached(`context:${message.id}`,5*60000,Boolean(message.force),force=>api(`/api/websites/${message.id}/extension-context`,'GET',undefined,force),4)
  }
  if(message.type==='CATALOG'){
   if(message.localOnly){const local=await state();if(!local.connection?.token)throw new Error('请先登录');if(await nativeCache.status()){const response=await nativeCache.send({origin:local.connection.origin,path:`/api/extension-catalog?kind=${message.kind}`,method:'GET',token:local.connection.token,localOnly:true});return response.status===200?JSON.parse(response.body).data:[]}const entry=local.cache?.[`catalog:${message.kind}`];return entry?.origin===local.connection.origin?entry.value:message.kind==='domains'?Object.entries(local.ahrefsReceipts||{}).map(([id,receipt]:[string,any])=>({id:Number(id),domain:receipt.domain})):[]}
   return cached(`catalog:${message.kind}`,5*60000,Boolean(message.force),force=>api(`/api/extension-catalog?kind=${message.kind}`,'GET',undefined,force),message.kind==='domains'?1:undefined)
  }
  if(message.type==='REFERENCE'){
   const path=message.kind==='site-search'?`/api/websites/${message.id}/site-search`:message.kind==='website-income'?`/api/websites/${message.id}/income?view=extension`:`/api/adsense/income?account_id=${message.id}`
   return cached(`reference:${message.kind}:${message.id}`,5*60000,Boolean(message.force),async force=>{const rows=await api(path,'GET',undefined,force);if(!Array.isArray(rows))throw new Error('历史资料格式无效，请重试');return rows})
  }
  if(message.type==='PROMPT_LIBRARY'){
   const local=await state(),connection=local.connection,owner=local.draftOwner,{promptLibrary}=await store.get('promptLibrary')
   if(!connection?.token||!owner)throw new Error('请先登录')
   if(message.localOnly&&promptLibrary?.owner===owner)return promptLibrary
   if(await nativeCache.status()){
    const response=await nativeCache.send({origin:connection.origin,path:'/api/prompts?view=extension-sync',method:'GET',token:connection.token,force:Boolean(message.force),localOnly:Boolean(message.localOnly)})
    if(response.status===204)return null
    const result=JSON.parse(response.body)
    if(response.status!==200||!Array.isArray(result.data?.items))throw new Error(result.message||'提示词读取失败')
    if((await state()).connection?.token!==connection.token)throw new Error('工作区已切换')
    const snapshot={version:1,owner,revision:result.data.revision,checked_at:Date.now(),items:result.data.items};await store.set({promptLibrary:snapshot});return snapshot
   }
   const previous:LocalPromptLibrary|null=promptLibrary?.version===1&&promptLibrary.owner===owner?promptLibrary:null
   if(message.localOnly)return previous
   if(!message.force&&previous&&Date.now()-previous.checked_at<300000)return previous
   const version=generation,key=connection.token+'|'+version+'|prompt-library'
   if(inFlight.has(key))return inFlight.get(key)
   const pending=(async()=>{
    const query=new URLSearchParams({view:'extension-sync',...(previous?{revision:previous.revision}:{})})
    const result=await api('/api/prompts?'+query) as PromptLibrarySync
    if(!result||! /^[a-f0-9]{64}$/.test(result.revision)||typeof result.unchanged!=='boolean'||result.unchanged&&(!previous||previous.revision!==result.revision))throw new Error('提示词同步版本格式无效，请更新配套服务')
    if(!result.unchanged){
     if(!Array.isArray(result.items))throw new Error('提示词同步格式无效')
     const ids=new Set<number>()
     for(const item of result.items){if(!item||!Number.isSafeInteger(item.id)||item.id<1||ids.has(item.id)||typeof item.title!=='string'||typeof item.content!=='string'||item.category_name!==null&&typeof item.category_name!=='string'||![0,1].includes(item.is_favorite)||typeof item.updated_at!=='string')throw new Error('提示词同步格式无效');ids.add(item.id)}
    }
    const snapshot:LocalPromptLibrary={version:1,owner,revision:result.revision,checked_at:Date.now(),items:result.unchanged?previous!.items:result.items as Prompt[]}
    await change(async latest=>{if(latest.connection?.token!==connection.token||latest.draftOwner!==owner||generation!==version)throw new Error('工作区资料已变化，请重新同步');await store.set({promptLibrary:snapshot})})
    return snapshot
   })()
   inFlight.set(key,pending);try{return await pending}finally{inFlight.delete(key)}
  }
  if(message.type==='TOOL_DRAFT'){
   if(typeof message.key!=='string'||! /^(?:(?:context|site-settings|renewal|maintenance|income|ahrefs|ahrefs-keywords|prompts|site-search|article-plan):[a-z0-9-]+|(?:markdown|bindings):global)$/.test(message.key))throw new Error('草稿编号无效')
   if(message.value===undefined){await storageQueue;const latest=await state(),value=latest.toolDrafts?.[message.key]??null;return message.withOwner?{value,owner:latest.draftOwner??null}:value}
   await change(async({toolDrafts={},draftOwner})=>{
    if(Object.prototype.hasOwnProperty.call(message,'owner')&&message.owner!==(draftOwner??null))throw new Error('工作区已切换，请重新打开工具')
    if(message.value===null)delete toolDrafts[message.key];else toolDrafts[message.key]=message.value
    await store.set({toolDrafts})
   });return null
  }
  if(message.type==='DRAFT'){await change(async latest=>{if(Object.prototype.hasOwnProperty.call(message,'owner')&&message.owner!==(latest.draftOwner??null))throw new Error('工作区已切换，请重新打开侧栏');await store.set({draft:message.draft})});return null}
  if(message.type==='PENDING_CAPTURE'){await change(async()=>{await store.set({pendingCapture:message.capture})});return null}
  if(message.type==='CONSUME_CAPTURE'){let consumed=false;await change(async latest=>{if(!message.id||latest.pendingCapture?.id!==message.id)return;await store.remove('pendingCapture');consumed=true});return consumed}
  if(message.type==='SITES'){
   const {sites,connection}=await state();if(!connection?.token)throw new Error('请先登录')
   if(await nativeCache.status())return siteOptions(await api('/api/websites?view=extension','GET',undefined,Boolean(message.force)))
   if(!message.force&&sites?.origin===connection.origin&&Date.now()-sites.saved_at<5*60000){
    const items=siteOptions(sites.items)

    return items
   }
   const version=generation,flightKey=connection.token+'|'+version+'|sites'
   if(inFlight.has(flightKey))return inFlight.get(flightKey)
   const pending=(async()=>{const items=siteOptions(await api('/api/websites?view=extension'));await change(async latest=>{if(latest.connection?.token!==connection.token||generation!==version)throw new Error('资料已变化，请重新读取');await store.set({sites:{origin:connection.origin,saved_at:Date.now(),items}})});return items})()
   inFlight.set(flightKey,pending);try{return await pending}finally{inFlight.delete(flightKey)}
  }
  if(message.type==='API')return api(message.path,message.method,message.body)
  if(message.type==='CAPTURE_GSC_QUERIES'||message.type==='CAPTURE_SITE_SEARCH'||message.type==='CAPTURE_GSC'||message.type==='CAPTURE_PAGE'||message.type==='CAPTURE_TEXT'||message.type==='CAPTURE_RENEWAL'||message.type==='CAPTURE_COUNTS'){
   const [tab]=await activeTab(message);if(!tab?.id)throw new Error('未找到当前标签页')
   if(message.expectedPage&&(message.expectedPage.tabId!==tab.id||message.expectedPage.url!==(tab.url||'')))throw new Error('当前页面已变化，请重新读取')
   if(!tab.url)throw new Error(pageAccessMessage)
   if(!/^https?:\/\//.test(tab.url))throw new Error('此页面不支持读取，请切换普通网页或直接粘贴内容')
   try{
    if(message.type==='CAPTURE_SITE_SEARCH'){
     if(!siteSearchTarget(tab.url))throw new Error('请打开 Google 的 site:域名 网页搜索')
     await browser.scripting.executeScript({target:{tabId:tab.id},files:['site-search-reader.js']})
     await verifyPage(message,tab)
    }
    const result=await browser.scripting.executeScript({target:{tabId:tab.id},...(message.type==='CAPTURE_RENEWAL'?{args:[renewalColumnPatterns]}:{}),...(message.type==='CAPTURE_GSC'?{args:[(message.daily===undefined?['date','day'].includes(new URL(tab.url).searchParams.get('breakdown')||''):message.daily)?'daily':'pages']}:{}),func:message.type==='CAPTURE_GSC_QUERIES'?readGscQueries:message.type==='CAPTURE_SITE_SEARCH'?()=>((globalThis as any).__dmSiteSearch?.()):message.type==='CAPTURE_GSC'?readGscPage:message.type==='CAPTURE_COUNTS'?readContentCounts:message.type==='CAPTURE_RENEWAL'?readRenewalPage:()=>({title:document.title,heading:document.querySelector('h1')?.innerText||'',url:location.href,text:window.getSelection()?.toString()||'',visible_text:document.body.innerText.slice(0,100000)})})
    await verifyPage(message,tab)
    if(!result[0]?.result)throw new Error('页面未返回可识别内容');if(result[0].result.error)throw new Error(result[0].result.error);return result[0].result
   }catch(error){const detail=error instanceof Error?error.message:String(error);throw new Error(/Cannot access contents|permission to access|Missing host permission/i.test(detail)?pageAccessMessage:detail)}
  }
  throw new Error('未知操作')
 }
 const outbox=createPromptOutbox(store,handle)
 browser.alarms?.onAlarm?.addListener((alarm:any)=>{if(alarm.name==='domain-manager-prompt-outbox')void outbox.flush().catch(()=>{})})
 void browser.alarms?.create?.('domain-manager-prompt-outbox',{periodInMinutes:5})
 browser.runtime?.onStartup?.addListener(()=>{void outbox.flush().catch(()=>{})})
 return async(input:unknown)=>{
  const message=readBridgeRequest(input)
  if(message.type==='PROMPT_WRITE'&&['POST','PATCH','DELETE'].includes(message.method||'')&&/^\/api\/prompts(?:\/-?\d+)?$/.test(message.path)){
   const saved=await outbox.enqueue(message);void outbox.flush().catch(()=>{});return saved
  }
  if(message.type==='PROMPT_LIBRARY'){
   if(message.localOnly){const pending=await outbox.overlay(null);if(pending.pending_count)return pending;const base=await handle(message),local=await outbox.overlay(base);return !base&&!local.items.length&&!local.pending_count?null:local}
   void outbox.flush().catch(()=>{})
   try{return await outbox.overlay(await handle(message))}catch(error){const local=await outbox.overlay(null);if(local.pending_count)return {...local,sync_error:(error as Error).message};throw error}
  }
  return handle(message)
 }

}
