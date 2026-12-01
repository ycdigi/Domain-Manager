<template>
  <section class="top-pages" :aria-label="`${website.name} Top 10 链接`">
    <header class="top-pages-heading"><div><h3>Top 10 链接</h3><span v-if="snapshots.length">{{ latestDate }} · 当前 {{ latestCount }} 条 · 累计 {{ rows.length }} 个 URL</span></div><el-button size="small" @click="open">添加记录</el-button></header>
    <div v-if="latestGsc" class="top-pages-gsc-summary"><strong>GSC · 近 3 个月</strong><span>{{ latestGsc.period_start }} 至 {{ latestGsc.period_end }}</span><span>整站点击 {{ latestGsc.summary.clicks.toLocaleString() }}</span><span>整站展示 {{ latestGsc.summary.impressions.toLocaleString() }}</span><span>CTR {{ latestGsc.summary.ctr == null ? '—' : latestGsc.summary.ctr + '%' }}</span><span>平均排名 {{ latestGsc.summary.position ?? '—' }}</span><small>仅与相同 GSC 口径比较；旧手工记录保留为历史。</small></div>
    <section v-if="latestGsc?.daily?.length" class="gsc-daily-chart" aria-label="整站每日趋势">
      <div class="gsc-chart-heading"><strong>整站每日趋势</strong><div role="group" aria-label="曲线指标"><button v-for="entry in chartMetrics" :key="entry.key" :aria-pressed="chartMetric===entry.key" @click="chartMetric=entry.key">{{ entry.label }}</button></div><span>{{ latestGsc.daily.length }} 天 · 每日一条</span></div>
      <svg viewBox="0 0 640 180" role="img" :aria-label="`整站每日${chartMetric==='clicks'?'点击':'展示'}趋势，可在下方查看每日数值`">
        <line x1="38" y1="20" x2="626" y2="20" class="gsc-chart-grid" /><line x1="38" y1="150" x2="626" y2="150" class="gsc-chart-grid" />
        <text x="30" y="24" text-anchor="end">{{ plot.max.toLocaleString() }}</text><text x="30" y="154" text-anchor="end">0</text>
        <path :d="plot.path" fill="none" class="gsc-chart-line" />
        <circle v-for="point in plot.points" :key="point.date" :cx="point.x" :cy="point.y" r="2.5"><title>{{ point.date }} · {{ chartMetric==='clicks'?'点击':'展示' }} {{ point[chartMetric] }}</title></circle>
        <text x="38" y="173">{{ plot.points[0]?.date }}</text><text x="626" y="173" text-anchor="end">{{ plot.points[plot.points.length-1]?.date }}</text>
      </svg>
      <details><summary>查看每日数值</summary><div class="gsc-daily-table"><table class="top-pages-table"><caption class="sr-only">整站每日搜索表现</caption><thead><tr><th>日期</th><th>点击</th><th>展示</th><th>CTR</th><th>平均排名</th></tr></thead><tbody><tr v-for="day in plot.points" :key="day.date"><td>{{ day.date }}</td><td>{{ day.clicks.toLocaleString() }}</td><td>{{ day.impressions.toLocaleString() }}</td><td>{{ day.ctr==null?'—':day.ctr+'%' }}</td><td>{{ day.position ?? '—' }}</td></tr></tbody></table></div></details>
    </section>
    <p v-else-if="latestGsc" class="top-pages-hint">这份历史记录没有每日明细；下次采集后显示整站曲线。</p>
    <p v-if="error" role="alert">{{ error }} <UiIconButton icon="refresh" label="重试" text @click="load" /></p>
    <table class="top-pages-table"><caption class="sr-only">Top 10 累计记录，下降表示退出本次 Top 10</caption><thead><tr><th scope="col">URL</th><th scope="col">展示</th><th scope="col">点击</th><th scope="col">变化</th><th scope="col">日期</th><th scope="col">操作</th></tr></thead><tbody><tr v-for="row in rows" :key="row.url" :class="{'is-dropped':row.change==='下降'}"><td><a :href="row.url" target="_blank" rel="noopener noreferrer" :title="row.url">{{ row.url }}</a></td><td>{{ row.impressions?.toLocaleString() ?? '—' }}</td><td>{{ row.clicks?.toLocaleString() ?? '—' }}</td><td><span class="top-pages-change" :class="{'is-new':row.change==='新增','is-down':row.change==='下降'}">{{ row.change }}</span></td><td>{{ row.changed_date }}</td><td><el-button text size="small" :aria-label="`优化 ${row.url}`" title="打开网站任务与记录" @click="emit('optimize')">优化</el-button></td></tr><tr v-if="!rows.length"><td colspan="6" class="top-pages-empty">{{ loading ? '正在加载…' : '暂无记录，点击“添加记录”粘贴 Top 10 链接。' }}</td></tr></tbody></table>
    <p v-if="rows.length" class="top-pages-hint">下降表示退出本次 Top 10，保留最后一次记录的指标；历史链接累计保留。</p>
    <el-dialog v-model="visible" class="top-pages-dialog" title="添加 Top 10 记录" width="min(820px,94vw)" :before-close="beforeClose" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" destroy-on-close @opened="pasteInput?.focus()">
      <div :inert="saving"><div class="top-pages-paste-heading"><label for="top-pages-paste">粘贴 Top 10 内容</label><UiIconButton icon="search" label="识别" :disabled="!paste.trim()" @click="recognize" /></div><el-input id="top-pages-paste" ref="pasteInput" v-model="paste" type="textarea" :rows="6" placeholder="URL 展示 点击&#10;https://example.com/page 1000 20" /><p class="top-pages-hint">支持粘贴表格，每行 URL、展示、点击；未知指标可留空。</p>
      <template v-if="draft.length"><div class="top-pages-date"><label for="top-pages-date">记录日期</label><input id="top-pages-date" v-model="recordedDate" type="date" /></div><p class="top-pages-hint">本次为完整榜单（最多 10 条），未出现的旧链接会标“下降”。同日再次添加会更新当天记录。</p><div class="top-pages-preview" tabindex="0" role="region" aria-label="识别结果，可修改"><table class="top-pages-table"><thead><tr><th>URL</th><th>展示</th><th>点击</th></tr></thead><tbody><tr v-for="(row,index) in draft" :key="index"><td><input v-model.trim="row.url" :aria-label="`URL ${index+1}`" /></td><td><input v-model.number="row.impressions" type="number" min="0" step="1" :aria-label="`展示 ${index+1}`" /></td><td><input v-model.number="row.clicks" type="number" min="0" step="1" :aria-label="`点击 ${index+1}`" /></td></tr></tbody></table></div></template><p v-if="formError" role="alert">{{ formError }}</p></div>
      <template #footer><el-button :disabled="saving" @click="cancel">取消</el-button><el-button type="primary" :disabled="!draft.length" :loading="saving" @click="save">添加</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import UiIconButton from './UiIconButton.vue'
