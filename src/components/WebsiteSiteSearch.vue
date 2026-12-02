<template>
 <details @toggle="opened" class="site-search-history"><summary>Google Site 数量</summary>
  <p v-if="error" role="alert">{{ error }} <button type="button" @click="load">重试</button></p>
  <p v-else-if="loading">正在读取…</p><p v-else-if="!rows.length">暂无查询记录</p>
  <template v-else><p>Google 搜索结果估算；仅比较相同域名和查询条件。</p><div tabindex="0" role="region" aria-label="Google Site 数量历史" class="site-search-scroll"><table><thead><tr><th scope="col">采集日期</th><th scope="col">域名</th><th scope="col">估算数量</th><th scope="col">变化</th><th scope="col">查询</th></tr></thead><tbody><tr v-for="row in displayRows" :key="row.id"><td>{{ formatTime(row.captured_at) }}</td><td>{{ row.domain }}</td><td>{{ row.estimated_count.toLocaleString() }}</td><td>{{ row.change===null?'—':row.change>0?'+'+row.change:row.change }}</td><td><a :href="row.source_url" target="_blank" rel="noopener noreferrer">{{ row.query }}</a></td></tr></tbody></table></div></template>
 </details>
</template>
<script setup lang="ts">
import '../styles/home/site-search.css'
import {siteSearchChange} from '../../shared/site-search'
import {computed,ref} from 'vue'
import {cachedGet} from '../utils/workspaceCache'
const props=defineProps<{websiteId:number}>(),rows=ref<any[]>([]),loaded=ref(false),loading=ref(false),error=ref('')
const load=async()=>{if(loading.value)return;loading.value=true;error.value='';try{const response=await cachedGet<any[]>(`/api/websites/${props.websiteId}/site-search`);rows.value=response||[];loaded.value=true}catch(cause){error.value=(cause as Error).message}finally{loading.value=false}}
const opened=(event:Event)=>{if((event.target as HTMLDetailsElement).open&&!loaded.value)void load()}
const displayRows=computed(()=>rows.value.map((row,index)=>{const previous=rows.value.slice(index+1).find(old=>old.domain===row.domain&&old.scope===row.scope);return {...row,change:siteSearchChange(row.estimated_count,previous?.estimated_count)}}))
const formatTime=(date:string)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(date))
</script>
