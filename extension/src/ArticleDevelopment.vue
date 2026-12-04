<template>
 <section aria-label="文章开发计划">
  <ErrorNotice v-model="error" /><InlineNotice v-model="notice" />
  <div class="field-heading"><label for="article-title-input">文章标题清单</label><IconButton icon="search" label="识别文章标题" :disabled="busy||!draft.raw.trim()" @click="recognize" /></div>
  <textarea id="article-title-input" v-model="draft.raw" rows="7" placeholder="每行一个标题，也可粘贴带标题列的表格" @input="draft.titles=[]" />
  <ul v-if="draft.titles.length" class="article-title-list"><li v-for="item in draft.titles" :key="item.title"><label class="check"><input type="checkbox" v-model="item.selected" />{{ item.title }}</label></li></ul>
  <button v-if="draft.titles.length" type="button" class="primary" :disabled="busy||!selected.length||!websiteId" @click="savePlans"><ActionIcon name="save" />确认记录 {{ selected.length }} 个标题</button>
  <div class="field-heading"><span class="field-title">待写文章 · {{ tasks.length }}</span><IconButton icon="refresh" label="同步文章待办" :disabled="busy" @click="load(true)" /></div>
  <p v-if="!tasks.length" class="hint">暂无文章待办</p>
  <template v-else>
   <label for="article-planned-task" class="sr-only">待写文章</label><select id="article-planned-task" v-model="draft.taskId"><option value="">选择文章标题</option><option v-for="task in tasks" :key="task.id" :value="String(task.id)">{{ task.title }}</option></select>
   <div class="field-heading"><label for="article-result-url">文章 URL</label><IconButton icon="read" label="读取并匹配当前文章" :disabled="busy" @click="readArticle" /></div><input id="article-result-url" v-model.trim="draft.url" type="url" placeholder="https://example.com/article/" />
   <p v-if="draft.pageTitle" class="hint">{{ draft.pageTitle }}</p>
   <button type="button" class="primary" :disabled="busy||!draft.taskId||!draft.url" @click="complete"><ActionIcon name="save" />确认 URL 并完成文章开发</button>
  </template>
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,reactive,ref} from 'vue'
import {recognizeArticleTitles,matchArticleTitles,articleUrlBelongs} from '../../shared/article-development'
import type {ExtensionContext,ExtensionTask} from '../../shared/extension-data'
import {useToolDraft} from './local-draft'
import {rpc} from './rpc'
import ErrorNotice from './components/ErrorNotice.vue'
import InlineNotice from './components/InlineNotice.vue'
import IconButton from './components/IconButton.vue'
import ActionIcon from './components/ActionIcon.vue'
const props=defineProps<{websiteId:number}>(),emit=defineEmits<{busy:[value:boolean];saved:[]}>()
const busy=ref(false),error=ref(''),notice=ref(''),tasks=ref<ExtensionTask[]>([]),domains=ref<string[]>([])
const draft=reactive({version:1,raw:'',titles:[] as Array<{title:string;selected:boolean}>,taskId:'',url:'',pageTitle:''})
const selected=computed(()=>draft.titles.filter(item=>item.selected).map(item=>item.title))
const {loadDraft,flushDraft}=useToolDraft('article-plan:'+props.websiteId,()=>draft,value=>Object.assign(draft,value),error)
defineExpose({flushDraft})
const run=async(action:()=>Promise<void>)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await action()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
const readTasks=async(force=false)=>{if(!props.websiteId)return;const context:ExtensionContext=await rpc({type:'CONTEXT',id:props.websiteId,force});tasks.value=context.tasks.filter(task=>task.article_request_id);domains.value=context.domains.map(domain=>domain.domain);if(draft.taskId&&!tasks.value.some(task=>String(task.id)===draft.taskId))draft.taskId=''}
const load=(force=false)=>run(()=>readTasks(force))
const recognize=()=>{try{draft.titles=recognizeArticleTitles(draft.raw).map(title=>({title,selected:true}));error.value='';notice.value=''}catch(cause){error.value=(cause as Error).message}}
const savePlans=()=>run(async()=>{const saved=await rpc({type:'API',path:`/api/websites/${props.websiteId}/article-tasks`,method:'POST',body:{titles:selected.value}});draft.raw='';draft.titles=[];await flushDraft();notice.value=`已记录 ${saved.created} 个标题`+(saved.skipped?`，${saved.skipped} 个已存在`:'');await readTasks();emit('saved')})
const readArticle=()=>run(async()=>{const page=await rpc({type:'CAPTURE_PAGE'});if(!articleUrlBelongs(page.url,domains.value))throw new Error('当前页面不属于目标网站');draft.url=page.url;draft.pageTitle=page.heading||page.title;const matches=matchArticleTitles(tasks.value,page.title,page.heading||'');draft.taskId=matches.length===1?String(matches[0]):'';notice.value=matches.length===1?'已匹配标题，请确认 URL 后完成':'未找到唯一标题，请选择对应文章'})
const complete=()=>run(async()=>{const task=tasks.value.find(task=>String(task.id)===draft.taskId);if(!task)throw new Error('请选择文章待办');if(!articleUrlBelongs(draft.url,domains.value))throw new Error('请填写所属网站的文章 URL');await rpc({type:'API',path:`/api/websites/${props.websiteId}/tasks/${task.id}`,method:'PUT',body:{status:'已完成',result_url:draft.url}});draft.taskId='';draft.url='';draft.pageTitle='';await flushDraft();notice.value='文章已完成，已登记一次文章开发';await readTasks();emit('saved')})
onMounted(()=>{void run(async()=>{await loadDraft();await readTasks()})})
</script>
