<template>
 <section aria-label="搜索已有提示词" class="prompt-library">
  <ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
  <form class="prompt-toolbar" aria-label="搜索提示词" @submit.prevent>
   <IconButton :icon="favorite?'star-filled':'star'" label="只看收藏" :aria-pressed="favorite" @click="favorite=!favorite" />
   <label for="prompt-search" class="sr-only">搜索提示词</label><input id="prompt-search" name="q" type="search" v-model="q" maxlength="1000" placeholder="标题、分类或正文" />
   <IconButton icon="refresh" label="同步提示词" :description="readAt" :disabled="busy" @click="refresh(true)" />
   <IconButton :icon="adding?'minus':'plus'" label="添加提示词" :aria-expanded="adding" aria-controls="prompt-add-form" :disabled="busy" @click="emit('add')" />
  </form>
  <slot /><p v-if="snapshot?.pending_count" class="hint" role="status">已保存本地 · 待同步 {{ snapshot.pending_count }} 条<template v-if="snapshot.sync_error"> · {{ snapshot.sync_error }}</template></p>
  <p class="prompt-sync hint" role="status" :title="readAt">{{ busy?'正在核对云端版本…':syncFailed?'同步失败，当前显示本地副本':snapshot?'本地 '+snapshot.items.length+' 条'+(filtered.length!==snapshot.items.length?' · 匹配 '+filtered.length+' 条':''):'尚未同步提示词' }}</p>
  <p v-if="snapshot&&!filtered.length" class="hint">{{ snapshot.items.length?'没有匹配的提示词':'暂无提示词，点击上方加号添加' }}</p>
  <table v-if="filtered.length" class="prompt-list" aria-label="本地提示词列表"><thead><tr><th scope="col">ID</th><th scope="col" :aria-sort="sort==='category'?'ascending':'none'"><button type="button" @click="sort='category'">分类<span v-if="sort==='category'" aria-hidden="true"> ↑</span></button></th><th scope="col" :aria-sort="sort==='title'?'ascending':'none'"><button type="button" @click="sort='title'">提示词<span v-if="sort==='title'" aria-hidden="true"> ↑</span></button></th><th scope="col"><div class="prompt-category-tools"><IconButton icon="copy" label="复制所选分类全部提示词" @click="copyCategory" /><select v-model="category" aria-label="筛选提示词分类"><option value="">全部分类</option><option v-for="name in categories" :key="name" :value="name">{{ name }}</option></select></div></th></tr></thead><tbody>
   <template v-for="item in filtered" :key="item.id">
    <tr class="prompt-entry" :data-expanded="selectedId===item.id"><td :title="'ID '+item.id">{{ item.id<0?'本地':item.id }}</td><td><span :title="item.category_name||'未分类'">{{ item.category_name||'未分类' }}</span></td><th scope="row"><button type="button" class="prompt-title" :aria-label="itemLabel(item)" :title="item.title" :aria-expanded="selectedId===item.id" :aria-controls="'prompt-original-'+item.id" @click="toggleBody(item.id)">{{ item.title }}</button></th><td><div class="prompt-actions">
     <IconButton :icon="item.is_favorite?'star-filled':'star'" :label="(item.is_favorite?'取消收藏：':'收藏：')+itemLabel(item)" :aria-pressed="Boolean(item.is_favorite)" :disabled="busy" @click="toggle(item)" />
     <IconButton icon="copy" :label="'复制正文：'+itemLabel(item)" @click="copy(item)" />
     <IconButton :icon="selectedId===item.id?'close':'work'" :label="(selectedId===item.id?'收起正文：':'修改正文：')+itemLabel(item)" :aria-expanded="selectedId===item.id" :aria-controls="'prompt-original-'+item.id" @click="toggleBody(item.id)" />
     <IconButton icon="delete" :label="'删除提示词：'+itemLabel(item)" :disabled="busy" @click="confirmDelete(item)" />
    </div></td></tr>
    <tr v-if="selectedId===item.id" class="prompt-body-row"><td colspan="4"><form :id="'prompt-original-'+item.id" class="prompt-original" :aria-label="'修改正文：'+itemLabel(item)" @submit.prevent="saveBody(item)"><label :for="'library-body-'+item.id" class="sr-only">提示词原文</label><div class="prompt-body-field" :data-content="bodyText(item)"><textarea :id="'library-body-'+item.id" name="content" :value="bodyText(item)" rows="6" spellcheck="false" :disabled="busy" @input="editBody(item,($event.target as HTMLTextAreaElement).value)" /></div><div v-if="edits[item.id]" class="prompt-edit-actions"><button type="button" :disabled="busy" @click="delete edits[item.id]">取消修改</button><button type="submit" class="primary" :disabled="busy">保存正文</button></div></form></td></tr>
   </template>
  </tbody></table>
  <dialog ref="deleteDialog" class="bindings-dialog" aria-labelledby="prompt-delete-title" @close="finishDelete"><h1 id="prompt-delete-title">删除提示词</h1><p>{{ deleting?.title }}</p><p class="hint">确认从云端和本机删除？<template v-if="deleting&&edits[deleting.id]">这条提示词还有未保存的正文修改。</template></p><form method="dialog"><div class="inline"><button value="cancel" autofocus>取消</button><button value="delete"><ActionIcon name="delete" />确认删除</button></div></form></dialog>
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import type {LocalPromptLibrary,Prompt} from '../../shared/prompts'
import {copyPromptCategory} from './prompt-outbox'
import {promptBodyText,validatePromptBody} from '../../shared/prompts'
import ErrorNotice from './components/ErrorNotice.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
defineProps<{adding:boolean}>()
const emit=defineEmits<{busy:[value:boolean];add:[]}>()
const category=ref('')
const categories=computed(()=>[...new Set((snapshot.value?.items||[]).map(p=>p.category_name||'未分类'))].sort((a,b)=>a.localeCompare(b,'zh-CN')))
const q=ref(''),favorite=ref(false),sort=ref<'category'|'title'>('category'),selectedId=ref<number|null>(null)
const busy=ref(false),error=ref(''),notice=ref(''),snapshot=ref<(LocalPromptLibrary&{pending_count?:number;sync_error?:string})|null>(null),syncFailed=ref(false)
const edits=ref<Record<number,{original:string;content:string}>>({})
const deleteDialog=ref<HTMLDialogElement>(),deleting=ref<Prompt|null>(null)
const confirmDelete=(item:Prompt)=>{if(busy.value)return;deleting.value=item;emit('busy',true);deleteDialog.value?.showModal()}
const finishDelete=async()=>{
 const dialog=deleteDialog.value,item=deleting.value,confirmed=dialog?.returnValue==='delete';if(dialog)dialog.returnValue='';deleting.value=null
 if(!confirmed||!item){emit('busy',false);return}
 busy.value=true;error.value='';notice.value=''
 try{await flushDraft();await rpc({type:'PROMPT_WRITE',path:'/api/prompts/'+item.id,method:'DELETE'});delete edits.value[item.id];if(selectedId.value===item.id)selectedId.value=null;await flushDraft();snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});notice.value='提示词已在本地删除，后台同步云端'}
 catch(cause){error.value=(cause as Error).message}
 finally{busy.value=false;emit('busy',false)}
}
const {loadDraft,flushDraft}=useToolDraft('prompts:global',()=>({version:1,q:q.value,favorite:favorite.value,sort:sort.value,selectedId:selectedId.value,edits:edits.value}),saved=>{q.value=saved.q||'';favorite.value=Boolean(saved.favorite);sort.value=saved.sort==='title'?'title':'category';selectedId.value=saved.selectedId??null;edits.value=saved.edits||{}},error)
const itemLabel=(item:Prompt)=>(item.category_name||'未分类')+' · '+item.title
const bodyText=(item:Prompt)=>edits.value[item.id]?.content??promptBodyText(item.content)
const toggleBody=(id:number)=>{selectedId.value=selectedId.value===id?null:id}
const editBody=(item:Prompt,content:string)=>{const original=edits.value[item.id]?.original??item.content;if(content===original||content===promptBodyText(original))delete edits.value[item.id];else edits.value[item.id]={original,content};notice.value=''}
const saveBody=async(item:Prompt)=>{
 const edit=edits.value[item.id];if(!edit||busy.value)return
 busy.value=true;emit('busy',true);error.value=''
 try{
  await rpc({type:'PROMPT_WRITE',path:'/api/prompts/'+item.id,method:'PATCH',body:validatePromptBody({content:edit.content,expected_content:edit.original})})
  delete edits.value[item.id];snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});notice.value='正文已保存本地，后台同步云端'
 }catch(cause){error.value=(cause as Error).message}
 finally{busy.value=false;emit('busy',false)}
}
const filtered=computed(()=>{
 const term=q.value.trim().toLocaleLowerCase()
 return (snapshot.value?.items||[]).filter(item=>(!category.value||(item.category_name||'未分类')===category.value)&&(!favorite.value||item.is_favorite)&&(!term||[item.title,item.category_name||'',item.content].some(value=>value.toLocaleLowerCase().includes(term)))).sort((first,second)=>(sort.value==='category'?(first.category_name||'未分类').localeCompare(second.category_name||'未分类','zh-CN'):0)||first.title.localeCompare(second.title,'zh-CN')||first.id-second.id)
})
const readAt=computed(()=>snapshot.value?snapshot.value.checked_at?'上次核对 '+new Date(snapshot.value.checked_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'本地内容已更新，待核对云端版本':'同步完整标题、分类和正文')
let alive=true
const refresh=async(force=false)=>{
 if(busy.value)return
 busy.value=true;emit('busy',true);error.value=''
 try{const value=await rpc({type:'PROMPT_LIBRARY',force});if(alive){snapshot.value=value;syncFailed.value=false}}
 catch(cause){if(alive){syncFailed.value=true;error.value='提示词同步失败，'+(snapshot.value?'保留本地副本：':'请重试：')+(cause as Error).message}}
 finally{busy.value=false;emit('busy',false)}
}
const copyCategory=async()=>{try{const text=copyPromptCategory(snapshot.value?.items||[],category.value);if(!text)throw Error('该分类没有提示词');await navigator.clipboard.writeText(text);notice.value='所选分类全部提示词已复制（不受搜索或收藏筛选影响）'}catch(e){error.value=(e as Error).message}}
const copy=async(item:Prompt)=>{try{await navigator.clipboard.writeText(bodyText(item));notice.value='正文已复制'}catch(cause){selectedId.value=item.id;error.value='复制失败，可从原文手动复制：'+(cause as Error).message}}
const toggle=async(item:Prompt)=>{
 if(busy.value)return
 busy.value=true;emit('busy',true);error.value=''
 try{await rpc({type:'PROMPT_WRITE',path:'/api/prompts/'+item.id,method:'PATCH',body:{is_favorite:!item.is_favorite}});if(snapshot.value)snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});notice.value='收藏状态已更新'}
 catch(cause){error.value=(cause as Error).message}
 finally{busy.value=false;emit('busy',false)}
}
declare const chrome:any
const changed=(changes:Record<string,unknown>,area:string)=>{if(area==='local'&&(changes.promptOutboxes||changes.promptLibrary||changes.draftOwner||changes.connection))void rpc({type:'PROMPT_LIBRARY',localOnly:true}).then(value=>{if(alive)snapshot.value=value}).catch(()=>{if(alive)snapshot.value=null})}
const visibility=()=>{if(document.visibilityState!=='hidden')void refresh()}
onMounted(()=>{document.addEventListener('visibilitychange',visibility);chrome.storage.onChanged.addListener(changed);void(async()=>{try{await loadDraft();if(!alive)return;snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});if(alive)await refresh()}catch(cause){if(alive)error.value=(cause as Error).message}})()})
onBeforeUnmount(()=>{alive=false;document.removeEventListener('visibilitychange',visibility);chrome.storage.onChanged.removeListener(changed)})
const refreshLocal=async()=>{snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true})}
defineExpose({flushDraft,refresh,refreshLocal})
</script>

<style scoped>
.prompt-category-tools {display:flex;align-items:center;gap:4px;}
.prompt-category-tools select {min-width:0;max-width:120px;font-size:13px;}
</style>
