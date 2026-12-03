<template>
 <section aria-label="域名续费资料"><ErrorNotice v-model="error" />
 <form aria-label="域名续费更新" @submit.prevent="save"><fieldset :disabled="busy"><div class="field-heading"><label for="renew-domain">已有域名</label><IconButton icon="refresh" label="刷新域名资料" @click="load(true)" :disabled="busy" /></div><select id="renew-domain" name="domain_id" v-model="draft.id" @change="restore"><option value="">请选择域名</option><option v-for="domain in domains" :key="domain.id" :value="String(domain.id)">{{ domain.domain }}</option></select>
 <div class="field-heading"><label for="renew-raw">续费页面内容</label><IconButton icon="read" label="读取当前页面" @click="capture" :disabled="busy" /></div><textarea id="renew-raw" name="raw" v-model="draft.raw" rows="3" @input="candidates=[]" /><div class="button-row"><button type="button" @click="recognize" :disabled="!draft.raw.trim()"><ActionIcon name="search" />识别到期日</button></div>
 <div v-if="candidates.length>1" class="renewal-candidates"><span class="field-label">识别结果</span><button type="button" v-for="candidate in candidates" :key="candidate.domain+candidate.expiry_date" @click="choose(candidate)"><span>{{ candidate.domain }}</span><span>{{ candidate.expiry_date }}</span></button></div>
 <fieldset v-if="selected" class="form-section"><legend class="sr-only">到期日核对</legend><div class="two renewal-dates"><div><span class="field-label">原到期日</span><p>{{ selected.expiry_date }}</p></div><div><label for="renew-expiry">新的到期日</label><input id="renew-expiry" name="expiry_date" v-model="draft.expiry_date" type="date" required /></div></div><button v-if="draft.expiry_date&&draft.expiry_date!==selected.expiry_date" class="primary" type="submit"><ActionIcon name="save" />更新到期日</button></fieldset></fieldset></form><InlineNotice v-model="notice" />
 <section v-if="loaded" class="related-records" aria-label="90 天内到期"><h2>90 天内到期 <small>{{ dueDomains.length }}</small></h2><ul v-if="dueDomains.length" class="related-list"><li v-for="domain in dueDomains" :key="domain.id"><div class="related-copy"><span :title="domain.domain">{{ domain.domain }}</span><small :class="{warning:domain.expiry_date<=today}">{{ domain.expiry_date }} · {{ expiryLabel(domain.expiry_date) }}</small></div><button type="button" :aria-label="'选择 '+domain.domain" :disabled="busy||draft.id===String(domain.id)" @click="selectDomain(String(domain.id))"><ActionIcon :name="draft.id===String(domain.id)?'save':'right'" />{{ draft.id===String(domain.id)?'当前':'选择' }}</button></li></ul><p v-else class="hint">暂无 90 天内到期的域名</p></section>
 </section>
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
import { expiringDomains } from './model'
import { todayShanghaiDate } from '../../functions/utils/domain-validation'
const emit=defineEmits<{busy:[value:boolean]}>()
const domains=ref<ExtensionDomain[]>([]),busy=ref(false),error=ref(''),notice=ref(''),candidates=ref<ReturnType<typeof recognizeRenewals>>([])
const loaded=ref(false),today=ref(todayShanghaiDate()),dueDomains=computed(()=>expiringDomains(domains.value,today.value))
const expiryLabel=(date:string)=>{const days=Math.round((Date.parse(date)-Date.parse(today.value))/86400000);return days<0?`已过期 ${-days} 天`:days===0?'今日到期':`剩 ${days} 天`}
const draft=reactive({id:'',raw:'',expiry_date:'',domains:{} as Record<string,{raw:string;expiry_date:string}>}),selected=computed(()=>domains.value.find(d=>String(d.id)===draft.id));let activeDomainId=''
const {loadDraft,flushDraft}=useToolDraft('renewal:global',()=>({version:2,...draft}),saved=>{
 Object.assign(draft,{id:saved.id,raw:saved.raw,expiry_date:saved.expiry_date,domains:saved.domains})
},error)
defineExpose({flushDraft})

const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const read=async(force=false)=>{today.value=todayShanghaiDate();domains.value=await rpc({type:'CATALOG',kind:'domains',force});loaded.value=true}
const load=(force=false)=>run(()=>read(force))
const restore=()=>{if(activeDomainId)draft.domains[activeDomainId]={raw:draft.raw,expiry_date:draft.expiry_date};const saved=draft.domains[draft.id];draft.raw=saved?.raw||'';draft.expiry_date=saved?.expiry_date||'';activeDomainId=draft.id;candidates.value=[]}
const selectDomain=(id:string)=>{draft.id=id;restore()}
const recognize=()=>{error.value='';notice.value='';candidates.value=[];try{candidates.value=recognizeRenewals(draft.raw);if(!candidates.value.length)throw new Error('未找到唯一域名与明确标注的到期日，可手动填写');if(candidates.value.length===1)choose(candidates.value[0]!)}catch(e){error.value=(e as Error).message}}
const choose=(value:{domain:string;expiry_date:string})=>{error.value='';notice.value='';const domain=domains.value.find(d=>d.domain.toLowerCase()===value.domain);if(!domain){error.value='该域名尚未录入，请先添加域名';return}const raw=draft.raw;draft.id=String(domain.id);restore();draft.raw=raw;draft.expiry_date=value.expiry_date}
const capture=()=>run(async()=>{const page=await rpc({type:'CAPTURE_RENEWAL'});draft.raw=page.text||page.visible_text;recognize()})
const save=()=>run(async()=>{if(!selected.value||!draft.expiry_date)throw new Error('请选择已有域名并填写新的到期日');if(draft.expiry_date===selected.value.expiry_date)throw new Error('到期日没有变化');await rpc({type:'API',path:`/api/domains/${selected.value.id}`,method:'PATCH',body:{expiry_date:draft.expiry_date}});selected.value.expiry_date=draft.expiry_date;delete draft.domains[draft.id];draft.expiry_date='';draft.raw='';candidates.value=[];notice.value='域名到期日已更新'})
onMounted(()=>{void run(async()=>{await loadDraft();activeDomainId=draft.id;await read()})})

useVisibleRefresh(async()=>{try{if(!busy.value)await load()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['catalog:domains']}))
</script>
