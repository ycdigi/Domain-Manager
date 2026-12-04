<template>
 <section aria-label="GSC Query 列表">
  <div class="keyword-toolbar"><h3>GSC Query</h3><el-button :disabled="loading||saving" @click="importOpen=!importOpen">导入 Query 表格</el-button><el-button :disabled="loading||saving" @click="load(true)">刷新报告</el-button></div>
  <form v-if="importOpen" class="gsc-query-import" @submit.prevent="save">
   <p>粘贴 GSC 查询表格，核对原报告口径。单页报告必须在 GSC 中使用精确网址筛选。保存的是已采集样本，不包含匿名或未导出的查询。</p>
   <label>GSC 资源<input v-model="form.property" required placeholder="https://example.com/ 或 sc-domain:example.com" /></label>
   <label>开始日期<input v-model="form.period_start" type="date" required /></label><label>结束日期<input v-model="form.period_end" type="date" required /></label>
   <label>国家<select v-model="form.country"><option value="">全部国家</option><option v-for="item in ['usa','gbr','deu','fra','can','aus','ind']" :key="item" :value="item">{{ item.toUpperCase() }}</option></select></label>
   <label>设备<select v-model="form.device"><option value="">全部设备</option><option value="desktop">桌面</option><option value="mobile">移动</option><option value="tablet">平板</option></select></label>
   <label>精确网页 URL（整站查询留空）<input v-model="page" type="url" /></label>
   <label v-if="page"><input v-model="confirmed" type="checkbox" required />已确认 GSC 使用此 URL 的精确网页筛选</label>
   <label>查询表格<textarea v-model="text" rows="7" required placeholder="Query&#9;Clicks&#9;Impressions&#9;CTR&#9;Position" /></label>
   <el-button native-type="submit" :loading="saving">确认保存样本</el-button>
  </form>
  <p v-if="error" role="alert" class="page-error">{{ error }}</p><p v-if="notice" role="status">{{ notice }}</p>
  <div class="keyword-toolbar"><label>Query 报告<select v-model="selected"><option value="">请选择报告</option><option v-for="report in reports" :key="report.id" :value="String(report.id)">{{ report.period_start }} 至 {{ report.period_end }} · {{ report.page||'整站 Query' }} · {{ report.country||'全部国家' }} · {{ report.device||'全部设备' }}</option></select></label></div>
  <div v-if="active" class="keyword-toolbar"><label>对照周期<select v-model="comparison"><option value="">不对比</option><option v-for="report in comparable" :key="report.id" :value="String(report.id)">{{ report.period_start }} 至 {{ report.period_end }}</option></select></label><label>机会筛选<select v-model="opportunity"><option value="all">全部 Query</option><option value="near_top10">接近前十（11–20）</option><option value="no_clicks">有展示、无点击</option><option v-if="comparison" value="click_drop">点击低于对照周期</option><option v-if="comparison" value="weak_ctr">前十且 CTR 低于自身对照</option></select></label><label>最低展示量<input v-model.number="minimum" type="number" min="0" max="1000000000" /></label><el-button @click="read(true)">应用筛选</el-button></div>
  <QueryRelations v-if="relationQuery&&active" :website-id="websiteId" :report-id="active.id" :query="relationQuery" @close="relationQuery=''" />
  <QuerySeoTask v-if="taskQuery&&active" :key="selected+taskQuery.query" :website-id="websiteId" :report="active" :query="taskQuery" @close="taskQuery=null" @saved="taskQuery=null;notice='SEO 任务已创建，可在待处理中跟进'" />
  <p v-if="!reports.length&&!loading">尚未采集此范围的 GSC Query。</p>
  <div v-if="rows.length" class="keyword-table-scroll" tabindex="0" role="region" aria-label="GSC 查询表现"><table class="keyword-table"><caption>GSC 查询样本 · {{ active?.page||'整站（未关联具体网页）' }}</caption><thead><tr><th>Query</th><th>点击</th><th>展示</th><th>CTR</th><th>平均排名</th><th v-if="comparison">点击变化</th><th>操作</th></tr></thead><tbody><tr v-for="row in rows" :key="row.query"><th scope="row">{{ row.query }}</th><td>{{ row.clicks }}</td><td>{{ row.impressions }}</td><td>{{ row.ctr==null?'—':row.ctr.toFixed(2)+'%' }}</td><td>{{ row.position??'—' }}</td><td v-if="comparison">{{ row.previous_clicks==null?'对照未采集':row.clicks-row.previous_clicks }}</td><td><el-button @click="relationQuery=row.query">页面关联</el-button><el-button @click="taskQuery=row">创建 SEO 任务</el-button></td></tr></tbody></table></div>
  <el-button v-if="cursor" :loading="loading" @click="read(false,true)">更多 Query</el-button>
 </section>
