<template>
 <section aria-label="搜索已有提示词" class="prompt-library">
  <ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
  <form class="prompt-toolbar" aria-label="搜索提示词" @submit.prevent>
   <IconButton :icon="favorite?'star-filled':'star'" label="只看收藏" :aria-pressed="favorite" @click="favorite=!favorite" />
   <label for="prompt-search" class="sr-only">搜索提示词</label><input id="prompt-search" name="q" type="search" v-model="q" maxlength="1000" placeholder="标题、分类或正文" />
   <IconButton icon="refresh" label="同步提示词" :description="readAt" :disabled="busy" @click="refresh(true)" />
   <IconButton :icon="adding?'minus':'plus'" label="添加提示词" :aria-expanded="adding" aria-controls="prompt-add-form" :disabled="busy" @click="emit('add')" />
  </form>
  <slot />
  <p class="prompt-sync hint" role="status" :title="readAt">{{ busy?'正在核对云端版本…':syncFailed?'同步失败，当前显示本地副本':snapshot?'本地 '+snapshot.items.length+' 条'+(filtered.length!==snapshot.items.length?' · 匹配 '+filtered.length+' 条':''):'尚未同步提示词' }}</p>
  <p v-if="snapshot&&!filtered.length" class="hint">{{ snapshot.items.length?'没有匹配的提示词':'暂无提示词，点击上方加号添加' }}</p>
  <table v-if="filtered.length" class="prompt-list" aria-label="本地提示词列表"><thead><tr><th scope="col">序号</th><th scope="col" :aria-sort="sort==='category'?'ascending':'none'"><button type="button" @click="sort='category'">分类<span v-if="sort==='category'" aria-hidden="true"> ↑</span></button></th><th scope="col" :aria-sort="sort==='title'?'ascending':'none'"><button type="button" @click="sort='title'">提示词<span v-if="sort==='title'" aria-hidden="true"> ↑</span></button></th><th scope="col"><span class="sr-only">复制正文</span></th></tr></thead><tbody>
   <tr v-for="(item,index) in filtered" :key="item.id"><td>{{ index+1 }}</td><td><span :title="item.category_name||'未分类'">{{ item.category_name||'未分类' }}</span></td><td><button type="button" class="prompt-title" :aria-label="(item.category_name||'未分类')+' · '+item.title" :title="item.title" @click="selectedId=selectedId===item.id?null:item.id"><ActionIcon v-if="item.is_favorite" name="star-filled" />{{ item.title }}</button></td><td><IconButton icon="copy" :label="'复制正文：'+item.title" @click="copy(item)" /></td></tr>
  </tbody></table>
  <div v-if="selected" class="prompt-original"><div class="section-heading"><h3>{{ selected.title }}</h3><div class="inline"><IconButton :icon="selected.is_favorite?'star-filled':'star'" :label="selected.is_favorite?'取消收藏':'收藏'" :aria-pressed="Boolean(selected.is_favorite)" :disabled="busy" @click="toggle(selected)" /><IconButton icon="copy" label="复制原文" @click="copy(selected)" /><IconButton icon="close" label="关闭提示词原文" @click="selectedId=null" /></div></div><label for="library-body">提示词原文</label><textarea id="library-body" name="content" :value="selected.content" rows="6" readonly /></div>
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import type {LocalPromptLibrary,Prompt} from '../../shared/prompts'
import ErrorNotice from './components/ErrorNotice.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
defineProps<{adding:boolean}>()
const emit=defineEmits<{busy:[value:boolean];add:[]}>()
const q=ref(''),favorite=ref(false),sort=ref<'category'|'title'>('category'),selectedId=ref<number|null>(null)
const busy=ref(false),error=ref(''),notice=ref(''),snapshot=ref<LocalPromptLibrary|null>(null),syncFailed=ref(false)
const {loadDraft,flushDraft}=useToolDraft('prompts:global',()=>({version:1,q:q.value,favorite:favorite.value,sort:sort.value,selectedId:selectedId.value}),saved=>{q.value=saved.q||'';favorite.value=Boolean(saved.favorite);sort.value=saved.sort==='title'?'title':'category';selectedId.value=saved.selectedId??null},error)
const selected=computed(()=>snapshot.value?.items.find(item=>item.id===selectedId.value))
const filtered=computed(()=>{
 const term=q.value.trim().toLocaleLowerCase()
 return (snapshot.value?.items||[]).filter(item=>(!favorite.value||item.is_favorite)&&(!term||[item.title,item.category_name||'',item.content].some(value=>value.toLocaleLowerCase().includes(term)))).sort((first,second)=>(sort.value==='category'?(first.category_name||'未分类').localeCompare(second.category_name||'未分类','zh-CN'):0)||first.title.localeCompare(second.title,'zh-CN')||first.id-second.id)
})
const readAt=computed(()=>snapshot.value?snapshot.value.checked_at?'上次核对 '+new Date(snapshot.value.checked_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'本地内容已更新，待核对云端版本':'同步完整标题、分类和正文')
let alive=true,timer:ReturnType<typeof setTimeout>|undefined
const schedule=()=>{clearTimeout(timer);if(alive&&document.visibilityState!=='hidden')timer=setTimeout(()=>{void refresh()},300000)}
const refresh=async(force=false)=>{
 if(busy.value)return
 busy.value=true;emit('busy',true);error.value=''
 try{const value=await rpc({type:'PROMPT_LIBRARY',force});if(alive){snapshot.value=value;syncFailed.value=false}}
 catch(cause){if(alive){syncFailed.value=true;error.value='提示词同步失败，'+(snapshot.value?'保留本地副本：':'请重试：')+(cause as Error).message}}
 finally{busy.value=false;emit('busy',false);schedule()}
}
const copy=async(item:Prompt)=>{try{await navigator.clipboard.writeText(item.content);notice.value='正文已复制'}catch(cause){selectedId.value=item.id;error.value='复制失败，可从原文手动复制：'+(cause as Error).message}}
const toggle=async(item:Prompt)=>{
 if(busy.value)return
 busy.value=true;emit('busy',true);error.value=''
 try{await rpc({type:'API',path:'/api/prompts/'+item.id,method:'PATCH',body:{is_favorite:!item.is_favorite}});if(snapshot.value)snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});notice.value='收藏状态已更新'}
 catch(cause){error.value=(cause as Error).message}
 finally{busy.value=false;emit('busy',false)}
}
declare const chrome:any
const changed=(changes:Record<string,unknown>,area:string)=>{if(area==='local'&&(changes.promptLibrary||changes.draftOwner||changes.connection))void rpc({type:'PROMPT_LIBRARY',localOnly:true}).then(value=>{if(alive)snapshot.value=value}).catch(()=>{if(alive)snapshot.value=null})}
const visibility=()=>{if(document.visibilityState==='hidden')clearTimeout(timer);else void refresh()}
onMounted(()=>{document.addEventListener('visibilitychange',visibility);chrome.storage.onChanged.addListener(changed);void(async()=>{try{await loadDraft();if(!alive)return;snapshot.value=await rpc({type:'PROMPT_LIBRARY',localOnly:true});if(alive)await refresh(true)}catch(cause){if(alive)error.value=(cause as Error).message}})()})
onBeforeUnmount(()=>{alive=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);chrome.storage.onChanged.removeListener(changed)})
defineExpose({flushDraft,refresh})
</script>
