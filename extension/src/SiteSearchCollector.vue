<template>
 <section aria-label="Google Site 查询">
  <div class="field-heading"><span class="hint">{{ snapshot?snapshot.query:'打开 site:域名 搜索，显示结果数量后自动读取。' }}</span><div class="inline"><a v-if="searchUrl" class="icon-button" :href="searchUrl" :aria-label="'打开 Google Site 查询：'+targetDomain" :title="'site:'+targetDomain" target="_blank" rel="noopener noreferrer"><ActionIcon name="search" /></a><IconButton icon="refresh" label="读取 Site 查询" :disabled="busy" @click="capture()" /></div></div>
  <ErrorNotice v-model="error" />
  <template v-if="snapshot">
   <div class="preview"><p class="data-source">{{ formatTime(snapshot.captured_at) }}</p>
   <dl class="summary-grid"><div><dt>搜索结果估算</dt><dd>约 {{ snapshot.estimated_count.toLocaleString() }}</dd></div><div><dt>较上次</dt><dd>{{ !previous?'首次记录':difference===null?'—':difference>0?'+'+difference:difference }}</dd></div></dl>
   <p class="hint">{{ persisted?'已保存':unchanged?'数量未变或采集较旧，无需重复保存':'Google 搜索结果估算，不作为准确收录总数。' }}</p>
   <p v-if="!eligible&&nextUpdate" class="hint">下次可更新：{{ formatTime(nextUpdate) }}</p>
   <button v-if="!unchanged&&eligible" class="primary" type="button" :disabled="busy" @click="save"><ActionIcon name="save" />保存 Site 数量</button></div>
  </template>
  <InlineNotice v-model="notice" />
  <details class="related-records" @toggle="($event.target as HTMLDetailsElement).open&&readHistory()"><summary>历史记录<template v-if="history.length"> · {{ history.length }}</template></summary><ErrorNotice v-model="historyError" /><div class="field-heading"><span v-if="historyBusy" class="hint" role="status">正在读取…</span><span v-else class="hint">{{ history.length?'已保存的查询估算':'暂无历史记录' }}</span><IconButton icon="refresh" label="同步 Site 历史" :disabled="historyBusy" @click="readHistory(true)" /></div><div v-if="history.length" class="scroll site-search-preview" tabindex="0" role="region" aria-label="本机 Site 数量历史"><table><thead><tr><th>日期</th><th>查询</th><th>估算数量</th><th>变化</th></tr></thead><tbody><tr v-for="row in historyRows" :key="row.id"><td>{{ formatTime(row.captured_at) }}</td><td class="url" :title="row.query">{{ row.query }}</td><td>{{ row.estimated_count }}</td><td>{{ row.change===null?'—':row.change>0?'+'+row.change:row.change }}</td></tr></tbody></table></div></details>
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,watch,ref} from 'vue'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
import {siteSearchTarget,siteSearchNextUpdate,siteSearchChange,type SiteSearchSnapshot} from '../../shared/site-search'
import {matchWebsite,type SiteOption} from './model'
import IconButton from './components/IconButton.vue'
import ActionIcon from './components/ActionIcon.vue'
import ErrorNotice from './components/ErrorNotice.vue'
import InlineNotice from './components/InlineNotice.vue'
const props=defineProps<{websiteId:number;sites:SiteOption[]}>(),emit=defineEmits<{busy:[value:boolean]}>()
const targetDomain=computed(()=>props.sites.find(site=>site.id===props.websiteId)?.domains[0]||'')
const searchUrl=computed(()=>targetDomain.value?'https://www.google.com/search?q='+encodeURIComponent('site:'+targetDomain.value):'')
const snapshot=ref<SiteSearchSnapshot|null>(null),history=ref<any[]>([]),busy=ref(false),error=ref(''),notice=ref(''),receiptNext=ref<string|null>(null),clock=ref(Date.now())
const historyBusy=ref(false),historyError=ref('')
let historyVersion=0
async function readHistory(force=false){if(!props.websiteId)return;const version=++historyVersion;historyBusy.value=true;historyError.value='';try{if(!ready.value)await loadDraft();const rows=await rpc({type:'REFERENCE',kind:'site-search',id:props.websiteId,force});if(version===historyVersion)history.value=rows}catch(cause){if(version===historyVersion)historyError.value='历史同步失败，本机记录已保留：'+(cause as Error).message}finally{if(version===historyVersion)historyBusy.value=false}}
onBeforeUnmount(()=>{historyVersion++})
const {ready,loadDraft,flushDraft}=useToolDraft('site-search:'+props.websiteId,()=>({version:1,snapshot:snapshot.value,history:history.value,next_update_at:receiptNext.value}),value=>{if(value.version===1){snapshot.value=value.snapshot;history.value=value.history||[];receiptNext.value=value.next_update_at||null}},error)
onMounted(()=>{void loadDraft().catch(cause=>{error.value=cause.message})})
const latest=computed(()=>history.value.find(row=>row.domain===snapshot.value?.domain&&row.scope===siteSearchTarget(snapshot.value?.source_url||'')?.scope))
const persisted=computed(()=>Boolean(latest.value&&latest.value.estimated_count===snapshot.value?.estimated_count&&Date.parse(latest.value.captured_at)===Date.parse(snapshot.value?.captured_at||'')))
const previous=computed(()=>persisted.value?history.value.find(row=>row.id!==latest.value.id&&row.domain===latest.value.domain&&row.scope===latest.value.scope):latest.value)
const difference=computed(()=>siteSearchChange(snapshot.value?.estimated_count,previous.value?.estimated_count))
const nextUpdate=computed(()=>{const last=history.value.map(row=>row.latest_saved_at||row.saved_at).filter(Boolean).sort().pop();return [receiptNext.value,siteSearchNextUpdate(last)].filter((value):value is string=>Boolean(value)).sort().pop()||null})
const eligible=computed(()=>!nextUpdate.value||clock.value>=Date.parse(nextUpdate.value))
let timer:ReturnType<typeof setTimeout>|undefined
const refreshClock=()=>{clock.value=Date.now();clearTimeout(timer);if(nextUpdate.value&&Date.parse(nextUpdate.value)>clock.value)timer=setTimeout(refreshClock,Math.min(2147483647,Date.parse(nextUpdate.value)-clock.value))}
watch(nextUpdate,refreshClock,{immediate:true});onBeforeUnmount(()=>clearTimeout(timer))
const unchanged=computed(()=>snapshot.value?.estimated_count===latest.value?.estimated_count||latest.value&&Date.parse(latest.value.captured_at)>=Date.parse(snapshot.value?.captured_at||''))
const historyRows=computed(()=>history.value.map((row,index)=>{const previous=history.value.slice(index+1).find(old=>old.domain===row.domain&&old.scope===row.scope);return {...row,change:siteSearchChange(row.estimated_count,previous?.estimated_count)}}))
const formatTime=(date:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(date))
async function run(action:()=>Promise<void>){if(busy.value)return;busy.value=true;emit('busy',true);error.value='';try{await action()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
const capture=(canApply=()=>true)=>run(async()=>{if(!ready.value)await loadDraft();const value=await rpc({type:'CAPTURE_SITE_SEARCH'});if(!canApply())return;if(matchWebsite(props.sites,'https://'+value.domain)!==props.websiteId)throw new Error('查询域名与目标网站不一致，请先选择对应网站');snapshot.value=value;notice.value=''})
const save=()=>run(async()=>{if(!snapshot.value||unchanged.value||!eligible.value)return;const saved=await rpc({type:'API',path:`/api/websites/${props.websiteId}/site-search`,method:'POST',body:snapshot.value});historyVersion++;historyBusy.value=false;historyError.value='';history.value=saved.history;receiptNext.value=saved.next_update_at||null;notice.value=saved.saved?'Site 数量已保存':saved.reason==='interval'?'已跳过，更新间隔须超过 20 天':'数量未变或采集较旧，已跳过'})
defineExpose({capture,flushDraft})
</script>
