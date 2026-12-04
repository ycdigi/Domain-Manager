<template><details @toggle="opened"><summary>复查 Query 效果</summary><p>选择修改后、等长且同口径的已结束报告。查询未采集到不代表流失。</p><form class="keyword-toolbar" @submit.prevent="save"><label>复查报告<select v-model="reportId" required><option value="">请选择</option><option v-for="report in reports" :key="report.id" :value="String(report.id)">{{ report.period_start }} 至 {{ report.period_end }} · {{ report.page||'整站' }}</option></select></label><label>结论<select v-model="conclusion"><option v-for="value in ['提升','持平','下降','数据不足']" :key="value">{{ value }}</option></select></label><label>复查依据<textarea v-model="note" required maxlength="2000" /></label><el-button native-type="submit" :loading="saving">保存复查</el-button></form><p v-if="error" role="alert">{{ error }}</p></details></template>
<script setup lang="ts">
import {ref} from 'vue'
import {api} from '../utils/request'
import {cachedGet,invalidateData} from '../utils/workspaceCache'
import {comparableQueryReports} from '../../shared/gsc-query-analysis'
import type {QueryReport} from '../../shared/gsc-query'
const props=defineProps<{websiteId:number;taskId:number;evidence:string}>(),emit=defineEmits<{saved:[]}>(),reports=ref<(QueryReport&{id:number})[]>([]),reportId=ref(''),conclusion=ref('数据不足'),note=ref(''),saving=ref(false),error=ref('')
async function opened(event:Event){if(!(event.target as HTMLDetailsElement).open)return;try{const evidence=JSON.parse(props.evidence);reports.value=(await cachedGet<(QueryReport&{id:number})[]>(`/api/websites/${props.websiteId}/gsc-queries`)).filter(report=>comparableQueryReports(report,evidence.report))}catch(e){error.value=(e as Error).message}}
async function save(){if(saving.value)return;saving.value=true;error.value='';try{await api.put(`/api/websites/${props.websiteId}/tasks/${props.taskId}`,{query_review:{report_id:Number(reportId.value),conclusion:conclusion.value,note:note.value}});invalidateData(`/api/websites/${props.websiteId}/tasks`,'/api/work-queue');emit('saved')}catch(e){error.value=(e as Error).message}finally{saving.value=false}}
</script>
