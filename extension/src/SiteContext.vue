<template>
 <section aria-label="当前网站工作台">
  <ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
  <template v-if="websiteId&&context">
   <div class="section-heading context-title"><h1 :title="context.website.name">{{ context.website.name }}</h1><div class="inline"><IconButton icon="chart" :label="context.website.gsc_saved_at?'更新 GSC':'同步 GSC'" :disabled="busy||settingsBusy" @click="emit('gsc')">GSC</IconButton><select class="site-stage" aria-label="网站阶段" :value="context.website.stage" :disabled="busy||settingsBusy" @change="saveHeaderStage($event)"><option v-for="stage in websiteStages" :key="stage">{{ stage }}</option></select><IconButton icon="work" label="登记工作" @click="emit('quick','work')" :disabled="busy||settingsBusy" /></div></div>
   <section aria-label="GSC 曲线" class="context-performance">
    <GscPerformanceChart v-if="context.gsc" :key="context.gsc.saved_at||context.gsc.data.period_end" :gsc="context.gsc.data" compact />
    <p v-else class="hint">尚无已保存的 GSC 数据，点击同步后可查看趋势。</p>
    <p v-if="context.website.gsc_saved_at" class="hint context-sync" :title="'保存于 '+formatTime(context.website.gsc_saved_at)+' · 下次可更新 '+formatTime(gscNextUpdate(context.website.gsc_saved_at)!)">{{ gscReceiptLabel(context.website.gsc_saved_at,clock) }}</p>
   </section>
   <SiteQuickSettings ref="settings" :website="context.website" :domains="context.domains" :disabled="busy" @busy="settingsBusy=$event;emit('busy',$event)" @saved="settingsSaved" />
   <section v-if="countPreview||countError" class="context-counts" aria-label="识别内容数量">
    <p v-if="countPreview" class="hint">已识别发布文章 {{ countPreview.value }} 篇 · {{ countPreview.date }}</p>
    <p v-if="countError" class="hint">{{ countError }}</p>
    <div class="inline"><button v-if="countPreview" type="button" class="quiet" :disabled="busy||settingsBusy" @click="saveCount"><ActionIcon name="save" />确认更新文章数</button><IconButton icon="read" label="重新识别已发布文章数" :disabled="busy||settingsBusy" @click="captureCount" /></div>
   </section>
   <section aria-label="本站待办">
    <div class="section-heading context-task-heading"><div class="field-title"><h2>本站待办</h2><span v-if="context.tasks.length" class="hint">{{ context.tasks.length }} 项</span></div><IconButton icon="add-task" label="添加任务" @click="emit('quick','task')" :disabled="busy||settingsBusy" /></div><p v-if="!context.tasks.length" class="hint">暂无待办</p>
    <ul v-if="editableTasks.length" class="context-tasks"><li v-for="task in editableTasks" :key="task.id"><button type="button" :aria-expanded="draft.task_id===String(task.id)" :aria-controls="'context-task-'+task.id" :disabled="busy||settingsBusy" @click="editTask(task.id)"><span>{{ task.title }}</span><small>{{ task.status }} · {{ task.due_at||'未定日期' }}</small></button>
     <form v-if="selectedTask?.id===task.id" :id="'context-task-'+task.id" class="context-task-editor" aria-label="更新已有任务" @submit.prevent="saveTask"><fieldset :disabled="busy||settingsBusy"><legend class="sr-only">{{ task.title }}</legend><label for="task-status">任务状态</label><select id="task-status" name="status" v-model="draft.status"><option v-for="status in ['待做','处理中','已完成','待跟进']" :key="status">{{ status }}</option></select><label for="completion-summary">完成摘要</label><textarea id="completion-summary" name="completion_summary" v-model="draft.completion_summary" maxlength="5000" rows="3" /><label for="result-url">结果链接</label><input id="result-url" name="result_url" v-model.trim="draft.result_url" type="url" /><button class="primary" type="submit"><ActionIcon name="save" />更新任务</button></fieldset></form>
    </li></ul>
    <p v-for="task in reviewTasks" :key="task.id" class="hint">复查：{{ task.title }} · {{ task.due_at || '未定日期' }} · <a :href="workspaceUrl" target="_blank" rel="noopener noreferrer">前往工作区<ActionIcon name="external" /></a></p>
   </section>
   <section v-if="dueDomains.length" class="context-domains" aria-label="域名到期提醒"><h2>域名到期</h2><dl class="context-facts">
    <div v-for="domain in dueDomains" :key="domain.id"><dt>{{ domain.domain }}</dt><dd>{{ domain.expiry_date }}<strong> · {{ domain.expiry_date<today?'已到期':domain.expiry_date===today?'今日到期':'90 天内到期' }}</strong></dd></div></dl></section>
   <details :open="actionOpen"><summary @click.prevent="actionOpen=!actionOpen;startAction()">编辑下一步与阶段</summary>
    <p class="hint">{{ context.website.next_action||'尚未填写下一步' }}<template v-if="context.website.next_action_due_date"> · 截止 {{ context.website.next_action_due_date }}</template></p>
    <form v-if="draft.action" aria-label="更新下一步与阶段" @submit.prevent="saveAction"><fieldset :disabled="busy||settingsBusy"><legend class="sr-only">下一步与阶段</legend><label for="next-action">下一步</label><textarea id="next-action" name="next_action" v-model="draft.action.next_action" maxlength="300" rows="3" /><label for="next-due">截止日期</label><input id="next-due" name="next_action_due_date" v-model="draft.action.next_action_due_date" type="date" /><div><label for="next-status">下一步状态</label><select id="next-status" name="next_action_status" v-model="draft.action.next_action_status"><option v-for="status in ['待做','处理中','已完成']" :key="status">{{ status }}</option></select></div><button class="primary" type="submit"><ActionIcon name="save" />保存下一步</button></fieldset></form>
   </details>
  </template><p v-else-if="websiteId" class="hint">{{ busy?'正在读取本站资料…':'本站资料未加载。' }} <IconButton v-if="!busy" icon="refresh" label="重试" @click="load(true)" /></p><p v-else class="hint">请选择目标网站</p>
 </section>
