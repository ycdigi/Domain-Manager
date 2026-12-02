<template>
 <dl ref="root" class="summary-grid gsc-summary" :style="{'--metric-scale':scale}"><div v-for="metric in metrics" :key="metric.key"><dt>{{ metric.label }}</dt><dd :title="metric.exact"><span>{{ metric.value }}</span></dd></div></dl>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
const props=defineProps<{summary:{clicks:number;impressions:number;ctr:number|null;position:number|null}}>()
const root=ref<HTMLElement>(),scale=ref(1)
const compactCount=(value:number)=>value<10_000?String(value):value>=999_950?Number((value/1_000_000).toFixed(1))+'M':Number((value/1_000).toFixed(1))+'K'
const metrics=computed(()=>[
 {key:'clicks',label:'整站点击',value:compactCount(props.summary.clicks),exact:String(props.summary.clicks)},
 {key:'impressions',label:'整站展示',value:compactCount(props.summary.impressions),exact:String(props.summary.impressions)},
 {key:'ctr',label:'整站 CTR',value:props.summary.ctr==null?'—':props.summary.ctr+'%'},
 {key:'position',label:'平均排名',value:String(props.summary.position??'—')}
])
// Measure unscaled text, then use the same scale for all four values.
const fit=()=>{scale.value=Math.min(1,...[...(root.value?.querySelectorAll<HTMLElement>('dd')||[])].map(el=>(el.clientWidth-1)/Math.max(1,el.querySelector('span')!.scrollWidth)))}
const observer=new ResizeObserver(fit)
onMounted(()=>{if(root.value)observer.observe(root.value);fit()})
watch(metrics,async()=>{await nextTick();fit()})
onUnmounted(()=>observer.disconnect())
</script>
