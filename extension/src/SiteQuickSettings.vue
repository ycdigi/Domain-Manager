<template>
 <section aria-label="常用设置" class="site-settings">
  <ErrorNotice v-model="error" />
  <form aria-label="编辑网站常用设置" @submit.prevent="save">
   <fieldset :disabled="busy||disabled||!ready"><legend class="sr-only">网站资料</legend>
    <div class="site-settings-grid">
     <div v-for="entry in entries" :key="entry.key" class="setting-field" :class="{'is-editing':draft.expanded.includes(entry.key),'is-changed':changedKeys.includes(entry.key)}">
      <div class="setting-heading"><button type="button" class="setting-toggle" :aria-expanded="draft.expanded.includes(entry.key)" :aria-controls="'setting-'+entry.key" :title="entry.title" @click="toggle(entry.key)"><span>{{ entry.label }}</span><strong>{{ entry.value }}</strong></button><button v-if="changedKeys.includes(entry.key)" type="button" class="setting-reset" :title="'撤销'+entry.label+'的修改'" :aria-label="'撤销'+entry.label+'的修改（未保存）'" @click="reset(entry.key)">×</button></div>
      <div v-if="draft.expanded.includes(entry.key)&&draft.editors[entry.key]" :id="'setting-'+entry.key" class="setting-inputs">
       <template v-if="entry.key==='platform'"><label :for="'input-'+entry.key" class="sr-only">技术栈</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="platform"><option v-for="platform in platforms" :key="platform">{{ platform }}</option></select><template v-if="draft.editors[entry.key].values.value==='其他'"><label for="setting-other">自定义技术栈</label><input id="setting-other" v-model.trim="draft.editors[entry.key].values.other" name="platform_other" maxlength="100" /></template></template>
       <template v-else-if="entry.key==='ownership'"><label :for="'input-'+entry.key" class="sr-only">网站归属</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="ownership"><option v-for="ownership in siteOwnerships" :key="ownership">{{ ownership }}</option></select></template>
       <template v-else-if="entry.key==='new_site_override'"><label :for="'input-'+entry.key" class="sr-only">新站标记</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" name="new_site_override"><option value="">自动判断</option><option value="1">新站</option><option value="0">普通站</option></select></template>
       <template v-else-if="entry.key==='adsense_connected'"><label :for="'input-'+entry.key" class="sr-only">{{ entry.label }}开通状态</label><select :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" :name="entry.key"><option v-for="state in serviceStates" :key="state">{{ state }}</option></select>
        <template v-if="entry.key==='adsense_connected'"><ErrorNotice v-model="catalogError"><IconButton icon="refresh" label="重试读取 AdSense 账号" @click="loadAccounts(true)" :disabled="busy" /></ErrorNotice><label for="setting-account">关联账号</label><select id="setting-account" v-model="draft.editors[entry.key].values.account" name="adsense_account_id" :disabled="!accountsReady"><option value="">未关联</option><option v-if="draft.editors[entry.key].values.account&&!accounts.some(account=>String(account.id)===draft.editors[entry.key].values.account)" :value="draft.editors[entry.key].values.account">当前账号 {{ website.adsense_account_name||draft.editors[entry.key].values.account }}</option><option v-for="account in selectableAccounts" :key="account.id" :value="String(account.id)">{{ account.name }}{{ account.status==='停用'?'（已停用）':'' }}</option></select><label for="setting-opened">开通日期</label><input id="setting-opened" v-model="draft.editors[entry.key].values.opened" name="adsense_opened_date" type="date" /></template>
       </template>
       <template v-else><label :for="'input-'+entry.key" class="sr-only">{{ entry.label }}</label><input :id="'input-'+entry.key" v-model="draft.editors[entry.key].values.value" :name="entry.key" :type="entry.key==='github_push_url'?'url':'text'" :maxlength="entry.key==='name'?200:2048" :required="entry.key==='name'" :placeholder="entry.key==='github_push_url'?'https://github.com/owner/repository.git':undefined" :autocapitalize="entry.key==='github_push_url'?'none':undefined" :spellcheck="entry.key==='github_push_url'?false:undefined" /></template>
      </div>
     </div>
    </div>
    <div v-if="editableKeys.length" class="button-row"><button type="button" @click="cancel">取消全部修改</button><button type="submit" class="primary"><ActionIcon name="save" />保存全部修改<span v-if="changedKeys.length">（{{ changedKeys.length }}）</span></button></div>
   </fieldset>
  </form>
 </section>
