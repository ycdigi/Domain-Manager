<template><form class="gsc-query-import" @submit.prevent="save"><h3>创建 SEO 优化任务</h3><label>目标页面<input v-model="url" type="url" required /></label><label>目标词<input :value="query.query" readonly /></label><label>任务标题<input v-model="title" required maxlength="200" /></label><label>具体优化动作<textarea v-model="action" required maxlength="2000" rows="3" /></label><p>保存当前 Query 指标作为任务证据。完成任务后沿用现有等待期生成复查；样本点击不冒充整页点击基线。</p><div><el-button native-type="submit" :loading="saving">确认创建任务</el-button><el-button :disabled="saving" @click="emit('close')">取消</el-button></div><p v-if="error" role="alert">{{ error }}</p></form></template>
<script setup lang="ts">
import {ref} from 'vue'
import {api} from '../utils/request'
import {invalidateData} from '../utils/workspaceCache'
import type {QueryReport,QueryRow} from '../../shared/gsc-query'
const props=defineProps<{websiteId:number;report:Omit<QueryReport,'rows'>&{id:number};query:QueryRow}>(),emit=defineEmits<{close:[];saved:[]}>()
const url=ref(props.report.page||''),title=ref(('优化：'+props.query.query).slice(0,200)),action=ref(''),saving=ref(false),error=ref('')
async function save(){if(saving.value)return;saving.value=true;error.value='';try{await api.post(`/api/websites/${props.websiteId}/tasks`,{task_type:'SEO',title:title.value,description:action.value,target_url:url.value,query_source:{report_id:props.report.id,query:props.query.query}});invalidateData(`/api/websites/${props.websiteId}/tasks`,'/api/work-queue');emit('saved')}catch(e){error.value=(e as Error).message}finally{saving.value=false}}
</script>
