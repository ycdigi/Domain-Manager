<template>
 <section aria-label="域名续费资料">
  <ErrorNotice v-model="error" />
  <form aria-label="域名资料确认" novalidate @submit.prevent="save"><fieldset :disabled="busy"><legend class="sr-only">读取并核对域名资料</legend>
   <div class="field-heading"><label for="renew-domain">已有域名</label><IconButton icon="refresh" label="刷新域名资料" @click="load(true)" :disabled="busy" /></div>
   <select id="renew-domain" name="domain_id" v-model="draft.id" @change="restore"><option value="">请选择域名</option><option v-for="domain in domains" :key="domain.id" :value="String(domain.id)">{{ domain.domain }}</option></select>
   <div class="field-heading"><label for="renew-raw">续费页面内容</label><IconButton icon="read" label="读取当前页面" @click="capture" :disabled="busy" /></div>
   <textarea id="renew-raw" name="raw" v-model="draft.raw" rows="3" @input="clearPreview" />
   <div class="button-row"><button type="button" @click="recognize()" :disabled="!draft.raw.trim()"><ActionIcon name="search" />识别资料</button></div>
   <template v-if="comparisons.length">
    <div class="renewal-review-heading"><span>{{ comparisons.length }} 个域名 · {{ readyRows.length }} 项可提交</span><div><input id="renew-all" name="select_all" type="checkbox" :checked="allChecked" :disabled="!readyRows.length" @change="selectAll" /><label for="renew-all">全选可提交项</label></div></div>
    <div class="renewal-row" v-for="row in comparisons" :key="row.domain" :data-domain="row.domain">
     <div class="renewal-select"><input :id="'renew-check-'+row.domain" :name="'select_'+row.domain" type="checkbox" v-model="draft.choices[row.domain]" :disabled="!ready(row)" /><label :for="'renew-check-'+row.domain" :title="row.domain">{{ row.domain }}</label><span :class="{warning:row.issues.length}">{{ kindLabel[row.kind] }}</span></div>
     <dl v-if="changedFields(row).length" class="renewal-diff"><template v-for="field in changedFields(row)" :key="field"><dt>{{ renewalLabels[field] }}</dt><dd v-if="field==='renewal_price'">{{ displayQuote(row.expected) }} → {{ displayQuote({...row.expected,...row.values,...row.changes}) }}</dd><dd v-else>{{ display(row.expected[field]) }} → {{ display(row.changes[field]) }}</dd></template></dl>
     <p v-if="row.issues.length" class="hint warning">{{ row.issues.join('；') }}</p>
     <details :open="comparisons.length===1||row.kind==='incomplete'||row.kind==='conflict'"><summary>核对资料</summary>
      <div class="renewal-edit-grid"><div v-for="field in editorFields" :key="field" :class="{'renewal-wide':field==='dns_config'}"><label :for="'renew-edit-'+row.domain+'-'+field">{{ field==='expiry_date'?'新的到期日':renewalLabels[field] }}</label>
       <fieldset v-if="field==='renewal_price'" class="renewal-quote"><legend class="sr-only">续费报价及币种</legend><input :id="'renew-edit-'+row.domain+'-'+field" :name="field+'_'+row.domain" :value="row.values.renewal_price??''" type="number" min="0" step="0.01" @input="edit(row.domain,'renewal_price',($event.target as HTMLInputElement).value)" /><label class="sr-only" :for="'renew-edit-'+row.domain+'-renewal_currency'">币种</label><input :id="'renew-edit-'+row.domain+'-renewal_currency'" class="renewal-currency" :name="'renewal_currency_'+row.domain" :value="row.values.renewal_currency??''" type="text" maxlength="3" placeholder="币种" spellcheck="false" autocapitalize="characters" @input="edit(row.domain,'renewal_currency',($event.target as HTMLInputElement).value)" /></fieldset>
       <input v-else :id="'renew-edit-'+row.domain+'-'+field" :name="field+'_'+row.domain" :value="row.values[field]??''" :type="field==='registrar_date'||field==='expiry_date'?'date':'text'" :maxlength="field==='dns_config'?2000:undefined" @input="edit(row.domain,field,($event.target as HTMLInputElement).value)" />
      </div></div>
     </details>
    </div>
    <p class="hint">新域名同时创建对应网站并设为主域名，已有归属保持。未识别字段不覆盖；续费报价不是已支付费用。</p>
    <button class="primary renewal-submit" type="submit" :disabled="!checkedRows.length||checkedRows.length>100"><ActionIcon name="save" />确认提交 {{ checkedRows.length }} 项</button><p v-if="checkedRows.length>100" class="hint warning">一次最多确认 100 个域名，请分批勾选。</p>
   </template>
   <fieldset v-else-if="selected" class="form-section"><legend class="sr-only">到期日核对</legend>
    <div class="two renewal-dates"><div><span class="field-label">原到期日</span><p>{{ selected.expiry_date }}</p></div><div><label for="renew-expiry">新的到期日</label><input id="renew-expiry" name="expiry_date" v-model="draft.expiry_date" type="date" /></div></div>
    <button v-if="draft.expiry_date&&draft.expiry_date!==selected.expiry_date" class="primary" type="submit"><ActionIcon name="save" />确认更新到期日</button>
   </fieldset>
  </fieldset></form>
  <InlineNotice v-model="notice" />
  <section v-if="loaded" class="related-records" aria-label="90 天内到期"><h2>90 天内到期 <small>{{ dueDomains.length }}</small></h2>
   <ul v-if="dueDomains.length" class="related-list"><li v-for="domain in dueDomains" :key="domain.id"><div class="related-copy"><span :title="domain.domain">{{ domain.domain }}</span><small :title="domain.expiry_date+' · '+expiryLabel(domain.expiry_date)" :class="{warning:domain.expiry_date<=today}">{{ domain.expiry_date }} · {{ expiryLabel(domain.expiry_date) }}</small></div><div class="related-actions"><button v-if="domain.website_id" type="button" :aria-label="domain.website_lifecycle==='stopped'?'已停止':'停止 '+domain.domain+' 所属网站'" :disabled="busy||domain.website_lifecycle==='stopped'" @click="stopWebsite(domain)"><ActionIcon name="logout" />{{ domain.website_lifecycle==='stopped'?'已停止':'停止' }}</button><button type="button" :aria-label="'选择 '+domain.domain" :disabled="busy||draft.id===String(domain.id)" @click="selectDomain(String(domain.id))"><ActionIcon :name="draft.id===String(domain.id)?'save':'right'" />{{ draft.id===String(domain.id)?'当前':'选择' }}</button></div></li></ul>
   <p v-else class="hint">暂无 90 天内到期的域名</p>
  </section>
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
import { useToolDraft } from './local-draft'
import { recognizeRenewals } from './recognize'
import type { ExtensionDomain } from '../../shared/extension-data'
import { completeRenewals,compareRenewals,normalizeRenewalDomain,renewalLabels,type RenewalCandidate,type RenewalComparison,type RenewalField,type RenewalValues } from '../../shared/domain-renewal'
import { expiringDomains } from './model'
import { isValidDate,todayShanghaiDate } from '../../functions/utils/domain-validation'
interface DomainDraft {raw:string;expiry_date:string;candidates?:RenewalCandidate[];choices?:Record<string,boolean>}
type Receipt={domain:string;status:'created'|'updated'|'unchanged'|'conflict';record:ExtensionDomain|null;message?:string;website_created?:boolean}
const emit=defineEmits<{busy:[value:boolean];'sites-changed':[]}>()
const domains=ref<ExtensionDomain[]>([]),busy=ref(false),error=ref(''),notice=ref(''),loaded=ref(false),today=ref(todayShanghaiDate())
const draft=reactive({id:'',raw:'',expiry_date:'',domains:{} as Record<string,DomainDraft>,candidates:[] as RenewalCandidate[],choices:{} as Record<string,boolean>})
const selected=computed(()=>domains.value.find(domain=>String(domain.id)===draft.id)),comparisons=computed(()=>compareRenewals(draft.candidates,domains.value)),dueDomains=computed(()=>expiringDomains(domains.value,today.value))
const ready=(row:RenewalComparison)=>row.kind==='create'||row.kind==='update'
const readyRows=computed(()=>comparisons.value.filter(ready)),checkedRows=computed(()=>readyRows.value.filter(row=>draft.choices[row.domain])),allChecked=computed(()=>readyRows.value.length>0&&checkedRows.value.length===readyRows.value.length)
const kindLabel={create:'新增',update:'更新',unchanged:'一致',incomplete:'待补资料',conflict:'冲突'}
const editorFields=['registrar','registrar_date','expiry_date','renewal_price','dns_config'] as const
const changedFields=(row:RenewalComparison)=>editorFields.filter(field=>field==='renewal_price'?['renewal_price','renewal_currency','renewal_period_months'].some(key=>Object.prototype.hasOwnProperty.call(row.changes,key)):Object.prototype.hasOwnProperty.call(row.changes,field))
const display=(value:unknown)=>value==null||value===''?'未记录':String(value)
const displayQuote=(values:RenewalValues)=>{
 const months=Number(values.renewal_period_months),period=values.renewal_price!=null&&months>0&&months%12===0?' / '+(months===12?'':months/12+' ')+'年':''
 return display(values.renewal_price)+(values.renewal_currency?' '+values.renewal_currency:'')+period
}
const expiryLabel=(date:string)=>{const days=Math.round((Date.parse(date)-Date.parse(today.value))/86400000);return days<0?`已过期 ${-days} 天`:days===0?'今日到期':`剩 ${days} 天`}
let activeDomainId=''
const {loadDraft,flushDraft}=useToolDraft('renewal:global',()=>({version:2,...draft}),saved=>{
 Object.assign(draft,{id:saved.id,raw:saved.raw,expiry_date:saved.expiry_date,domains:saved.domains,candidates:saved.candidates||[],choices:saved.choices||{}})
},error)
defineExpose({flushDraft})
const run=async(fn:()=>Promise<void>|void)=>{if(busy.value)return;busy.value=true;emit('busy',true);error.value='';notice.value='';try{await fn()}catch(cause){error.value=(cause as Error).message}finally{busy.value=false;emit('busy',false)}}
const read=async(force=false)=>{today.value=todayShanghaiDate();domains.value=await rpc({type:'CATALOG',kind:'domains',force});loaded.value=true}
const load=(force=false)=>run(()=>read(force))
const clearPreview=()=>{draft.candidates=[];draft.choices={};error.value='';notice.value=''}
const restore=()=>{
 draft.domains[activeDomainId]={raw:draft.raw,expiry_date:draft.expiry_date,candidates:draft.candidates,choices:draft.choices}
 const saved=draft.domains[draft.id];draft.raw=saved?.raw||'';draft.expiry_date=saved?.expiry_date||'';draft.candidates=saved?.candidates||[];draft.choices=saved?.choices||{};activeDomainId=draft.id
}
const selectDomain=(id:string)=>{draft.id=id;restore()}
const selectAll=()=>{const checked=!allChecked.value;for(const row of readyRows.value)draft.choices[row.domain]=checked}
const showRecognized=(values:RenewalCandidate[])=>{
 error.value='';notice.value=''
 if(!values.length){clearPreview();error.value='未找到唯一域名与明确标注的到期日，可手动填写';return}
 if(values.length===1){const found=domains.value.find(domain=>normalizeRenewalDomain(domain.domain)===values[0]!.domain);if(found&&draft.id!==String(found.id)){const raw=draft.raw;selectDomain(String(found.id));draft.raw=raw}}
 draft.candidates=values;draft.choices={}
}
const recognize=()=>run(async()=>{
 const values=draft.candidates.length?draft.candidates:recognizeRenewals(draft.raw)
 showRecognized(values)
 if(!values.length||!values.some(row=>['registrar','registrar_date','dns_config','renewal_price'].some(field=>row[field as RenewalField]==null)))return
 const current=await rpc({type:'CURRENT_PAGE'})
 if(!current?.url)return
 const url=new URL(current.url)
 if(url.hostname.replace(/^www\./,'')!=='dynadot.com'||!url.pathname.startsWith('/account/domain/name/'))return
 const page=await rpc({type:'CAPTURE_RENEWAL'})
 if(new URL(page.url).origin!==url.origin||!page.table_text)return
 showRecognized(completeRenewals(values,recognizeRenewals(page.table_text)))
})
const edit=(domain:string,field:typeof editorFields[number]|'renewal_currency',input:string)=>{
 for(const row of draft.candidates.filter(item=>normalizeRenewalDomain(item.domain)===domain)){
  row.edited_fields=[...new Set([...row.edited_fields||[],field])]
  if(!input.trim())delete row[field]
  else row[field]=field==='renewal_price'?Number(input):field==='renewal_currency'?input.trim().toUpperCase():input.trim()
  const label=field==='renewal_price'||field==='renewal_currency'?/续费报价|币种/:new RegExp(renewalLabels[field])
  row.issues=row.issues?.filter(issue=>!label.test(issue))
 }
}
const capture=()=>run(async()=>{const page=await rpc({type:'CAPTURE_RENEWAL'});draft.raw=page.text||page.visible_text;const values=recognizeRenewals(draft.raw);showRecognized(page.table_text?completeRenewals(values,recognizeRenewals(page.table_text)):values)})
const applyReceipt=(receipt:Receipt)=>{
 if(!receipt.record)return
 const index=domains.value.findIndex(domain=>domain.id===receipt.record!.id)
 if(index>=0)domains.value[index]={...domains.value[index]!,...receipt.record}
 else domains.value.push(receipt.record)
}
const submit=async(rows:Array<{domain:string;id?:number;changes:RenewalValues;expected:RenewalValues}>)=>{
 const receipts:Receipt[]=await rpc({type:'API',path:'/api/domains/sync',method:'POST',body:{items:rows}})
 if(!Array.isArray(receipts)||receipts.length!==rows.length||receipts.some((receipt,index)=>receipt.domain!==rows[index]?.domain||!['created','updated','unchanged','conflict'].includes(receipt.status)))throw new Error('同步回执不完整，请刷新资料后重试；本机草稿已保留')
 for(const receipt of receipts)if(receipt.status!=='conflict'){applyReceipt(receipt);delete draft.choices[receipt.domain]}
 const succeeded=new Set(receipts.filter(receipt=>receipt.status!=='conflict').map(receipt=>receipt.domain))
 draft.candidates=draft.candidates.filter(row=>!succeeded.has(normalizeRenewalDomain(row.domain)))
 for(const saved of Object.values(draft.domains))if(saved.candidates?.length){saved.candidates=saved.candidates.filter(row=>!succeeded.has(normalizeRenewalDomain(row.domain)));for(const domain of succeeded)if(saved.choices)delete saved.choices[domain];if(!saved.candidates.length)saved.raw=''}
 if(!draft.candidates.length&&succeeded.size===rows.length){draft.raw='';draft.expiry_date='';if(draft.id)delete draft.domains[draft.id]}
 const counts=(status:Receipt['status'])=>receipts.filter(receipt=>receipt.status===status).length
 notice.value=`新增 ${counts('created')} · 更新 ${counts('updated')} · 已一致 ${counts('unchanged')}`
 const websitesCreated=receipts.filter(receipt=>receipt.website_created&&receipt.status!=='conflict').length
 if(websitesCreated){notice.value+=` · 新建网站 ${websitesCreated}`;emit('sites-changed')}
 if(counts('conflict'))error.value=`${counts('conflict')} 项数据库资料已变化，未覆盖；请刷新后重新核对，待提交资料已保留`
 await flushDraft()
}
const save=()=>run(async()=>{
 if(comparisons.value.length){
  const rows=checkedRows.value;if(!rows.length||rows.length>100)throw new Error('请勾选 1–100 个可提交域名')
  const creates=rows.filter(row=>row.kind==='create').length
  if(!confirm(`确认新增 ${creates} 个域名及对应网站、更新 ${rows.length-creates} 个域名？新域名设为对应网站的主域名，已有归属保持；冲突项不会覆盖。`))return
  await submit(rows.map(row=>({domain:row.domain,id:row.id,changes:row.changes,expected:row.expected})))
 }else{
  const target=selected.value;if(!target||!isValidDate(draft.expiry_date))throw new Error('请选择已有域名并填写有效到期日')
  if(draft.expiry_date===target.expiry_date)throw new Error('到期日没有变化')
  if(!confirm(`确认更新 ${target.domain} 的到期日：${target.expiry_date} → ${draft.expiry_date}？`))return
  await submit([{domain:normalizeRenewalDomain(target.domain),id:target.id,changes:{expiry_date:draft.expiry_date},expected:{expiry_date:target.expiry_date}}])
 }
})
const stopWebsite=(domain:ExtensionDomain)=>run(async()=>{
 await read(true)
 const current=domains.value.find(item=>item.id===domain.id)
 if(!current?.website_id)throw new Error('域名未绑定网站，不能停止经营')
 if(current.website_lifecycle==='stopped'){notice.value='该网站已停止经营';return}
 if(!dueDomains.value.some(item=>item.id===current.id))throw new Error('到期日已变化，该域名不在 90 天内到期范围')
 const count=domains.value.filter(item=>item.website_id===current.website_id).length
 if(!confirm(`将“${current.website_name||current.domain}”整个网站标记为停止经营？影响该站 ${count} 个关联域名的经营归属状态，立即清除关键词、页面、GSC 等采集明细，保留人工经营记录。不更改 DNS 或注册商自动续费；恢复经营不会恢复已清除明细。`))return
 await rpc({type:'API',path:`/api/websites/${current.website_id}`,method:'PATCH',body:{lifecycle:'stopped'}})
 for(const item of domains.value)if(item.website_id===current.website_id)item.website_lifecycle='stopped'
 notice.value='网站已停止经营；注册商自动续费未改变'
})
onMounted(()=>{void run(async()=>{await loadDraft();activeDomainId=draft.id;await read()})})
useVisibleRefresh(async()=>{if(!busy.value)await load()},300000,()=>rpc({type:'CACHE_DEADLINE',keys:['catalog:domains']}))
</script>
