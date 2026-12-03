<template>
 <section aria-label="维护地址"><ErrorNotice v-model="error"><IconButton v-if="loadError" icon="refresh" label="重试读取维护资料" @click="load(true)" :disabled="busy" /></ErrorNotice>
 <form v-if="websiteId" aria-label="维护地址更新" @submit.prevent="save"><fieldset :disabled="busy"><label class="sr-only" for="address-kind">维护用途</label><select id="address-kind" name="kind" v-model="draft.kind" @change="preview=null"><option value="github">GitHub 推送地址</option><option value="wordpress">WordPress 后台地址</option><option value="resource">关联实际资源</option></select>
 <template v-if="draft.kind!=='resource'"><div class="field-heading"><label for="maintenance-url">新的维护地址</label><IconButton icon="link" label="带入当前页面地址" @click="capture" :disabled="busy" /></div><input id="maintenance-url" name="url" type="url" v-model="draft.url" @input="preview=null" /></template>
 <template v-else><label for="resource-existing">已有资源</label><select id="resource-existing" name="resource_id" v-model="draft.resource_id" @change="preview=null"><option value="">创建并关联资源</option><option v-for="resource in resources" :key="resource.id" :value="String(resource.id)">{{ resource.provider }} · {{ resource.name }}</option></select>
 <template v-if="!draft.resource_id"><label for="resource-provider">服务商</label><select id="resource-provider" name="provider" v-model="draft.provider" @change="draft.account_id='';preview=null"><option value="cloudflare">Cloudflare Pages</option><option value="github">GitHub</option></select><label for="resource-account">服务账号</label><select id="resource-account" name="account_id" v-model="draft.account_id" @change="preview=null"><option value="">请选择账号</option><option v-for="account in matchingAccounts" :key="account.id" :value="String(account.id)">{{ account.name }}</option></select><label for="resource-name">资源名称</label><input id="resource-name" name="name" v-model.trim="draft.name" maxlength="120" @input="preview=null" /><div class="field-heading"><label for="resource-url">项目或仓库地址</label><IconButton icon="link" label="带入当前页面地址" @click="capture" :disabled="busy" /></div><input id="resource-url" name="resource_url" type="url" v-model="draft.url" @input="preview=null" /></template>
 <label for="resource-role">资源用途</label><select id="resource-role" name="role" v-model="draft.role" @change="preview=null"><option>托管</option><option>代码仓库</option><option>DNS/CDN</option><option>其他</option></select><label class="check"><input type="checkbox" name="is_primary" v-model="draft.is_primary" @change="preview=null" />设为该用途的主要资源</label></template>
 <div class="button-row"><button type="button" @click="recognize" :disabled="!canPreview"><ActionIcon name="preview" />检查并预览</button></div><div v-if="preview" class="preview"><p>目标网站：{{ siteName }}</p><p class="hint">原值：{{ oldValue }}</p><dl class="preview-values"><div v-for="field in previewFields" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></div></dl><button class="primary" type="submit"><ActionIcon name="save" />确认更新</button></div></fieldset></form><p v-else class="hint">请选择目标网站</p><InlineNotice v-model="notice" />
 <section v-if="missingLoaded" class="related-records" aria-label="缺少 GitHub 地址"><h2>缺少 GitHub 地址 <small>{{ missingSites.length }}</small></h2>
  <ul v-if="missingSites.length" class="related-list"><li v-for="site in missingSites" :key="site.id"><span :title="missingSiteName(site)">{{ missingSiteName(site) }}</span><button type="button" :aria-label="(site.id===websiteId?'当前网站 ':'切换到 ')+missingSiteName(site)" :disabled="busy||site.id===websiteId" @click="emit('switchWebsite',String(site.id))"><ActionIcon :name="site.id===websiteId?'save':'right'" />{{ site.id===websiteId?'当前':'切换' }}</button></li></ul>
  <p v-else class="hint">均已填写</p>
 </section></section>
