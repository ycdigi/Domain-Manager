<template>
 <section class="website-overview" aria-label="网站总览">
  <div class="field-heading"><h2>网站总览 <small>{{ filtered.length }} 站</small></h2><button :disabled="syncing" @click="sync"><ActionIcon name="refresh" />{{ syncing?'正在同步…':'立即同步' }}</button></div>
  <search class="overview-filters"><label>搜索网站<input v-model="searchText" type="search" placeholder="网站名称或主域名" /></label><label>批次<select v-model="batch" aria-label="批次"><option value="">全部批次</option><option value="none">未分批次</option><option v-for="item in batches" :key="item.id" :value="String(item.id)">{{ item.name }}</option></select></label></search>
  <p class="hint" role="status">{{ statusText }}</p><p v-if="error" role="alert">{{ error }}</p>
  <p v-if="loading" role="status">正在读取网站…</p>
  <OverviewRow v-for="site in filtered" :key="site.id" :site="site" @open="(kind,id)=>emit('open',kind,id)" @stage="updatedStage" />
  <p v-if="!loading&&!filtered.length" class="hint">{{ searchText?'没有匹配的网站':'暂无已采集整站 GSC 数据的网站' }}</p>
 </section>
</template>
<script setup lang="ts">
import {ref,computed,onMounted,onBeforeUnmount} from 'vue'
import {rpc} from '../rpc'
import ActionIcon from './ActionIcon.vue'
import OverviewRow from './OverviewRow.vue'
import '../../../src/styles/home/gsc-performance-chart.css'
const emit=defineEmits<{open:[kind:string,id:number]}>(),batch=ref(''),batches=ref<{id:number;name:string}[]>([])
function updatedStage(id:number,stage:string){rows.value=rows.value.filter(s=>s.id!==id||stage!=='暂停');const site=rows.value.find(s=>s.id===id);if(site)site.stage=stage}
const rows=ref<any[]>([]),searchText=ref(''),error=ref(''),loading=ref(false),syncing=ref(false),state=ref<any>(null)
let alive=true
const filtered=computed(()=>rows.value.filter(s=>(!batch.value||(batch.value==='none'?!s.batch_ids?.length:s.batch_ids?.includes(Number(batch.value))))&&(s.name+' '+s.domain).toLowerCase().includes(searchText.value.trim().toLowerCase())))
const statusText=computed(()=>state.value&&!state.value.available?(state.value.error?'本机服务已连接 · 同步失败：'+state.value.error:state.value.pending?'本机服务已连接 · 首次完整同步进行中':'本机服务已连接 · 尚未完成首次同步'):state.value?.available?`本地业务副本 · 上次同步 ${state.value.syncedAt?new Date(state.value.syncedAt).toLocaleString():'未知'}${state.value.pending?' · 后台同步中':''}${state.value.error?' · '+state.value.error:''}`:'尚未建立完整本地副本，当前使用联网数据。需要本机服务 v3。')
async function load(){loading.value=true;error.value='';try{const data=await rpc({type:'API',path:'/api/website-overview'});if(!alive)return;rows.value=data;batches.value=await rpc({type:'API',path:'/api/batches'});state.value=await rpc({type:'REPLICA',action:'status'})}catch(e){if(alive)error.value=(e as Error).message}finally{if(alive)loading.value=false}}
async function sync(){syncing.value=true;error.value='';try{await rpc({type:'REPLICA',action:'sync'});if(alive)await load()}catch(e){if(alive)error.value=(e as Error).message}finally{if(alive){try{state.value=await rpc({type:'REPLICA',action:'status'})}catch{}syncing.value=false}}}
onMounted(()=>{void load()});onBeforeUnmount(()=>{alive=false})
</script>
<style>
.website-overview {--color-rule:var(--line);--color-paper:var(--surface);--color-ink:var(--ink);--color-muted:var(--muted);--color-brand:var(--brand);min-width:0;}
.overview-row {margin-block:16px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface);}
.overview-row header {display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:12px;}
.overview-row header h3 {margin:0;font-size:18px;overflow-wrap:anywhere;}
.overview-name {display:flex;align-items:center;gap:8px;flex:1;min-width:0;}
.overview-name a {display:inline-flex;align-items:center;padding:4px;color:var(--muted);}
.overview-controls {margin-left:auto;}
.overview-controls select {width:auto;max-width:120px;}
.overview-filters {display:grid;grid-template-columns:minmax(0,1fr) minmax(95px,.45fr);gap:10px;}
.overview-row footer {display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;padding:10px 12px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);}
.overview-row footer>span:first-child {margin-right:auto;}
.overview-row .up {color:var(--positive);}.overview-row .down {color:var(--negative);}
.overview-placeholder {min-height:330px;display:grid;place-items:center;color:var(--muted);}
</style>
