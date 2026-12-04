import {validatePromptFields,validatePromptBody} from '../../shared/prompts'
export const copyPromptCategory=(items:any[],category:string)=>items.filter(p=>!category||(p.category_name||'未分类')===category).sort((a,b)=>(a.category_name||'未分类').localeCompare(b.category_name||'未分类','zh-CN')||a.title.localeCompare(b.title,'zh-CN')).map(p=>`分类：${p.category_name||'未分类'}　提示词标题：${p.title}\n提示词正文：\n${p.content}`).join('\n\n')
export function createPromptOutbox(store:any,send:(message:any)=>Promise<any>){
 let chain=Promise.resolve(),flushing:Promise<void>|undefined
 const locked=<T>(fn:()=>Promise<T>):Promise<T>=>{const next=chain.then(fn);chain=next.then(()=>{},()=>{});return next}
 const state=async()=>{const d=await store.get(['draftOwner','connection','promptOutboxes','promptLibrary']);if(!d.connection?.token||!d.draftOwner)throw Error('请先登录');return d}
 const bucket=(d:any)=>d.promptOutboxes?.[d.draftOwner]||{queue:[],confirmed:{}}
 const save=async(d:any,b:any)=>store.set({promptOutboxes:{...d.promptOutboxes,[d.draftOwner]:b}})
 const overlay=async(base:any)=>locked(async()=>{const d=await state(),b=bucket(d),items=new Map<number,any>((base?.items||d.promptLibrary?.owner===d.draftOwner&&d.promptLibrary.items||[]).map((p:any)=>[p.id,p]));for(const [id,p]of Object.entries(b.confirmed)){const remote=items.get(Number(id));if(base&&((p===null&&!remote)||(p&&remote&&JSON.stringify(p)===JSON.stringify(remote)||p&&remote&&Date.parse(remote.updated_at)>Date.parse((p as any).updated_at))))delete b.confirmed[id];else p===null?items.delete(Number(id)):items.set(Number(id),p)}for(const op of b.queue)op.method==='DELETE'?items.delete(op.id):items.set(op.id,op.item);return {...base,version:1,owner:d.draftOwner,items:[...items.values()],pending_count:b.queue.length,sync_error:b.error||''}})
 const enqueue=(message:any)=>locked(async()=>{
  const d=await state(),b=bucket(d),method=message.method,id=Number(message.path.split('/').pop()),now=new Date().toISOString()
  let item:any
  if(method==='POST'){const fields=validatePromptFields(message.body);const localId=-Date.now()-Math.floor(Math.random()*1000);item={...fields,category_name:fields.category_name||null,id:localId,category_id:null,is_favorite:0,created_at:now,updated_at:now}}
  else{const pending=[...b.queue].reverse().find((op:any)=>op.id===id),existing=pending?.item||b.confirmed[id]||d.promptLibrary?.items?.find((p:any)=>p.id===id)||message.localItem;if(!existing)throw Error('本地提示词不存在，请先同步');item={...existing};if(method==='PATCH'){if('content' in message.body){const fields=validatePromptBody(message.body);item.content=fields.content}else if(typeof message.body.is_favorite==='boolean')item.is_favorite=Number(message.body.is_favorite);else throw Error('提示词修改无效');item.updated_at=now}else if(method!=='DELETE')throw Error('提示词操作无效')}
  if(b.blocked){const failed=b.queue[0];if(failed?.id===item.id&&method==='DELETE'){b.queue=[];b.blocked=false}else throw Error('存在同步冲突，请先导出本地内容并核对云端，待同步内容已保留')}
  const op={key:crypto.randomUUID(),id:item.id,method,body:message.body,item};b.queue.push(op);b.error='';await save(d,b);return {...item,local_saved:true}
 })
 const flush=async()=>{if(flushing)return flushing;flushing=(async()=>{for(let i=0;i<50;i++){
  const d=await state(),owner=d.draftOwner,token=d.connection.token,b=bucket(d),op=b.queue[0];if(!op||b.blocked)return
  try{
   let result:any
   try{result=await send({type:'API',path:op.method==='POST'?'/api/prompts':'/api/prompts/'+op.id,method:op.method,body:op.body})}catch(e){const error=e as any;if(op.method==='POST'&&error.data?.existing_id){const existing=await send({type:'API',path:'/api/prompts/'+error.data.existing_id});if(existing.title===op.item.title&&(existing.category_name||'')===(op.item.category_name||'')&&existing.content===op.item.content)result=existing;else throw e}else if(op.method==='DELETE'&&/不存在/.test(error.message))result=null;else throw e}
   await locked(async()=>{const latest=await state();if(latest.draftOwner!==owner||latest.connection.token!==token)return;const current=bucket(latest);if(current.queue[0]?.key!==op.key)return;current.queue.shift();delete current.confirmed[op.id];current.confirmed[result?.id||op.id]=op.method==='DELETE'?null:result;if(op.method==='POST')for(const queued of current.queue)if(queued.id===op.id){queued.id=result.id;queued.item.id=result.id}current.error='';await save(latest,current)})
   const latest=await state();if(latest.draftOwner!==owner||latest.connection.token!==token)return
  }catch(e){await locked(async()=>{const latest=await state();if(latest.draftOwner!==owner)return;const current=bucket(latest);current.error=(e as Error).message;current.blocked=/变化|同名|不存在|无效/.test(current.error);await save(latest,current)});return}
 }})().finally(()=>{flushing=undefined});return flushing}
 return {enqueue,overlay,flush}
}
