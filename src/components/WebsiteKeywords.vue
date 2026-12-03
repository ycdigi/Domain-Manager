<template>
 <details @toggle="opened">
  <summary>Ahrefs 关键词排名</summary>
  <p class="page-muted">当前页采集记录；仅比较同域名、同国家及同报告范围的关键词。未出现不代表新增或流失，不推算全站总量。</p>
  <UiIconButton icon="refresh" label="刷新关键词历史" :loading="loading" @click="load(true)" />
  <p v-if="error" class="page-error" role="alert">{{ error }}</p>
  <p v-if="loading" role="status">正在读取关键词历史…</p>
  <p v-else-if="!items.length&&!error" class="page-muted">暂无关键词快照，请在插件中读取 Ahrefs Organic keywords 当前表格后确认保存。</p>
  <template v-if="items.length">
   <label :for="selectId">关键词快照</label><select :id="selectId" class="native-month-select" aria-label="关键词快照" :value="selectedId" @change="selectSnapshot"><option value="">选择记录后读取关键词</option><option v-for="item in items" :key="item.id" :value="String(item.id)">{{ label(item) }}</option></select>
   <el-button v-if="hasMore" :loading="loading" @click="load(false,true)">更多关键词快照</el-button>
  </template>
  <p v-if="detailLoading" role="status">正在读取关键词明细…</p>
  <template v-if="selected">
   <p>{{ selected.domain }} · {{ selected.report_date }} · 当前页 {{ selected.row_count }} 行 · <a :href="selected.source_url" target="_blank" rel="noopener noreferrer">查看来源报告</a></p>
   <label :for="compareId">对照快照</label><select :id="compareId" class="native-month-select" aria-label="对照关键词快照" :value="comparisonId" @change="selectComparison"><option value="">不对比</option><option v-for="item in candidates" :key="item.id" :value="String(item.id)">{{ label(item) }}</option></select>
   <p v-if="comparison&&!comparisonRows.comparable" class="page-muted">报告范围不同或日期不可比，仅展示当前页。</p>
   <p v-if="comparisonRows.comparable" class="page-muted">共同词 {{ commonCount }} · 上升 {{ risingCount }} · 下降 {{ fallingCount }}；排名数字越小越靠前。</p>
   <label :for="searchId">筛选关键词</label><input :id="searchId" v-model="search" class="native-month-select" aria-label="筛选采集关键词" placeholder="只筛选本次采集行" />
   <div class="keyword-table-scroll" tabindex="0" role="region" aria-label="关键词排名明细"><table class="keyword-table"><caption>当前页关键词与排名</caption><thead><tr><th scope="col">关键词</th><th scope="col">国家</th><th scope="col">排名</th><th scope="col">变化</th><th scope="col">搜索量</th><th scope="col">KD</th><th scope="col">CPC</th><th scope="col">预估流量</th><th scope="col">落地页</th></tr></thead><tbody><tr v-for="row in displayRows" :key="row.country+':'+row.keyword"><th scope="row">{{ row.keyword }}</th><td>{{ row.country.toUpperCase() }}</td><td>{{ row.position }}</td><td>{{ row.change===null?row.status:row.change>0?'↑ '+row.change:row.change<0?'↓ '+Math.abs(row.change):'不变' }}</td><td>{{ row.volume??'—' }}</td><td>{{ row.kd??'—' }}</td><td>{{ row.cpc??'—' }}</td><td>{{ row.traffic??'—' }}</td><td><a :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a><small v-if="row.previous_url&&row.previous_url!==row.url">原 URL：{{ row.previous_url }}</small></td></tr></tbody></table></div>
  </template>
 </details>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,ref,useId} from 'vue'
