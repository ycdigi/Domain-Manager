<template>
 <section class="markdown-tool" aria-label="Markdown 工具" @dragover.prevent @drop.prevent="dropFiles">
  <ErrorNotice v-model="error"><IconButton v-if="!ready" icon="refresh" label="重试读取草稿" @click="restore" /></ErrorNotice>
  <div class="md-toolbar"><div class="md-views" role="group" aria-label="Markdown 视图"><button v-for="entry in views" :key="entry.key" type="button" :aria-pressed="view===entry.key" :disabled="working" @click="view=entry.key">{{ entry.label }}</button></div><div class="md-actions"><IconButton icon="upload" label="导入 Markdown 或图片" :disabled="!ready||working" @click="fileInput?.click()" /><IconButton icon="work" label="整理标题" :disabled="!source||!ready||working" @click="source=normalizeHeadings(source)" /></div></div>
  <div class="md-status hint"><span role="status">{{ draftStatus }}</span><span>{{ source.length.toLocaleString() }} 字符</span></div>
  <input ref="fileInput" class="md-file" type="file" accept=".md,.markdown,image/*" multiple aria-label="导入 Markdown 或图片" @change="chooseFiles" />
  <p v-if="processing" class="hint" role="status">正在处理…</p><ErrorNotice v-model="processError"><IconButton icon="refresh" label="重试转换" @click="scheduleProcess" /></ErrorNotice>
  <div v-if="ruleErrors.length" class="error" role="alert"><p v-for="item in ruleErrors" :key="item.id">{{ item.message }}</p></div>
  <div class="md-content"><label v-if="view==='edit'" class="sr-only" for="markdown-source">原始 Markdown</label>
  <textarea v-if="view==='edit'" id="markdown-source" ref="editor" v-model="source" :disabled="!ready||working" spellcheck="false" placeholder="Markdown" @paste="onPaste" @dblclick="copy('markdown')" />
  <template v-else-if="view==='preview'"><article class="md-document" tabindex="0" aria-label="Markdown 预览" @dblclick="copy('html')" @error.capture="error='图片无法加载，请检查链接或导入本机图片'" v-html="result?.html||''" /></template>
  <template v-else-if="view==='html'"><label class="sr-only" for="markdown-html">处理后的 HTML</label><textarea id="markdown-html" :value="result?.html||''" readonly spellcheck="false" @dblclick="copy('html')" /></template>
  <div v-else class="md-rules">
   <div class="section-heading"><span class="hint">{{ rules.filter(rule=>rule.enabled).length }}/{{ rules.length }} 启用</span><div class="inline"><IconButton icon="reset" label="恢复默认规则" @click="resetRules" /><IconButton icon="plus" label="添加规则" @click="addRule" /></div></div>
   <details v-for="(rule,index) in rules" :key="rule.id" :open="rule.id===newRuleId"><summary>{{ index+1 }}. {{ rule.name||'未命名规则' }} <span class="hint">{{ rule.enabled?'':'已停用' }}</span></summary>
    <label class="check"><input v-model="rule.enabled" type="checkbox" />启用</label>
    <label :for="'rule-name-'+rule.id">规则名称</label><input :id="'rule-name-'+rule.id" v-model="rule.name" />
    <label :for="'rule-pattern-'+rule.id">正则表达式</label><textarea :id="'rule-pattern-'+rule.id" v-model="rule.pattern" rows="2" spellcheck="false" />
    <div class="two"><div><label :for="'rule-flags-'+rule.id">修饰符</label><input :id="'rule-flags-'+rule.id" v-model="rule.flags" spellcheck="false" /></div><div><label :for="'rule-replacement-'+rule.id">替换为</label><input :id="'rule-replacement-'+rule.id" v-model="rule.replacement" spellcheck="false" /></div></div>
    <label :for="'rule-description-'+rule.id">说明</label><input :id="'rule-description-'+rule.id" v-model="rule.description" />
    <div class="rule-actions"><IconButton icon="up" label="上移" :disabled="index===0" @click="rules=moveRegexRule(rules,index,index-1)" /><IconButton icon="down" label="下移" :disabled="index===rules.length-1" @click="rules=moveRegexRule(rules,index,index+1)" /><IconButton icon="delete" label="删除规则" @click="rules.splice(index,1)" /></div>
   </details>
  </div>
  </div><div class="md-output"><InlineNotice v-model="notice" /><div class="md-output-buttons"><IconButton icon="markdown" data-format="markdown" label="复制 Markdown" description="双击编辑器也可复制" :disabled="!canOutput||working" @click="copy('markdown')" /><IconButton icon="html" data-format="html" label="复制 HTML" description="双击预览或 HTML 也可复制" :disabled="!canOutput||working" @click="copy('html')" /><IconButton icon="pdf" data-format="pdf" label="PDF" description="导出 PDF（页面图像）" :disabled="!canOutput||working" @click="exportDocument('pdf')" /><IconButton icon="word" data-format="word" label="Word" description="导出 Word（.doc）" :disabled="!canOutput||working" @click="exportDocument('word')" /><select class="md-site" aria-label="Site · 所属网站" :value="articleWebsiteId" :disabled="!canOutput||working||!sites.length" title="选择网址，确认后保存文章" @change="selectArticleSite"><option value="">Site</option><option v-for="site in sites" :key="site.id" :value="String(site.id)">{{ site.domains[0]||'无域名' }}</option></select></div>
   <div class="md-options" role="group" aria-label="粘贴／导入后自动复制"><span class="hint">自动复制</span><label class="check"><input type="checkbox" :checked="autoCopyHtml" :disabled="!ready||working" @change="toggleAutoCopy('html',$event)" />HTML</label><label class="check"><input type="checkbox" :checked="autoCopyText" :disabled="!ready||working" @change="toggleAutoCopy('text',$event)" />纯文本</label></div>
   <button v-if="canOutput&&result?.markdown!==source" class="quiet" type="button" :disabled="working" @click="source=result!.markdown;notice='处理结果已同步到编辑器'"><ActionIcon name="download" />替换原文</button>
  </div>
  <ArticleLibrary v-if="articleSite" v-model:title="articleTitle" :site="articleSite" :source="source" @busy="articleBusy=$event" @close="articleWebsiteId=''" @saved="notice=($event.created?'已入库：':'文章已在库中：')+(articleSite?.domains[0]||'无域名')+' · '+$event.title+' · '+articleDate($event.created_at)" />
 </section>
