<template>
 <section class="gsc-performance" :class="{'gsc-compact':compact}" aria-label="整站每日趋势">
  <div class="gsc-metrics" role="group" aria-label="曲线指标">
   <button v-for="entry in metrics" :key="entry.key" type="button" class="gsc-metric" :class="entry.key" :aria-label="entry.label" :aria-pressed="selected.includes(entry.key)" @click="toggle(entry.key)"><span class="gsc-metric-label"><span class="gsc-metric-check" aria-hidden="true">{{ selected.includes(entry.key)?'✓':'' }}</span>{{ compact?entry.compact:entry.label }}</span><strong :title="format(gsc.summary[entry.key],entry.key)">{{ label(gsc.summary[entry.key],entry.key) }}</strong></button>
  </div>
  <div class="gsc-period"><span>汇总：近 3 个月 · {{ gsc.period_start }} 至 {{ gsc.period_end }}<template v-if="daily">；曲线：最近 180 天内已采集数据</template></span><slot /></div>
  <div v-if="days.length" class="gsc-plot" @pointerleave="activeIndex=null">
   <div v-if="series.length<=2" class="gsc-axes" aria-hidden="true"><span v-for="(line,index) in series" :key="line.key" :class="line.key" :data-side="index?'right':'left'"><span>{{ axisLabel(line.plot.max,line.key) }}</span><span>{{ axisLabel(line.plot.max/2,line.key) }}</span><span>0</span></span></div>
   <svg viewBox="38 0 588 180" preserveAspectRatio="none" role="img" tabindex="0" aria-label="整站每日搜索表现趋势，使用左右方向键查看每日数值" :aria-describedby="activeDay?detailId:undefined" @pointermove="pointAt" @focus="activeIndex=activeIndex??0" @blur="activeIndex=null" @keydown="navigate">
    <line v-for="y in [20,85,150]" :key="y" x1="38" :y1="y" x2="626" :y2="y" class="gsc-chart-grid" />
    <path v-for="line in series" :key="line.key" :d="line.plot.path" fill="none" class="gsc-chart-line" :class="line.key" />
    <template v-if="activeDay"><line :x1="activeDay.x" y1="20" :x2="activeDay.x" y2="150" class="gsc-chart-guide" /><template v-for="line in series" :key="line.key"><circle v-if="line.plot.points[activeIndex!]?.y!=null" :cx="activeDay.x" :cy="line.plot.points[activeIndex!]?.y!" r="3" :class="line.key" /></template></template>
   </svg>
   <p v-if="!selected.length" class="gsc-chart-empty">选择指标查看趋势</p>
   <div v-if="activeDay" :id="detailId" class="gsc-day-detail" role="status" :style="activeDay.x<332?{right:'16px'}:{left:'48px'}"><strong>{{ activeDay.date }}</strong><dl><div v-for="entry in metrics" :key="entry.key" :class="entry.key"><dt>{{ entry.short }}</dt><dd>{{ format(activeDay[entry.key],entry.key) }}</dd></div></dl></div>
   <div class="gsc-chart-dates" aria-hidden="true"><span :title="days[0]?.date">{{ dateLabel(days[0]!.date) }}</span><span v-if="days.length>1" :title="days[days.length-1]?.date">{{ dateLabel(days[days.length-1]!.date) }}</span></div>
  </div>
  <p v-else class="gsc-chart-missing">暂无每日明细</p>
 </section>
</template>
<script setup lang="ts">
import { computed,ref,useId } from 'vue'
import { gscCompactCount,gscDailyPlot,type GscContext,type GscDay,type GscMetric } from '../../shared/gsc'
const props=defineProps<{gsc:GscContext;daily?:GscDay[];compact?:boolean}>(),detailId=useId()
const metrics=[{key:'clicks',label:'总点击次数',compact:'总点击',short:'点击'},{key:'impressions',label:'总展示次数',compact:'总展示',short:'展示'},{key:'ctr',label:'平均点击率',compact:'点击率',short:'CTR'},{key:'position',label:'平均排名',compact:'排名',short:'排名'}] as const
const selected=ref<GscMetric[]>(['clicks','impressions']),activeIndex=ref<number|null>(null)
const days=computed(()=>gscDailyPlot(props.daily??props.gsc.daily??[],'clicks').points)
const series=computed(()=>metrics.filter(entry=>selected.value.includes(entry.key)).map(entry=>({...entry,plot:gscDailyPlot(props.daily??props.gsc.daily??[],entry.key)})))
const activeDay=computed(()=>activeIndex.value===null?null:days.value[activeIndex.value])
const format=(value:number|null,key:GscMetric)=>value===null?'—':value.toLocaleString('zh-CN',{maximumFractionDigits:key==='clicks'||key==='impressions'?0:2})+(key==='ctr'?'%':'')
const label=(value:number|null,key:GscMetric)=>value!==null&&(key==='clicks'||key==='impressions')?gscCompactCount(value):format(value,key)
const axisLabel=(value:number,key:GscMetric)=>(key==='clicks'||key==='impressions')&&value<10_000?value.toLocaleString('zh-CN',{maximumFractionDigits:1}):label(value,key)
const dateLabel=(date:string)=>props.compact?date.slice(5).replace('-','/'):date
function toggle(key:GscMetric){selected.value=selected.value.includes(key)?selected.value.filter(value=>value!==key):[...selected.value,key]}
function pointAt(event:PointerEvent){const box=(event.currentTarget as SVGSVGElement).getBoundingClientRect(),x=38+(event.clientX-box.left)/box.width*588;let nearest=0;for(let i=1;i<days.value.length;i++)if(Math.abs(days.value[i]!.x-x)<Math.abs(days.value[nearest]!.x-x))nearest=i;activeIndex.value=nearest}
function navigate(event:KeyboardEvent){if(event.key==='Escape'){activeIndex.value=null;event.preventDefault();return}if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const last=days.value.length-1;activeIndex.value=event.key==='Home'?0:event.key==='End'?last:Math.max(0,Math.min(last,(activeIndex.value??0)+(event.key==='ArrowRight'?1:-1)))}
</script>
<style scoped src="../styles/home/gsc-performance-chart.css"></style>