import { gscDailyPlot } from '../../shared/gsc'
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { Website } from '../api/websites'
import { api } from '../utils/request'
import { localDate } from '../utils/workspaceCache'
import { confirmDiscard, useUnsavedChanges } from '../composables/useUnsavedChanges'
import { recognizeTopPages, validateTopPageSnapshot, topPageTimeline, type TopPage, type TopPageSnapshot } from '../../shared/top-pages'
const props=defineProps<{website:Website}>()
const emit=defineEmits<{optimize:[]}>()
const snapshots=ref<TopPageSnapshot[]>([]),loading=ref(false),error=ref('')
const rows=computed(()=>topPageTimeline(snapshots.value)),latestDate=computed(()=>snapshots.value[snapshots.value.length-1]?.recorded_date),latestCount=computed(()=>snapshots.value[snapshots.value.length-1]?.pages.length || 0)
const latestGsc=computed(()=>[...snapshots.value].reverse().find(row=>row.gsc)?.gsc)
const chartMetric=ref<'clicks'|'impressions'>('clicks'),chartMetrics=[{key:'clicks',label:'点击'},{key:'impressions',label:'展示'}] as const
const plot=computed(()=>gscDailyPlot(latestGsc.value?.daily||[],chartMetric.value))
const visible=ref(false),paste=ref(''),draft=ref<TopPage[]>([]),recordedDate=ref(localDate()),formError=ref(''),saving=ref(false),pasteInput=ref<{focus:()=>void}>()
const dirty=computed(()=>visible.value && Boolean(paste.value.trim() || draft.value.length))
useUnsavedChanges(dirty,{blocked:computed(()=>saving.value)})
const message=(e:unknown)=>e instanceof Error?e.message:'操作失败'
const load=async()=>{loading.value=true;error.value='';try{snapshots.value=await api.get<TopPageSnapshot[]>(`/api/websites/${props.website.id}/top-pages`)}catch(e){error.value=message(e)}finally{loading.value=false}}
const open=()=>{paste.value='';draft.value=[];recordedDate.value=localDate();formError.value='';visible.value=true}
watch(paste,()=>{draft.value=[];formError.value=''})
const recognize=()=>{try{const pages=recognizeTopPages(paste.value);const error=validateTopPageSnapshot({recorded_date:recordedDate.value,pages});if(error)throw new Error(error);draft.value=pages;formError.value=''}catch(e){draft.value=[];formError.value=message(e)}}
const beforeClose=async(done:()=>void)=>{if(!saving.value && await confirmDiscard(dirty.value))done()}
const cancel=()=>beforeClose(()=>{visible.value=false})
const save=async()=>{
 if(saving.value)return
 const body:TopPageSnapshot={recorded_date:recordedDate.value,pages:draft.value.map(row=>({url:row.url,impressions:(row.impressions as unknown)==='' ?null:row.impressions,clicks:(row.clicks as unknown)==='' ?null:row.clicks}))}
 const validation=validateTopPageSnapshot(body);if(validation){formError.value=validation;return}
 saving.value=true;formError.value=''
 try{const saved=await api.post<TopPageSnapshot>(`/api/websites/${props.website.id}/top-pages`,body);snapshots.value=[...snapshots.value.filter(row=>row.recorded_date!==saved.recorded_date),saved].sort((a,b)=>a.recorded_date.localeCompare(b.recorded_date));visible.value=false;ElMessage.success('Top 10 已添加')}catch(e){formError.value=message(e)}finally{saving.value=false}
}
onMounted(load)
</script>
<style scoped src="../styles/home/top-pages.css"></style>
