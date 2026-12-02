import {onBeforeUnmount,ref,watch,type Ref} from 'vue'
import {rpc} from './rpc'
import {requireDraftVersion} from './draft-format'

// Keep the latest unsaved value after a storage failure; transitions explicitly flush it.
export function createDraftWriter<T>(write:(value:T)=>Promise<unknown>,onError:(error:Error)=>void){
 let revision=0,saved=0,value:T,pending:Promise<void>|null=null
 const flush=():Promise<void>=>{
  if(pending)return pending
  if(saved===revision)return Promise.resolve()
  pending=(async()=>{while(saved!==revision){const target=revision,snapshot=value;await write(snapshot);saved=target}})().catch(error=>{onError(error);throw error}).finally(()=>{pending=null})
  return pending
 }
 return {update(next:T){value=JSON.parse(JSON.stringify(next));revision++;void flush().catch(()=>{})},flush}
}

export function useToolDraft(key:string,source:()=>unknown,restore:(value:any)=>void,error:Ref<string>){
 const ready=ref(false)
 let owner:string|null=null,alive=true,loading:Promise<void>|null=null
 const writer=createDraftWriter(value=>rpc({type:'TOOL_DRAFT',key,value,owner}),()=>{if(alive)error.value='本机草稿保存失败，请保留当前工具并重试'})
 watch(source,()=>{if(ready.value)writer.update(source())},{deep:true,flush:'sync'})
 const loadDraft=()=>{
  if(ready.value)return Promise.resolve()
  if(loading)return loading
  loading=(async()=>{const saved=await rpc({type:'TOOL_DRAFT',key,withOwner:true});if(!alive)return;owner=saved.owner;if(saved.value!=null){const version=(source() as any)?.version;if(version!==undefined)requireDraftVersion(saved.value,version);restore(saved.value);}ready.value=true})().finally(()=>{loading=null})
  return loading
 }
 const flushDraft=async()=>{try{if(loading)await loading;if(!ready.value)await loadDraft();await writer.flush()}catch{throw new Error('本机草稿保存失败，请保留当前工具并重试')}}
 onBeforeUnmount(()=>{alive=false})
 return {ready,loadDraft,flushDraft}
}
