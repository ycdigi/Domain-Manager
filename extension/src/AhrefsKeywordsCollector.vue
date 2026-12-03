<template>
 <section class="keyword-collector" aria-label="Ahrefs 关键词">
  <div class="keyword-controls" role="group" aria-label="关键词采集操作"><slot name="kind" /><label for="keyword-website" class="sr-only">关键词所属网站</label><select id="keyword-website" v-model="websiteId" :title="sites.find(site=>String(site.id)===websiteId)?.domains[0]||'所属网站'" :disabled="busy||automation.status==='running'"><option value="">所属网站</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'网站 #'+site.id }}</option></select><IconButton icon="read" label="读取当前关键词表格" :disabled="busy" @click="capture(false)" /><a v-if="libraryUrl" class="icon-button" :href="libraryUrl" target="_blank" rel="noopener noreferrer" aria-label="打开关键词库" title="打开关键词库"><ActionIcon name="external" /></a></div>
  <div class="keyword-meta"><span class="hint">{{ snapshot?snapshot.report_date+' · '+(target?.country==='allByLocation'?'多国家':target?.country.toUpperCase())+' · 本页 '+snapshot.rows.length+' 词':'读取表格后确认采集' }}</span><HelpTip label="关键词采集规则"><span v-if="target">来源：{{ target.domain }}。{{ target.country==='allByLocation'?'按国家／地区报告。':'' }}</span>确认网站并开始一次，之后手动翻页自动去重入库；收起侧栏仍继续。不会代替你翻页，K/M 为近似值。同网站、同报告日期和范围自动合并；换日期、域名或筛选范围后需重新开始。关闭标签页或重启浏览器即停止。</HelpTip></div>
  <div v-if="automation.status!=='stopped'" class="collector-status" :data-state="automation.status"><span role="status"><strong>{{ automation.status==='running'?'自动采集中':'已暂停' }}</strong> · 已采集 {{ automation.keyword_count }} 词 · {{ automation.page_count }} 页<span v-if="automation.pending_count"> · 待发送 {{ automation.pending_count }} 页</span></span></div>
  <p v-if="automation.error" class="error" role="alert">{{ automation.error }}</p>
  <ErrorNotice v-model="error" />
  <template v-if="snapshot">
   <p v-if="!matched" class="hint">当前报告 {{ target?.domain }} 与所选网站不匹配，请核对所属网站。</p>
   <div class="keyword-table-scroll" tabindex="0" role="region" aria-label="关键词采集预览"><table class="keyword-table"><caption class="sr-only">当前表格关键词预览</caption><thead><tr><th scope="col">关键词</th><th scope="col">国家</th><th scope="col">排名</th><th scope="col">搜索量</th><th scope="col">KD</th><th scope="col">预估流量</th><th scope="col">URL</th></tr></thead><tbody><tr v-for="row in snapshot.rows" :key="row.country+':'+row.keyword"><th scope="row">{{ row.keyword }}</th><td>{{ row.country.toUpperCase() }}</td><td>{{ row.position }}</td><td>{{ row.volume??'—' }}</td><td>{{ row.kd??'—' }}</td><td>{{ row.traffic??'—' }}</td><td><a :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a></td></tr></tbody></table></div>
  </template>
  <InlineNotice v-model="notice" />
  <div v-if="snapshot||automation.status!=='stopped'" class="keyword-actions"><button v-if="automation.status==='running'" type="button" :disabled="busy" @click="control('pause')">暂停采集</button><template v-else><button v-if="automation.status==='paused'" type="button" :disabled="busy" @click="control('resume')">继续采集</button><button v-if="snapshot" type="button" class="primary" :disabled="busy||!matched||!ready" @click="control('start')"><ActionIcon name="save" />确认网站并开始自动采集</button></template></div>
 </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import {ahrefsKeywordTarget,validateKeywordCapture,type KeywordCapture} from '../../shared/ahrefs-keywords'
