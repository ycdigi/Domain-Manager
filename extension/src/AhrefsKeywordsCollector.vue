<template>
 <section aria-label="Ahrefs 关键词">
  <div class="field-heading"><span class="field-meta">当前页关键词</span><IconButton icon="refresh" label="读取当前关键词表格" :disabled="busy" @click="capture(false)" /></div>
  <p class="hint">打开 Ahrefs Organic keywords 后读取；仅采集已加载行，不自动翻页或展开更多 URL。K/M 缩写为近似值。</p>
  <ErrorNotice v-model="error" />
  <template v-if="snapshot">
   <p class="hint">{{ target?.domain }} · 报告 {{ snapshot.report_date }} · {{ target?.country==='allByLocation'?'按国家／地区':target?.country.toUpperCase() }} · 已读 {{ snapshot.rows.length }} 行（当前页，非全站）</p>
   <label for="keyword-website">所属网站</label><select id="keyword-website" v-model="websiteId" aria-label="关键词所属网站" :disabled="busy"><option value="">请选择匹配网站</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'网站 #'+site.id }}</option></select>
   <p v-if="!matched" class="hint">报告域名须与所属网站的关联域名一致；请检查或刷新网站资料。</p>
   <div class="keyword-table-scroll" tabindex="0" role="region" aria-label="关键词采集预览"><table class="keyword-table"><caption>当前表格关键词预览</caption><thead><tr><th scope="col">关键词</th><th scope="col">国家</th><th scope="col">排名</th><th scope="col">搜索量</th><th scope="col">KD</th><th scope="col">预估流量</th><th scope="col">URL</th></tr></thead><tbody><tr v-for="row in snapshot.rows" :key="row.country+':'+row.keyword"><th scope="row">{{ row.keyword }}</th><td>{{ row.country.toUpperCase() }}</td><td>{{ row.position }}</td><td>{{ row.volume??'—' }}</td><td>{{ row.kd??'—' }}</td><td>{{ row.traffic??'—' }}</td><td><a :href="row.url" target="_blank" rel="noopener noreferrer">{{ row.url }}</a></td></tr></tbody></table></div>
   <button type="button" class="primary" :disabled="busy||!matched||!ready" @click="save"><ActionIcon name="save" />确认保存关键词快照</button>
   <p class="hint">确认才写入 D1。同页同日同数据只保存一次；历史在网站详情「内容与点击」查看。</p>
  </template>
  <InlineNotice v-model="notice" />
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {ahrefsKeywordTarget,validateKeywordCapture,type KeywordCapture} from '../../shared/ahrefs-keywords'
import {matchWebsite,type SiteOption} from './model'
import {rpc} from './rpc'
import {useToolDraft} from './local-draft'
import IconButton from './components/IconButton.vue'
import ActionIcon from './components/ActionIcon.vue'
import ErrorNotice from './components/ErrorNotice.vue'
import InlineNotice from './components/InlineNotice.vue'
import '../../shared/keyword-table.css'
const props=defineProps<{sites:SiteOption[]}>(),emit=defineEmits<{busy:[value:boolean]}>()
const snapshot=ref<KeywordCapture|null>(null),websiteId=ref(''),busy=ref(false),error=ref(''),notice=ref('')
const target=computed(()=>snapshot.value?ahrefsKeywordTarget(snapshot.value.source_url):null)
const matched=computed(()=>target.value&&String(matchWebsite(props.sites,'https://'+target.value.domain))===websiteId.value)
const {ready,loadDraft,flushDraft}=useToolDraft('ahrefs-keywords:global',()=>({version:1,snapshot:snapshot.value,websiteId:websiteId.value}),saved=>{if(saved.snapshot&&validateKeywordCapture(saved.snapshot))throw new Error('关键词草稿格式无效');snapshot.value=saved.snapshot||null;websiteId.value=saved.websiteId||''},error)
onMounted(()=>void loadDraft().catch(cause=>{error.value='关键词草稿读取失败：'+cause.message}))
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
function save(){return run(async()=>{
 if(!snapshot.value||!matched.value)throw new Error('请先读取并核对网站归属')
 const saved=await rpc({type:'API',path:`/api/websites/${websiteId.value}/ahrefs-keywords`,method:'POST',body:JSON.parse(JSON.stringify(snapshot.value))})
 notice.value=saved.created?'关键词快照已保存':'此页已保存，未重复写入'
 await flushDraft()
})}
defineExpose({capture,flushDraft})
</script>