</template>
<script setup lang="ts">
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import ArticleLibrary from './ArticleLibrary.vue'
import type {SiteOption} from './model'
import {articleDate} from '../../shared/website-articles'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { rpc } from './rpc'
import {requireDraftVersion} from './draft-format'
import { cloneRegexRules, createRegexRule, defaultRegexRules, hydrateRegexRules, moveRegexRule, normalizeHeadings, type ProcessedMarkdown, type RegexRule } from './markdown/core'
import { MarkdownProcessor } from './markdown/processor'
import './markdown/tool.css'
declare const chrome:any
const views=[{key:'edit',label:'编辑'},{key:'preview',label:'预览'},{key:'html',label:'HTML'},{key:'rules',label:'规则'}] as const
const props=defineProps<{sites:SiteOption[]}>()
type View=typeof views[number]['key']
const source=ref(''),rules=ref<RegexRule[]>(cloneRegexRules(defaultRegexRules)),view=ref<View>('edit'),autoCopyHtml=ref(false),ready=ref(false),error=ref(''),notice=ref(''),draftStatus=ref('读取本机草稿…')
const autoCopyText=ref(false),articleWebsiteId=ref(''),articleTitle=ref(''),articleBusy=ref(false)
const articleSite=computed(()=>props.sites.find(site=>String(site.id)===articleWebsiteId.value))
function selectArticleSite(event:Event){
 articleWebsiteId.value=(event.target as HTMLSelectElement).value
 if(!articleTitle.value.trim())articleTitle.value=result.value?.text.split('\n')[0]?.slice(0,200)||''
}
const newRuleId=ref('')
function addRule(){const rule=createRegexRule();newRuleId.value=rule.id;rules.value.push(rule)}
const editor=ref<HTMLTextAreaElement>(),fileInput=ref<HTMLInputElement>(),result=ref<ProcessedMarkdown|null>(null),processing=ref(false),processError=ref(''),exporting=ref(''),importing=ref(false)
const working=computed(()=>!!exporting.value||importing.value||articleBusy.value),ruleErrors=computed(()=>result.value?.errors||[]),canOutput=computed(()=>!processing.value&&!processError.value&&!!result.value&&!!source.value.trim())
const emit=defineEmits<{busy:[value:boolean]}>();watch(working,value=>emit('busy',value))
const processor=new MarkdownProcessor()
let owner:string|null=null
let alive=true,discarded=false,revision=0,savedRevision=0,processRevision=0,autoRevision=-1,saveTimer:ReturnType<typeof setTimeout>|undefined,processTimer:ReturnType<typeof setTimeout>|undefined,saving:Promise<void>|null=null
const draft=()=>({version:1,source:source.value,rules:JSON.parse(JSON.stringify(rules.value)),view:view.value,autoCopyHtml:autoCopyHtml.value,autoCopyText:autoCopyText.value,articleTitle:articleTitle.value})
async function flushDraft(){
 clearTimeout(saveTimer)
 if(!ready.value||discarded)return
 if(saving){await saving;if(savedRevision===revision)return}
 if(savedRevision===revision)return
 const target=revision,value=draft()
 saving=rpc({type:'TOOL_DRAFT',key:'markdown:global',value,owner}).then(()=>{savedRevision=target;draftStatus.value=savedRevision===revision?'已存本机':'等待保存…'}).catch(cause=>{draftStatus.value='保存失败';error.value='本机草稿保存失败，原文仍保留：'+cause.message;throw new Error(error.value)}).finally(()=>{saving=null})
 await saving
 if(savedRevision!==revision)await flushDraft()
}
function discardDraft(){discarded=true;clearTimeout(saveTimer)}
defineExpose({flushDraft,discardDraft})
watch([source,rules,view,autoCopyHtml,autoCopyText,articleTitle],()=>{
 if(!ready.value||discarded)return
 revision++;draftStatus.value='等待保存…';clearTimeout(saveTimer);saveTimer=setTimeout(()=>{void flushDraft().catch(()=>{})},400)
},{deep:true,flush:'sync'})
function scheduleProcess(){
 clearTimeout(processTimer);processor.cancel();result.value=null;processError.value='';processing.value=true
 const current=++processRevision
 processTimer=setTimeout(async()=>{
  try{const value=await processor.process(source.value,JSON.parse(JSON.stringify(rules.value)));if(!alive||current!==processRevision)return;result.value=value;processing.value=false
   if(autoRevision===current&&(autoCopyHtml.value||autoCopyText.value)){autoRevision=-1;await copy(autoCopyHtml.value?'html':'text',true)}
  }catch(cause){if(!alive||current!==processRevision||(cause as Error).name==='AbortError')return;processing.value=false;processError.value=(cause as Error).message}
 },120)
}
watch([source,rules],()=>{if(ready.value)scheduleProcess()},{deep:true,flush:'sync'})
async function restore(){
 error.value=''
 try{const stored=await rpc({type:'TOOL_DRAFT',key:'markdown:global',withOwner:true});if(!alive)return;owner=stored.owner;const value=stored.value
  if(value!=null){requireDraftVersion(value,1);source.value=typeof value.source==='string'?value.source:'';rules.value=hydrateRegexRules(value.rules);autoCopyHtml.value=value.autoCopyHtml===true;autoCopyText.value=!autoCopyHtml.value&&value.autoCopyText===true;articleTitle.value=typeof value.articleTitle==='string'?value.articleTitle:'';view.value=views.some(item=>item.key===value.view)?value.view:'edit'}
  ready.value=true;draftStatus.value='已存本机';scheduleProcess()
 }catch(cause){error.value='无法读取本机草稿：'+(cause as Error).message;draftStatus.value='读取失败'}
}
async function copy(kind:'markdown'|'html'|'text',automatic=false){
 if(!canOutput.value||!result.value)return
 const text=kind==='html'?result.value.html:kind==='text'?result.value.text:result.value.markdown
 error.value='';notice.value=''
 try{if(automatic&&!await chrome.permissions.contains({permissions:['clipboardWrite']})){autoCopyHtml.value=false;autoCopyText.value=false;throw new Error('自动复制权限已关闭，请手动复制或重新开启')}
  await navigator.clipboard.writeText(text);notice.value=kind==='html'?'HTML 已复制':kind==='text'?'纯文本已复制':'Markdown 已复制'
 }catch(cause){error.value=(kind==='text'?'复制失败，请在预览中手动选择正文复制：':'复制失败，请在编辑／HTML 视图手动选择复制：')+(cause as Error).message}
}
async function toggleAutoCopy(kind:'html'|'text',event:Event){
 const input=event.target as HTMLInputElement
 if(!input.checked){if(kind==='html')autoCopyHtml.value=false;else autoCopyText.value=false;autoRevision=-1;return}
 try{const allowed=await chrome.permissions.request({permissions:['clipboardWrite']});if(allowed){autoCopyHtml.value=kind==='html';autoCopyText.value=kind==='text';autoRevision=-1}input.checked=allowed;if(!allowed)error.value='未允许自动复制，仍可点击复制按钮'}catch(cause){input.checked=false;error.value='无法启用自动复制：'+(cause as Error).message}
}
function onPaste(event:ClipboardEvent){
 if(!ready.value||working.value)return
 const text=event.clipboardData?.getData('text/plain')
 if(text==null)return
 event.preventDefault();const start=editor.value?.selectionStart??source.value.length,end=editor.value?.selectionEnd??start
 const original=source.value;source.value=original.slice(0,start)+text+original.slice(end)
 if(autoCopyHtml.value||autoCopyText.value){if(source.value===original)scheduleProcess();autoRevision=processRevision}
}
async function importFiles(files:File[]){
 if(!files.length||!ready.value||working.value)return
 error.value='';notice.value='';importing.value=true
 const original=source.value,start=editor.value?.selectionStart??original.length,end=editor.value?.selectionEnd??start
 try{
  const values=[]
  for(const file of files){
   if(/\.(?:md|markdown)$/i.test(file.name))values.push(await file.text())
   else if(file.type.startsWith('image/')){
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('图片读取失败'));reader.readAsDataURL(file)})
    values.push(`![${file.name.replace(/[\[\]\\\r\n]/g,'_')}](${data})`)
   }else throw new Error('仅支持 .md、.markdown 和图片文件')
  }
  if(!alive)return
  const text=values.join('\n\n');source.value=original.slice(0,start)+text+original.slice(end);view.value='edit'
  if(autoCopyHtml.value||autoCopyText.value){if(source.value===original)scheduleProcess();autoRevision=processRevision}
  notice.value='已导入，请检查处理结果'
 }catch(cause){error.value='导入失败，原文已保留：'+(cause as Error).message}finally{importing.value=false}
}
function chooseFiles(event:Event){const input=event.target as HTMLInputElement;void importFiles(Array.from(input.files||[]));input.value=''}
function dropFiles(event:DragEvent){void importFiles(Array.from(event.dataTransfer?.files||[]))}
function resetRules(){if(confirm('恢复默认规则会替换当前规则设置，是否继续？'))rules.value=cloneRegexRules(defaultRegexRules)}
async function exportDocument(kind:'pdf'|'word'){
 if(!canOutput.value||!result.value)return
 const html=result.value.html;exporting.value=kind;error.value='';notice.value=''
 try{if(kind==='pdf')await (await import('./markdown/pdf')).exportPdf(html);else (await import('./markdown/word')).exportWord(html);notice.value=kind==='pdf'?'PDF 已导出':'Word 已导出（.doc）'}catch(cause){error.value='导出失败，原文已保留：'+(cause as Error).message}finally{exporting.value=''}
}
const saveOnClose=()=>{void flushDraft().catch(()=>{})}
onMounted(()=>{void restore();window.addEventListener('pagehide',saveOnClose)})
onBeforeUnmount(()=>{saveOnClose();alive=false;clearTimeout(saveTimer);clearTimeout(processTimer);processor.dispose();window.removeEventListener('pagehide',saveOnClose)})
</script>
