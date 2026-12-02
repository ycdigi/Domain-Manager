<template>
 <section aria-label="域名续费资料"><ErrorNotice v-model="error" /><details v-if="Object.keys(legacy).length"><summary>旧续费草稿待核对</summary><button v-for="(item,key) in legacy" :key="key" type="button" @click="restoreLegacy(String(key))"><ActionIcon name="download" />{{ domains.find(domain=>String(domain.id)===String(item.id))?.domain || '未匹配域名' }} · 载入草稿</button></details>
 <form aria-label="域名续费更新" @submit.prevent="save"><fieldset :disabled="busy"><div class="field-heading"><label for="renew-domain">已有域名</label><IconButton icon="refresh" label="刷新域名资料" @click="load(true)" :disabled="busy" /></div><select id="renew-domain" name="domain_id" v-model="draft.id" @change="restore"><option value="">请选择域名</option><option v-for="domain in domains" :key="domain.id" :value="String(domain.id)">{{ domain.domain }}</option></select>
 <div class="field-heading"><label for="renew-raw">续费页面内容</label><IconButton icon="read" label="读取当前页面" @click="capture" :disabled="busy" /></div><textarea id="renew-raw" name="raw" v-model="draft.raw" rows="3" @input="candidates=[]" /><div class="button-row"><button type="button" @click="recognize" :disabled="!draft.raw.trim()"><ActionIcon name="search" />识别到期日</button></div>
 <p v-if="candidates.length>1" class="hint">识别结果：<button type="button" v-for="candidate in candidates" :key="candidate.domain+candidate.expiry_date" @click="choose(candidate)">{{ candidate.domain }} · {{ candidate.expiry_date }}</button></p>
 <template v-if="selected"><div class="two renewal-dates"><div><span class="field-label">原到期日</span><p>{{ selected.expiry_date }}</p></div><div><label for="renew-expiry">新的到期日</label><input id="renew-expiry" name="expiry_date" v-model="draft.expiry_date" type="date" required /></div></div><button v-if="draft.expiry_date&&draft.expiry_date!==selected.expiry_date" class="primary" type="submit"><ActionIcon name="save" />更新到期日</button></template></fieldset></form><InlineNotice v-model="notice" /></section>
</template>
<script setup lang="ts">
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import { computed,onMounted,reactive,ref } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import { recognizeRenewals } from './recognize'
import type { ExtensionDomain } from '../../shared/extension-data'
const emit=defineEmits<{busy:[value:boolean]}>()
const domains=ref<ExtensionDomain[]>([]),busy=ref(false),error=ref(''),notice=ref(''),candidates=ref<ReturnType<typeof recognizeRenewals>>([])
const draft=reactive({id:'',raw:'',expiry_date:'',domains:{} as Record<string,{raw:string;expiry_date:string}>}),selected=computed(()=>domains.value.find(d=>String(d.id)===draft.id));let activeDomainId=''
const legacy=ref<Record<string,any>>({})
const {loadDraft,flushDraft}=useToolDraft('renewal:global',()=>({version:2,...draft,legacy:legacy.value}),saved=>{
 if(saved.version===2){Object.assign(draft,saved);legacy.value=saved.legacy||{};return}
 legacy.value=saved.legacy||{}
 if(Object.keys(legacy.value).length===1){Object.assign(draft,Object.values(legacy.value)[0]);legacy.value={}}
},error)
defineExpose({flushDraft})
const restoreLegacy=(key:string)=>{if((draft.raw||draft.expiry_date)&&!confirm('载入旧草稿会替换当前续费草稿，是否继续？'))return;Object.assign(draft,legacy.value[key]);delete legacy.value[key];activeDomainId=draft.id;candidates.value=[]}

const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const load=(force=false)=>run(async()=>{domains.value=await rpc({type:'CATALOG',kind:'domains',force})})
const restore=()=>{if(activeDomainId)draft.domains[activeDomainId]={raw:draft.raw,expiry_date:draft.expiry_date};const saved=draft.domains[draft.id];draft.raw=saved?.raw||'';draft.expiry_date=saved?.expiry_date||'';activeDomainId=draft.id;candidates.value=[]}
const recognize=()=>{error.value='';notice.value='';candidates.value=[];try{candidates.value=recognizeRenewals(draft.raw);if(!candidates.value.length)throw new Error('未找到唯一域名与明确标注的到期日，可手动填写');if(candidates.value.length===1)choose(candidates.value[0]!)}catch(e){error.value=(e as Error).message}}
const choose=(value:{domain:string;expiry_date:string})=>{error.value='';notice.value='';const domain=domains.value.find(d=>d.domain.toLowerCase()===value.domain);if(!domain){error.value='该域名尚未录入，请先添加域名';return}const raw=draft.raw;draft.id=String(domain.id);restore();draft.raw=raw;draft.expiry_date=value.expiry_date}
const capture=()=>run(async()=>{const page=await rpc({type:'CAPTURE_TEXT'});draft.raw=page.text||page.visible_text;recognize()})
const save=()=>run(async()=>{if(!selected.value||!draft.expiry_date)throw new Error('请选择已有域名并填写新的到期日');if(draft.expiry_date===selected.value.expiry_date)throw new Error('到期日没有变化');await rpc({type:'API',path:`/api/domains/${selected.value.id}`,method:'PATCH',body:{expiry_date:draft.expiry_date}});selected.value.expiry_date=draft.expiry_date;delete draft.domains[draft.id];draft.expiry_date='';draft.raw='';candidates.value=[];notice.value='域名到期日已更新'})
onMounted(()=>{void run(async()=>{await loadDraft();activeDomainId=draft.id;domains.value=await rpc({type:'CATALOG',kind:'domains'})})})

useVisibleRefresh(async()=>{try{if(!busy.value)await load()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['catalog:domains']}))
</script>
