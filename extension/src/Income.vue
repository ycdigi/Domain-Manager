<template>
 <section aria-label="登记月收入"><ErrorNotice v-model="error"><IconButton v-if="loadError" icon="refresh" label="重试读取收入资料" @click="load(true)" :disabled="busy" /></ErrorNotice>
 <form aria-label="月收入更新" @submit.prevent="save"><fieldset :disabled="busy"><label for="income-scope">收入主体</label><select id="income-scope" name="scope" v-model="draft.scope"><option value="website">单个网站收入</option><option value="adsense">AdSense 账号月收入</option></select>
 <template v-if="draft.scope==='adsense'"><label for="income-account">AdSense 账号</label><select id="income-account" name="account_id" v-model="draft.account_id"><option value="">请选择账号</option><option v-for="account in accounts" :key="account.id" :value="String(account.id)">{{ account.name }}</option></select></template>
 <details class="income-recognition"><summary>从月度报表识别</summary><div class="field-heading"><label for="income-raw">月度报表内容</label><IconButton icon="read" label="读取当前页面内容" @click="capture" :disabled="busy" /></div><textarea id="income-raw" name="raw" v-model="draft.raw" rows="3" placeholder="月份: 2026-11&#10;币种: USD&#10;月收入: 100.00" /><div class="button-row"><button type="button" @click="recognize" :disabled="!draft.raw.trim()"><ActionIcon name="search" />识别月度数据</button></div></details>
 <fieldset class="record-fields" aria-label="月度数据"><label for="income-month">统计月份</label><input id="income-month" name="income_month" type="month" v-model="draft.income_month" required />
 <template v-if="draft.scope==='website'"><div class="two"><div><label for="income-source">收入来源</label><input id="income-source" name="source" v-model.trim="draft.source" maxlength="100" required /></div><div><label for="income-currency">币种</label><input id="income-currency" name="currency" v-model.trim="draft.currency" pattern="[A-Za-z]{3}" required /></div></div></template>
 <label for="income-amount">{{ draft.scope==='adsense'?'美元金额':'收入金额' }}</label><input id="income-amount" name="amount" type="number" min="0" step="0.01" v-model="draft.amount" required /></fieldset><label class="check"><input type="checkbox" name="confirmed" v-model="draft.confirmed" />已确认收入主体、月份和金额口径</label><button type="button" @click="check" :disabled="!draft.confirmed||!(draft.scope==='website'?websiteId:draft.account_id)"><ActionIcon name="preview" />读取已有值并预览</button>
 <div v-if="preview" class="preview"><p>{{ preview.subject }} · {{ draft.income_month }}</p><p>已有值：{{ preview.oldValue }}</p><p>本次金额：{{ draft.amount }} {{ draft.scope==='adsense'?'USD':draft.currency.toUpperCase() }}</p><button class="primary" type="submit"><ActionIcon name="save" />确认保存</button></div></fieldset></form><InlineNotice v-model="notice" />
 <details class="related-records" @toggle="historyOpen=($event.target as HTMLDetailsElement).open"><summary>最近收入</summary><ErrorNotice v-model="historyError"><IconButton icon="refresh" label="重试读取收入历史" :disabled="historyBusy" @click="readHistory(true)" /></ErrorNotice><p v-if="historyBusy" class="hint" role="status">正在读取…</p><p v-else-if="!historySubject" class="hint">{{ draft.scope==='website'?'请选择目标网站':'请选择 AdSense 账号' }}</p><div v-if="history.length" class="scroll" tabindex="0" role="region" aria-label="最近收入记录"><table><thead><tr><th>月份</th><th>来源</th><th>金额</th></tr></thead><tbody><tr v-for="(row,index) in history" :key="index"><td>{{ row.income_month }}</td><td>{{ draft.scope==='adsense'?'AdSense':row.source }}</td><td>{{ draft.scope==='adsense'?row.amount_usd:row.amount }} {{ draft.scope==='adsense'?'USD':row.currency }}</td></tr></tbody></table></div><p v-else-if="historyLoaded&&!historyBusy" class="hint">暂无收入记录</p></details>
 </section>
