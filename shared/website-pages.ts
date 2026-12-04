export const readWebsitePages=async<T>(read:(path:string)=>Promise<T[]|{items:T[];next_cursor:string|null}>)=>{
 const items:T[]=[],seen=new Set<string>();let cursor=''
 for(;;){
  const result=await read('/api/websites?view=summary&limit=100'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
  // Compatibility with a server deployed before cursor pagination; no write is retried.
  if(Array.isArray(result))return result
  if(!result||!Array.isArray(result.items))throw new Error('网站分页响应无效')
  items.push(...result.items)
  if(!result.next_cursor)return items
  if(seen.has(result.next_cursor))throw new Error('网站分页游标重复，请刷新')
  seen.add(result.next_cursor);cursor=result.next_cursor
 }
}
