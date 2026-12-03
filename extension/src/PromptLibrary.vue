<template>
 <section aria-label="搜索已有提示词"><h1>提示词</h1><ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
 <form aria-label="搜索提示词" @submit.prevent="search(1)"><label for="prompt-search">搜索提示词</label><div class="inline"><input id="prompt-search" name="q" type="search" v-model="q" maxlength="1000" placeholder="标题、分类或正文" /><IconButton icon="search" label="搜索" type="submit" :disabled="busy" /><IconButton icon="refresh" label="刷新搜索结果" :description="readAt" :disabled="busy" @click="search(page,true)" /></div><div class="library-filters"><label class="check"><input type="checkbox" name="favorite" v-model="favorite" :disabled="busy" @change="search(1)" />只看收藏</label><span v-if="total!==null" class="hint">共 {{ total }} 条</span></div></form>
 <p v-if="busy" class="hint" role="status">正在读取提示词…</p><p v-else-if="total===0" class="hint">没有匹配的提示词</p>
 <article v-for="item in items" :key="item.id" class="library-item"><div class="inline"><button type="button" class="prompt-title" :aria-label="(item.category_name||'未分类')+' · '+item.title" @click="preview(item.id)" :disabled="busy"><span class="prompt-category">{{ item.category_name || '未分类' }}</span>{{ item.title }}</button><IconButton :icon="item.is_favorite?'star-filled':'star'" :label="item.is_favorite?'取消收藏':'收藏'" :aria-pressed="Boolean(item.is_favorite)" :disabled="busy" @click="toggle(item)" /></div><p class="hint">{{ item.excerpt }}</p></article>
 <div v-if="total!==null&&(total>20||page>1)" class="prompt-pagination"><IconButton icon="left" label="上一页" :disabled="busy||page<=1" @click="search(page-1)" /><span>{{ page }} / {{ Math.max(1,Math.ceil(total/20)) }}</span><IconButton icon="right" label="下一页" :disabled="busy||page*20>=total" @click="search(page+1)" /></div>
 <div v-if="selected" class="prompt-original"><div class="section-heading"><h3>{{ selected.title }}</h3><IconButton icon="copy" label="复制原文" @click="copy" /></div><label for="library-body">提示词原文</label><textarea id="library-body" name="content" :value="selected.content" rows="6" readonly /></div></section>
</template>
<script setup lang="ts">
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import ErrorNotice from './components/ErrorNotice.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import {onMounted,ref} from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
const q=ref(''),favorite=ref(false),busy=ref(false),error=ref(''),notice=ref(''),items=ref<any[]>([]),total=ref<number|null>(null),page=ref(1),selected=ref<any>(null),readAt=ref('');let submitted={q:'',favorite:false}
const emit=defineEmits<{busy:[value:boolean]}>()
const {loadDraft,flushDraft}=useToolDraft('prompts:global',()=>({version:1,q:q.value,favorite:favorite.value,items:items.value,total:total.value,page:page.value,selected:selected.value,readAt:readAt.value,submitted}),saved=>{
 if(saved.version!==1)return
 q.value=saved.q||'';favorite.value=Boolean(saved.favorite);items.value=saved.items||[];total.value=saved.total??null;page.value=saved.page||1;selected.value=saved.selected||null;readAt.value=saved.readAt||'';submitted=saved.submitted||{q:q.value,favorite:favorite.value}
},error)
defineExpose({flushDraft})
const run=async(fn:()=>Promise<void>)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const readSearch=async(next:number,force=false)=>{const data=await rpc({type:'PROMPTS',...submitted,page:next,force});items.value=data.items;total.value=data.total;page.value=next;selected.value=null;readAt.value=(force?'已刷新 · ':'本次显示（可能使用缓存）· ')+new Date().toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai'})}
const search=(next=1,force=false)=>run(async()=>{if(next===1)submitted={q:q.value,favorite:favorite.value};await readSearch(next,force)})
const preview=(id:number)=>run(async()=>{selected.value=await rpc({type:'PROMPT',id})})
const toggle=(item:any)=>run(async()=>{await rpc({type:'API',path:`/api/prompts/${item.id}`,method:'PATCH',body:{is_favorite:!item.is_favorite}});item.is_favorite=item.is_favorite?0:1;if(submitted.favorite){items.value=items.value.filter(row=>row.id!==item.id);total.value=Math.max(0,(total.value||0)-1);if(!items.value.length&&page.value>1)await readSearch(Math.max(1,Math.min(page.value-1,Math.ceil(total.value/20))))}notice.value='收藏状态已更新'})
const copy=()=>run(async()=>{if(!selected.value)return;try{await navigator.clipboard.writeText(selected.value.content);notice.value='原文已复制'}catch(cause){throw new Error('复制失败，可选择原文手动复制：'+(cause as Error).message)}})
const refreshCurrent=async()=>{if(selected.value)selected.value=await rpc({type:'PROMPT',id:selected.value.id});else if(total.value!==null)await readSearch(page.value)}
const cacheKey=()=>{if(selected.value)return 'prompt:'+selected.value.id;const query=new URLSearchParams({q:submitted.q,page:String(page.value),page_size:'20'});if(submitted.favorite)query.set('favorite','1');return 'prompts:'+query}
onMounted(()=>{void run(async()=>{await loadDraft();await refreshCurrent()})})

useVisibleRefresh(()=>run(refreshCurrent),300000,()=>rpc({type:'CACHE_DEADLINE',keys:[cacheKey()]}))
</script>
