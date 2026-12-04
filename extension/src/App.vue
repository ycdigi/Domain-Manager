<template>
 <main id="workspace" :class="{'markdown-main':authenticated&&ui.tab==='markdown','keywords-main':authenticated&&ui.tab==='quick'&&ui.quick.kind==='ahrefs-keywords'}">
  <ErrorNotice v-model="error" />
  <form v-if="!authenticated" class="login-form" aria-label="连接网站管理系统" @submit.prevent="login"><fieldset :disabled="busy">
   <h1>连接工作区</h1>
   <label for="origin">服务地址</label><input id="origin" v-model.trim="origin" type="url" name="origin" required autocapitalize="none" spellcheck="false" />
   <label for="username">用户名</label><input id="username" v-model="username" name="username" required autocomplete="username" autocapitalize="none" />
   <label for="password">密码</label><input id="password" v-model="password" name="password" type="password" required autocomplete="current-password" />
   <button class="primary" type="submit" :disabled="busy"><ActionIcon name="connect" />{{ busy?'正在连接…':'登录并连接' }}</button>
  </fieldset></form>
  <template v-else>
   <ToolSwitcher :current="ui.tab" :busy="busy" @change="changeTab" />

   <section v-if="usesWebsite" class="site-picker" aria-label="目标网站选择">
    <button v-if="currentSiteId&&String(currentSiteId)!==websiteId" type="button" class="site-state warning" :title="pageStatus+'；点击使用当前网站'" :aria-label="pageStatus+'；使用当前网站'" :disabled="busy" @click="useCurrentSite">!</button>
    <span v-else class="site-state" :class="pageStatus?'warning':'matched'" role="img" :title="pageStatus||'已匹配当前网站'" :aria-label="pageStatus||'已匹配当前网站'">{{ pageStatus?'!':'✓' }}</span>
    <label for="website">{{ ui.tab==='quick'&&ui.quick.kind==='domain'?'关联网站':'目标网站' }}</label>
    <select id="website" :title="selectedSite?.domains[0]" :value="websiteId" @change="selectWebsite" :disabled="busy"><option value="">{{ sites.length?'请选择网站':'暂无网站' }}</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0] || '无域名' }}</option></select>
    <IconButton icon="refresh" label="刷新网站列表" @click="loadSites(true)" :disabled="busy" />
   </section>
   <WebsiteOverview v-if="ui.tab==='overview'" @open="openOverview" />
   <SiteContext ref="activeTool" v-else-if="ui.tab==='context'" :key="websiteId" :website-id="Number(websiteId)||0" :origin="origin" :page="currentPage" @quick="openQuickSafely" @gsc="changeTab('gsc')" @busy="childBusy=$event" />
   <section v-else-if="ui.tab==='gsc'" aria-label="GSC 采集"><GscQueryCollector v-if="websiteId" :key="websiteId" :website-id="Number(websiteId)" @busy="childBusy=$event" />
    <div class="section-heading gsc-tools"><div class="inline"><IconButton icon="read" label="读取当前 GSC 页面" description="智能读取网页 Top 10 或整站每日数据" @click="captureGsc" :disabled="busy||!localGscEligible" /><span class="hint">GSC · 本地每日更新</span><HelpTip label="GSC 采集规则">Web · 无筛选 · 点击降序。网页 Top 10 与整站日数据可按任意顺序读取（每日表每页 100 行）。本地采集至少间隔 24 小时；上传云端仍须超过 20 天。</HelpTip></div><div v-if="websiteId" class="inline"><select id="website-stage" v-model="stageValue" class="site-stage" aria-label="阶段" title="网站阶段" :disabled="busy"><option v-if="!selectedSite?.stage" value="" disabled>阶段</option><option v-for="stage in websiteStages" :key="stage">{{ stage }}</option></select><IconButton v-if="stageChanged" icon="save" label="保存阶段" @click="saveStage" :disabled="busy" /></div></div>
    <p v-if="gscLoading" class="hint" role="status">正在检查本站更新时间…</p><ErrorNotice v-model="gscStatusError"><IconButton icon="refresh" label="重试检查" @click="loadGscStatus(true)" :disabled="busy" /></ErrorNotice><p v-if="nextUpdate" class="gsc-availability">{{ eligible?'可上传云端':'下次可上传云端：'+formatTime(nextUpdate) }}</p>
    <section v-if="collector?.kind==='gsc'" class="gsc-candidates" aria-label="待更新 GSC 网站"><div class="field-heading"><h3>待更新 <span v-if="gscResourcesLoaded" class="field-meta">{{ gscCandidates.length }}</span></h3><IconButton icon="refresh" label="刷新当前账号 GSC 网站" :disabled="busy" @click="loadGscResources(true)" /></div><p v-if="gscResourcesLoading" class="hint" role="status">正在读取当前账号网站…</p><p v-else-if="gscResourcesError" class="hint" role="status">{{ gscResourcesError }}</p><p v-else-if="gscResourcesLoaded&&!gscCandidates.length" class="hint">当前账号暂无其他待更新网站</p><ul v-if="gscCandidates.length"><li v-for="candidate in gscCandidates" :key="candidate.id"><span>{{ candidate.domain }}<small v-if="!candidate.known" class="field-meta">待核对</small></span><button type="button" :aria-label="'切换到 '+candidate.domain" :disabled="busy" @click="switchGscResource(candidate.property)"><ActionIcon name="current" />切换</button></li></ul></section>
    <div v-if="gscPreview" class="preview">
     <div class="gsc-preview-heading"><span class="field-meta" :title="gscPreview.period_start+' 至 '+gscPreview.period_end">{{ gscShortDate(gscPreview.period_start) }} 至 {{ gscShortDate(gscPreview.period_end) }}</span><button type="button" class="primary gsc-save" aria-label="上传 GSC 到云端" :disabled="busy||!canSaveGsc" :title="canSaveGsc?'保存当前 GSC 记录':'等待网页与整站日数据识别完整'" @click="saveGsc"><ActionIcon name="save" />保存</button></div>
     <GscMetrics :summary="gscPreview.summary" />
     <div v-if="ui.gsc" class="scroll" tabindex="0" role="region" aria-label="GSC 网页预览"><table><thead><tr><th>URL</th><th>展示</th><th>点击</th></tr></thead><tbody><tr v-for="(row,index) in ui.gsc.pages" :key="index"><td class="url"><div class="gsc-url"><a :href="row.url" :title="row.url" target="_blank" rel="noopener noreferrer">{{ gscUrlPath(row.url) }}</a><IconButton :icon="copiedUrl===row.url?'save':'copy'" :label="'复制 URL：'+row.url" @click="copyGscUrl(row.url)" /></div></td><td>{{ row.impressions ?? '—' }}</td><td>{{ row.clicks ?? '—' }}</td></tr></tbody></table></div>
    </div><InlineNotice v-model="notice" />
    <details class="manual"><summary>粘贴补齐</summary><label for="gsc-raw">网页榜单（URL、展示、点击）</label><textarea id="gsc-raw" v-model="ui.manual.raw" rows="5" placeholder="URL 展示 点击" />
     <label for="gsc-daily">整站每日表格（日期、点击、展示、CTR、平均排名）</label><textarea id="gsc-daily" v-model="ui.manual.daily" rows="5" placeholder="日期&#9;点击&#9;展示&#9;CTR&#9;平均排名" />
     <label for="gsc-property">GSC 资源</label><input id="gsc-property" v-model.trim="ui.manual.property" placeholder="https://example.com/ 或 sc-domain:example.com" />
     <div class="two"><div><label for="period-start">统计开始日期</label><input id="period-start" v-model="ui.manual.period_start" type="date" /></div><div><label for="period-end">统计结束日期</label><input id="period-end" v-model="ui.manual.period_end" type="date" /></div></div>
     <div class="two"><div v-for="metric in summaryFields" :key="metric.key"><label :for="'manual-'+metric.key">{{ metric.label }}</label><input :id="'manual-'+metric.key" v-model="ui.manual[metric.key]" inputmode="decimal" /></div></div>
     <label class="check"><input v-model="ui.manual.confirmed" type="checkbox" />确认来源为近 3 个月、Web、无筛选、完整 Top 10（点击降序）及每日表格</label><button type="button" @click="recognizeGsc" :disabled="busy||!eligible||!ui.manual.confirmed||!ui.manual.raw.trim()||!ui.manual.daily.trim()"><ActionIcon name="preview" />识别并预览</button>
    </details>
   </section>
   <section v-else-if="ui.tab==='site-search'"><SiteSearchCollector ref="siteSearchCollector" v-if="websiteId" :key="websiteId" :website-id="Number(websiteId)" :sites="sites" @busy="childBusy=$event" /><p v-else class="hint">请选择查询域名对应的网站</p></section>
   <form v-else-if="ui.tab==='quick'" aria-label="快捷录入" @submit.prevent="saveQuick"><fieldset :disabled="busy">
    <div v-if="ui.quick.kind!=='ahrefs-keywords'" class="field-heading inline"><QuickKindSelect :model-value="ui.quick.kind" :disabled="busy" @update:model-value="changeQuickKind" /><HelpTip v-if="ui.quick.kind==='ahrefs'" label="Ahrefs 更新规则">超过 15 天且 Organic keywords 变化才更新。仅采集已加载项目，K/M 为近似值。</HelpTip></div>
    <AhrefsCollector ref="ahrefsCollector" v-if="ui.quick.kind==='ahrefs'" @busy="childBusy=$event" /><AhrefsKeywordsCollector ref="keywordCollector" v-else-if="ui.quick.kind==='ahrefs-keywords'" :sites="sites" @busy="childBusy=$event"><template #kind><QuickKindSelect v-model="ui.quick.kind" :disabled="busy" compact /></template></AhrefsKeywordsCollector><fieldset v-else class="form-section"><legend class="sr-only">{{ quickTitles[ui.quick.kind] }}</legend>
    <template v-if="ui.quick.kind==='metrics'"><details><summary>识别内容数量</summary><div class="field-heading"><label for="counts-raw">明确的统计字段</label><div class="inline"><IconButton icon="read" label="读取 WordPress 已发布数" :disabled="busy" @click="captureCounts">WP</IconButton><IconButton icon="search" label="识别统计文字" @click="previewCounts" :disabled="busy||!countsRaw.trim()" /></div></div><textarea id="counts-raw" v-model="countsRaw" rows="3" @input="countsPreview=null" /><div v-if="countsPreview"><p class="hint">{{ countsSource }}</p><pre>{{ countsPreview }}</pre><label v-if="countsUrl&&matchWebsite(sites,countsUrl)!==Number(websiteId)" class="check"><input v-model="countsConfirmed" type="checkbox" />已核对来源归属</label><button type="button" @click="applyCounts" :disabled="!websiteId||!countsConfirmed"><ActionIcon name="download" />检查后带入数量</button></div></details><div class="two"><div v-for="field in countFields" :key="field.key"><label :for="field.key">{{ field.label }}</label><input :id="field.key" v-model="ui.quick[field.key]" type="number" min="0" step="1" /></div></div><label for="metric-date">统计日期</label><input id="metric-date" v-model="ui.quick.date" type="date" required /></template>
    <template v-else-if="['website','domain'].includes(ui.quick.kind)"><template v-if="ui.quick.kind==='website'"><label for="site-name">网站名称</label><input id="site-name" v-model.trim="ui.quick.name" required maxlength="200" /></template><div class="field-heading"><label for="domain">域名</label><IconButton icon="link" label="带入当前域名" @click="capturePage" :disabled="busy" /></div><input id="domain" v-model.trim="ui.quick.domain" required placeholder="example.com" autocapitalize="none" spellcheck="false" /><label for="registrar">注册商</label><input id="registrar" v-model.trim="ui.quick.registrar" required /><div class="two"><div><label for="registered">注册日期</label><input id="registered" v-model="ui.quick.registrar_date" type="date" required /></div><div><label for="expires">到期日期</label><input id="expires" v-model="ui.quick.expiry_date" type="date" required /></div></div></template>
    <template v-else-if="ui.quick.kind==='work'"><label for="work-kind">工作类型</label><select id="work-kind" :value="ui.quick.work_kind" @change="changeWorkKind($event)"><option v-for="kind in workKinds" :key="kind">{{ kind }}</option></select><ArticleDevelopment v-if="ui.quick.work_kind==='文章开发'" ref="articleDevelopment" :key="websiteId" :website-id="Number(websiteId)||0" @busy="childBusy=$event" @saved="quickReference?.refresh()" /></template>
    <template v-else><template v-if="ui.quick.kind==='task'"><label for="task-type">任务分类</label><select id="task-type" v-model="ui.quick.task_type"><option v-for="kind in ['SEO','内容','技术','其他']" :key="kind">{{ kind }}</option></select><label for="task-title">任务标题</label><input id="task-title" v-model="ui.quick.title" required maxlength="200" /></template><div class="field-heading"><label for="quick-content">{{ ui.quick.kind==='task'?'任务描述':'想法内容' }}</label><IconButton icon="read" label="读取选中文字" @click="capturePage" :disabled="busy" /></div><textarea id="quick-content" v-model="ui.quick.content" rows="5" :required="ui.quick.kind==='note'" maxlength="5000" /></template>
    <button v-if="!(ui.quick.kind==='work'&&ui.quick.work_kind==='文章开发')" class="primary" type="submit" :disabled="busy"><ActionIcon name="save" />{{ busy?'正在保存…':ui.quick.kind==='metrics'?'保存指标':'保存' }}</button><InlineNotice v-model="notice" /></fieldset></fieldset>
    <QuickReference ref="quickReference" v-if="['metrics','work','task','note'].includes(ui.quick.kind)" :website-id="Number(websiteId)||0" :kind="ui.quick.kind" @open="changeTab('context')" />
   </form>
   <Maintenance ref="activeTool" v-else-if="ui.tab==='maintenance'" :key="websiteId" :website-id="Number(websiteId)||0" @busy="childBusy=$event" @switch-website="switchWebsite" />
   <Income ref="activeTool" v-else-if="ui.tab==='income'" :website-id="Number(websiteId)||0" @scope="incomeScope=$event" @busy="childBusy=$event" />
   <Renewal ref="activeTool" v-else-if="ui.tab==='renewal'" @busy="childBusy=$event" @sites-changed="refreshCreatedSites" />
   <MarkdownTool v-else-if="ui.tab==='markdown'" ref="markdownTool" :sites="sites" @busy="childBusy=$event" />
   <section v-else><PromptLibrary ref="activeTool" :adding="promptOpen" @add="promptOpen=!promptOpen" @busy="childBusy=$event">
   <div v-if="promptOpen" id="prompt-add-form" class="prompt-collection"><form aria-label="快捷添加提示词" @submit.prevent="savePrompt">
    <div class="field-heading"><label for="prompt-raw">粘贴原始内容</label><div class="inline"><IconButton icon="read" label="读取选中文字" @click="capturePrompt" :disabled="busy" /><IconButton icon="search" label="识别" @click="recognizePrompt" :disabled="busy||!ui.promptPaste.trim()" /></div></div><textarea id="prompt-raw" v-model="ui.promptPaste" rows="5" placeholder="【提示词标题】运营.检查页面&#10;这里是提示词正文" />
    <div v-if="ui.prompt" id="prompt-editor" class="prompt-editor"><div class="prompt-metadata"><div><label for="prompt-category">分类</label><input id="prompt-category" v-model="ui.prompt.category_name" maxlength="50" /></div><div><label for="prompt-title">标题</label><input id="prompt-title" v-model="ui.prompt.title" maxlength="200" required /></div></div><label for="prompt-body">正文</label><textarea id="prompt-body" v-model="ui.prompt.content" rows="16" required maxlength="100000" /><button class="primary" type="submit" :disabled="busy"><ActionIcon name="plus" />{{ busy?'正在保存…':'添加提示词' }}</button>
     <button v-if="duplicateId" type="button" @click="showDuplicate" :disabled="busy"><ActionIcon name="preview" />查看已有条目</button><details v-if="duplicate" open><summary>{{ duplicate.title }}</summary><pre>{{ duplicate.content }}</pre></details>
    </div><InlineNotice v-model="notice" /></form></div></PromptLibrary></section>
  </template>
 </main>
 <QuickBar v-if="authenticated" :busy="busy" :permission-required="ahrefsPermissionRequired" :has-capture="!!pending" @action="shortcut" />
 <ToolBindings v-if="authenticated&&bindingsOpen" :initial="bindings" :owner="draftOwner" @close="bindingsOpen=false" @saved="bindingsSaved" />
 <PanelSettings v-if="authenticated&&settingsOpen" @close="settingsOpen=false" @busy="childBusy=$event" />