</template>
<script setup lang="ts">
import { useVisibleRefresh } from '../../src/composables/useVisibleRefresh'
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import { computed,onBeforeUnmount,onMounted,reactive,ref,watch } from 'vue'
import { rpc } from './rpc'
import {useToolDraft} from './local-draft'
import { recognizeIncome } from './recognize'
const props=defineProps<{websiteId:number}>(),emit=defineEmits<{busy:[value:boolean];scope:[value:string]}>()
const emptyFields=()=>({income_month:'',source:'',currency:'USD',amount:'',raw:'',confirmed:false})
type Fields=ReturnType<typeof emptyFields>
const draft=reactive({scope:'website',account_id:'',...emptyFields()}),forms=reactive<Record<string,Fields>>({}),busy=ref(false),error=ref(''),notice=ref(''),accounts=ref<any[]>([]),siteName=ref(''),preview=ref<any>(null),loadError=ref(false)
const history=ref<any[]>([]),historyError=ref(''),historyOpen=ref(false),historyBusy=ref(false),historyLoaded=ref(false),historySubject=computed(()=>draft.scope==='website'?props.websiteId:Number(draft.account_id))
let historyVersion=0
onBeforeUnmount(()=>{historyVersion++})
const readHistory=async(force=false)=>{const version=++historyVersion,id=historySubject.value;if(!id)return;historyBusy.value=true;historyError.value='';try{const rows=await rpc({type:'REFERENCE',kind:draft.scope==='website'?'website-income':'adsense-income',id,force});if(version===historyVersion){history.value=rows.slice(0,6);historyLoaded.value=true}}catch(cause){if(version===historyVersion)historyError.value=(cause as Error).message}finally{if(version===historyVersion)historyBusy.value=false}}
watch(()=>[draft.scope,historySubject.value],()=>{historyVersion++;history.value=[];historyLoaded.value=false;historyBusy.value=false;historyError.value='';if(historyOpen.value)void readHistory()},{flush:'sync'})
watch(historyOpen,open=>{if(open)void readHistory()})
let changing=false,activeKey=`website:${props.websiteId||'none'}`
const key=()=>draft.scope==='website'?`website:${props.websiteId||'none'}`:`adsense:${draft.account_id||'none'}`
const fields=():Fields=>Object.fromEntries(Object.keys(emptyFields()).map(key=>[key,draft[key as keyof Fields]])) as Fields
const swap=()=>{
 const next=key();if(changing||activeKey===next)return
 forms[activeKey]=fields();changing=true;Object.assign(draft,forms[next]||emptyFields(),{confirmed:false});activeKey=next;changing=false;preview.value=null
}
watch(()=>[draft.scope,draft.account_id,props.websiteId],swap,{flush:'sync'})
watch(()=>draft.scope,value=>emit('scope',value),{immediate:true,flush:'sync'})
watch(()=>[draft.income_month,draft.source,draft.currency,draft.amount,draft.raw],()=>{if(!changing){draft.confirmed=false;preview.value=null}},{flush:'sync'})
watch(()=>draft.confirmed,value=>{if(!value)preview.value=null},{flush:'sync'})
const {loadDraft,flushDraft}=useToolDraft('income:global',()=>({version:2,activeKey,draft:{...draft},forms}),saved=>{
 changing=true
 Object.assign(draft,saved.draft);Object.assign(forms,saved.forms||{})
 const previous=saved.activeKey
 if(previous&&previous!==key()){forms[previous]=fields();Object.assign(draft,forms[key()]||emptyFields())}
 activeKey=key();draft.confirmed=false;changing=false
},error)
defineExpose({flushDraft})

const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const recognize=()=>{error.value='';notice.value='';preview.value=null;try{const data=recognizeIncome(draft.raw);if(draft.scope==='adsense'&&data.currency!=='USD')throw new Error('AdSense 账号月收入须为 USD');Object.assign(draft,{...data,amount:String(data.amount),confirmed:false})}catch(e){error.value=(e as Error).message}}
const capture=()=>run(async()=>{const page=await rpc({type:'CAPTURE_TEXT'});draft.raw=page.text||page.visible_text;recognize()})
const check=()=>run(async()=>{
 if(!draft.confirmed)throw new Error('请确认收入主体、月份和金额口径')
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.income_month)||draft.amount===''||!Number.isFinite(Number(draft.amount))||Number(draft.amount)<0)throw new Error('请填写月份和有效非负金额')
 if(draft.scope==='website'){
  if(!props.websiteId||!draft.source||!/^[A-Za-z]{3}$/.test(draft.currency))throw new Error('请选择网站并填写来源、三位币种代码')
  const data=await rpc({type:'API',path:`/api/websites/${props.websiteId}/income?view=extension`,method:'GET'}),old=data.find((row:any)=>row.origin==='website'&&row.income_month===draft.income_month&&row.source===draft.source&&row.currency===draft.currency.toUpperCase())
  preview.value={path:`/api/websites/${props.websiteId}/income`,subject:siteName.value,oldValue:old?`${old.amount} ${old.currency}`:'尚无记录',body:{income_month:draft.income_month,source:draft.source,currency:draft.currency.toUpperCase(),amount:Number(draft.amount),memo:old?.memo??null}}
 }else{
  const account=accounts.value.find(a=>a.id===Number(draft.account_id));if(!account)throw new Error('请选择 AdSense 账号')
  const rows=await rpc({type:'API',path:`/api/adsense/income?account_id=${account.id}`,method:'GET'}),old=rows.find((row:any)=>row.income_month===draft.income_month)
  preview.value={path:'/api/adsense/income',subject:account.name,oldValue:old?`${old.amount_usd} USD`:'尚无记录',body:{adsense_account_id:account.id,income_month:draft.income_month,amount_usd:Number(draft.amount),amount_cny:old?.amount_cny??null,transfer_date:old?.transfer_date??null,memo:old?.memo||''}}
 }
})
const save=()=>run(async()=>{if(!preview.value)throw new Error('请先读取已有值并预览');await rpc({type:'API',path:preview.value.path,method:'POST',body:preview.value.body});draft.amount='';draft.raw='';draft.confirmed=false;preview.value=null;notice.value='月收入已保存';if(historyOpen.value)await readHistory()})
const read=async(force=false)=>{loadError.value=false;try{accounts.value=await rpc({type:'CATALOG',kind:'adsense',force});if(props.websiteId&&draft.scope==='website')siteName.value=(await rpc({type:'CONTEXT',id:props.websiteId,force})).website.name}catch(e){loadError.value=true;throw e}}
const load=(force=false)=>run(()=>read(force))
let nameRead=0
watch(()=>[props.websiteId,draft.scope],async()=>{const version=++nameRead,id=props.websiteId;if(!id||draft.scope!=='website')return;try{const context=await rpc({type:'CONTEXT',id});if(version===nameRead)siteName.value=context.website.name}catch(cause){if(version===nameRead){loadError.value=true;error.value=(cause as Error).message}}})
onMounted(()=>{void run(async()=>{await loadDraft();await read()})})

useVisibleRefresh(async()=>{try{if(!busy.value)await read()}catch(cause){error.value=(cause as Error).message}},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['catalog:adsense',...(props.websiteId&&draft.scope==='website'?['context:'+props.websiteId]:[])]}))
</script>
