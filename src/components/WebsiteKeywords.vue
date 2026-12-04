<template>
 <section class="keyword-library" aria-label="关键词库内容">
  <div class="keyword-toolbar keyword-range"><label for="keyword-website-filter">所属网站</label><select id="keyword-website-filter" class="native-month-select" aria-label="所属网站" :value="websiteId" @change="filterWebsite"><option value="">全部网站</option><option v-if="websiteId&&!sites.some(site=>String(site.id)===websiteId)" :value="websiteId">网站 #{{ websiteId }}</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'网站 #'+site.id }}</option></select><label for="keyword-report">采集报告</label><select id="keyword-report" v-model="selectedId" class="native-month-select" aria-label="采集报告"><option value="">全部关键词</option><option v-for="date in dates" :key="date" :value="date">{{ date }}</option></select></div>
  <p v-if="sitesError" class="page-error" role="alert">{{ sitesError }}<UiIconButton icon="refresh" label="重试读取网站" @click="loadSites(true)" /></p>
  <p v-if="error" class="page-error" role="alert">{{ error }}<UiIconButton icon="refresh" label="重试读取报告" @click="load(true)" /></p>
  <div class="keyword-totals" aria-label="关键词统计"><div v-for="metric in metrics" :key="metric.key"><span>{{ metric.label }}</span><strong>{{ summary ? summary[metric.key].toLocaleString() : '—' }}</strong></div></div>
  <p class="page-muted">统计当前筛选下的全部已采集数据，不代表网站全部关键词或页面。</p>
  <div class="keyword-distributions"><KeywordDistribution title="国家分布" :items="countries" /><KeywordDistribution title="排名分布" :items="ranks" /></div>
  <div class="keyword-toolbar" aria-label="查看方式"><el-button :type="viewMode==='keywords'?'primary':'default'" @click="setMode('keywords')">按关键词</el-button><el-button :type="viewMode==='pages'?'primary':'default'" @click="setMode('pages')">按页面</el-button></div>
  <p v-if="pageUrl" class="keyword-page-focus">页面关键词：<a :href="pageUrl" target="_blank" rel="noopener noreferrer">{{ pageUrl }}</a><el-button @click="clearPage">返回页面列表</el-button></p>
  <form class="keyword-toolbar" @submit.prevent="readRows(true)"><template v-if="selectedId"><label for="keyword-comparison">对照报告</label><select id="keyword-comparison" v-model="comparisonId" class="native-month-select" aria-label="对照报告"><option value="">不对比</option><option v-for="date in dates.filter(date=>date<selectedId)" :key="date" :value="date">{{ date }}</option></select></template><label for="keyword-country">国家</label><select id="keyword-country" v-model="country" class="native-month-select" aria-label="国家筛选" @change="readRows()"><option value="">全部国家</option><option v-for="code in countryOptions" :key="code" :value="code">{{ countryName(code) }} · {{ code.toUpperCase() }}</option></select><label for="keyword-search">关键词</label><input id="keyword-search" v-model="search" class="native-month-select" aria-label="筛选关键词" placeholder="搜索已采集关键词" maxlength="500" /><el-button native-type="submit" :loading="detailLoading">查询关键词</el-button></form>
    <p v-if="detailError" class="page-error" role="alert">{{ detailError }}<UiIconButton icon="refresh" label="重试读取关键词" @click="readRows(true)" /></p>
    <p v-if="detailLoading" role="status">正在读取关键词…</p>
    <div v-if="viewMode==='pages'&&pageRows.length" class="keyword-table-scroll" tabindex="0" role="region" aria-label="落地页关键词汇总"><table class="keyword-table"><caption>{{ domainTitle }} · 落地页与关键词</caption><thead><tr><th scope="col">主域名</th><th scope="col">落地页</th><th scope="col">关联关键词</th><th scope="col">前 10 名词数</th><th scope="col">最佳排名</th><th scope="col">最近采集</th><th scope="col">操作</th></tr></thead><tbody><tr v-for="page in pageRows" :key="page.website_id+':'+page.url"><td>{{ page.primary_domain }}</td><th scope="row"><a :href="page.url" :title="page.url" target="_blank" rel="noopener noreferrer">{{ urlLabel(page.url) }}</a></th><td>{{ page.keyword_count }}</td><td>{{ page.top10_keywords }}</td><td>{{ page.best_position??'—' }}</td><td>{{ page.captured_at.slice(0,10) }}</td><td><el-button @click="openPage(page)">查看关键词</el-button></td></tr></tbody></table></div>
    <div v-if="viewMode==='keywords'&&rows.length" class="keyword-table-scroll" tabindex="0" role="region" aria-label="关键词排名明细" :aria-busy="detailLoading"><table class="keyword-table"><caption>{{ domainTitle }} · 累计去重关键词与排名</caption><colgroup><col v-if="!websiteId" class="keyword-domain-col" /><col class="keyword-name-col" /><col span="7" class="keyword-number-col" /><col class="keyword-url-col" /></colgroup><thead><tr><th v-if="!websiteId" scope="col">主域名</th><th scope="col">关键词</th><th scope="col">国家</th><th scope="col">排名</th><th scope="col">变化</th><th scope="col">搜索量</th><th scope="col">KD</th><th scope="col">CPC</th><th scope="col">预估流量</th><th scope="col">落地页</th></tr></thead><tbody><tr v-for="row in rows" :key="row.website_id+':'+row.country+':'+row.keyword_key"><td v-if="!websiteId" class="keyword-domain-cell">{{ row.primary_domain || row.domain }}</td><th scope="row">{{ row.keyword }}</th><td>{{ row.country.toUpperCase() }}</td><td>{{ row.position }}</td><td>{{ row.change===null?(comparisonId?'对照报告未采集':'—'):row.change>0?'↑ '+row.change:row.change<0?'↓ '+Math.abs(row.change):'不变' }}</td><td>{{ row.volume??'—' }}</td><td>{{ row.kd??'—' }}</td><td>{{ row.cpc??'—' }}</td><td>{{ row.traffic??'—' }}</td><td><a :href="row.url" :title="row.url" target="_blank" rel="noopener noreferrer">{{ urlLabel(row.url) }}</a><small v-if="row.previous_url&&row.previous_url!==row.url">原 URL：{{ row.previous_url }}</small></td></tr></tbody></table></div>
    <p v-if="!detailLoading&&!detailError&&!(viewMode==='pages'?pageRows.length:rows.length)" class="page-empty">没有匹配的已采集关键词。</p>
    <el-button v-if="nextCursor" :loading="detailLoading" @click="readRows(false,true)">{{ viewMode==='pages'?'更多页面':'更多关键词' }}</el-button>
  <GscQueryLibrary v-if="pageSite||websiteId" :key="String(pageSite||websiteId)+pageUrl" :website-id="pageSite||Number(websiteId)" :page-url="pageUrl||undefined" />
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {cachedGet,queryText} from '../utils/workspaceCache'
import type {KeywordEntry} from '../../shared/keyword-reports'
import UiIconButton from './UiIconButton.vue'
import GscQueryLibrary from './GscQueryLibrary.vue'
import KeywordDistribution from './KeywordDistribution.vue'
import '../../shared/keyword-table.css'
import '../styles/workspace/keywords.css'
const emit=defineEmits<{busy:[value:boolean]}>(),route=useRoute(),router=useRouter()
const websiteId=computed(()=>queryText(route.query.website_id)),sites=ref<{id:number;domains:string[]}[]>([]),sitesError=ref(''),error=ref('')
const domainTitle=computed(()=>websiteId.value?sites.value.find(site=>String(site.id)===websiteId.value)?.domains[0]||'网站 #'+websiteId.value:'全部网站')
const selectedId=ref(''),comparisonId=ref(''),dates=ref<string[]>([]),country=ref(''),search=ref(''),detailLoading=ref(false),detailError=ref(''),nextCursor=ref('')
type PageRow={website_id:number;primary_domain:string;url:string;keyword_count:number;top10_keywords:number;best_position:number|null;captured_at:string}
const viewMode=ref<'keywords'|'pages'>('keywords'),pageUrl=ref(''),pageSite=ref<number|null>(null),pageRows=ref<PageRow[]>([])
function setMode(mode:'keywords'|'pages'){viewMode.value=mode;pageUrl.value='';pageSite.value=null;void readRows()}
function openPage(page:PageRow){pageUrl.value=page.url;pageSite.value=page.website_id;viewMode.value='keywords';void readRows()}
function clearPage(){setMode('pages')}
type Summary={keywords:number;pages:number;ranked_pages:number;top10_pages:number}
type Entry=KeywordEntry&{website_id:number;primary_domain:string;domain:string}
type Slice={label:string;value:number}
type Page={country_options:string[];summary:Summary;countries:Slice[];ranks:Slice[];items:Entry[];dates:string[];next_cursor:string|null}
const countryOptions=ref<string[]>([])
const regionNames=new Intl.DisplayNames(['zh-CN'],{type:'region'})
const countryName=(code:string)=>regionNames.of(code.toUpperCase())||code.toUpperCase()
const summary=ref<Summary|null>(null),countries=ref<Slice[]>([]),ranks=ref<Slice[]>([]),rows=ref<Entry[]>([])
const metrics=[{key:'keywords',label:'去重关键词'},{key:'pages',label:'已采集落地页'},{key:'ranked_pages',label:'有排名页面'},{key:'top10_pages',label:'前 10 名页面'}] as const
let generation=0,alive=true
const urlLabel=(value:string)=>{try{const url=new URL(value);return url.pathname==='/'?url.hostname:url.pathname+url.search}catch{return value}}
async function loadSites(force=false){try{const result=await cachedGet<{id:number;domains:string[]}[]>('/api/websites?view=extension',force);if(alive){sites.value=result;sitesError.value=''}}catch(cause){if(alive)sitesError.value=(cause as Error).message}}
async function readRows(force=false,more=false){
 const version=++generation,query=new URLSearchParams({view:'library',group:viewMode.value})
 if(websiteId.value)query.set('website_id',websiteId.value)
 if(pageUrl.value){query.set('url',pageUrl.value);query.set('website_id',String(pageSite.value))}
 if(selectedId.value)query.set('date',selectedId.value)
 if(comparisonId.value)query.set('comparison_date',comparisonId.value)
 if(country.value.trim())query.set('country',country.value.trim().toLowerCase())
 if(search.value.trim())query.set('q',search.value.trim())
 if(more&&nextCursor.value)query.set('cursor',nextCursor.value)
 detailLoading.value=true;detailError.value=''
 if(!more){rows.value=[];pageRows.value=[];nextCursor.value='';summary.value=null;countries.value=[];ranks.value=[]}
 try{const data=await cachedGet<Page>('/api/keywords?'+query,force);if(!alive||version!==generation)return;countryOptions.value=data.country_options;summary.value=data.summary;countries.value=data.countries.map(item=>({...item,label:item.label.toUpperCase()}));const order=['1–3','4–10','11–20','21–50','51–100','100+','未知'];ranks.value=data.ranks.sort((a,b)=>order.indexOf(a.label)-order.indexOf(b.label));dates.value=data.dates;if(viewMode.value==='pages'){const entries=data.items as unknown as PageRow[];pageRows.value=more?[...pageRows.value,...entries]:entries}else rows.value=more?[...rows.value,...data.items]:data.items;nextCursor.value=data.next_cursor||''}
 catch(cause){if(alive&&version===generation)detailError.value=(cause as Error).message}finally{if(alive&&version===generation)detailLoading.value=false}
}
async function load(force=false){await Promise.all([loadSites(force),readRows(force)])}
function filterWebsite(event:Event){void router.replace({query:{website_id:(event.target as HTMLSelectElement).value||undefined}})}
watch(websiteId,()=>{pageUrl.value='';pageSite.value=null;selectedId.value='';comparisonId.value='';country.value='';search.value='';dates.value=[];countryOptions.value=[]},{flush:'sync'})
watch(selectedId,()=>{comparisonId.value=''},{flush:'sync'})
watch([websiteId,selectedId,comparisonId],()=>void readRows(),{immediate:true})
watch(detailLoading,value=>emit('busy',value))
onMounted(()=>void loadSites())
onBeforeUnmount(()=>{alive=false;generation++})
defineExpose({load})
</script>