</template>
<script setup lang="ts">
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import { computed,onMounted,reactive,ref,watch } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import { maintenanceAddress } from './recognize'
import type { ExtensionContext } from '../../shared/extension-data'
const props=defineProps<{websiteId:number}>(),emit=defineEmits<{busy:[value:boolean];switchWebsite:[id:string]}>()
type MissingSite={id:number;name:string;domain:string|null}
const missingSites=ref<MissingSite[]>([]),missingLoaded=ref(false)
const missingSiteName=(site:MissingSite)=>site.domain||site.name||`网站 #${site.id}`
const draft=reactive({kind:'github',url:'',provider:'cloudflare',account_id:'',name:'',resource_id:'',role:'托管',is_primary:true}),busy=ref(false),error=ref(''),notice=ref(''),accounts=ref<any[]>([]),resources=ref<any[]>([]),context=ref<ExtensionContext|null>(null),preview=ref<any>(null),loadError=ref(false)
const previewFields=computed(()=>{
 const value=preview.value;if(!value)return []
 if(draft.kind!=='resource')return [{label:'本次地址',value:value.github_push_url||value.wp_login_url}]
 const resource=resources.value.find(row=>row.id===value.resource_id),account=accounts.value.find(row=>row.id===(value.account_id||resource?.account_id))
 return [{label:'服务商',value:(value.provider||resource?.provider)==='cloudflare'?'Cloudflare Pages':'GitHub'},
 {label:'资源',value:value.name||resource?.name||'—'},{label:'账号',value:account?.name||'—'},
 {label:'地址',value:value.resource_url||resource?.resource_url||resource?.identifier||'—'},
 {label:'用途',value:value.role},{label:'主要资源',value:value.is_primary?'是':'否'}]
})
const siteName=computed(()=>context.value?.website.name||''),oldValue=computed(()=>draft.kind==='github'?context.value?.website.github_push_url||'未配置':draft.kind==='wordpress'?context.value?.website.wp_login_url||'默认入口':'确认后关联实际资源；主要用途配置将更新'),matchingAccounts=computed(()=>accounts.value.filter(a=>a.provider===draft.provider&&a.status!=='停用'));let changingKind=false
type MaintenanceDraft=typeof draft
const kindDrafts=reactive<Record<string,MaintenanceDraft>>({})
watch(()=>draft.kind,(kind,previous)=>{
 if(changingKind||kind===previous)return
 kindDrafts[previous]={...draft,kind:previous}
 changingKind=true
 Object.assign(draft,kindDrafts[kind]||{kind,url:'',provider:'cloudflare',account_id:'',name:'',resource_id:'',role:kind==='github'?'代码仓库':'托管',is_primary:true})
 changingKind=false;preview.value=null
},{flush:'sync'})
watch(draft,()=>{preview.value=null},{deep:true,flush:'sync'})
const {loadDraft,flushDraft}=useToolDraft(`maintenance:${props.websiteId}`,()=>({version:2,active:{...draft},kinds:kindDrafts}),saved=>{
 changingKind=true;Object.assign(draft,saved.active);Object.assign(kindDrafts,saved.kinds||{});changingKind=false
},error)
defineExpose({flushDraft,refresh:()=>load(true)})

const canPreview=computed(()=>{
 if(!props.websiteId)return false
 if(draft.kind==='resource')return Boolean(draft.resource_id||draft.account_id&&draft.name.trim()&&draft.url.trim())
 if(!draft.url.trim())return false
 try{const next=maintenanceAddress(draft.kind as 'github'|'wordpress',draft.url),old=draft.kind==='github'?context.value?.website.github_push_url:context.value?.website.wp_login_url;return !old||next!==maintenanceAddress(draft.kind as 'github'|'wordpress',old)}catch{return true}
})
const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const capture=()=>run(async()=>{const page=await rpc({type:'CURRENT_PAGE'});draft.url=maintenanceAddress(draft.kind==='resource'?draft.provider as 'github'|'cloudflare':draft.kind as 'github'|'wordpress',page.url);if(!draft.name)draft.name=new URL(draft.url).pathname.split('/').filter(Boolean).pop()?.replace(/\.git$/,'')||''})
const recognize=()=>run(async()=>{
 if(!canPreview.value)return
 if(!props.websiteId)throw new Error('请选择目标网站')
 context.value=await rpc({type:'CONTEXT',id:props.websiteId,force:true})
 if(draft.kind!=='resource'){preview.value={[draft.kind==='github'?'github_push_url':'wp_login_url']:maintenanceAddress(draft.kind as 'github'|'wordpress',draft.url)};return}
 if(draft.resource_id){const r=resources.value.find(r=>r.id===Number(draft.resource_id));if(!r)throw new Error('请选择实际资源');preview.value={resource_id:r.id,role:draft.role,is_primary:draft.is_primary};return}
 if(!draft.account_id||!draft.name)throw new Error('请选择服务账号并填写资源名称')
 preview.value={provider:draft.provider,account_id:Number(draft.account_id),name:draft.name,resource_url:maintenanceAddress(draft.provider as 'github'|'cloudflare',draft.url),role:draft.role,is_primary:draft.is_primary}
})
const save=()=>run(async()=>{if(!preview.value)throw new Error('请先检查预览');const body={...preview.value};await rpc({type:'API',path:`/api/websites/${props.websiteId}${draft.kind==='resource'?'/extension-resource':''}`,method:draft.kind==='resource'?'POST':'PATCH',body});if(draft.kind==='github')missingSites.value=missingSites.value.filter(site=>site.id!==props.websiteId);preview.value=null;draft.url='';draft.name='';if(context.value&&draft.kind!=='resource')Object.assign(context.value.website,body);notice.value='维护资料已更新'})
const read=async(force=false)=>{loadError.value=false;try{const data=await Promise.all([rpc({type:'CATALOG',kind:'missing-github',force}),...(props.websiteId?[rpc({type:'CATALOG',kind:'accounts',force}),rpc({type:'CATALOG',kind:'resources',force}),rpc({type:'CONTEXT',id:props.websiteId,force})]:[])]);missingSites.value=data[0];missingLoaded.value=true;if(props.websiteId){accounts.value=data[1];resources.value=data[2];context.value=data[3]}}catch(e){loadError.value=true;throw e}}
const load=(force=false)=>run(()=>read(force))
onMounted(()=>{void run(async()=>{await loadDraft();await read()})})

useVisibleRefresh(async()=>{try{if(!busy.value)await read()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['catalog:missing-github',...(props.websiteId?['context:'+props.websiteId,'catalog:accounts','catalog:resources']:[])]}))
</script>
