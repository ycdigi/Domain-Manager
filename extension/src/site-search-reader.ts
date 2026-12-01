import {siteSearchTarget,searchEstimate} from '../../shared/site-search'
export function readSiteSearch(){
 const target=siteSearchTarget(location.href)
 if(!target)return {error:'请打开 Google 的 site:域名 网页搜索'}
 const visible=(node:HTMLElement)=>Boolean(node.getClientRects().length)&&getComputedStyle(node).visibility!=='hidden'
 const stats=Array.from(document.querySelectorAll<HTMLElement>('#result-stats,#resultStats,[role="menu"],[role="menuitem"]')).filter(visible)
 let count:number|null=null
 for(const node of stats){count=searchEstimate(node.innerText);if(count!==null)break}
 // Google's Tools popover sometimes has no ARIA role; only inspect its result-count line.
 if(count===null){const line=document.body.innerText.split('\n').find(line=>/^(?:Page \d+ of )?(?:About |about )?[\d,. ]+ results?\s*\(/.test(line.trim()));if(line)count=searchEstimate(line)}
 if(count===null){const empty=document.querySelector<HTMLElement>('#topstuff');if(empty&&visible(empty)&&/(?:did not match any documents|找不到和您的查询|找不到和您的查詢|未找到与.*相符)/i.test(empty.innerText))count=0}
 if(count===null)return {error:'未显示结果数量，可展开 Google「工具」后自动读取'}
 return {domain:target.domain,query:target.query,estimated_count:count,source_url:location.href,captured_at:new Date().toISOString()}
}
