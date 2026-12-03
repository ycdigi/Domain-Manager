<template>
 <section v-if="websiteId" class="related-records" aria-label="本站录入参考">
  <ErrorNotice v-model="error"><IconButton icon="refresh" label="重试读取本站参考" :disabled="loading" @click="load(true)" /></ErrorNotice>
  <p v-if="loading&&!context" class="hint" role="status">正在读取本站资料…</p>
  <template v-if="context">
   <template v-if="kind==='metrics'"><h2>已保存指标</h2><dl class="context-facts"><div v-for="field in fields" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ context.website[field.key]??'—' }}</dd></div></dl><p v-if="context.website.content_stats_updated_date" class="hint">内容统计 {{ context.website.content_stats_updated_date }}</p></template>
   <template v-else><div class="section-heading"><h2>本站待办 <small>{{ context.tasks.length }}</small></h2><button type="button" @click="emit('open')"><ActionIcon name="right" />查看</button></div><p v-if="context.website.next_action" class="hint">下一步 · {{ context.website.next_action }}</p><ul v-if="context.tasks.length" class="related-list"><li v-for="task in context.tasks.slice(0,5)" :key="task.id"><div class="related-copy"><span :title="task.title">{{ task.title }}</span><small>{{ task.status }}<template v-if="task.due_at"> · {{ task.due_at.slice(0,10) }}</template></small></div></li></ul><p v-else class="hint">暂无待办</p></template>
  </template>
 </section>
</template>
<script setup lang="ts">
import {onBeforeUnmount,ref,watch} from 'vue'
import type {ExtensionContext} from '../../shared/extension-data'
import type {QuickKind} from './model'
import {rpc} from './rpc'
import ActionIcon from './components/ActionIcon.vue'
import IconButton from './components/IconButton.vue'
import ErrorNotice from './components/ErrorNotice.vue'
const props=defineProps<{websiteId:number;kind:QuickKind}>(),emit=defineEmits<{open:[]}>()
const context=ref<ExtensionContext|null>(null),loading=ref(false),error=ref('')
const fields=[{key:'page_count',label:'公开页面'},{key:'calculator_count',label:'计算器'},{key:'article_count',label:'文章'}] as const
let version=0
async function load(force=false){const current=++version;if(!props.websiteId)return;loading.value=true;error.value='';try{const value=await rpc({type:'CONTEXT',id:props.websiteId,force});if(current===version)context.value=value}catch(cause){if(current===version)error.value=(cause as Error).message}finally{if(current===version)loading.value=false}}
watch(()=>props.websiteId,()=>{context.value=null;void load()},{immediate:true})
defineExpose({refresh:()=>load()})
onBeforeUnmount(()=>{version++})
</script>
