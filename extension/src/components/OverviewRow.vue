<template>
 <article ref="root" class="overview-row">
  <header><div class="overview-name"><h3>{{ site.name }}</h3><a v-if="site.domain" :href="'https://'+site.domain" :title="'https://'+site.domain" :aria-label="'打开网站：'+site.name" target="_blank" rel="noopener noreferrer"><ActionIcon name="link" /></a></div><div class="inline overview-controls"><IconButton icon="chart" label="更新 GSC" :disabled="saving" @click="emit('open','gsc',site.id)">GSC</IconButton><select class="site-stage" :aria-label="site.name+'的阶段'" :value="site.stage" :disabled="saving" @change="saveStage"><option v-for="stage in websiteStages" :key="stage">{{ stage }}</option></select><IconButton icon="work" label="登记工作" :disabled="saving" @click="emit('open','work',site.id)" /></div></header>
  <p v-if="error" role="alert">{{ error }}</p>
  <GscPerformanceChart v-if="visible" :gsc="site.gsc" :daily="site.daily" compact />
  <p v-else class="overview-placeholder">GSC 趋势 · 滚动查看</p>
  <footer><span><template v-if="site.local_saved_at">本地 {{ date(site.local_saved_at) }} · </template>云端 {{ date(site.saved_at) }} · 下次 {{ date(site.next_update_at) }}</span><span v-for="metric in metrics" :key="metric.key" tabindex="0" :title="detail(metric.key)" :aria-label="detail(metric.key)">{{ metric.label }}：{{ value(metric.key) }} <span :class="direction(metric.key)">{{ arrow(metric.key) }}</span></span></footer>
 </article>
</template>
<script setup lang="ts">
import {rpc} from '../rpc'
import {websiteStages} from '../../../shared/website-classification'
import ActionIcon from './ActionIcon.vue'
import IconButton from './IconButton.vue'
import {ref,onMounted,onBeforeUnmount} from 'vue'
import GscPerformanceChart from '../../../src/components/GscPerformanceChart.vue'
const props=defineProps<{site:any}>(),root=ref<HTMLElement>(),visible=ref(false)
const emit=defineEmits<{open:[kind:string,id:number];stage:[id:number,stage:string]}>(),saving=ref(false),error=ref('')
async function saveStage(event:Event){const control=event.target as HTMLSelectElement,stage=control.value;saving.value=true;error.value='';try{await rpc({type:'API',path:`/api/websites/${props.site.id}`,method:'PATCH',body:{stage}});emit('stage',props.site.id,stage)}catch(e){error.value=(e as Error).message}finally{control.value=props.site.stage;saving.value=false}}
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
