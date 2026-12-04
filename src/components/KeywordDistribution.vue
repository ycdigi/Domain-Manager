<template>
 <section class="keyword-distribution" :aria-label="title"><h3>{{ title }}</h3><div class="keyword-chart-body">
 <svg v-if="total" viewBox="0 0 100 100" role="img" :aria-label="title+'，共 '+total+' 个关键词'"><circle v-for="(item,index) in segments" :key="item.label" cx="50" cy="50" r="32" fill="none" :stroke="colors[index%colors.length]" stroke-width="22" pathLength="100" :stroke-dasharray="item.percent+' '+(100-item.percent)" :stroke-dashoffset="-item.offset" transform="rotate(-90 50 50)"><title>{{ item.label }}：{{ item.value }}（{{ item.percent.toFixed(1) }}%）</title></circle><text x="50" y="52" text-anchor="middle">{{ total.toLocaleString() }}</text></svg>
 <p v-else class="page-muted">暂无数据</p><ul><li v-for="(item,index) in segments" :key="item.label"><svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" :fill="colors[index%colors.length]" /></svg><span>{{ item.label }}</span><strong>{{ item.value.toLocaleString() }}</strong><span>{{ item.percent.toFixed(1) }}%</span></li></ul>
 </div></section>
</template>
<script setup lang="ts">
import {computed} from 'vue'
const props=defineProps<{title:string;items:{label:string;value:number}[]}>()
const colors=['#2563eb','#0f766e','#b45309','#7c3aed','#be123c','#475569','#0369a1','#4d7c0f']
const total=computed(()=>props.items.reduce((sum,item)=>sum+item.value,0))
const segments=computed(()=>{let offset=0;return props.items.map(item=>{const percent=total.value?item.value/total.value*100:0,result={...item,percent,offset};offset+=percent;return result})})
</script>