</template>
<script setup lang="ts">
import { gscShortDate, gscUrlPath, pendingGscSites } from './gsc-view'
import WebsiteOverview from './components/WebsiteOverview.vue'
import GscQueryCollector from './components/GscQueryCollector.vue'
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import GscMetrics from './components/GscMetrics.vue'
import SiteSearchCollector from './SiteSearchCollector.vue'
import {siteSearchTarget} from '../../shared/site-search'
import QuickBar from './components/QuickBar.vue'
import ToolSwitcher from './components/ToolSwitcher.vue'
import QuickKindSelect from './components/QuickKindSelect.vue'
import ToolBindings from './components/ToolBindings.vue'
import {defaultToolBindings,toolForPage,validateToolBindings,type ToolBinding} from './tool-bindings'
import type {CollectorState} from './collector-watch'
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import AhrefsCollector from './AhrefsCollector.vue'
import AhrefsKeywordsCollector from './AhrefsKeywordsCollector.vue'
import IconButton from './components/IconButton.vue'
import HelpTip from './components/HelpTip.vue'
import InlineNotice from './components/InlineNotice.vue'
import Maintenance from './Maintenance.vue'
import QuickReference from './QuickReference.vue'
import Income from './Income.vue'
import Renewal from './Renewal.vue'
import PromptLibrary from './PromptLibrary.vue'
import SiteContext from './SiteContext.vue'
import ArticleDevelopment from './ArticleDevelopment.vue'
import { rpc,bindSidebarWindow } from './rpc'
import {createDraftWriter} from './local-draft'
import {requireDraftVersion} from './draft-format'
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { parsePromptPaste, promptBodyText, validatePromptFields, type PromptFields } from '../../shared/prompts'
import { websiteStages } from '../../shared/website-classification'
import { workKinds } from '../../shared/website-management'
import { recognizeTopPages, validateTopPageSnapshot, type TopPageSnapshot } from '../../shared/top-pages'
import { gscCanUpdate, gscNextUpdate, gscIntervalMs, recognizeGscDays, validateGsc } from '../../shared/gsc'
import { todayShanghaiDate } from '../../functions/utils/domain-validation'
import PanelSettings from './components/PanelSettings.vue'
import { recognizeCounts } from './recognize'
import { defaultOrigin, emptyQuickForm, matchWebsite, gscBelongsToSite, collectorStateForPage, quickRequest, switchQuickWebsite, switchQuickKind, serviceOrigin, type SiteOption,type QuickKind,siteOptions } from './model'
const MarkdownTool=defineAsyncComponent(()=>import('./MarkdownTool.vue'))
const markdownTool=ref<{flushDraft:()=>Promise<void>;discardDraft:()=>void}>()
const siteSearchCollector=ref<{capture:(canApply?:()=>boolean)=>Promise<void>;flushDraft:()=>Promise<void>}>()
const ahrefsCollector=ref<{capture:(authorized?:boolean,canApply?:()=>boolean)=>Promise<void>;flushDraft:()=>Promise<void>}>()
const keywordCollector=ref<{capture:(authorized?:boolean)=>Promise<void>;flushDraft:()=>Promise<void>}>()
const activeTool=ref<{flushDraft:()=>Promise<void>;refresh?:()=>Promise<void>;refreshLocal?:()=>Promise<void>}>()
const articleDevelopment=ref<{flushDraft:()=>Promise<void>}>()
const flushDrafts=async()=>{await articleDevelopment.value?.flushDraft();await markdownTool.value?.flushDraft();await activeTool.value?.flushDraft?.();await ahrefsCollector.value?.flushDraft?.();await keywordCollector.value?.flushDraft?.();await siteSearchCollector.value?.flushDraft?.();try{await uiWriter.flush()}catch{throw new Error('本机草稿保存失败，请保留当前侧栏并重试')}}
const changeTab=(tab:string)=>run(async()=>{await readCurrent();await flushDrafts();manualToolPage=pageIdentity.value;routedPage=pageIdentity.value;ui.tab=tab})
declare const chrome:any
const origin=ref(defaultOrigin),username=ref(''),password=ref(''),authenticated=ref(false),rootBusy=ref(false),childBusy=ref(false),error=ref(''),notice=ref(''),sites=ref<SiteOption[]>([]),pending=ref<any>(null)
const busy=computed(()=>rootBusy.value||childBusy.value)
const promptOpen=ref(false),incomeScope=ref('website')
const quickReference=ref<{refresh:()=>Promise<void>}>()
const emptyManual=()=>({raw:'',daily:'',property:'',period_start:'',period_end:'',clicks:'',impressions:'',ctr:'',position:'',confirmed:false})
type GscDraft={gsc:(TopPageSnapshot&{gsc:NonNullable<TopPageSnapshot['gsc']>})|null;dailyDraft:{gsc:NonNullable<TopPageSnapshot['gsc']>}|null;manual:ReturnType<typeof emptyManual>}
const blank=()=>({version:2,stageDrafts:{} as Record<string,string>,manualPage:'',gscDrafts:{} as Record<string,GscDraft>,tab:'context',websiteId:'',quick:emptyQuickForm(todayShanghaiDate()),quickDrafts:{} as Record<string,ReturnType<typeof emptyQuickForm>>,promptPaste:'',prompt:null as PromptFields|null,dailyDraft:null as {gsc:NonNullable<TopPageSnapshot['gsc']>}|null,gsc:null as (TopPageSnapshot&{gsc:NonNullable<TopPageSnapshot['gsc']>})|null,manual:emptyManual()})
const ui=reactive(blank()),websiteId=computed(()=>ui.websiteId)
const copy=<T,>(value:T):T=>JSON.parse(JSON.stringify(value))
const setWebsite=(id:string)=>{
 if(id===ui.websiteId)return
 notice.value=''
 ui.gscDrafts[ui.websiteId||'none']=copy({gsc:ui.gsc,dailyDraft:ui.dailyDraft,manual:ui.manual})
 switchQuickWebsite(ui,id,todayShanghaiDate());ui.websiteId=id
 Object.assign(ui,copy(ui.gscDrafts[id||'none']||{gsc:null,dailyDraft:null,manual:emptyManual()}))
}
const usesWebsite=computed(()=>['context','maintenance','gsc','site-search'].includes(ui.tab)||ui.tab==='income'&&incomeScope.value==='website'||ui.tab==='quick'&&!['website','ahrefs','ahrefs-keywords'].includes(ui.quick.kind))
let switchingKind=false
watch(()=>ui.quick.kind,(kind,previous)=>{if(!switchingKind&&kind!==previous){switchingKind=true;switchQuickKind(ui,previous,todayShanghaiDate());switchingKind=false}},{flush:'sync'})
const currentPage=ref({windowId:0,tabId:0,url:'',title:''}),collector=ref<CollectorState|null>(null),ahrefsPermissionRequired=ref(false)
let currentReadVersion=0,sidebarWindowId:number|undefined
const pageIdentity=computed(()=>{try{const page=currentPage.value,url=new URL(page.url);url.hash='';const resource=url.origin==='https://search.google.com'?url.searchParams.get('resource_id'):null;return `${page.windowId}:${page.tabId}:`+(resource?url.origin+url.pathname+'?resource_id='+resource:url.href)}catch{return `${currentPage.value.windowId}:${currentPage.value.tabId}:unavailable`}})
const currentSiteId=computed(()=>{try{const url=new URL(currentPage.value.url);return matchWebsite(sites.value,url.origin==='https://search.google.com'?url.searchParams.get('resource_id')||url.href:siteSearchTarget(url.href)?'https://'+siteSearchTarget(url.href)!.domain:url.href)}catch{return null}})
const readCurrent=async()=>{
 const version=++currentReadVersion;collector.value=null;ahrefsPermissionRequired.value=false
 try{
  const page=await rpc({type:'CURRENT_PAGE'});if(version!==currentReadVersion)return
  currentPage.value=page
  try{const result=await rpc({type:'WATCH_COLLECTOR'});if(version===currentReadVersion)ahrefsPermissionRequired.value=Boolean(result.permissionRequired)}catch{}
 }catch{if(version===currentReadVersion)currentPage.value={windowId:sidebarWindowId||0,tabId:0,url:'',title:''}}
}
const collectorChanged=(message:any,sender:any)=>{
 if(message?.type==='PAGE_CONTEXT_CHANGED'&&sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('background.js')&&!sender.tab&&message.windowId===sidebarWindowId){void readCurrent();return false}
 const state=collectorStateForPage(message,sender,currentPage.value,chrome.runtime.id)
 if(state)collector.value=state
 return false
}

