<template>
 <section aria-label="关键词库内容">
  <div class="page-actions"><label for="keyword-website-filter">所属网站</label><select id="keyword-website-filter" class="native-month-select" aria-label="所属网站" :value="websiteId" @change="filterWebsite"><option value="">全部网站</option><option v-if="websiteId&&!sites.some(site=>String(site.id)===websiteId)" :value="websiteId">网站 #{{ websiteId }}</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'网站 #'+site.id }}</option></select></div>
  <p v-if="sitesError" class="page-error" role="alert">{{ sitesError }}<UiIconButton icon="refresh" label="重试读取网站" @click="loadSites(true)" /></p>
  <p v-if="error" class="page-error" role="alert">{{ error }}<UiIconButton icon="refresh" label="重试读取报告" @click="load(true)" /></p>
  <p v-if="loading" role="status">正在读取报告摘要…</p>
  <p v-else-if="!items.length&&!error" class="page-empty">还没有采集关键词。</p>
  <template v-if="items.length">
   <div class="page-actions"><label for="keyword-report">采集报告</label><select id="keyword-report" v-model="selectedId" class="native-month-select" aria-label="采集报告"><option v-for="item in items" :key="item.id" :value="String(item.id)">{{ item.domain }} · {{ item.report_date }} · {{ item.country==='allByLocation'?'按国家／地区':item.country.toUpperCase() }} · {{ item.keyword_count }} 词 · #{{ item.id }}</option></select><el-button v-if="hasMore" :loading="loading" @click="load(false,true)">更多报告</el-button></div>
   <template v-if="selected">
    <p>已采集 {{ selected.keyword_count }} 个关键词 · {{ selected.page_count }} 页</p><p class="page-muted">{{ selected.domain }} · 报告 {{ selected.report_date }} · 最近保存 {{ formatTimestamp(selected.updated_at) }} · <a :href="reportUrl(selected)" target="_blank" rel="noopener noreferrer">查看来源报告</a></p>
    <p class="page-muted">这是已访问页面的去重结果，不代表全站完整关键词；跨期仅比较同范围共同词，未出现不判断新增或流失。</p>
    <form class="page-actions" @submit.prevent="readRows(true)"><label for="keyword-comparison">对照报告</label><select id="keyword-comparison" v-model="comparisonId" class="native-month-select" aria-label="对照报告"><option value="">不对比</option><option v-for="item in candidates" :key="item.id" :value="String(item.id)">{{ item.report_date }} · {{ item.keyword_count }} 词</option></select><label for="keyword-country">国家</label><input id="keyword-country" v-model="country" class="native-month-select" aria-label="国家筛选" placeholder="全部／US" maxlength="2" /><label for="keyword-search">关键词</label><input id="keyword-search" v-model="search" class="native-month-select" aria-label="筛选关键词" placeholder="搜索已采集关键词" maxlength="500" /><el-button native-type="submit">查询关键词</el-button></form>
    <p v-if="detailError" class="page-error" role="alert">{{ detailError }}<UiIconButton icon="refresh" label="重试读取关键词" @click="readRows(true)" /></p>
    <p v-if="detailLoading" role="status">正在读取关键词…</p>
    <div v-if="rows.length" class="keyword-table-scroll" tabindex="0" role="region" aria-label="关键词排名明细" :aria-busy="detailLoading"><table class="keyword-table"><caption>累计去重关键词与排名</caption><thead><tr><th scope="col">关键词</th><th scope="col">国家</th><th scope="col">排名</th><th scope="col">变化</th><th scope="col">搜索量</th><th scope="col">KD</th><th scope="col">CPC</th><th scope="col">预估流量</th><th scope="col">落地页</th></tr></thead><tbody><tr v-for="row in rows" :key="row.country+':'+row.keyword_key"><th scope="row">{{ row.keyword }}</th><td>{{ row.country.toUpperCase() }}</td><td>{{ row.position }}</td><td>{{ row.change===null?(comparisonId?'对照报告未采集':'—'):row.change>0?'↑ '+row.change:row.change<0?'↓ '+Math.abs(row.change):'不变' }}</td><td>{{ row.volume??'—' }}</td><td>{{ row.kd??'—' }}</td><td>{{ row.cpc??'—' }}</td><td>{{ row.traffic??'—' }}</td><td><a :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a><small v-if="row.previous_url&&row.previous_url!==row.url">原 URL：{{ row.previous_url }}</small></td></tr></tbody></table></div>
    <p v-else-if="!detailLoading&&!detailError" class="page-empty">没有匹配的已采集关键词。</p>
    <el-button v-if="nextCursor" :loading="detailLoading" @click="readRows(false,true)">更多关键词</el-button>
   </template>
  </template>
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {api} from '../utils/request'
import {cachedGet,invalidateData,queryText} from '../utils/workspaceCache'
import type {KeywordReport,KeywordEntry} from '../../shared/keyword-reports'
import UiIconButton from './UiIconButton.vue'
import '../../shared/keyword-table.css'
const emit=defineEmits<{busy:[value:boolean]}>(),route=useRoute(),router=useRouter()
const formatTimestamp=(value:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(value.endsWith('Z')?value:value.replace(' ','T')+'Z'))
const reportUrl=(report:KeywordReport)=>{const query=new URLSearchParams(report.scope);query.set('currentDate',report.report_date);query.set('compareDate','dontCompare');return 'https://app.ahrefs.com/site-explorer/organic-keywords?'+query}
const websiteId=computed(()=>queryText(route.query.website_id)),sites=ref<{id:number;domains:string[]}[]>([]),sitesError=ref('')
const items=ref<KeywordReport[]>([]),selectedId=ref(''),comparisonId=ref(''),hasMore=ref(false),loading=ref(false),error=ref(''),detailError=ref(''),detailLoading=ref(false),rows=ref<KeywordEntry[]>([]),nextCursor=ref(''),search=ref(''),country=ref('')
const selected=computed(()=>items.value.find(item=>String(item.id)===selectedId.value))
const candidates=computed(()=>items.value.filter(item=>selected.value&&item.domain===selected.value.domain&&item.scope===selected.value.scope&&item.website_id===selected.value.website_id&&item.report_date<selected.value.report_date))
type RowPage={report:KeywordReport;items:KeywordEntry[];next_cursor:string|null}
const bodies=new Map<string,RowPage>()
let generation=0,detailGeneration=0,alive=true
function reset(){detailGeneration++;rows.value=[];nextCursor.value='';detailError.value='';detailLoading.value=false}
async function loadSites(force=false){try{const result=await cachedGet<{id:number;domains:string[]}[]>('/api/websites?view=extension',force);if(alive){sites.value=result;sitesError.value=''}}catch(cause){if(alive)sitesError.value='网站目录读取失败：'+(cause as Error).message}}
async function load(force=false,more=false){
 const current=++generation,query=new URLSearchParams()
 if(websiteId.value)query.set('website_id',websiteId.value)
 if(more&&items.value.length)query.set('before',String(items.value[items.value.length-1]!.id))
 if(force){invalidateData('/api/keywords');bodies.clear();reset();void loadSites(true)}
 loading.value=true;error.value=''
 try{
  const result=await cachedGet<{items:KeywordReport[];has_more:boolean}>('/api/keywords'+(query.size?'?'+query:''),force)
  if(!alive||current!==generation)return
  items.value=more?[...items.value,...result.items.filter(item=>!items.value.some(old=>old.id===item.id))]:result.items;hasMore.value=result.has_more
  const first=[...items.value].sort((first,second)=>second.report_date.localeCompare(first.report_date)||second.id-first.id)[0]
  if(!items.value.some(item=>String(item.id)===selectedId.value))selectedId.value=first?String(first.id):''
  else if(force)void readRows(true)
 }catch(cause){if(alive&&current===generation)error.value=(cause as Error).message}finally{if(alive&&current===generation)loading.value=false}
}
async function readRows(force=false,more=false){
 if(!selected.value)return
 const current=++detailGeneration,item=selected.value,query=new URLSearchParams()
 if(comparisonId.value)query.set('comparison_id',comparisonId.value)
 if(search.value.trim())query.set('q',search.value.trim())
 if(country.value.trim())query.set('country',country.value.trim().toLowerCase())
 if(more&&nextCursor.value)query.set('cursor',nextCursor.value)
 const path=`/api/websites/${item.website_id}/keyword-reports/${item.id}`+(query.size?'?'+query:'')
 detailLoading.value=true;detailError.value='';if(!more){rows.value=[];nextCursor.value=''}
 try{const result=!force&&bodies.get(path)||await api.get<RowPage>(path);if(!alive||current!==detailGeneration)return;bodies.set(path,result);rows.value=more?[...rows.value,...result.items]:result.items;nextCursor.value=result.next_cursor||''}
 catch(cause){if(alive&&current===detailGeneration)detailError.value=(cause as Error).message}finally{if(alive&&current===detailGeneration)detailLoading.value=false}
}
function filterWebsite(event:Event){void router.replace({query:{website_id:(event.target as HTMLSelectElement).value||undefined}})}
let lastSelectedId=''
watch([selectedId,comparisonId],()=>{
 if(selectedId.value!==lastSelectedId){lastSelectedId=selectedId.value;search.value='';country.value='';if(comparisonId.value){comparisonId.value='';reset();return}}
 reset();void readRows()
})
watch(websiteId,()=>{generation++;items.value=[];selectedId.value='';comparisonId.value='';hasMore.value=false;bodies.clear();reset();void load()},{immediate:true})
watch(()=>loading.value||detailLoading.value,value=>emit('busy',value))
onMounted(()=>void loadSites())
onBeforeUnmount(()=>{alive=false;generation++;detailGeneration++;bodies.clear()})
defineExpose({load})
</script>
