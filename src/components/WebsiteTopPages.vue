<template>
  <section class="top-pages" :aria-label="`${website.name} Top 10 链接`">
    <GscPerformanceChart v-if="latestGsc" :gsc="latestGsc" :daily="rollingGscDays(snapshots)"><UiIconButton icon="plus" label="添加记录" text @click="open" /></GscPerformanceChart>
    <div v-else class="top-pages-actions"><UiIconButton icon="plus" label="添加记录" text @click="open" /></div>
    <p v-if="error" role="alert">{{ error }} <UiIconButton icon="refresh" label="重试" text @click="load" /></p>
    <div class="top-pages-list" tabindex="0" role="region" aria-label="累计 URL 列表"><table class="top-pages-table"><caption class="sr-only">Top 10 累计记录，下降表示退出本次 Top 10</caption><thead><tr><th scope="col">URL</th><th scope="col">展示</th><th scope="col">点击</th><th scope="col">变化</th><th scope="col">日期</th><th scope="col">操作</th></tr></thead><tbody><tr v-for="row in rows" :key="row.url" :class="{'is-dropped':row.change==='下降'}"><td><div class="top-pages-url"><a :href="row.url" target="_blank" rel="noopener noreferrer" :title="row.url">{{ row.url }}</a><UiIconButton :icon="copiedUrl===row.url?'check':'copy'" label="复制 URL" :aria-label="`复制 URL：${row.url}`" text @click="copyUrl(row.url)" /></div></td><td>{{ row.impressions?.toLocaleString() ?? '—' }}</td><td>{{ row.clicks?.toLocaleString() ?? '—' }}</td><td><span class="top-pages-change" :class="{'is-new':row.change==='新增','is-down':row.change==='下降'}">{{ row.change }}</span></td><td>{{ row.changed_date }}</td><td><el-button text size="small" :aria-label="`优化 ${row.url}`" title="打开网站任务与记录" @click="emit('optimize')">优化</el-button></td></tr><tr v-if="!rows.length"><td colspan="6" class="top-pages-empty">{{ loading ? '正在加载…' : '暂无记录，点击“添加记录”粘贴 Top 10 链接。' }}</td></tr></tbody></table></div>
    <el-dialog v-model="visible" class="top-pages-dialog" title="添加 Top 10 记录" width="min(820px,94vw)" :before-close="beforeClose" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" destroy-on-close @opened="pasteInput?.focus()">
      <div :inert="saving"><div class="top-pages-paste-heading"><label for="top-pages-paste">粘贴 Top 10 内容</label><UiIconButton icon="search" label="识别" :disabled="!paste.trim()" @click="recognize" /></div><el-input id="top-pages-paste" ref="pasteInput" v-model="paste" type="textarea" :rows="6" placeholder="URL 展示 点击&#10;https://example.com/page 1000 20" /><p class="top-pages-hint">支持粘贴表格，每行 URL、展示、点击；未知指标可留空。</p>
      <template v-if="draft.length"><div class="top-pages-date"><label for="top-pages-date">记录日期</label><input id="top-pages-date" v-model="recordedDate" type="date" /></div><p class="top-pages-hint">本次为完整榜单（最多 10 条），未出现的旧链接会标“下降”。同日再次添加会更新当天记录。</p><div class="top-pages-preview" tabindex="0" role="region" aria-label="识别结果，可修改"><table class="top-pages-table"><thead><tr><th>URL</th><th>展示</th><th>点击</th></tr></thead><tbody><tr v-for="(row,index) in draft" :key="index"><td><input v-model.trim="row.url" :aria-label="`URL ${index+1}`" /></td><td><input v-model.number="row.impressions" type="number" min="0" step="1" :aria-label="`展示 ${index+1}`" /></td><td><input v-model.number="row.clicks" type="number" min="0" step="1" :aria-label="`点击 ${index+1}`" /></td></tr></tbody></table></div></template><p v-if="formError" role="alert">{{ formError }}</p></div>
      <template #footer><el-button :disabled="saving" @click="cancel">取消</el-button><el-button v-if="draft.length" type="primary" :loading="saving" @click="save">添加</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import UiIconButton from './UiIconButton.vue'
import GscPerformanceChart from './GscPerformanceChart.vue'
import { copyText } from '../utils/clipboard'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { Website } from '../api/websites'
import { cachedGet, setCachedValue } from '../utils/workspaceCache'
import { api } from '../utils/request'
import { localDate } from '../utils/workspaceCache'
import { confirmDiscard, useUnsavedChanges } from '../composables/useUnsavedChanges'
import { rollingGscDays, recognizeTopPages, validateTopPageSnapshot, topPageTimeline, type TopPage, type TopPageSnapshot } from '../../shared/top-pages'
const props=defineProps<{website:Website}>()
const emit=defineEmits<{optimize:[]}>()
const snapshots=ref<TopPageSnapshot[]>([]),loading=ref(false),error=ref('')
const rows=computed(()=>topPageTimeline(snapshots.value))
const latestGsc=computed(()=>[...snapshots.value].reverse().find(row=>row.gsc)?.gsc)
const copiedUrl=ref('');let copyTimer:ReturnType<typeof setTimeout>|undefined
const copyUrl=async(url:string)=>{try{await copyText(url);clearTimeout(copyTimer);copiedUrl.value=url;copyTimer=setTimeout(()=>{copiedUrl.value=''},2000);ElMessage.success('URL 已复制')}catch{ElMessage.error('复制失败，请手动选择 URL 复制')}}
onBeforeUnmount(()=>clearTimeout(copyTimer))
const visible=ref(false),paste=ref(''),draft=ref<TopPage[]>([]),recordedDate=ref(localDate()),formError=ref(''),saving=ref(false),pasteInput=ref<{focus:()=>void}>()
const dirty=computed(()=>visible.value && Boolean(paste.value.trim() || draft.value.length))
useUnsavedChanges(dirty,{blocked:computed(()=>saving.value)})
const message=(e:unknown)=>e instanceof Error?e.message:'操作失败'
const load=async()=>{loading.value=true;error.value='';try{snapshots.value=await cachedGet<TopPageSnapshot[]>(`/api/websites/${props.website.id}/top-pages`)}catch(e){error.value=message(e)}finally{loading.value=false}}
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
 try{const saved=await api.post<TopPageSnapshot>(`/api/websites/${props.website.id}/top-pages`,body);snapshots.value=[...snapshots.value.filter(row=>row.recorded_date!==saved.recorded_date),saved].sort((a,b)=>a.recorded_date.localeCompare(b.recorded_date));await setCachedValue(`/api/websites/${props.website.id}/top-pages`,snapshots.value);visible.value=false;ElMessage.success('Top 10 已添加')}catch(e){formError.value=message(e)}finally{saving.value=false}
}
onMounted(load)
</script>
<style scoped src="../styles/home/top-pages.css"></style>
