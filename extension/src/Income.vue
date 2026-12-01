<template>
 <section aria-label="登记月收入"><ErrorNotice v-model="error"><IconButton v-if="loadError" icon="refresh" label="重试读取收入资料" @click="load(true)" :disabled="busy" /></ErrorNotice>
 <form aria-label="月收入更新" @submit.prevent="save"><fieldset :disabled="busy"><label for="income-scope">收入主体</label><select id="income-scope" name="scope" v-model="draft.scope"><option value="website">单个网站收入</option><option value="adsense">AdSense 账号月收入</option></select>
 <template v-if="draft.scope==='adsense'"><label for="income-account">AdSense 账号</label><select id="income-account" name="account_id" v-model="draft.account_id"><option value="">请选择账号</option><option v-for="account in accounts" :key="account.id" :value="String(account.id)">{{ account.name }}</option></select></template>
 <details class="income-recognition"><summary>从月度报表识别</summary><div class="field-heading"><label for="income-raw">月度报表内容</label><IconButton icon="read" label="读取当前页面内容" @click="capture" :disabled="busy" /></div><textarea id="income-raw" name="raw" v-model="draft.raw" rows="3" placeholder="月份: 2026-11&#10;币种: USD&#10;月收入: 100.00" /><div class="button-row"><button type="button" @click="recognize"><ActionIcon name="search" />识别月度数据</button></div></details>
 <fieldset class="record-fields" aria-label="月度数据"><label for="income-month">统计月份</label><input id="income-month" name="income_month" type="month" v-model="draft.income_month" required />
 <template v-if="draft.scope==='website'"><div class="two"><div><label for="income-source">收入来源</label><input id="income-source" name="source" v-model.trim="draft.source" maxlength="100" required /></div><div><label for="income-currency">币种</label><input id="income-currency" name="currency" v-model.trim="draft.currency" pattern="[A-Za-z]{3}" required /></div></div></template>
 <label for="income-amount">{{ draft.scope==='adsense'?'美元金额':'收入金额' }}</label><input id="income-amount" name="amount" type="number" min="0" step="0.01" v-model="draft.amount" required /></fieldset><label class="check"><input type="checkbox" name="confirmed" v-model="draft.confirmed" />已确认收入主体、月份和金额口径</label><button type="button" @click="check"><ActionIcon name="preview" />读取已有值并预览</button>
 <div v-if="preview" class="preview"><p>{{ preview.subject }} · {{ draft.income_month }}</p><p>已有值：{{ preview.oldValue }}</p><p>本次金额：{{ draft.amount }} {{ draft.scope==='adsense'?'USD':draft.currency.toUpperCase() }}</p><button class="primary" type="submit"><ActionIcon name="save" />确认保存</button></div></fieldset></form><InlineNotice v-model="notice" /></section>
</template>
<script setup lang="ts">
import ErrorNotice from './components/ErrorNotice.vue'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import InlineNotice from './components/InlineNotice.vue'
import { onMounted,reactive,ref,watch } from 'vue'
import { rpc } from './rpc'
import { recognizeIncome } from './recognize'
const props=defineProps<{websiteId:number}>(),emit=defineEmits<{busy:[value:boolean];scope:[value:string]}>()
const draft=reactive({scope:'website',account_id:'',income_month:'',source:'',currency:'USD',amount:'',raw:'',confirmed:false}),busy=ref(false),error=ref(''),notice=ref(''),accounts=ref<any[]>([]),siteName=ref(''),preview=ref<any>(null),loadError=ref(false);let ready=false
watch(()=>draft.scope,value=>emit('scope',value),{immediate:true,flush:'sync'})
watch(draft,()=>{preview.value=null;if(ready)void rpc({type:'TOOL_DRAFT',key:`income:${props.websiteId||'all'}`,value:{...draft}}).catch(()=>{error.value='本机草稿保存失败'})},{deep:true,flush:'sync'})
const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
const recognize=()=>{error.value='';notice.value='';preview.value=null;try{const data=recognizeIncome(draft.raw);if(draft.scope==='adsense'&&data.currency!=='USD')throw new Error('AdSense 账号月收入须为 USD');Object.assign(draft,{...data,amount:String(data.amount),confirmed:false})}catch(e){error.value=(e as Error).message}}
const capture=()=>run(async()=>{const page=await rpc({type:'CAPTURE_TEXT'});draft.raw=page.text||page.visible_text;recognize()})
const check=()=>run(async()=>{
 if(!draft.confirmed)throw new Error('请确认收入主体、月份和金额口径')
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.income_month)||draft.amount===''||!Number.isFinite(Number(draft.amount))||Number(draft.amount)<0)throw new Error('请填写月份和有效非负金额')
 if(draft.scope==='website'){
  if(!props.websiteId||!draft.source||!/^[A-Za-z]{3}$/.test(draft.currency))throw new Error('请选择网站并填写来源、三位币种代码')
  const data=await rpc({type:'API',path:`/api/websites/${props.websiteId}/income?view=extension`,method:'GET'}),old=data.find((row:any)=>row.origin==='website'&&row.income_month===draft.income_month&&row.source===draft.source&&row.currency===draft.currency.toUpperCase())
  preview.value={subject:siteName.value,oldValue:old?`${old.amount} ${old.currency}`:'尚无记录',body:{income_month:draft.income_month,source:draft.source,currency:draft.currency.toUpperCase(),amount:Number(draft.amount),memo:old?.memo??null}}
 }else{
  const account=accounts.value.find(a=>a.id===Number(draft.account_id));if(!account)throw new Error('请选择 AdSense 账号')
  const rows=await rpc({type:'API',path:`/api/adsense/income?account_id=${account.id}`,method:'GET'}),old=rows.find((row:any)=>row.income_month===draft.income_month)
  preview.value={subject:account.name,oldValue:old?`${old.amount_usd} USD`:'尚无记录',body:{adsense_account_id:account.id,income_month:draft.income_month,amount_usd:Number(draft.amount),amount_cny:old?.amount_cny??null,transfer_date:old?.transfer_date??null,memo:old?.memo||''}}
 }
})
const save=()=>run(async()=>{if(!preview.value)throw new Error('请先读取已有值并预览');await rpc({type:'API',path:draft.scope==='website'?`/api/websites/${props.websiteId}/income`:'/api/adsense/income',method:'POST',body:preview.value.body});draft.amount='';draft.raw='';draft.confirmed=false;preview.value=null;notice.value='月收入已保存'})
const read=async(force=false)=>{loadError.value=false;try{accounts.value=await rpc({type:'CATALOG',kind:'adsense',force});if(props.websiteId)siteName.value=(await rpc({type:'CONTEXT',id:props.websiteId,force})).website.name}catch(e){loadError.value=true;throw e}}
const load=(force=false)=>run(()=>read(force))
onMounted(()=>{void run(async()=>{const saved=await rpc({type:'TOOL_DRAFT',key:`income:${props.websiteId||'all'}`});if(saved)Object.assign(draft,saved);ready=true;await read()})})
</script>