const pageStatus=computed(()=>{
 if(!currentPage.value.tabId)return '当前页面不可读取'
 if(!currentPage.value.url)return '当前网页未授权'
 if(!/^https?:/.test(currentPage.value.url))return '此页面不支持读取'
 if(!currentSiteId.value)return '当前页面未匹配网站'
 if(String(currentSiteId.value)!==websiteId.value)return '手选暂留 · 当前页面：'+sites.value.find(site=>site.id===currentSiteId.value)?.domains[0]
 return ''
})
let following=false,followBlocked=''
const bindings=ref<ToolBinding[]>([]),bindingsReady=ref(false),bindingsOpen=ref(false),settingsOpen=ref(false)
let routedPage='',routedPromptPage='',manualToolPage=''
const loadBindings=async()=>{bindingsReady.value=false;routedPage='';routedPromptPage='';manualToolPage='';const stored=await rpc({type:'TOOL_DRAFT',key:'bindings:global'});if(stored!=null)requireDraftVersion(stored,2);bindings.value=stored==null?defaultToolBindings.map(rule=>({...rule})):validateToolBindings(stored.rules);bindingsReady.value=true}
const bindingsSaved=(rules:ToolBinding[])=>{bindings.value=rules;routedPage='';manualToolPage='';routedPromptPage=''}
const followTool=async()=>{
 const promptMatch=collector.value?.kind==='prompts'&&collector.value.ready
 if(!ready||!authenticated.value||!bindingsReady.value||busy.value||bindingsOpen.value||settingsOpen.value||manualToolPage===pageIdentity.value||routedPage===pageIdentity.value&&(!promptMatch||routedPromptPage===pageIdentity.value))return
 const page=pageIdentity.value,target=promptMatch?'prompts':toolForPage(currentPage.value.url,bindings.value,Boolean(matchWebsite(sites.value,currentPage.value.url)))
 routedPage=page
 if(promptMatch)routedPromptPage=page
 if(!promptMatch&&target===ui.tab&&(target!=='quick'||ui.quick.kind==='metrics'))return
 rootBusy.value=true
 try{await flushDrafts();if(page!==pageIdentity.value||!authenticated.value)return;if(target==='ahrefs')openQuick(currentPage.value.url.startsWith('https://app.ahrefs.com/site-explorer/organic-keywords')?'ahrefs-keywords':'ahrefs');else if(target==='quick')openQuick('metrics');else ui.tab=target;if(promptMatch)promptOpen.value=true}
 catch(cause){error.value=(cause as Error).message}finally{rootBusy.value=false}
}
watch(()=>[pageIdentity.value,currentSiteId.value,collector.value?.kind,collector.value?.ready,busy.value,authenticated.value,bindingsReady.value,bindingsOpen.value,settingsOpen.value,bindings.value],()=>{void followTool()},{flush:'post'})
watch(pageIdentity,value=>{if(ui.manualPage&&ui.manualPage!==value)ui.manualPage='';followBlocked='';manualToolPage='';routedPromptPage=''},{flush:'sync'})
const followWebsite=async()=>{
 if(!ready||!authenticated.value||!usesWebsite.value||busy.value||bindingsOpen.value||settingsOpen.value||following||followBlocked===pageIdentity.value||ui.manualPage===pageIdentity.value||String(currentSiteId.value||'')===websiteId.value)return
 following=true;rootBusy.value=true
 try{await flushDrafts();if(usesWebsite.value&&ui.manualPage!==pageIdentity.value)setWebsite(currentSiteId.value?String(currentSiteId.value):'')}
 catch(cause){followBlocked=pageIdentity.value;error.value=(cause as Error).message}finally{following=false;rootBusy.value=false}
}
watch(()=>[pageIdentity.value,currentSiteId.value,usesWebsite.value,busy.value,bindingsOpen.value,settingsOpen.value],()=>{void followWebsite()},{flush:'post'})
const switchWebsite=(id:string)=>{const page=pageIdentity.value;void run(async()=>{await flushDrafts();if(id&&!sites.value.some(site=>String(site.id)===id)){await fetchSites(true);if(!sites.value.some(site=>String(site.id)===id))throw new Error('网站已不存在，请刷新维护资料')}ui.manualPage=page===pageIdentity.value?page:'';followBlocked='';setWebsite(id)})}
const selectWebsite=(event:Event)=>{const input=event.target as HTMLSelectElement,id=input.value;input.value=websiteId.value;switchWebsite(id)}
const useCurrentSite=()=>run(async()=>{await flushDrafts();ui.manualPage='';followBlocked='';if(currentSiteId.value)setWebsite(String(currentSiteId.value))})
const openQuick=(kind:string)=>{ui.quick.kind=kind as typeof ui.quick.kind;ui.tab='quick'}
const openOverview=(kind:string,id:number)=>run(async()=>{await flushDrafts();setWebsite(String(id));manualToolPage=pageIdentity.value;routedPage=pageIdentity.value;if(kind==='gsc')ui.tab='gsc';else openQuick('work')})
const openQuickSafely=(kind:string)=>run(async()=>{await readCurrent();await flushDrafts();manualToolPage=pageIdentity.value;routedPage=pageIdentity.value;openQuick(kind)})
const tabChanged=(info?:any)=>{if(!info?.windowId||info.windowId===sidebarWindowId)void readCurrent()}
const tabUpdated=(_id:number,change:any,tab:any)=>{if(tab.windowId===sidebarWindowId&&tab.active&&(change.url||change.status==='complete'))void readCurrent()}
const selectedSite=computed(()=>sites.value.find(site=>site.id===Number(websiteId.value)))
const stageValue=computed({get:()=>ui.stageDrafts[websiteId.value]??selectedSite.value?.stage??'',set:value=>{ui.stageDrafts[websiteId.value]=value}})
const stageChanged=computed(()=>websiteStages.some(stage=>stage===stageValue.value)&&stageValue.value!==selectedSite.value?.stage)
const saveStage=()=>run(async()=>{if(!stageChanged.value)return;if(stageValue.value==='暂停'&&!confirm('暂停将立即清除该站采集明细，保留人工经营记录。继续？'))return;const id=websiteId.value,stage=stageValue.value;await rpc({type:'API',path:`/api/websites/${id}`,method:'PATCH',body:{stage}});const site=sites.value.find(site=>site.id===Number(id));if(site)site.stage=stage as typeof websiteStages[number];if(ui.stageDrafts[id]===stage)delete ui.stageDrafts[id];notice.value='阶段已保存'})
type GscStatus={saved_at:string|null;known:boolean;loading:boolean;error:string}
const gscStatuses=reactive<Record<number,GscStatus>>({}),gscClock=ref(Date.now())
const gscTargetId=computed(()=>currentSiteId.value?(ui.manualPage===pageIdentity.value?Number(websiteId.value):currentSiteId.value):0)
const emptyGscStatus=():GscStatus=>({saved_at:null,known:false,loading:false,error:''})
const selectedGscStatus=computed(()=>gscStatuses[Number(websiteId.value)]||emptyGscStatus())
const gscLoading=computed(()=>selectedGscStatus.value.loading),gscStatusError=computed({get:()=>selectedGscStatus.value.error,set:value=>{const status=gscStatuses[Number(websiteId.value)];if(status)status.error=value}})
const eligible=computed(()=>Boolean(websiteId.value)&&selectedGscStatus.value.known&&!gscLoading.value&&!gscStatusError.value&&gscCanUpdate(selectedGscStatus.value.saved_at,gscClock.value))
const nextUpdate=computed(()=>selectedGscStatus.value.known?gscNextUpdate(selectedGscStatus.value.saved_at):null)
const gscRequests=new Map<number,Promise<void>>()
const loadGscStatus=(force=false,id=Number(websiteId.value)):Promise<void>=>{
 if(!id||!authenticated.value)return Promise.resolve()
 if(gscRequests.has(id))return gscRequests.get(id)!
 if(!force&&(gscStatuses[id]?.known||gscStatuses[id]?.error))return Promise.resolve()
 gscStatuses[id]||=emptyGscStatus();const status=gscStatuses[id]!;status.loading=true;status.error=''
 let request!:Promise<void>
 request=(async()=>{try{const data=await rpc({type:'GSC_STATUS',id,localOnly:true});Object.assign(status,{saved_at:data.gsc_saved_at??null,known:true})}catch(cause){status.known=false;status.error=(cause as Error).message}finally{status.loading=false;if(gscRequests.get(id)===request)gscRequests.delete(id)}})()
 gscRequests.set(id,request);return request
}
watch(()=>[authenticated.value,ui.tab,websiteId.value,collector.value?.kind,collector.value?.ready,gscTargetId.value],()=>{
 if(!authenticated.value)return
 const ids=new Set<number>()
 if(ui.tab==='gsc'&&websiteId.value)ids.add(Number(websiteId.value))
 if(collector.value?.kind==='gsc'&&collector.value.ready&&gscTargetId.value)ids.add(gscTargetId.value)
 for(const id of ids)void loadGscStatus(false,id)
},{flush:'post'})
let cooldownTimer:ReturnType<typeof setTimeout>|undefined
const refreshGscClock=()=>{gscClock.value=Date.now();clearTimeout(cooldownTimer);const times=Object.values(gscStatuses).map(status=>Date.parse(gscNextUpdate(status.saved_at)||'')).filter(time=>time>gscClock.value);if(times.length)cooldownTimer=setTimeout(refreshGscClock,Math.min(2147483647,Math.min(...times)-gscClock.value))}
watch(()=>Object.values(gscStatuses).map(status=>status.saved_at),refreshGscClock)
let localGscRead=0
const refreshLocalGscStatuses=async()=>{const version=++localGscRead;for(const id of new Set([ui.tab==='gsc'?Number(websiteId.value):0,gscTargetId.value])){if(!id||!gscStatuses[id])continue;const data=await rpc({type:'GSC_STATUS',id,localOnly:true});if(version===localGscRead&&authenticated.value&&data.known&&gscStatuses[id])Object.assign(gscStatuses[id]!,{saved_at:data.gsc_saved_at,known:true,error:''})}}
const actionCollector=computed(()=>{
 const state=collector.value;if(state?.kind==='prompts')return null;if(state?.kind!=='gsc')return state
 const id=gscTargetId.value,status=gscStatuses[id],site=sites.value.find(site=>site.id===id)
 let reason=''
 if(!id)reason='当前页面未匹配网站'
 else if(!gscBelongsToSite(site,new URL(state.url).searchParams.get('resource_id')||''))reason='GSC 资源与目标网站不一致'
 else if(status?.loading)reason='正在检查本站更新时间…'
 else if(!status?.known)reason=status?.error||'更新时间未确认，请进入 GSC 采集页重试'
 else if(localGscTimes.value[id]&&gscClock.value-localGscTimes.value[id]!*1000<86400000)reason='本地 GSC 采集至少间隔 24 小时'
 return reason?{...state,ready:false,reason}:state
})
const localGscTimes=ref<Record<number,number>>({})
const localGscEligible=computed(()=>!localGscTimes.value[Number(websiteId.value)]||gscClock.value-localGscTimes.value[Number(websiteId.value)]!*1000>=86400000)
async function readLocalGsc(){try{const data=await rpc({type:'LOCAL_GSC'});localGscTimes.value=Object.fromEntries(data.items.map((item:any)=>[item.websiteId,item.savedAt]))}catch{/* Native status is displayed separately. */}}
watch(websiteId,()=>{void readLocalGsc()})
const gscPreview=computed(()=>ui.gsc?.gsc||ui.dailyDraft?.gsc)
const summaryFields=[{key:'clicks',label:'整站点击'},{key:'impressions',label:'整站展示'},{key:'ctr',label:'整站 CTR'},{key:'position',label:'平均排名'}] as const
const countsRaw=ref(''),countsPreview=ref<Record<string,number>|null>(null),countsSource=ref(''),countsTarget=ref(''),countsUrl=ref(''),countsConfirmed=ref(false)
watch(()=>[ui.websiteId,ui.quick.kind],()=>{countsRaw.value='';countsPreview.value=null;countsSource.value='';countsUrl.value='';countsTarget.value='';countsConfirmed.value=false},{flush:'sync'})
const previewCounts=()=>run(()=>{const values=recognizeCounts(countsRaw.value);if(!Object.keys(values).length)throw new Error('未找到明确的公开页面总量、文章数量或计算器数量');countsPreview.value=values;countsTarget.value=websiteId.value;countsUrl.value='';countsConfirmed.value=true;countsSource.value='粘贴的明确统计字段'})
const readCounts=async()=>{const target=websiteId.value,result=await rpc({type:'CAPTURE_COUNTS'});if(target!==websiteId.value)throw new Error('目标网站已变化，请重新读取');countsPreview.value=result.values;countsTarget.value=target;countsUrl.value=result.url;countsConfirmed.value=matchWebsite(sites.value,result.url)===Number(target);countsSource.value=result.source+' · '+result.url}
const captureCounts=()=>run(readCounts)
const applyCounts=()=>{if(countsTarget.value!==websiteId.value||!countsConfirmed.value){error.value='请先核对来源与目标网站';return}if(countsPreview.value)for(const [key,value] of Object.entries(countsPreview.value))(ui.quick as any)[key]=String(value);countsPreview.value=null}
const countFields=[{key:'page_count',label:'页面总量'},{key:'calculator_count',label:'计算器数量'},{key:'article_count',label:'文章数量'},{key:'daily_clicks',label:'日点击'}] as const
const quickTitles={metrics:'网站指标',website:'网站与主域名',domain:'域名注册资料',work:'工作登记',task:'网站任务',note:'运营想法',ahrefs:'Ahrefs 指标','ahrefs-keywords':'Ahrefs 关键词'}
const duplicateId=ref<number|null>(null),duplicate=ref<any>(null)
const formatTime=(value:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'}).format(new Date(value))
const run=async(action:()=>Promise<void>|void)=>{if(busy.value)return;rootBusy.value=true;error.value='';notice.value='';try{await action()}catch(e){error.value=e instanceof Error?e.message:'操作失败'}finally{rootBusy.value=false}}
const changeQuickKind=(kind:QuickKind)=>run(async()=>{await articleDevelopment.value?.flushDraft();ui.quick.kind=kind})
const changeWorkKind=(event:Event)=>run(async()=>{const control=event.target as HTMLSelectElement,kind=control.value;try{await articleDevelopment.value?.flushDraft();ui.quick.work_kind=kind}finally{control.value=ui.quick.work_kind}})
let draftOwner:string|null=null
const uiWriter=createDraftWriter((value:{draft:unknown;owner:string|null})=>rpc({type:'DRAFT',...value}),()=>{error.value='本机草稿保存失败，请保留当前侧栏并重试'})
const restoreDraft=(draft:any)=>{if(draft!=null)requireDraftVersion(draft,2);switchingKind=true;Object.assign(ui,blank(),draft||{},{version:2,manual:{...emptyManual(),...draft?.manual}});switchingKind=false}
const login=()=>run(async()=>{const service=serviceOrigin(origin.value);if(!await chrome.permissions.request({origins:[service+'/*']}))throw new Error('未允许访问服务地址');await rpc({type:'LOGIN',origin:service,username:username.value,password:password.value});password.value='';const state=await rpc({type:'STATE'});ready=false;localGscRead++;gscRequests.clear();for(const id of Object.keys(gscStatuses))delete gscStatuses[Number(id)];draftOwner=state.owner;restoreDraft(state.draft);authenticated.value=true;await fetchSites(false);await loadBindings();ready=true;await readCurrent();uiWriter.update({draft:ui,owner:draftOwner})})
const logout=()=>{if(busy.value||!confirm('退出将清除本机所有草稿和待载入内容，是否继续？'))return;return run(async()=>{await rpc({type:'LOGOUT'});markdownTool.value?.discardDraft();authenticated.value=false;bindingsOpen.value=false;settingsOpen.value=false;bindingsReady.value=false;sites.value=[];pending.value=null;Object.assign(ui,blank());password.value=''})}
const fetchSites=async(force:boolean)=>{sites.value=(await rpc({type:'SITES',force})).sort((a:SiteOption,b:SiteOption)=>(a.domains[0]||'').localeCompare(b.domains[0]||''))}
const refreshCreatedSites=async()=>{try{await fetchSites(false)}catch{error.value='域名已保存，网站列表刷新失败，请点击刷新网站列表'}}
const loadSites=(force:boolean)=>run(async()=>{await fetchSites(force);if(['context','maintenance'].includes(ui.tab))await activeTool.value?.refresh?.()})
const applyPage=(page:any)=>{
 if(!/^https?:/.test(page.url))throw new Error('当前页面不支持收集')
 const kind=ui.quick.kind
 if(['website','domain'].includes(kind)){ui.quick.domain=new URL(page.url).hostname;if(kind==='website')ui.quick.name=page.title||'';return}
 if(kind==='task'||kind==='note'){ui.quick.content=(page.text?page.text+'\n\n来源：':'')+page.url;if(kind==='task'&&!ui.quick.title)ui.quick.title=(page.title||'页面发现').slice(0,200);return}
 if(kind==='metrics'){const values=recognizeCounts(page.text||page.visible_text||'');if(!Object.keys(values).length)throw new Error('未找到明确统计字段，请使用 WP 读取或粘贴统计文字');countsPreview.value=values;countsTarget.value=websiteId.value;countsUrl.value=page.url;countsConfirmed.value=matchWebsite(sites.value,page.url)===Number(websiteId.value);countsSource.value='当前网页统计 · '+page.url}
}
const capturePage=()=>run(async()=>{
 const kind=ui.quick.kind
 if(['task','note'].includes(kind)&&ui.quick.content&&!confirm('读取内容将替换当前正文，是否继续？'))return
 if(['website','domain'].includes(kind)&&(ui.quick.domain||kind==='website'&&ui.quick.name)&&!confirm('带入域名将替换当前域名资料，是否继续？'))return
 const page=await rpc({type:'CAPTURE_PAGE'})
 if(['task','note'].includes(kind)&&!page.text?.trim())throw new Error('请先在网页选中文字，或直接粘贴内容')
 applyPage(page);notice.value='已带入，请检查后保存'
})
const consumeCapture=async(id:string)=>{await rpc({type:'CONSUME_CAPTURE',id});if(pending.value?.id===id)pending.value=null}
const dismissCapture=()=>run(async()=>{const id=pending.value?.id;if(id)await consumeCapture(id)})
const loadCapture=()=>run(async()=>{
 const capture=copy(pending.value);if(!capture)return
 await flushDrafts()
 if(capture.mode==='prompts'){
  if((ui.promptPaste||ui.prompt)&&!confirm('载入新收集的内容会替换当前提示词草稿，是否继续？'))return
  ui.tab='prompts';ui.promptPaste=capture.text;ui.prompt=null
 }else{
  const matched=matchWebsite(sites.value,capture.url),kind=capture.mode==='task'||capture.mode==='note'?capture.mode:!matched?'website':ui.quick.kind
  const target=matched&&ui.manualPage!==pageIdentity.value?String(matched):websiteId.value
  const existing=target===websiteId.value&&kind===ui.quick.kind?ui.quick:ui.quickDrafts[`${target||'none'}:${kind}`]
  if(existing&&['name','title','content','domain','registrar','registrar_date','expiry_date','page_count','calculator_count','article_count','daily_clicks'].some(key=>(existing as any)[key]!=='' )&&!confirm('载入新收集的内容会替换目标草稿，是否继续？'))return
  if(target!==websiteId.value)setWebsite(target)
  openQuick(kind);applyPage(capture)
 }
 await consumeCapture(capture.id)
})
const sameGscReport=(a:NonNullable<TopPageSnapshot['gsc']>,b:NonNullable<TopPageSnapshot['gsc']>)=>a.property===b.property&&a.period_start===b.period_start&&a.period_end===b.period_end&&a.summary.clicks===b.summary.clicks&&a.summary.impressions===b.summary.impressions
const readGsc=async(daily?:boolean,prepare=false,canApply=()=>true)=>{
 if(!localGscEligible.value)throw new Error('本地 GSC 采集至少间隔 24 小时')
 const target=websiteId.value,page=pageIdentity.value,result=await rpc(prepare?{type:'PREPARE_GSC',mode:daily?'daily':'pages'}:{type:'CAPTURE_GSC',daily})
 if(!canApply())return
 if(page!==pageIdentity.value||target!==websiteId.value)throw new Error('当前页面已变化，请重新读取')
 if(!gscBelongsToSite(selectedSite.value,result.gsc.property))throw new Error('GSC 资源与目标网站不一致，请先使用当前网站或选择正确网站')
 if(result.daily){
  const next={...result.gsc,daily:result.daily},validation=validateGsc(next,true);if(validation)throw new Error(validation)
  if(ui.gsc){if(!sameGscReport(ui.gsc.gsc,next))throw new Error('每日表与 Top 10 的资源、日期或整站汇总不同，请使用同一份报告重新读取');ui.gsc.gsc=next}
  else ui.dailyDraft={gsc:next}
  notice.value=''
 }else{
  const snapshot={...result,recorded_date:todayShanghaiDate()},validation=validateTopPageSnapshot(snapshot);if(validation)throw new Error(validation)
  const previous=ui.dailyDraft?.gsc||ui.gsc?.gsc
  if(previous?.daily?.length&&sameGscReport(previous,snapshot.gsc))snapshot.gsc={...snapshot.gsc,daily:previous.daily}
  ui.gsc=snapshot;ui.dailyDraft=null
  notice.value=''
 }
 if(ui.gsc?.gsc.daily?.length){const result=await rpc({type:'LOCAL_GSC',id:Number(target),snapshot:copy(ui.gsc)});localGscTimes.value[Number(target)]=result.savedAt;notice.value='GSC 已更新到本机，未上传 D1；24 小时后可再次采集'}
}
const captureGsc=()=>run(()=>readGsc())
let lastAutomaticRead=''
const automaticRead=async()=>{
 const state=actionCollector.value,page=pageIdentity.value
 if(!ready||!authenticated.value||busy.value||bindingsOpen.value||settingsOpen.value||!state||!state.ready&&!state.preparable||!state.revision)return
 if(state.kind==='gsc'&&(ui.tab!=='gsc'||!localGscEligible.value||String(gscTargetId.value)!==websiteId.value||ui.manual.raw.trim()||ui.manual.daily.trim()))return
 if(state.kind==='site-search'&&(ui.tab!=='site-search'||!siteSearchCollector.value||String(currentSiteId.value)!==websiteId.value))return
 if(state.kind==='ahrefs'&&(state.report==='keywords'||ui.tab!=='quick'||ui.quick.kind!=='ahrefs'||!ahrefsCollector.value))return
 const token=page+':'+websiteId.value+':'+state.kind+':'+(state.mode||'')+':'+state.revision+':'+Boolean(state.pairReady)
 if(token===lastAutomaticRead)return
 lastAutomaticRead=token
 rootBusy.value=true
 try{await flushDrafts();const current=()=>page===pageIdentity.value&&collector.value?.url===state.url&&(state.preparable||collector.value?.revision===state.revision);if(!current()){lastAutomaticRead='';return}if(state.kind==='gsc'){
  await readGsc(state.mode==='daily',Boolean(state.preparable),current)
  const samePage=()=>page===pageIdentity.value&&String(gscTargetId.value)===websiteId.value&&localGscEligible.value
  if(state.pairReady&&samePage()&&!ui.manual.raw.trim()&&!ui.manual.daily.trim()){
   if(ui.gsc&&!ui.gsc.gsc.daily?.length)await readGsc(true,true,samePage)
   else if(ui.dailyDraft&&!ui.gsc)await readGsc(false,true,samePage)
  }
 }else if(state.kind==='site-search')await siteSearchCollector.value?.capture(current);else await ahrefsCollector.value?.capture(true,current);if(!current())lastAutomaticRead='';error.value=''}
 catch(cause){if(page===pageIdentity.value)error.value=(cause as Error).message}finally{rootBusy.value=false}
}
watch(()=>[actionCollector.value,ui.tab,ui.quick.kind,websiteId.value,busy.value,bindingsOpen.value,settingsOpen.value,ahrefsCollector.value,siteSearchCollector.value],()=>{void automaticRead()},{flush:'post'})
const canSaveGsc=computed(()=>eligible.value&&!!ui.gsc&&!!gscPreview.value?.daily?.length&&gscBelongsToSite(selectedSite.value,ui.gsc.gsc.property))
const copiedUrl=ref('');let copyTimer:ReturnType<typeof setTimeout>|undefined
const copyGscUrl=(url:string)=>run(async()=>{try{await navigator.clipboard.writeText(url);copiedUrl.value=url;clearTimeout(copyTimer);copyTimer=setTimeout(()=>{copiedUrl.value=''},2000);notice.value='URL 已复制'}catch{throw new Error('复制失败，请手动选择完整 URL 复制')}})
const recognizeGsc=()=>run(()=>{if(!ui.manual.confirmed)throw new Error('请先确认 GSC 统计口径与榜单完整性');const number=(value:string)=>value.trim()===''?null:Number(value.replace(/,/g,''));const m=ui.manual;const body={recorded_date:todayShanghaiDate(),pages:recognizeTopPages(m.raw),gsc:{property:m.property,period_start:m.period_start,period_end:m.period_end,preset:'3_months' as const,search_type:'web' as const,filters:[] as never[],sort:'clicks_desc' as const,daily:recognizeGscDays(m.daily),summary:{clicks:number(m.clicks) as number,impressions:number(m.impressions) as number,ctr:number(m.ctr),position:number(m.position)}}};const validation=validateTopPageSnapshot(body);if(validation)throw new Error(validation);if(!gscBelongsToSite(selectedSite.value,m.property))throw new Error('GSC 资源与目标网站不一致，请先选择正确网站');ui.gsc=body;ui.dailyDraft=null})
const saveGsc=()=>run(async()=>{if(!websiteId.value||!ui.gsc)throw new Error('请先选择网站并识别数据');if(!eligible.value)throw new Error('距上次 GSC 更新须超过 20 天');if(!gscBelongsToSite(selectedSite.value,ui.gsc.gsc.property))throw new Error('GSC 资源与目标网站不一致');const validation=validateGsc(ui.gsc.gsc,true);if(validation)throw new Error(validation);try{const saved=await rpc({type:'API',path:`/api/websites/${websiteId.value}/top-pages`,method:'POST',body:ui.gsc});if(selectedSite.value)selectedSite.value.gsc_saved_at=saved.gsc_saved_at;gscStatuses[Number(websiteId.value)]={saved_at:saved.gsc_saved_at,known:true,loading:false,error:''};ui.gsc=null;ui.dailyDraft=null;notice.value='GSC 已保存，超过 20 天后可再次更新'}catch(e){const next=(e as any).data?.next_update_at;if(next&&selectedSite.value){selectedSite.value.gsc_saved_at=new Date(Date.parse(next)-gscIntervalMs-1).toISOString();gscStatuses[Number(websiteId.value)]={saved_at:selectedSite.value.gsc_saved_at!,known:true,loading:false,error:''}}throw e}})
const saveQuick=()=>run(async()=>{const kind=ui.quick.kind,request=quickRequest(ui.quick),saved=await rpc({type:'API',...request});notice.value='已保存到工作区';delete ui.quickDrafts[`${websiteId.value||'none'}:${kind}`];ui.quick={...emptyQuickForm(todayShanghaiDate()),kind,website_id:websiteId.value};await quickReference.value?.refresh();if(['website','domain'].includes(kind)){try{await fetchSites(false);const id=kind==='website'?saved.website?.id:saved.website_id;if(id){ui.manualPage=pageIdentity.value;setWebsite(String(id));notice.value='已保存到工作区'}}catch(cause){error.value='已保存成功，列表刷新失败，请点击刷新网站列表重试：'+(cause as Error).message}}})
const capturePrompt=()=>run(async()=>{if((ui.promptPaste||ui.prompt)&&!confirm('读取内容将替换当前提示词草稿，是否继续？'))return;const page=await rpc({type:'CAPTURE_PAGE'});if(!page.text?.trim())throw new Error('请先在网页选中文字，或直接粘贴内容');ui.promptPaste=page.text;ui.prompt=null;duplicateId.value=null;duplicate.value=null;await nextTick();document.getElementById('prompt-raw')?.focus()})
const recognizePrompt=()=>run(async()=>{const parsed=parsePromptPaste(ui.promptPaste);ui.prompt={...parsed,content:promptBodyText(parsed.content)};duplicateId.value=null;duplicate.value=null;await nextTick();document.getElementById('prompt-category')?.focus({preventScroll:true});document.getElementById('prompt-editor')?.scrollIntoView({block:'start',behavior:'instant'})})
watch(()=>ui.promptPaste,()=>{ui.prompt=null;duplicateId.value=null;duplicate.value=null})
watch(()=>[ui.tab,ui.promptPaste,ui.prompt],()=>{if(ui.tab==='prompts'&&(ui.promptPaste||ui.prompt))promptOpen.value=true},{immediate:true})
const savePrompt=()=>run(async()=>{if(!ui.prompt)throw new Error('请先识别提示词');const fields=validatePromptFields(ui.prompt);try{await rpc({type:'PROMPT_WRITE',path:'/api/prompts',method:'POST',body:fields});ui.promptPaste='';ui.prompt=null;notice.value='提示词已保存本地，后台同步云端';await activeTool.value?.refreshLocal?.()}catch(e){duplicateId.value=(e as any).data?.existing_id||null;throw e}})
const showDuplicate=()=>run(async()=>{duplicate.value=await rpc({type:'API',path:`/api/prompts/${duplicateId.value}`,method:'GET'})})
const shortcut=(key:string)=>{
 if(busy.value)return
 if(key==='load-capture'){void loadCapture();return}
 if(key==='dismiss-capture'){void dismissCapture();return}
 if(key==='logout'){void logout();return}
 const choosingTool=['markdown','counts','prompt','note'].includes(key)
 // Permission requests remain on the original user gesture, before flushing or mounting.
 const permission=key==='allow-ahrefs'?chrome.permissions.request({origins:['https://app.ahrefs.com/*']}):null
 return run(async()=>{
  if(permission&&!await permission)throw new Error('未允许读取 Ahrefs，请在更多操作中重新授权')
  if(choosingTool)await readCurrent()
  await flushDrafts()
  if(choosingTool){manualToolPage=pageIdentity.value;routedPage=pageIdentity.value}
  if(key==='bindings'){bindingsOpen.value=true;return}
  if(key==='settings'){settingsOpen.value=true;return}
  if(key==='allow-ahrefs'){await readCurrent();return}
  if(key==='markdown'){ui.tab='markdown';return}
  if(key==='counts'){openQuick('metrics');await readCounts();await nextTick();const details=document.getElementById('counts-raw')?.closest('details');if(details)details.open=true;return}
  if(key==='prompt'){
   ui.tab='prompts';promptOpen.value=true
   await nextTick();document.getElementById('prompt-raw')?.focus();return
  }
  if(key==='note'){
   openQuick('note')
   await nextTick();document.getElementById('quick-content')?.focus()
  }
 })
}
const gscProperties=ref<string[]>([]),gscResourcesLoading=ref(false),gscResourcesLoaded=ref(false),gscResourcesError=ref('')
const gscCandidates=computed(()=>pendingGscSites(gscProperties.value,sites.value,Number(websiteId.value),gscClock.value))
let resourcePage=''
const resourceIdentity=()=>pageIdentity.value+'|'+(collector.value?.account||'')+'|'+Boolean(collector.value?.resourcesReady)
const loadGscResources=async(force=false)=>{
 if(!ready||!authenticated.value||ui.tab!=='gsc'||busy.value||bindingsOpen.value||settingsOpen.value||collector.value?.kind!=='gsc')return
 const key=resourceIdentity()
 if(!force&&resourcePage===key)return
 resourcePage=key;gscResourcesLoading.value=true;gscResourcesLoaded.value=false;gscResourcesError.value='';gscProperties.value=[];rootBusy.value=true
 try{const result=await rpc({type:'GSC_RESOURCES',force});if(key!==resourceIdentity())return;gscProperties.value=result.properties;gscResourcesLoaded.value=Boolean(result.complete);if(!result.complete)gscResourcesError.value='账号资源列表尚未读全，请点击刷新重试'}
 catch(cause){if(key===resourceIdentity())gscResourcesError.value='账号网站读取失败：'+(cause as Error).message}
 finally{gscResourcesLoading.value=false;rootBusy.value=false}
}
watch(()=>[ui.tab,pageIdentity.value,collector.value?.account,collector.value?.resourcesReady,busy.value,bindingsOpen.value,settingsOpen.value],()=>{void loadGscResources()},{flush:'post'})
const switchGscResource=(property:string)=>run(async()=>{await flushDrafts();await rpc({type:'SWITCH_GSC_RESOURCE',property});ui.manualPage='';const id=matchWebsite(sites.value,property);if(id)setWebsite(String(id))})
let ready=false
watch(ui,()=>{if(ready&&authenticated.value)uiWriter.update({draft:ui,owner:draftOwner})},{deep:true,flush:'sync'})
const storageChanged=(changes:any,area:string)=>{if(area!=='local')return;if(authenticated.value&&changes.sites?.newValue?.items){try{sites.value=siteOptions(changes.sites.newValue.items).sort((a,b)=>(a.domains[0]||'').localeCompare(b.domains[0]||''))}catch(cause){error.value=(cause as Error).message}}if(changes.pendingCapture)pending.value=changes.pendingCapture.newValue||null;if(changes.connection&&!changes.connection.newValue){authenticated.value=false;localGscRead++;gscRequests.clear();for(const id of Object.keys(gscStatuses))delete gscStatuses[Number(id)]}if(authenticated.value&&(changes.cache||changes.cooldowns||changes.sites))void refreshLocalGscStatuses().catch(cause=>{if(authenticated.value)error.value='本机更新时间读取失败：'+cause.message})}
onMounted(()=>{window.addEventListener('focus',refreshGscClock);document.addEventListener('visibilitychange',refreshGscClock);chrome.runtime.onMessage.addListener(collectorChanged);chrome.permissions.onAdded?.addListener(tabChanged);chrome.permissions.onRemoved?.addListener(tabChanged);chrome.tabs.onActivated?.addListener(tabChanged);chrome.tabs.onUpdated?.addListener(tabUpdated);void run(async()=>{sidebarWindowId=await bindSidebarWindow();const state=await rpc({type:'STATE'});origin.value=state.origin;authenticated.value=state.authenticated;draftOwner=state.owner;pending.value=state.pendingCapture;if(state.draft)restoreDraft(state.draft);if(authenticated.value){await fetchSites(false);await loadBindings();await readCurrent()}ready=true;uiWriter.update({draft:ui,owner:draftOwner});chrome.storage.onChanged.addListener(storageChanged)})})
onUnmounted(()=>{clearTimeout(copyTimer);clearTimeout(cooldownTimer);window.removeEventListener('focus',refreshGscClock);document.removeEventListener('visibilitychange',refreshGscClock);chrome.runtime.onMessage.removeListener(collectorChanged);chrome.permissions.onAdded?.removeListener(tabChanged);chrome.permissions.onRemoved?.removeListener(tabChanged);chrome.storage.onChanged.removeListener(storageChanged);chrome.tabs.onActivated?.removeListener(tabChanged);chrome.tabs.onUpdated?.removeListener(tabUpdated)})

useVisibleRefresh(async()=>{if(!ready||!authenticated.value||busy.value)return;try{await fetchSites(false)}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['sites']}))
</script>
