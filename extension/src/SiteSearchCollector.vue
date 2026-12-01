<template>
 <section aria-label="Google Site 查询">
  <div class="field-heading"><h2>Google Site 数量</h2><IconButton icon="refresh" label="读取 Site 查询" :disabled="busy" @click="capture()" /></div>
  <ErrorNotice v-model="error" />
  <p v-if="!snapshot" class="hint">打开 site:域名 搜索，显示结果数量后自动读取。</p>
  <template v-else>
   <p class="hint">{{ snapshot.query }} · {{ formatTime(snapshot.captured_at) }}</p>
   <dl class="summary-grid"><div><dt>搜索结果估算</dt><dd>约 {{ snapshot.estimated_count.toLocaleString() }}</dd></div><div><dt>较上次</dt><dd>{{ difference===null?'首次记录':difference>0?'+'+difference:difference }}</dd></div></dl>
   <p class="hint">{{ unchanged?'数量未变，已跳过':'Google 搜索结果估算，不作为准确收录总数。' }}</p>
   <button v-if="!unchanged" class="primary" type="button" :disabled="busy" @click="save"><ActionIcon name="save" />保存 Site 数量</button>
  </template>
  <InlineNotice v-model="notice" />
  <details v-if="history.length"><summary>历史 {{ history.length }} 条</summary><div class="scroll site-search-preview" tabindex="0" role="region" aria-label="本机 Site 数量历史"><table><thead><tr><th>日期</th><th>估算数量</th><th>变化</th></tr></thead><tbody><tr v-for="row in historyRows" :key="row.id"><td :title="row.query">{{ formatTime(row.captured_at) }}</td><td>{{ row.estimated_count }}</td><td>{{ row.change===null?'—':row.change>0?'+'+row.change:row.change }}</td></tr></tbody></table></div></details>
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
import {siteSearchTarget,type SiteSearchSnapshot} from '../../shared/site-search'
import {matchWebsite,type SiteOption} from './model'
import IconButton from './components/IconButton.vue'
import ActionIcon from './components/ActionIcon.vue'
import ErrorNotice from './components/ErrorNotice.vue'
import InlineNotice from './components/InlineNotice.vue'
const props=defineProps<{websiteId:number;sites:SiteOption[]}>(),emit=defineEmits<{busy:[value:boolean]}>()
const snapshot=ref<SiteSearchSnapshot|null>(null),history=ref<any[]>([]),busy=ref(false),error=ref(''),notice=ref('')
const {ready,loadDraft,flushDraft}=useToolDraft('site-search:'+props.websiteId,()=>({version:1,snapshot:snapshot.value,history:history.value}),value=>{if(value.version===1){snapshot.value=value.snapshot;history.value=value.history||[]}},error)
onMounted(()=>{void loadDraft().catch(cause=>{error.value=cause.message})})
const latest=computed(()=>history.value.find(row=>row.domain===snapshot.value?.domain&&row.scope===siteSearchTarget(snapshot.value?.source_url||'')?.scope))
const difference=computed(()=>snapshot.value&&latest.value?snapshot.value.estimated_count-latest.value.estimated_count:null)
const unchanged=computed(()=>difference.value===0||latest.value&&Date.parse(latest.value.captured_at)>=Date.parse(snapshot.value?.captured_at||''))
const historyRows=computed(()=>history.value.map((row,index)=>{const previous=history.value.slice(index+1).find(old=>old.domain===row.domain&&old.scope===row.scope);return {...row,change:previous?row.estimated_count-previous.estimated_count:null}}))
const formatTime=(date:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(date))
async function run(action:()=>Promise<void>){if(busy.value)return;busy.value=true;emit('busy',true);error.value='';try{await action()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
const capture=(canApply=()=>true)=>run(async()=>{if(!ready.value)await loadDraft();const value=await rpc({type:'CAPTURE_SITE_SEARCH'});if(!canApply())return;if(matchWebsite(props.sites,'https://'+value.domain)!==props.websiteId)throw new Error('查询域名与目标网站不一致，请先选择对应网站');snapshot.value=value;notice.value=''})
const save=()=>run(async()=>{if(!snapshot.value||unchanged.value)return;const saved=await rpc({type:'API',path:`/api/websites/${props.websiteId}/site-search`,method:'POST',body:snapshot.value});history.value=saved.history;notice.value=saved.saved?'Site 数量已保存':'数量未变或采集较旧，已跳过'})
defineExpose({capture,flushDraft})
</script>