import {matchWebsite,type SiteOption} from './model'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
import IconButton from './components/IconButton.vue'
import HelpTip from './components/HelpTip.vue'
import ActionIcon from './components/ActionIcon.vue'
import ErrorNotice from './components/ErrorNotice.vue'
import InlineNotice from './components/InlineNotice.vue'
import '../../shared/keyword-table.css'
const props=defineProps<{sites:SiteOption[]}>(),emit=defineEmits<{busy:[value:boolean]}>()
const snapshot=ref<KeywordCapture|null>(null),websiteId=ref(''),busy=ref(false),error=ref(''),notice=ref(''),origin=ref('')
const automation=ref<{status:string;keyword_count:number;page_count:number;error:string;pending_count?:number;websiteId?:number}>({status:'stopped',keyword_count:0,page_count:0,error:''})
const libraryUrl=computed(()=>origin.value?origin.value+'/keywords'+(automation.value.websiteId||websiteId.value?'?website_id='+(automation.value.websiteId||websiteId.value):''):'')
const target=computed(()=>snapshot.value?ahrefsKeywordTarget(snapshot.value.source_url):null)
const matched=computed(()=>target.value&&String(matchWebsite(props.sites,'https://'+target.value.domain))===websiteId.value)
const {ready,loadDraft,flushDraft}=useToolDraft('ahrefs-keywords:global',()=>({version:1,snapshot:snapshot.value,websiteId:websiteId.value}),saved=>{if(saved.snapshot&&validateKeywordCapture(saved.snapshot))throw new Error('关键词草稿格式无效');snapshot.value=saved.snapshot||null;websiteId.value=saved.websiteId||''},error)
let alive=true
const refreshAutomation=async()=>{const value=await rpc({type:'KEYWORD_AUTOMATION',action:'status'});if(alive)automation.value=value}
const changed=(message:any,sender:any)=>{if(message?.type==='KEYWORD_AUTOMATION_CHANGED'&&sender.id===chrome.runtime.id&&!sender.tab)void refreshAutomation().catch(cause=>{error.value=cause.message})}
onMounted(()=>{chrome.runtime.onMessage.addListener(changed);void Promise.all([loadDraft(),refreshAutomation(),rpc({type:'STATE'}).then(state=>{if(alive)origin.value=state.origin})]).catch(cause=>{error.value=cause.message})})
onBeforeUnmount(()=>{alive=false;chrome.runtime.onMessage.removeListener(changed)})
declare const chrome:any
async function run(action:()=>Promise<void>){if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await action()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
function capture(authorized=false){
 const permission=authorized?Promise.resolve(true):chrome.permissions.request({origins:['https://app.ahrefs.com/*']})
 return run(async()=>{
  if(!await permission)throw new Error('未允许读取 Ahrefs，请允许访问 app.ahrefs.com 后重试')
  if(!ready.value)await loadDraft()
  const page=await rpc({type:'CAPTURE_AHREFS_KEYWORDS'}),validation=validateKeywordCapture(page)
  if(validation)throw new Error(validation)
  const current=await rpc({type:'CURRENT_PAGE'});if(current.tabId!==page.tab_id||current.url!==page.source_url)throw new Error('当前页面已变化，原有预览已保留')
  snapshot.value={source_url:page.source_url,report_date:page.report_date,captured_at:page.captured_at,rows:page.rows}
  const target=ahrefsKeywordTarget(page.source_url)!;websiteId.value=String(matchWebsite(props.sites,'https://'+target.domain)||'')
 })
}
function control(action:'start'|'pause'|'resume'){return run(async()=>{
 if(action==='start'&&(!snapshot.value||!matched.value))throw new Error('请先读取并核对网站归属')
 await flushDraft()
 automation.value=await rpc({type:'KEYWORD_AUTOMATION',action,...(action==='start'?{websiteId:Number(websiteId.value),report:{source_url:snapshot.value!.source_url,report_date:snapshot.value!.report_date}}:{})})
 notice.value=automation.value.status==='running'?'当前页已保存，翻页将自动累加':automation.value.error||'采集已暂停'
 await flushDraft()
})}
defineExpose({capture,flushDraft})
</script>
