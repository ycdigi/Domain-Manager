<template>
 <section aria-label="文章库内容">
  <div class="page-actions"><label for="article-website-filter">所属网站</label><select id="article-website-filter" class="native-month-select" aria-label="所属网站" :value="websiteId" @change="filterWebsite"><option value="">全部网站</option><option v-if="websiteId&&!sites.some(site=>String(site.id)===websiteId)" :value="websiteId">网站 #{{ websiteId }}</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'无域名（网站 #'+site.id+'）' }}</option></select></div>
  <p v-if="sitesError" class="page-error" role="alert">{{ sitesError }}<UiIconButton icon="refresh" label="重试读取网站" @click="loadSites(true)" /></p>
  <p v-if="error" class="page-error" role="alert">{{ error }}<UiIconButton icon="refresh" label="重试读取列表" @click="load(true)" /></p>
  <p v-if="loading" class="page-muted" role="status">正在读取文章标题…</p>
  <div v-if="items.length" class="article-list-wrap page-panel" tabindex="0" role="region" aria-label="文章列表" :aria-busy="loading"><table class="article-table"><caption>已保存文章，点击标题读取完整原文</caption><thead><tr><th scope="col">标题</th><th scope="col">所属网站</th><th scope="col">入库日期</th></tr></thead><tbody><tr v-for="item in items" :key="item.id"><th scope="row"><button class="page-link" type="button" :aria-pressed="selectedId===item.id" @click="open(item)">{{ item.title }}</button></th><td>{{ siteName(item.website_id) }}</td><td><time :datetime="articleDate(item.created_at)">{{ articleDate(item.created_at) }}</time></td></tr></tbody></table></div>
  <p v-if="!loading&&!items.length&&!error" class="page-empty">还没有保存文章。</p>
  <el-button v-if="hasMore" :loading="loading" @click="load(false,true)">更多文章</el-button>
  <section v-if="selectedId" class="page-panel" aria-label="文章正文" :aria-busy="detailLoading">
   <p v-if="detailLoading" class="page-muted" role="status">正在读取完整正文…</p>
   <p v-if="detailError" class="page-error" role="alert">{{ detailError }}<UiIconButton icon="refresh" label="重试读取正文" @click="selectedItem&&open(selectedItem,true)" /></p>
   <template v-if="selected"><div class="panel-heading"><h2>{{ selected.title }}</h2><UiIconButton icon="copy" label="复制文章 Markdown" @click="copy" /></div><p class="page-muted">{{ siteName(selected.website_id) }} · {{ articleDate(selected.created_at) }}</p><pre>{{ selected.markdown }}</pre></template>
   <p v-if="notice" class="page-muted" role="status">{{ notice }}</p>
  </section>
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {api} from '../utils/request'
import {cachedGet,invalidateData,queryText} from '../utils/workspaceCache'
import UiIconButton from './UiIconButton.vue'
import type {WebsiteArticle,WebsiteArticleList,WebsiteArticleSummary} from '../../shared/website-articles'
import {articleDate} from '../../shared/website-articles'
const emit=defineEmits<{busy:[value:boolean]}>(),route=useRoute(),router=useRouter()
const websiteId=computed(()=>queryText(route.query.website_id)),sites=ref<{id:number;domains:string[]}[]>([]),sitesError=ref('')
const items=ref<WebsiteArticleSummary[]>([]),selected=ref<WebsiteArticle|null>(null),selectedId=ref(0),hasMore=ref(false),loading=ref(false),detailLoading=ref(false),error=ref(''),detailError=ref(''),notice=ref('')
const selectedItem=computed(()=>items.value.find(item=>item.id===selectedId.value))
const bodies=new Map<number,WebsiteArticle>()
let generation=0,detailGeneration=0,alive=true
const siteName=(id:number)=>sites.value.find(site=>site.id===id)?.domains[0]||'网站 #'+id
function resetDetail(){detailGeneration++;selected.value=null;selectedId.value=0;detailLoading.value=false;detailError.value='';notice.value=''}
async function loadSites(force=false){try{sites.value=await cachedGet('/api/websites?view=extension',force);sitesError.value=''}catch(cause){if(alive)sitesError.value='网站目录读取失败：'+(cause as Error).message}}
async function load(force=false,more=false){
 const current=++generation,before=more?items.value[items.value.length-1]?.id:undefined,query=new URLSearchParams()
 if(websiteId.value)query.set('website_id',websiteId.value)
 if(before)query.set('before',String(before))
 loading.value=true;error.value=''
 if(force){invalidateData('/api/articles');bodies.clear();resetDetail();void loadSites(true)}
 try{const result=await cachedGet<WebsiteArticleList>('/api/articles'+(query.size?'?'+query:''),force);if(!alive||current!==generation)return;items.value=more?[...items.value,...result.items.filter(item=>!items.value.some(existing=>existing.id===item.id))]:result.items;hasMore.value=result.has_more}
 catch(cause){if(alive&&current===generation)error.value=(cause as Error).message}finally{if(alive&&current===generation)loading.value=false}
}
async function open(item:WebsiteArticleSummary,force=false){
 if(detailLoading.value&&selectedId.value===item.id&&!force)return
 const current=++detailGeneration;selectedId.value=item.id;detailLoading.value=true;detailError.value='';notice.value='';selected.value=null
 try{const result=!force&&bodies.get(item.id)||await api.get<WebsiteArticle>(`/api/websites/${item.website_id}/articles/${item.id}`);if(alive&&current===detailGeneration){bodies.set(item.id,result);selected.value=result}}
 catch(cause){if(alive&&current===detailGeneration)detailError.value=(cause as Error).message}finally{if(alive&&current===detailGeneration)detailLoading.value=false}
}
async function copy(){if(!selected.value)return;try{await navigator.clipboard.writeText(selected.value.markdown);notice.value='Markdown 已复制'}catch{detailError.value='复制失败，请手动选择正文复制'}}
function filterWebsite(event:Event){void router.replace({query:{...route.query,website_id:(event.target as HTMLSelectElement).value||undefined}})}
watch(loading,value=>emit('busy',value))
watch(websiteId,()=>{items.value=[];hasMore.value=false;resetDetail();void load()},{immediate:true})
onMounted(()=>void loadSites())
onBeforeUnmount(()=>{alive=false;generation++;detailGeneration++;bodies.clear()})
defineExpose({load})
</script>
<style scoped src="../styles/workspace/articles.css"></style>