</template>
<script setup lang="ts">
import {computed,onMounted,reactive,ref} from 'vue'
import type {ExtensionContext} from '../../shared/extension-data'
import {siteOwnerships} from '../../shared/website-classification'
import {websiteEditPatch} from '../../shared/website-edits'
import {isWebsiteNew} from '../../shared/website-newness'
import {todayShanghaiDate} from '../../functions/utils/domain-validation'
import {githubPushUrl} from '../../shared/website-maintenance'
import {useToolDraft} from './local-draft'
import {rpc} from './rpc'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import ErrorNotice from './components/ErrorNotice.vue'

const props=defineProps<{website:ExtensionContext['website'];domains:ExtensionContext['domains'];disabled:boolean}>()
const emit=defineEmits<{busy:[value:boolean];saved:[website:ExtensionContext['website']]}>()
const fields=[{key:'name',label:'网站名称'},{key:'platform',label:'技术栈'},{key:'github_push_url',label:'GitHub'},{key:'ownership',label:'网站归属'},{key:'new_site_override',label:'新站标记'},{key:'adsense_connected',label:'AdSense'}] as const
type SettingKey=typeof fields[number]['key']
type SettingValues={value:string;other:string;account:string;opened:string}
type Editor={values:SettingValues;original:Record<string,unknown>}
type Account={id:number;name:string;status:string}
const platforms=['WordPress','Astro','Next.js','其他'],serviceStates=['未知','已开通','未开通']
const busy=ref(false),error=ref(''),catalogError=ref(''),accounts=ref<Account[]>([]),accountsReady=ref(false)
const draft=reactive({version:1,editors:{} as Record<string,Editor>,expanded:[] as SettingKey[],countDate:''})
const {ready,loadDraft,flushDraft}=useToolDraft(`site-settings:${props.website.id}`,()=>draft,saved=>Object.assign(draft,saved),error)
defineExpose({flushDraft})
const editableKeys=computed(()=>fields.filter(field=>draft.editors[field.key]).map(field=>field.key))
const selectableAccounts=computed(()=>accounts.value.filter(account=>account.status!=='停用'||String(account.id)===draft.editors.adsense_connected?.values.account))
const inputFor=(key:SettingKey,editor:Editor):Record<string,unknown>=>{
 const values=editor.values
 if(key==='platform')return {platform:values.value,platform_other:values.value==='其他'?values.other.trim()||null:null}
 if(key==='new_site_override')return {new_site_override:values.value===''?null:Number(values.value)}
 if(key==='adsense_connected')return {adsense_connected:values.value,adsense_account_id:values.account?Number(values.account):null,adsense_opened_date:values.opened||null}
 if(key==='github_push_url')return {github_push_url:githubPushUrl(values.value)||values.value.trim()||null}
 return {[key]:values.value.trim()||null}
}
const changedKeys=computed(()=>fields.filter(field=>{const editor=draft.editors[field.key];if(!editor)return false;const input=inputFor(field.key,editor);return Object.keys(websiteEditPatch(input,editor.original)).length>0}).map(field=>field.key))
const entries=computed(()=>fields.map(field=>{
 const site=props.website,editor=draft.editors[field.key],values=editor?.values,value=values?values.value:site[field.key]
 const primary=props.domains.find(domain=>domain.is_primary)||props.domains[0]
 let display:unknown=value
 if(field.key==='platform')display=value==='其他'?(values?.other??site.platform_other)||'其他':value
 if(field.key==='new_site_override'){const override=value==null||value===''?null:Number(value);display=override==null?'自动 · '+(isWebsiteNew(null,primary?.registrar_date,todayShanghaiDate())?'新站':'普通站'):override===1?'新站':'普通站'}
 if(field.key==='adsense_connected'){const accountId=values?Number(values.account)||null:site.adsense_account_id;const name=accounts.value.find(account=>account.id===accountId)?.name||(accountId===site.adsense_account_id?site.adsense_account_name:'');display=(value||'未知')+(name?' · '+name:'')}
 const title=field.label+'：'+(display==null||display===''?'—':String(display))
 if(field.key==='github_push_url'&&typeof display==='string'&&githubPushUrl(display))display=githubPushUrl(display)!.replace('https://github.com/','').replace(/\.git$/,'')
 return {...field,title,value:display==null||display===''?'—':String(display)}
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
  draft.editors[key]={values:{value:value==null?key==='adsense_connected'?'未知':'':String(value),other:site.platform_other||'',account:site.adsense_account_id==null?'':String(site.adsense_account_id),opened:site.adsense_opened_date||''},original:{...site}}
 }
 draft.expanded.push(key)
 if(key==='adsense_connected'&&!accountsReady.value)await loadAccounts()
}
const reset=(key:SettingKey)=>{delete draft.editors[key];draft.expanded=draft.expanded.filter(field=>field!==key);error.value=''}
const cancel=()=>{draft.editors={};draft.expanded=[];draft.countDate='';error.value=''}
const save=async()=>{
 if(busy.value||props.disabled)return
 busy.value=true;emit('busy',true);error.value=''
 try{
  if(!changedKeys.value.length)throw new Error('没有需要更新的字段')
  const body:Record<string,unknown>={}
  for(const key of changedKeys.value){
   const editor=draft.editors[key]
   if(key==='github_push_url'&&editor.values.value.trim()&&!githubPushUrl(editor.values.value))throw new Error('请填写有效的 GitHub 仓库推送地址')
   Object.assign(body,websiteEditPatch(inputFor(key,editor),editor.original))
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
.site-settings-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;border-block-start:1px solid var(--line);}
.setting-field {min-width:0;border-block-end:1px solid var(--line);padding-block:4px;}
.setting-field.is-editing {background:var(--surface);}
.setting-field.is-changed .setting-toggle span {color:var(--negative);}
.setting-heading {display:flex;align-items:flex-start;}
.setting-toggle {display:flex;flex:1;flex-direction:column;align-items:flex-start;gap:4px;min-width:0;padding:8px 4px;border-color:transparent;background:transparent;text-align:start;}
.setting-toggle span {color:var(--muted);font-size:var(--text-meta);display:flex;align-items:center;gap:8px;}
.setting-toggle span::after {content:"";width:5px;height:5px;border-inline-end:1px solid currentColor;border-block-end:1px solid currentColor;transform:rotate(45deg);}
.setting-toggle strong {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--text-body);font-weight:500;}
.setting-toggle[aria-expanded="true"] {background:var(--raised);color:var(--ink);}
.setting-toggle[aria-expanded="true"] span::after {transform:rotate(225deg);}
.setting-reset {flex:none;min-width:24px;padding:4px 0;border-color:transparent;background:transparent;color:var(--negative);font-size:20px;}
.setting-inputs {padding:8px 4px;}
.button-row .primary {width:auto;margin:0;padding:4px 8px;}
@media (hover:hover) {.setting-toggle:hover:not(:disabled),.setting-reset:hover:not(:disabled) {border-color:transparent;background:var(--raised);}}
@media (forced-colors:active) {.setting-reset {color:LinkText;}}
</style>
