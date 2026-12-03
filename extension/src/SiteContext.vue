<template>
 <section aria-label="当前网站工作台">
  <ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
  <template v-if="websiteId&&context">
   <div class="section-heading context-title"><h1>{{ context.website.name }}</h1><div class="inline"><span class="hint">{{ context.website.stage }}</span><IconButton icon="work" label="登记工作" @click="emit('quick','work')" :disabled="busy||settingsBusy" /><IconButton icon="refresh" label="刷新本站" @click="load(true)" :disabled="busy||settingsBusy" /></div></div>
   <section aria-label="GSC 曲线" class="context-performance">
    <div class="section-heading"><h2>GSC 曲线</h2><button type="button" class="quiet" :disabled="busy||settingsBusy" @click="emit('gsc')"><ActionIcon name="chart" />{{ context.website.gsc_saved_at?'更新 GSC':'同步 GSC' }}</button></div>
    <GscPerformanceChart v-if="context.gsc" :key="context.gsc.saved_at||context.gsc.data.period_end" :gsc="context.gsc.data" compact />
    <p v-else class="hint">尚无已保存的 GSC 数据，点击同步后可查看趋势。</p>
    <p v-if="context.website.gsc_saved_at" class="hint">保存于 {{ formatTime(context.website.gsc_saved_at) }} · {{ gscCanUpdate(context.website.gsc_saved_at)?'已可更新':'下次可更新 '+formatTime(gscNextUpdate(context.website.gsc_saved_at)!) }}</p>
   </section>
   <SiteQuickSettings ref="settings" :website="context.website" :domains="context.domains" :disabled="busy" @busy="settingsBusy=$event;emit('busy',$event)" @saved="settingsSaved" />
   <section aria-label="本站待办">
    <div class="section-heading context-task-heading"><div class="field-title"><h2>本站待办</h2><span v-if="context.tasks.length" class="hint">{{ context.tasks.length }} 项</span></div><IconButton icon="add-task" label="添加任务" @click="emit('quick','task')" :disabled="busy||settingsBusy" /></div><p v-if="!context.tasks.length" class="hint">暂无待办</p>
    <ul v-if="editableTasks.length" class="context-tasks"><li v-for="task in editableTasks" :key="task.id"><button type="button" :aria-expanded="draft.task_id===String(task.id)" aria-controls="context-task-editor" :disabled="busy||settingsBusy" @click="editTask(task.id)"><span>{{ task.title }}</span><small>{{ task.status }} · {{ task.due_at||'未定日期' }}</small></button></li></ul>
    <form v-if="selectedTask" id="context-task-editor" aria-label="更新已有任务" @submit.prevent="saveTask"><fieldset :disabled="busy||settingsBusy"><legend>{{ selectedTask.title }}</legend><label for="task-status">任务状态</label><select id="task-status" name="status" v-model="draft.status"><option v-for="status in ['待做','处理中','已完成','待跟进']" :key="status">{{ status }}</option></select><label for="completion-summary">完成摘要</label><textarea id="completion-summary" name="completion_summary" v-model="draft.completion_summary" maxlength="5000" rows="3" /><label for="result-url">结果链接</label><input id="result-url" name="result_url" v-model.trim="draft.result_url" type="url" /><button class="primary" type="submit"><ActionIcon name="save" />更新任务</button></fieldset></form>
    <p v-for="task in reviewTasks" :key="task.id" class="hint">复查：{{ task.title }} · {{ task.due_at || '未定日期' }} · <a :href="workspaceUrl" target="_blank" rel="noopener noreferrer">前往工作区<ActionIcon name="external" /></a></p>
   </section>
   <details class="context-domains"><summary>域名到期</summary><dl class="context-facts">
    <div v-for="domain in context.domains" :key="domain.id"><dt>{{ domain.domain }}</dt><dd>{{ domain.expiry_date }}<strong v-if="domain.expiry_date<=dueSoon"> · {{ domain.expiry_date<today?'已到期':'临近到期' }}</strong></dd></div></dl>
   </details>
   <details :open="actionOpen"><summary @click.prevent="actionOpen=!actionOpen;startAction()">编辑下一步与阶段</summary>
    <p class="hint">{{ context.website.next_action||'尚未填写下一步' }}<template v-if="context.website.next_action_due_date"> · 截止 {{ context.website.next_action_due_date }}</template></p>
    <form v-if="draft.action" aria-label="更新下一步与阶段" @submit.prevent="saveAction"><fieldset :disabled="busy||settingsBusy"><legend class="sr-only">下一步与阶段</legend><label for="next-action">下一步</label><textarea id="next-action" name="next_action" v-model="draft.action.next_action" maxlength="300" rows="3" /><label for="next-due">截止日期</label><input id="next-due" name="next_action_due_date" v-model="draft.action.next_action_due_date" type="date" /><div class="two"><div><label for="next-status">下一步状态</label><select id="next-status" name="next_action_status" v-model="draft.action.next_action_status"><option v-for="status in ['待做','处理中','已完成']" :key="status">{{ status }}</option></select></div><div><label for="site-stage">网站阶段</label><select id="site-stage" name="stage" v-model="draft.action.stage"><option v-for="stage in websiteStages" :key="stage">{{ stage }}</option></select></div></div><button class="primary" type="submit"><ActionIcon name="save" />保存下一步</button></fieldset></form>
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
import { computed, onMounted, reactive, ref } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import type { ExtensionContext } from '../../shared/extension-data'
import { websiteStages } from '../../shared/website-classification'
import { websiteEditPatch } from '../../shared/website-edits'
import { gscCanUpdate, gscNextUpdate } from '../../shared/gsc'
import { todayShanghaiDate } from '../../functions/utils/domain-validation'
const props=defineProps<{websiteId:number;origin:string}>(),emit=defineEmits<{quick:[kind:string];gsc:[];busy:[value:boolean]}>()
const context=ref<ExtensionContext|null>(null),busy=ref(false),error=ref(''),notice=ref('')
const actionOpen=ref(false),settingsBusy=ref(false),settings=ref<{flushDraft:()=>Promise<void>}>()
const today=todayShanghaiDate(),dueSoon=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10),workspaceUrl=computed(()=>`${props.origin}/home?site=${props.websiteId}&section=work`)
type ActionDraft={next_action:string;next_action_due_date:string;next_action_status:string;stage:string}
const draft=reactive({action:null as ActionDraft|null,actionOriginal:null as ActionDraft|null,taskOriginal:null as Record<string,unknown>|null,taskDrafts:{} as Record<string,any>,task_id:'',status:'处理中',completion_summary:'',result_url:''})
const editableTasks=computed(()=>context.value?.tasks.filter(task=>task.task_type!=='SEO复查')||[]),reviewTasks=computed(()=>context.value?.tasks.filter(task=>task.task_type==='SEO复查')||[]),selectedTask=computed(()=>editableTasks.value.find(task=>task.id===Number(draft.task_id)))
let activeTaskId=''
const {loadDraft,flushDraft:flushContextDraft}=useToolDraft(`context:${props.websiteId}`,()=>draft,saved=>Object.assign(draft,saved),error)
const flushDraft=async()=>{await settings.value?.flushDraft();await flushContextDraft()}
defineExpose({flushDraft})