import {api} from '../utils/request'
import {cachedGet,invalidateData} from '../utils/workspaceCache'
import {compareKeywordPages,type KeywordSnapshot,type KeywordSummary} from '../../shared/ahrefs-keywords'
import UiIconButton from './UiIconButton.vue'
import '../../shared/keyword-table.css'
const props=defineProps<{websiteId:number}>(),selectId=useId(),compareId=useId(),searchId=useId()
const items=ref<KeywordSummary[]>([]),loading=ref(false),loaded=ref(false),hasMore=ref(false),error=ref(''),selectedId=ref(''),comparisonId=ref(''),selected=ref<KeywordSnapshot|null>(null),comparison=ref<KeywordSnapshot|null>(null),detailLoading=ref(false),search=ref('')
const bodies=new Map<number,KeywordSnapshot>()
let alive=true,generation=0,detailGeneration=0,comparisonGeneration=0
const label=(item:KeywordSummary)=>`${item.report_date} · ${item.domain} · ${item.country==='allByLocation'?'按国家／地区':item.country.toUpperCase()} · ${item.row_count} 行 · 第 ${Math.floor(item.page_offset/item.page_limit)+1} 页 · #${item.id}`
const candidates=computed(()=>items.value.filter(item=>selected.value&&item.domain===selected.value.domain&&item.country===selected.value.country&&item.report_date<selected.value.report_date))
const comparisonRows=computed(()=>selected.value?compareKeywordPages(selected.value,comparison.value||undefined):{comparable:false,rows:[]})
const commonCount=computed(()=>comparisonRows.value.rows.filter(row=>row.change!==null).length)
const risingCount=computed(()=>comparisonRows.value.rows.filter(row=>row.change!==null&&row.change>0).length)
const fallingCount=computed(()=>comparisonRows.value.rows.filter(row=>row.change!==null&&row.change<0).length)
const displayRows=computed(()=>comparisonRows.value.rows.filter(row=>row.keyword.toLowerCase().includes(search.value.trim().toLowerCase())))
function opened(event:Event){if((event.target as HTMLDetailsElement).open&&!loaded.value)void load()}
async function load(force=false,more=false){
 if(loading.value)return
 const current=++generation,prefix=`/api/websites/${props.websiteId}/ahrefs-keywords`
 loading.value=true;error.value=''
 if(force){invalidateData(prefix);bodies.clear();detailGeneration++;comparisonGeneration++;selected.value=null;comparison.value=null;selectedId.value='';comparisonId.value='';detailLoading.value=false}
 try{const before=more?items.value[items.value.length-1]?.id:undefined,result=await cachedGet<{items:KeywordSummary[];has_more:boolean}>(prefix+(before?'?before='+before:''),force);if(!alive||current!==generation)return;items.value=more?[...items.value,...result.items]:result.items;hasMore.value=result.has_more;loaded.value=true}catch(cause){if(alive&&current===generation)error.value=(cause as Error).message}finally{if(alive&&current===generation)loading.value=false}
}
async function read(id:number){const stored=bodies.get(id);if(stored)return stored;const value=await api.get<KeywordSnapshot>(`/api/websites/${props.websiteId}/ahrefs-keywords/${id}`);if(alive)bodies.set(id,value);return value}
async function selectSnapshot(event:Event){
 const id=(event.target as HTMLSelectElement).value,current=++detailGeneration;comparisonGeneration++;selectedId.value=id;comparisonId.value='';selected.value=null;comparison.value=null;error.value='';search.value='';detailLoading.value=Boolean(id)
 if(!id)return
 try{const result=await read(Number(id));if(alive&&current===detailGeneration)selected.value=result}catch(cause){if(alive&&current===detailGeneration)error.value=(cause as Error).message}finally{if(alive&&current===detailGeneration)detailLoading.value=false}
}
async function selectComparison(event:Event){
 const id=(event.target as HTMLSelectElement).value,current=++comparisonGeneration;comparisonId.value=id;comparison.value=null;error.value=''
 if(!id)return
 try{const result=await read(Number(id));if(alive&&current===comparisonGeneration)comparison.value=result}catch(cause){if(alive&&current===comparisonGeneration)error.value=(cause as Error).message}
}
onBeforeUnmount(()=>{alive=false;generation++;detailGeneration++;comparisonGeneration++;bodies.clear()})
</script>