</template>
<script setup lang="ts">
import QueryRelations from './QueryRelations.vue'
import QuerySeoTask from './QuerySeoTask.vue'
import {comparableQueryReports} from '../../shared/gsc-query-analysis'
import {computed,ref,watch,onBeforeUnmount} from 'vue'
import {api} from '../utils/request'
import {cachedGet,invalidateData} from '../utils/workspaceCache'
import {parseQueryTable,validateQueryReport,type QueryReport,type QueryRow} from '../../shared/gsc-query'
const props=defineProps<{websiteId:number;pageUrl?:string}>()
const reports=ref<(Omit<QueryReport,'rows'>&{id:number})[]>([]),selected=ref(''),rows=ref<(QueryRow&{ctr:number|null;previous_clicks?:number|null})[]>([]),cursor=ref(''),error=ref(''),notice=ref(''),loading=ref(false),saving=ref(false),importOpen=ref(false),text=ref(''),page=ref(''),confirmed=ref(false)
const form=ref({property:'',period_start:'',period_end:'',country:'',device:'' as QueryReport['device']})
const active=computed(()=>reports.value.find(item=>String(item.id)===selected.value))
const relationQuery=ref('')
const comparison=ref(''),opportunity=ref('all'),minimum=ref(0),taskQuery=ref<QueryRow|null>(null)
const comparable=computed(()=>active.value?reports.value.filter(report=>comparableQueryReports(active.value!,report)):[])
let generation=0,alive=true
async function load(force=false){const version=++generation;loading.value=true;error.value='';try{const data=await cachedGet<typeof reports.value>(`/api/websites/${props.websiteId}/gsc-queries`,force);if(!alive||version!==generation)return;reports.value=props.pageUrl?data.filter(item=>item.page===props.pageUrl):data;if(!reports.value.some(item=>String(item.id)===selected.value))selected.value=reports.value[0]?String(reports.value[0].id):'';else await read(force)}catch(e){if(alive&&version===generation)error.value=(e as Error).message}finally{if(alive&&version===generation)loading.value=false}}
async function read(force=false,more=false){const version=++generation;if(!selected.value){rows.value=[];return}loading.value=true;error.value='';try{const data=await cachedGet<{items:typeof rows.value;next_cursor:string|null}>(`/api/websites/${props.websiteId}/gsc-queries?report_id=${selected.value}`+`&opportunity=${opportunity.value}&min_impressions=${minimum.value}`+(comparison.value?'&comparison_id='+comparison.value:'')+(more?'&after='+encodeURIComponent(cursor.value):''),force);if(!alive||version!==generation)return;rows.value=more?[...rows.value,...data.items]:data.items;cursor.value=data.next_cursor||''}catch(e){if(alive&&version===generation)error.value=(e as Error).message}finally{if(alive&&version===generation)loading.value=false}}
async function save(){if(saving.value)return;error.value='';notice.value='';try{if(page.value&&!confirmed.value)throw Error('请核对精确网页筛选');const body:QueryReport={...form.value,page:page.value||null,page_filter:page.value?'exact':null,coverage:'partial',search_type:'web',captured_at:new Date().toISOString(),rows:parseQueryTable(text.value)};const invalid=validateQueryReport(body);if(invalid)throw Error(invalid);saving.value=true;await api.post(`/api/websites/${props.websiteId}/gsc-queries`,body);invalidateData(`/api/websites/${props.websiteId}/gsc-queries`);notice.value='Query 样本已保存';importOpen.value=false;await load(true)}catch(e){error.value=(e as Error).message}finally{saving.value=false}}
watch(comparison,()=>{opportunity.value='all';rows.value=[];cursor.value='';void read()})
watch(selected,()=>{relationQuery.value='';comparison.value='';taskQuery.value=null;opportunity.value='all';rows.value=[];cursor.value='';void read()})
watch(()=>[props.websiteId,props.pageUrl],()=>{generation++;reports.value=[];selected.value='';rows.value=[];cursor.value='';page.value=props.pageUrl||'';confirmed.value=false;void load()},{immediate:true})
onBeforeUnmount(()=>{alive=false;generation++})
</script>