</template>
<script setup lang="ts">
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import SiteQuickSettings from './SiteQuickSettings.vue'
import GscPerformanceChart from '../../src/components/GscPerformanceChart.vue'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import type { ExtensionContext } from '../../shared/extension-data'
import { websiteStages } from '../../shared/website-classification'
import { websiteEditPatch } from '../../shared/website-edits'
import { gscNextUpdate } from '../../shared/gsc'
import { gscReceiptLabel } from './gsc-view'
import { expiringDomains, matchWebsite } from './model'
import { todayShanghaiDate } from '../../functions/utils/domain-validation'
const props=defineProps<{websiteId:number;origin:string;page:{tabId:number;url:string}}>(),emit=defineEmits<{quick:[kind:string];gsc:[];busy:[value:boolean]}>()
const context=ref<ExtensionContext|null>(null),busy=ref(false),error=ref(''),notice=ref('')
const actionOpen=ref(false),settingsBusy=ref(false),settings=ref<{flushDraft:()=>Promise<void>}>()
const clock=ref(Date.now()),today=computed(()=>{clock.value;return todayShanghaiDate()}),dueDomains=computed(()=>context.value?.website.lifecycle==='stopped'?[]:expiringDomains(context.value?.domains||[],today.value)),workspaceUrl=computed(()=>`${props.origin}/home?site=${props.websiteId}&section=work`)
const updateClock=()=>{clock.value=Date.now()}
type ActionDraft={next_action:string;next_action_due_date:string;next_action_status:string;stage:string}
const draft=reactive({action:null as ActionDraft|null,actionOriginal:null as ActionDraft|null,taskOriginal:null as Record<string,unknown>|null,taskDrafts:{} as Record<string,any>,task_id:'',status:'处理中',completion_summary:'',result_url:''})
const editableTasks=computed(()=>context.value?.tasks.filter(task=>task.task_type!=='SEO复查')||[]),reviewTasks=computed(()=>context.value?.tasks.filter(task=>task.task_type==='SEO复查')||[]),selectedTask=computed(()=>editableTasks.value.find(task=>task.id===Number(draft.task_id)))
let activeTaskId=''
const {loadDraft,flushDraft:flushContextDraft}=useToolDraft(`context:${props.websiteId}`,()=>draft,saved=>Object.assign(draft,saved),error)
const flushDraft=async()=>{await settings.value?.flushDraft();await flushContextDraft()}
defineExpose({flushDraft,refresh:async()=>{scannedCountPage='';await load(true)}})

