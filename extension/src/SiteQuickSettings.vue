<template>
 <section aria-label="常用设置" class="site-settings">
  <div class="section-heading"><h2>常用设置</h2><span v-if="changedKeys.length" class="hint" role="status">{{ changedKeys.length }} 项未保存</span></div>
  <ErrorNotice v-model="error" />
  <form aria-label="编辑网站常用设置" @submit.prevent="save">
   <fieldset :disabled="busy||disabled||!ready"><legend class="sr-only">网站资料</legend>
    <div class="site-settings-grid">
     <div v-for="entry in entries" :key="entry.key" class="setting-field">
      <div class="setting-heading"><button type="button" class="setting-toggle" :aria-expanded="draft.expanded.includes(entry.key)" :aria-controls="'setting-'+entry.key" :title="entry.label+'：'+entry.value" @click="toggle(entry.key)"><span>{{ entry.label }}</span><strong>{{ entry.value }}</strong></button><button v-if="changedKeys.includes(entry.key)" type="button" class="setting-reset" :title="'撤销'+entry.label+'的修改'" :aria-label="'撤销'+entry.label+'的修改（未保存）'" @click="reset(entry.key)">×</button></div>
      <div v-if="draft.expanded.includes(entry.key)&&draft.editors[entry.key]" :id="'setting-'+entry.key" class="setting-inputs">
       <template v-if="entry.key==='platform'"><label :for="'input-'+entry.key" class="sr-only">技术栈</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="platform"><option v-for="platform in platforms" :key="platform">{{ platform }}</option></select><template v-if="draft.editors[entry.key].values.value==='其他'"><label for="setting-other">自定义技术栈</label><input id="setting-other" v-model.trim="draft.editors[entry.key].values.other" name="platform_other" maxlength="100" /></template></template>
       <template v-else-if="entry.key==='ownership'"><label :for="'input-'+entry.key" class="sr-only">网站归属</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="ownership"><option v-for="ownership in siteOwnerships" :key="ownership">{{ ownership }}</option></select></template>
       <template v-else-if="entry.key==='new_site_override'"><label :for="'input-'+entry.key" class="sr-only">新站标记</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="new_site_override"><option value="">自动判断</option><option value="1">新站</option><option value="0">普通站</option></select></template>
       <template v-else-if="entry.key==='gsc_connected'||entry.key==='adsense_connected'"><label :for="'input-'+entry.key" class="sr-only">{{ entry.label }}开通状态</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" :name="entry.key"><option v-for="state in serviceStates" :key="state">{{ state }}</option></select>
        <template v-if="entry.key==='adsense_connected'"><ErrorNotice v-model="catalogError"><IconButton icon="refresh" label="重试读取 AdSense 账号" @click="loadAccounts(true)" :disabled="busy" /></ErrorNotice><label for="setting-account">关联账号</label><select id="setting-account" v-model="draft.editors[entry.key].values.account" name="adsense_account_id" :disabled="!accountsReady"><option value="">未关联</option><option v-if="draft.editors[entry.key].values.account&&!accounts.some(account=>String(account.id)===draft.editors[entry.key].values.account)" :value="draft.editors[entry.key].values.account">当前账号 {{ website.adsense_account_name||draft.editors[entry.key].values.account }}</option><option v-for="account in selectableAccounts" :key="account.id" :value="String(account.id)">{{ account.name }}{{ account.status==='停用'?'（已停用）':'' }}</option></select><label for="setting-opened">开通日期</label><input id="setting-opened" v-model="draft.editors[entry.key].values.opened" name="adsense_opened_date" type="date" /></template>
       </template>
       <template v-else><label :for="'input-'+entry.key" class="sr-only">{{ entry.label }}</label><input :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" :name="entry.key" :type="isCount(entry.key)?'number':'text'" :min="isCount(entry.key)?0:undefined" :step="isCount(entry.key)?1:undefined" :maxlength="entry.key==='name'?200:entry.key==='computer_name'?120:undefined" :required="entry.key==='name'" :list="entry.key==='computer_name'?'setting-computers':undefined" /><datalist v-if="entry.key==='computer_name'" id="setting-computers"><option v-for="computer in computers" :key="computer" :value="computer" /></datalist></template>
      </div>
     </div>
    </div>
    <template v-if="countKeys.length"><label for="setting-date">本次内容数量的统计日期</label><input id="setting-date" v-model="draft.countDate" name="content_stats_updated_date" type="date" :required="countKeys.some(key=>changedKeys.some(changed=>changed===key))" /></template>
    <div v-if="Object.keys(draft.editors).length" class="button-row"><button type="button" @click="cancel">取消全部修改</button><button type="submit" class="primary"><ActionIcon name="save" />保存全部修改<span v-if="changedKeys.length">（{{ changedKeys.length }}）</span></button></div>
   </fieldset>
  </form>
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,reactive,ref} from 'vue'
import type {ExtensionContext} from '../../shared/extension-data'
import {siteOwnerships} from '../../shared/website-classification'
import {websiteContentCounts,websiteEditPatch,websiteMetricEdit} from '../../shared/website-edits'
import {isWebsiteNew} from '../../shared/website-newness'
import {isValidDate,todayShanghaiDate} from '../../functions/utils/domain-validation'
import {sortComputerNames} from '../../src/utils/computer-options'
import {useToolDraft} from './local-draft'
import {rpc} from './rpc'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import ErrorNotice from './components/ErrorNotice.vue'

