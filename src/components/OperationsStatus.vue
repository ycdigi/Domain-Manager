<template>
  <details class="page-panel" @toggle="onToggle">
    <summary>系统运行状态</summary>
    <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    <template v-if="overview?.enabled">
      <div class="page-actions"><el-button :loading="loading" @click="load">刷新状态</el-button><el-button :loading="exporting" @click="exportBackup">后台生成压缩备份</el-button></div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p>后台任务：{{ overview.counts.map(row => `${labels[row.status] || row.status} ${row.n}`).join(' · ') || '暂无' }}</p>
      <p v-for="state in overview.states.filter(row => ['scheduler','consumer'].includes(row.name))" :key="state.name">{{ state.name === 'scheduler' ? '调度器' : '执行器' }}：{{ monitorTime(state.last_completed_at) }} <span v-if="state.last_error"> · {{ state.last_error }}</span></p>
      <ul class="page-list"><li v-for="incident in overview.incidents.filter(row => !row.resolved_at)" :key="incident.id"><span>{{ incident.severity }} · {{ incident.dedupe_key }} · {{ monitorTime(incident.opened_at) }}</span></li></ul>
      <p v-if="!overview.incidents.some(row => !row.resolved_at)">当前没有系统故障。</p>
      <ul class="page-list"><li v-for="job in overview.jobs" :key="job.id"><span>{{ job.type }} · {{ labels[job.status] || job.status }} · {{ monitorTime(job.created_at) }}<template v-if="job.last_error"> · {{ job.last_error }}</template></span><el-button v-if="job.status==='dead' && job.type!=='notification'" :loading="retrying===job.id" @click="retryJob(job.id)">重试</el-button></li></ul>
    </template>
    <p v-else-if="overview">后台任务服务尚未启用。配置和迁移完成后启用。</p>
  </details>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../utils/request'
import { monitorTime } from '../api/monitor'
interface Overview { enabled:boolean;counts:{status:string;n:number}[];states:{name:string;last_completed_at:string|null;last_error:string|null}[];incidents:{id:string;severity:string;dedupe_key:string;opened_at:string;resolved_at:string|null}[];jobs:{id:string;type:string;status:string;created_at:string;last_error:string|null}[] }
const overview=ref<Overview>(),error=ref(''),loading=ref(false),exporting=ref(false),notice=ref('')
const retrying=ref('')
const retryJob=async(id:string)=>{if(retrying.value)return;retrying.value=id;try{await api.post('/api/jobs/'+id+'/retry',undefined,{headers:{'Idempotency-Key':crypto.randomUUID()}});notice.value='重试已完成';await load()}catch(cause){notice.value=(cause as Error).message}finally{retrying.value=''}}
const labels:Record<string,string>={queued:'排队',running:'执行中',retry:'等待重试',succeeded:'完成',dead:'失败'}
const load=async()=>{if(loading.value)return;loading.value=true;error.value='';try{overview.value=await api.get<Overview>('/api/operations/overview')}catch(cause){error.value=(cause as Error).message}finally{loading.value=false}}
const onToggle=(event:Event)=>{if((event.target as HTMLDetailsElement).open&&!overview.value)void load()}
const exportBackup=async()=>{if(exporting.value)return;exporting.value=true;notice.value='已提交，正在后台生成压缩备份…';try{const result=await api.post<{object_key:string;download_path:string}>('/api/jobs',{type:'export_backup'},{headers:{'Idempotency-Key':crypto.randomUUID()}});const file=await api.download(result.download_path);const url=URL.createObjectURL(file.blob),link=document.createElement('a');link.href=url;link.download='domain-manager-backup.ndjson.gz';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice.value='压缩备份已生成并下载。';await load()}catch(cause){notice.value=(cause as Error).message}finally{exporting.value=false}}
</script>