const action=async(fn:()=>Promise<void>,mutation=false)=>{if(busy.value||settingsBusy.value)return;busy.value=true;if(mutation)emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false;if(mutation)emit('busy',false)}}
const formatTime=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const settingsSaved=(website:ExtensionContext['website'])=>{if(context.value)context.value.website=website;notice.value='本站设置已更新'}
const read=async(force=false)=>{const data=await rpc({type:'CONTEXT',id:props.websiteId,force});if(!data.website||!Object.prototype.hasOwnProperty.call(data,'gsc')||!Object.prototype.hasOwnProperty.call(data.website,'ownership'))throw new Error('网站管理服务版本尚未更新，请更新配套服务后点击顶部刷新');context.value=data}
const load=(force=false)=>action(()=>read(force))
const saveHeaderStage=(event:Event)=>action(async()=>{
 const control=event.target as HTMLSelectElement,stage=control.value
 if(!context.value||!websiteStages.includes(stage as typeof websiteStages[number])||stage===context.value.website.stage)return
 try{const saved=await rpc({type:'API',path:`/api/websites/${props.websiteId}`,method:'PATCH',body:{stage}});Object.assign(context.value.website,saved);if(draft.action)draft.action.stage=stage;if(draft.actionOriginal)draft.actionOriginal.stage=stage;notice.value='阶段已更新'}finally{control.value=context.value.website.stage}
},true)
const countPreview=ref<{value:number;date:string;page:string}|null>(null),countError=ref('')
const countPage=computed(()=>`${props.page.tabId}:${props.page.url}`)
let scannedCountPage='',countRead=0,alive=true
const isCountPage=()=>{
 try{return Boolean(context.value&&context.value.website.platform==='WordPress'&&matchWebsite([{id:props.websiteId,domains:context.value.domains.map(domain=>domain.domain)}],props.page.url)===props.websiteId&&/\/wp-admin\/edit\.php$/.test(new URL(props.page.url).pathname))}catch{return false}
}
const captureCount=()=>action(async()=>{
 if(!isCountPage())return
 const page=countPage.value,revision=++countRead
 scannedCountPage=page;countError.value='';countPreview.value=null
 try{
  const result=await rpc({type:'CAPTURE_COUNTS'})
  if(!alive||revision!==countRead||page!==countPage.value||result.url!==props.page.url)return
  const value=result.values?.article_count
  if(!Number.isSafeInteger(value)||value<0)throw new Error('未识别到精确的已发布文章数')
  if(context.value?.website.article_count!==value)countPreview.value={value,date:todayShanghaiDate(),page}
 }catch(cause){if(alive&&page===countPage.value)countError.value=(cause as Error).message}
})
const saveCount=()=>action(async()=>{
 const preview=countPreview.value
 if(!preview||preview.page!==countPage.value||!isCountPage())throw new Error('来源页面已变化，请重新识别')
 const website=await rpc({type:'API',path:`/api/websites/${props.websiteId}`,method:'PATCH',body:{article_count:preview.value,content_stats_updated_date:preview.date}})
 if(context.value)Object.assign(context.value.website,website)
 countPreview.value=null;notice.value='已更新程序识别的文章数量'
},true)
watch(countPage,()=>{countRead++;scannedCountPage='';countPreview.value=null;countError.value=''},{flush:'sync'})
watch(()=>[countPage.value,Boolean(context.value),busy.value,settingsBusy.value],()=>{if(!busy.value&&!settingsBusy.value&&countPage.value!==scannedCountPage&&isCountPage())void captureCount()},{flush:'post'})
const startAction=()=>{if(!draft.action&&context.value){const w=context.value.website;draft.action={next_action:w.next_action||'',next_action_due_date:w.next_action_due_date||'',next_action_status:w.next_action_status,stage:w.stage};draft.actionOriginal={...draft.action}}}
const saveAction=()=>action(async()=>{if(!context.value||!draft.action)return;const {stage,...nextAction}=draft.action,body=websiteEditPatch(nextAction,draft.actionOriginal||context.value.website);if(!Object.keys(body).length)throw new Error('没有需要更新的字段');await rpc({type:'API',path:`/api/websites/${props.websiteId}`,method:'PATCH',body});draft.action=null;draft.actionOriginal=null;actionOpen.value=false;await read();notice.value='下一步已更新'},true)
const selectTask=()=>{
 if(activeTaskId)draft.taskDrafts[activeTaskId]={status:draft.status,completion_summary:draft.completion_summary,result_url:draft.result_url,original:draft.taskOriginal}
 const task=selectedTask.value,saved=draft.taskDrafts[draft.task_id]
 if(task){draft.status=saved?.status||task.status;draft.completion_summary=saved?.completion_summary??task.completion_summary??'';draft.result_url=saved?.result_url??task.result_url??'';draft.taskOriginal=saved?.original||{status:task.status,completion_summary:task.completion_summary,result_url:task.result_url}}
 activeTaskId=draft.task_id
}
const editTask=(id:number)=>{draft.task_id=draft.task_id===String(id)?'':String(id);selectTask()}
const saveTask=()=>action(async()=>{if(!selectedTask.value)throw new Error('请选择本站任务');const task=selectedTask.value,body=websiteEditPatch({status:draft.status,completion_summary:draft.completion_summary,result_url:draft.result_url},draft.taskOriginal||task);if(!Object.keys(body).length)throw new Error('没有需要更新的字段');await rpc({type:'API',path:`/api/websites/${props.websiteId}/tasks/${task.id}`,method:'PUT',body});delete draft.taskDrafts[draft.task_id];activeTaskId='';draft.taskOriginal=null;draft.task_id='';draft.completion_summary='';draft.result_url='';await read();notice.value='任务已更新'},true)
onMounted(()=>{void action(async()=>{await loadDraft();actionOpen.value=Boolean(draft.action);activeTaskId=draft.task_id;if(draft.action&&!draft.actionOriginal)draft.actionOriginal={...draft.action};if(props.websiteId)await read()})})
onMounted(()=>{document.addEventListener('visibilitychange',updateClock);window.addEventListener('focus',updateClock)})
onUnmounted(()=>{alive=false;countRead++;document.removeEventListener('visibilitychange',updateClock);window.removeEventListener('focus',updateClock)})

useVisibleRefresh(async()=>{try{if(!busy.value&&!settingsBusy.value&&props.websiteId)await read()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['context:'+props.websiteId]}))
</script>