const props=defineProps<{website:ExtensionContext['website'];domains:ExtensionContext['domains'];disabled:boolean}>()
const emit=defineEmits<{busy:[value:boolean];saved:[website:ExtensionContext['website']]}>()
const fields=[{key:'name',label:'网站名称'},{key:'platform',label:'技术栈'},{key:'computer_name',label:'管理电脑'},{key:'ownership',label:'网站归属'},{key:'new_site_override',label:'新站标记'},{key:'page_count',label:'页面数'},{key:'calculator_count',label:'计算器数'},{key:'article_count',label:'文章数'},{key:'gsc_connected',label:'GSC'},{key:'adsense_connected',label:'AdSense'}] as const
type SettingKey=typeof fields[number]['key']
type SettingValues={value:string;other:string;account:string;opened:string}
type Editor={values:SettingValues;original:Record<string,unknown>}
type Account={id:number;name:string;status:string}
const platforms=['WordPress','Astro','Next.js','其他'],serviceStates=['未知','已开通','未开通']
const busy=ref(false),error=ref(''),catalogError=ref(''),accounts=ref<Account[]>([]),accountsReady=ref(false)
const draft=reactive({version:1,editors:{} as Record<string,Editor>,expanded:[] as SettingKey[],countDate:''})
const {ready,loadDraft,flushDraft}=useToolDraft(`site-settings:${props.website.id}`,()=>draft,saved=>Object.assign(draft,saved),error)
defineExpose({flushDraft})
const isCount=(key:string)=>websiteContentCounts.some(field=>field===key)
const countKeys=computed(()=>Object.keys(draft.editors).filter(isCount))
const computers=computed(()=>sortComputerNames([props.website.computer_name,draft.editors.computer_name?.values.value]))
const selectableAccounts=computed(()=>accounts.value.filter(account=>account.status!=='停用'||String(account.id)===draft.editors.adsense_connected?.values.account))
const inputFor=(key:SettingKey,editor:Editor):Record<string,unknown>=>{
 const values=editor.values
 if(isCount(key))return websiteMetricEdit(key as typeof websiteContentCounts[number],values.value===''?null:Number(values.value),draft.countDate||null)
 if(key==='platform')return {platform:values.value,platform_other:values.value==='其他'?values.other.trim()||null:null}
 if(key==='new_site_override')return {new_site_override:values.value===''?null:Number(values.value)}
 if(key==='adsense_connected')return {adsense_connected:values.value,adsense_account_id:values.account?Number(values.account):null,adsense_opened_date:values.opened||null}
 return {[key]:values.value.trim()||null}
}
const changedKeys=computed(()=>fields.filter(field=>{const editor=draft.editors[field.key];if(!editor)return false;const input=inputFor(field.key,editor);return isCount(field.key)?!Object.is(input[field.key],editor.original[field.key]??null):Object.keys(websiteEditPatch(input,editor.original)).length>0}).map(field=>field.key))
const entries=computed(()=>fields.map(field=>{
 const site=props.website,editor=draft.editors[field.key],values=editor?.values,value=values?values.value:site[field.key]
 const primary=props.domains.find(domain=>domain.is_primary)||props.domains[0]
 let display:unknown=value
 if(field.key==='platform')display=value==='其他'?(values?.other??site.platform_other)||'其他':value
 if(field.key==='new_site_override'){const override=value==null||value===''?null:Number(value);display=override==null?'自动 · '+(isWebsiteNew(null,primary?.registrar_date,todayShanghaiDate())?'新站':'普通站'):override===1?'新站':'普通站'}
 if(field.key==='adsense_connected'){const accountId=values?Number(values.account)||null:site.adsense_account_id;const name=accounts.value.find(account=>account.id===accountId)?.name||(accountId===site.adsense_account_id?site.adsense_account_name:'');display=(value||'未知')+(name?' · '+name:'')}
 return {...field,value:display==null||display===''?'—':String(display)}
}))
const loadAccounts=async(force=false)=>{
 catalogError.value=''
 try{accounts.value=await rpc({type:'CATALOG',kind:'adsense',force});accountsReady.value=true}catch(cause){catalogError.value=(cause as Error).message}
}
const toggle=async(key:SettingKey)=>{
 if(busy.value||props.disabled||!ready.value)return
 if(draft.expanded.includes(key)){draft.expanded=draft.expanded.filter(field=>field!==key);return}
 error.value=''
 if(!draft.editors[key]){
  const site=props.website,value=site[key]
  draft.editors[key]={values:{value:value==null?key==='gsc_connected'||key==='adsense_connected'?'未知':'':String(value),other:site.platform_other||'',account:site.adsense_account_id==null?'':String(site.adsense_account_id),opened:site.adsense_opened_date||''},original:{...site}}
  if(isCount(key)&&!countKeys.value.some(field=>field!==key))draft.countDate=site.content_stats_updated_date||''
 }
 draft.expanded.push(key)
 if(key==='adsense_connected'&&!accountsReady.value)await loadAccounts()
}
const reset=(key:SettingKey)=>{delete draft.editors[key];draft.expanded=draft.expanded.filter(field=>field!==key);if(!countKeys.value.length)draft.countDate='';error.value=''}
const cancel=()=>{draft.editors={};draft.expanded=[];draft.countDate='';error.value=''}
const save=async()=>{
 if(busy.value||props.disabled)return
 busy.value=true;emit('busy',true);error.value=''
 try{
  if(!changedKeys.value.length)throw new Error('没有需要更新的字段')
  const body:Record<string,unknown>={}
  for(const key of changedKeys.value){
   const editor=draft.editors[key]
   if(isCount(key)){
    if(editor.values.value!==''&&(!/^\d+$/.test(editor.values.value)||!Number.isSafeInteger(Number(editor.values.value))))throw new Error('数量必须为非负整数')
    if(!isValidDate(draft.countDate))throw new Error('请填写本次内容数量的统计日期')
    Object.assign(body,inputFor(key,editor))
   }else Object.assign(body,websiteEditPatch(inputFor(key,editor),editor.original))
  }
  const result=await rpc({type:'API',path:`/api/websites/${props.website.id}`,method:'PATCH',body})
  const account=accounts.value.find(account=>account.id===result.adsense_account_id)
  emit('saved',{...props.website,...result,adsense_account_name:account?.name??(result.adsense_account_id===props.website.adsense_account_id?props.website.adsense_account_name:null)})
  cancel()
 }catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}
}
onMounted(async()=>{try{await loadDraft();if(draft.expanded.includes('adsense_connected'))await loadAccounts()}catch(cause){error.value=(cause as Error).message}})
</script>
<style scoped>
.site-settings-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;}
.setting-field {min-width:0;}
.setting-heading {display:flex;align-items:flex-start;}
.setting-toggle {display:flex;flex:1;flex-direction:column;align-items:flex-start;min-width:0;padding:6px 4px;border-color:transparent;background:transparent;text-align:start;}
.setting-toggle span {color:var(--muted);font-size:var(--text-meta);}
.setting-toggle strong {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--text-body);font-weight:500;}
.setting-toggle[aria-expanded="true"] {background:#edf3ff;color:var(--accent);}
.setting-reset {flex:none;min-width:24px;padding:4px 0;border-color:transparent;background:transparent;color:#b3261e;font-size:20px;}
.setting-inputs {padding:4px;}
.button-row .primary {width:auto;margin:0;padding:4px 8px;}
@media (hover:hover) {.setting-toggle:hover:not(:disabled),.setting-reset:hover:not(:disabled) {border-color:transparent;background:#edf3ff;}}
@media (forced-colors:active) {.setting-reset {color:LinkText;}}
</style>
