<template><details><summary>采集 GSC Query</summary><p>在 GSC 查询标签选择自定义日期。读取当前可见行，翻页后可继续保存；不自动清除筛选或切换资源。</p><button :disabled="busy" @click="capture"><ActionIcon name="read" />读取当前 Query</button><p v-if="report">{{ report.period_start }} 至 {{ report.period_end }} · {{ report.page||'整站' }} · {{ report.rows.length }} 条 · {{ report.country||'全部国家' }} · {{ report.device||'全部设备' }}</p><button v-if="report" :disabled="busy" @click="save"><ActionIcon name="save" />确认保存 Query</button><p v-if="error" role="alert">{{ error }}</p><p v-if="notice" role="status">{{ notice }}</p></details></template>
<script setup lang="ts">
import {ref,watch} from 'vue'
import ActionIcon from './ActionIcon.vue'
import {rpc} from '../rpc'
import {validateQueryReport,type QueryReport} from '../../../shared/gsc-query'
const props=defineProps<{websiteId:number}>(),emit=defineEmits<{busy:[value:boolean]}>(),report=ref<QueryReport|null>(null),busy=ref(false),error=ref(''),notice=ref('')
let generation=0
watch(()=>props.websiteId,()=>{generation++;report.value=null;error.value='';notice.value=''})
async function capture(){if(busy.value)return;const version=generation;busy.value=true;emit('busy',true);error.value='';report.value=null;try{const data=await rpc({type:'CAPTURE_GSC_QUERIES'});if(version!==generation)return;const invalid=validateQueryReport(data);if(invalid)throw Error(invalid);report.value=data}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
async function save(){if(busy.value||!report.value||!props.websiteId)return;busy.value=true;emit('busy',true);error.value='';try{await rpc({type:'API',method:'POST',path:`/api/websites/${props.websiteId}/gsc-queries`,body:report.value});report.value=null;notice.value='Query 样本已保存'}catch(e){error.value=(e as Error).message}finally{busy.value=false;emit('busy',false)}}
</script>
