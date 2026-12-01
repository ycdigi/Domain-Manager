// Self-contained visible-DOM reader, serialized by Chrome into the active page.
export function readContentCounts(){
 try{
 const url=new URL(location.href)
 const allowed=['post_status','paged','orderby','order','mode','post_type','m']
 const unknownFilter=[...url.searchParams.keys()].some(key=>!allowed.includes(key))
 if(!/\/wp-admin\/edit\.php$/.test(url.pathname)||unknownFilter||url.searchParams.has('m')&&url.searchParams.get('m')!=='0'||url.searchParams.has('post_type')&&url.searchParams.get('post_type')!=='post')throw new Error('自动读取仅支持未筛选的 WordPress 文章列表；其他统计请粘贴识别')
 const publish=document.querySelector('.subsubsub .publish .count')
 if(!publish||!publish.getClientRects().length)throw new Error('未找到已发布文章总数，不使用当前页行数推算')
 const raw=(publish.textContent||'').trim();if(!/^\([\d,\s]+\)$/.test(raw))throw new Error('已发布数量不是精确整数')
 const value=Number(raw.replace(/[(),\s]/g,''))
 if(!Number.isSafeInteger(value)||value<0)throw new Error('已发布数量不是精确整数')
 return {values:{article_count:value},source:'WordPress 文章列表 · 已发布总数',url:location.href}
 }catch(error){return {error:error instanceof Error?error.message:'读取统计失败'}}
}
