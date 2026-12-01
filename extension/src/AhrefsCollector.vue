<template>
 <section class="ahrefs-collector" aria-label="Ahrefs 指标">
  <div class="field-heading"><span class="field-meta">{{ busy?'正在读取…':capturedAt?'采集于 '+formatDate(capturedAt):'已加载项目' }}</span><IconButton icon="read" label="读取 Ahrefs 当前页" @click="capture(false)" :disabled="busy" /></div>
  <ErrorNotice v-model="error"><span v-if="rows.length">（上次预览已保留）</span></ErrorNotice>
  <template v-if="rows.length">
   <div class="scroll ahrefs-preview" tabindex="0" role="region" aria-label="Ahrefs 预览"><table><thead><tr><th>域名</th><th>DR</th><th>引用域</th><th>自然流量</th><th>关键词</th></tr></thead><tbody><tr v-for="row in rows" :key="row.domain"><td><span class="url domain-name" :title="row.domain">{{ row.domain }}</span><small>{{ reasonLabel(row.reason) }}</small><small v-if="row.reason==='interval'">{{ formatDate(row.next_update_at) }}</small></td><td>{{ row.metrics.dr }}</td><td>{{ row.metrics.referring_domains }}</td><td>{{ row.metrics.organic_traffic }}</td><td><template v-if="row.latest&&row.latest.organic_keywords!==row.metrics.organic_keywords">{{ row.latest.organic_keywords }} → </template>{{ row.metrics.organic_keywords }}</td></tr></tbody></table></div>
   <button v-if="eligible.length" type="button" class="primary" @click="save" :disabled="busy"><ActionIcon name="save" />确认保存 {{ eligible.length }} 个域名</button>
  </template>
  <InlineNotice v-model="notice" />
  <details v-if="skipped.length"><summary>跳过 {{ skipped.length }} 项</summary><p v-for="(row,index) in skipped" :key="index" class="hint">{{ row.domain }} · {{ row.reason }}</p></details>
 </section>
</template>
<script setup lang="ts">
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import { computed,onMounted,ref } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import { matchAhrefsDomain, type AhrefsItem } from '../../shared/ahrefs'
import InlineNotice from './components/InlineNotice.vue'
const rows=ref<any[]>([]),skipped=ref<any[]>([]),busy=ref(false),error=ref(''),notice=ref('')
const capturedAt=ref(''),sourceUrl=ref('')
const {ready,loadDraft,flushDraft}=useToolDraft('ahrefs:global',()=>({version:1,rows:rows.value,skipped:skipped.value,capturedAt:capturedAt.value,sourceUrl:sourceUrl.value}),saved=>{if(saved.version===1){rows.value=saved.rows||[];skipped.value=saved.skipped||[];capturedAt.value=saved.capturedAt||'';sourceUrl.value=saved.sourceUrl||''}},error)
onMounted(()=>{void loadDraft().catch(cause=>{error.value='本机 Ahrefs 预览读取失败：'+cause.message})})
const emit=defineEmits<{busy:[value:boolean]}>()
declare const chrome:any
const eligible=computed(()=>rows.value.filter(row=>row.domain_id&&['new','changed'].includes(row.reason)))
const reasonLabel=(reason:string)=>({new:'首次记录',changed:'可更新',unchanged:'关键词未变',interval:'未超过 15 天',saved:'已保存',domain_changed:'域名已变更',stale:'采集时间较旧'}[reason]||reason)
const formatDate=(value:string)=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(value)):''
async function run(action:()=>Promise<void>){if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await action()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
const capture=(authorized=false)=>{
 const permission=authorized?Promise.resolve(true):chrome.permissions.request({origins:['https://app.ahrefs.com/*']})
 return run(async()=>{
 // Request from the sidebar click, before a runtime message loses its user gesture.
 if(!await permission)throw new Error('未允许读取 Ahrefs，请再次点击读取并允许访问 app.ahrefs.com。')
 if(!ready.value)await loadDraft()
 const page=await rpc({type:'CAPTURE_AHREFS'}),nextSkipped=[...(page.skipped||[])]
 if(!page.items?.length)throw new Error('未找到已加载的核心指标，请在 Ahrefs 页面滚动查看项目后重新读取')
 const domains=await rpc({type:'CATALOG',kind:'domains'}),items:AhrefsItem[]=[],seen=new Set<number>()
 for(const row of page.items){const domain=matchAhrefsDomain(domains,row.domain)
  if(!domain||seen.has(domain.id)){nextSkipped.push({domain:row.domain,reason:domain?'匹配到重复域名':'未匹配域名资产'});continue}
  seen.add(domain.id);items.push({...row,domain_id:domain.id,domain:domain.domain.toLowerCase().replace(/\.$/,'')})
 }
 if(!items.length){skipped.value=nextSkipped;error.value='本次没有匹配域名，原有预览已保留';return}
 const statuses=await rpc({type:'AHREFS_PREVIEW',items})
 capturedAt.value=page.captured_at;sourceUrl.value=page.source_url;skipped.value=nextSkipped;rows.value=items.map(item=>({...item,...statuses.find((row:any)=>row.domain_id===item.domain_id)}))
})}
defineExpose({capture,flushDraft})
const save=()=>run(async()=>{
 const items=eligible.value.map(({domain_id,domain,metrics,captured_at})=>({domain_id,domain,metrics,captured_at}))
 const results=await rpc({type:'AHREFS_SAVE',items})
 rows.value=rows.value.map(row=>({...row,...results.find((result:any)=>result.domain_id===row.domain_id)}))
 const count=results.filter((row:any)=>row.reason==='saved').length
 notice.value=count?`已保存 ${count} 个域名`:'没有需要更新的数据'
})
</script>
