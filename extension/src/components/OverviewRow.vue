<template>
 <article ref="root" class="overview-row">
  <header><h3>{{ site.name }}</h3><span>{{ site.stage }}</span><a :href="'https://'+site.domain" target="_blank" rel="noopener noreferrer">{{ site.domain }}</a></header>
  <GscPerformanceChart v-if="visible" :gsc="site.gsc" :daily="site.daily" compact />
  <p v-else class="overview-placeholder">GSC 趋势 · 滚动查看</p>
  <footer><span>同步 {{ date(site.saved_at) }} · 下次 {{ date(site.next_update_at) }}</span><span v-for="metric in metrics" :key="metric.key" tabindex="0" :title="detail(metric.key)" :aria-label="detail(metric.key)">{{ metric.label }}：{{ value(metric.key) }} <span :class="direction(metric.key)">{{ arrow(metric.key) }}</span></span></footer>
 </article>
</template>
<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import GscPerformanceChart from '../../../src/components/GscPerformanceChart.vue'
const props=defineProps<{site:any}>(),root=ref<HTMLElement>(),visible=ref(false)
const metrics=[{key:'dr',label:'DR'},{key:'keywords',label:'关键词'}]
const date=(v:string|null)=>v?new Date(v).toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'}):'—'
const value=(key:string)=>props.site.seo[key]??'—'
const diff=(key:string)=>props.site.seo[key]==null||props.site.seo['previous_'+key]==null?null:props.site.seo[key]-props.site.seo['previous_'+key]
const direction=(key:string)=>diff(key)==null?'unknown':diff(key)!>0?'up':diff(key)!<0?'down':'flat'
const arrow=(key:string)=>diff(key)==null?'':diff(key)!>0?'↑':diff(key)!<0?'↓':'→'
const detail=(key:string)=>`${key==='dr'?'DR':'关键词'} ${value(key)}；${diff(key)==null?'暂无可比历史':`上次 ${props.site.seo['previous_'+key]}，变化 ${diff(key)!>0?'+':''}${diff(key)}`}；采集 ${props.site.seo.captured_at||'未知'}；上次 ${props.site.seo.previous_at||'未知'}`
let observer:IntersectionObserver
onMounted(()=>{observer=new IntersectionObserver(entries=>{visible.value=entries[0]?.isIntersecting||false},{rootMargin:'250px'});if(root.value)observer.observe(root.value)})
onBeforeUnmount(()=>observer?.disconnect())
</script>