const action=async(fn:()=>Promise<void>,mutation=false)=>{if(busy.value||settingsBusy.value)return;busy.value=true;if(mutation)emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false;if(mutation)emit('busy',false)}}
const formatTime=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const settingsSaved=(website:ExtensionContext['website'])=>{if(context.value)context.value.website=website;notice.value='本站设置已更新'}
const read=async(force=false)=>{const data=await rpc({type:'CONTEXT',id:props.websiteId,force});if(!data.website||!Object.prototype.hasOwnProperty.call(data,'gsc')||!Object.prototype.hasOwnProperty.call(data.website,'ownership'))throw new Error('网站管理服务版本尚未更新，请更新配套服务后刷新本站');context.value=data}
const load=(force=false)=>action(()=>read(force))
const startAction=()=>{if(!draft.action&&context.value){const w=context.value.website;draft.action={next_action:w.next_action||'',next_action_due_date:w.next_action_due_date||'',next_action_status:w.next_action_status,stage:w.stage};draft.actionOriginal={...draft.action}}}
const saveAction=()=>action(async()=>{if(!context.value||!draft.action)return;const body=websiteEditPatch(draft.action,draft.actionOriginal||context.value.website);if(!Object.keys(body).length)throw new Error('没有需要更新的字段');await rpc({type:'API',path:`/api/websites/${props.websiteId}`,method:'PATCH',body});draft.action=null;draft.actionOriginal=null;actionOpen.value=false;await read();notice.value='下一步与阶段已更新'},true)
const selectTask=()=>{
 if(activeTaskId)draft.taskDrafts[activeTaskId]={status:draft.status,completion_summary:draft.completion_summary,result_url:draft.result_url,original:draft.taskOriginal}
 const task=selectedTask.value,saved=draft.taskDrafts[draft.task_id]
 if(task){draft.status=saved?.status||task.status;draft.completion_summary=saved?.completion_summary??task.completion_summary??'';draft.result_url=saved?.result_url??task.result_url??'';draft.taskOriginal=saved?.original||{status:task.status,completion_summary:task.completion_summary,result_url:task.result_url}}
 activeTaskId=draft.task_id
}
const editTask=(id:number)=>{draft.task_id=draft.task_id===String(id)?'':String(id);selectTask()}
const saveTask=()=>action(async()=>{if(!selectedTask.value)throw new Error('请选择本站任务');const task=selectedTask.value,body=websiteEditPatch({status:draft.status,completion_summary:draft.completion_summary,result_url:draft.result_url},draft.taskOriginal||task);if(!Object.keys(body).length)throw new Error('没有需要更新的字段');await rpc({type:'API',path:`/api/websites/${props.websiteId}/tasks/${task.id}`,method:'PUT',body});delete draft.taskDrafts[draft.task_id];activeTaskId='';draft.taskOriginal=null;draft.task_id='';draft.completion_summary='';draft.result_url='';await read();notice.value='任务已更新'},true)
onMounted(()=>{void action(async()=>{await loadDraft();actionOpen.value=Boolean(draft.action);activeTaskId=draft.task_id;if(draft.action&&!draft.actionOriginal)draft.actionOriginal={...draft.action};if(props.websiteId)await read()})})

useVisibleRefresh(async()=>{try{if(!busy.value&&!settingsBusy.value&&props.websiteId)await read()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['context:'+props.websiteId]}))
</script>
