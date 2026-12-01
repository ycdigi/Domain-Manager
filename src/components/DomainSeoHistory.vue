<template>
 <div class="domain-seo-heading"><span class="page-muted">Ahrefs · 整域名 · 月度预估</span><UiIconButton icon="help" label="Ahrefs 记录规则" description="超过 15 天且自然关键词变化才新增记录；显示最近 100 条。空健康分不视为 0，K/M 缩写为近似值。" text /></div>
 <p v-if="error" role="alert" class="page-error">{{ error }} <UiIconButton icon="refresh" label="重试" @click="load(true)" /></p>
 <el-table :data="rows" v-loading="loading" empty-text="暂无记录，可通过插件读取 Ahrefs 当前页后确认保存。">
  <el-table-column label="保存时间" min-width="155"><template #default="{row}">{{ formatTime(row.saved_at) }}</template></el-table-column>
  <el-table-column label="DR" width="65"><template #default="{row}">{{ row.metrics.dr }}</template></el-table-column>
  <el-table-column label="引用域" min-width="90"><template #default="{row}">{{ row.metrics.referring_domains }}</template></el-table-column>
  <el-table-column label="预估自然流量" min-width="115"><template #default="{row}">{{ row.metrics.organic_traffic }}</template></el-table-column>
  <el-table-column label="自然关键词" min-width="100"><template #default="{row,$index}">{{ row.metrics.organic_keywords }}<small v-if="rows[$index+1]">（{{ delta(row.metrics.organic_keywords,rows[$index+1].metrics.organic_keywords) }}）</small></template></el-table-column>
  <el-table-column label="健康分" min-width="100"><template #default="{row}">{{ row.metrics.health_score ?? row.metrics.crawl_status ?? '—' }}</template></el-table-column>
  <el-table-column label="采集时间" min-width="155"><template #default="{row}">{{ formatTime(row.captured_at) }}</template></el-table-column>
 </el-table>

</template>
<script setup lang="ts">
import UiIconButton from './UiIconButton.vue'
import {ref,watch} from 'vue'
import {cachedGet} from '../utils/workspaceCache'
import type {AhrefsMetrics} from '../../shared/ahrefs'
const props=defineProps<{domainId:number}>(),rows=ref<Array<{saved_at:string;captured_at:string;metrics:AhrefsMetrics}>>([]),loading=ref(false),error=ref('')
let version=0
const formatTime=(value:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(value))
const delta=(a:number,b:number)=>a>b?'+'+(a-b):String(a-b)
async function load(force=false){const current=++version;loading.value=true;error.value='';try{const data=await cachedGet<typeof rows.value>(`/api/domain-seo?ids=${props.domainId}&history=1`,force);if(current===version)rows.value=data}catch(cause){if(current===version)error.value=(cause as Error).message}finally{if(current===version)loading.value=false}}
watch(()=>props.domainId,()=>{rows.value=[];void load()},{immediate:true})
</script>

<style scoped src="../styles/dialogs/domain-seo-history.css"></style>
