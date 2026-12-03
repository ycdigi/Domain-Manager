<template>
 <label for="quick-kind" class="sr-only">录入内容</label><select id="quick-kind" :value="modelValue" :title="labels[modelValue]" :disabled="disabled" @change="emit('update:modelValue',($event.target as HTMLSelectElement).value as QuickKind)"><option v-for="(label,kind) in labels" :key="kind" :value="kind">{{ compact&&kind==='ahrefs-keywords'?'关键词':label }}</option></select>
</template>
<script setup lang="ts">
import type {QuickKind} from '../model'
defineProps<{modelValue:QuickKind;disabled?:boolean;compact?:boolean}>()
const emit=defineEmits<{'update:modelValue':[value:QuickKind]}>()
const labels:Record<QuickKind,string>={metrics:'网站指标',ahrefs:'Ahrefs 指标','ahrefs-keywords':'Ahrefs 关键词',website:'新增网站',domain:'新增域名',work:'工作登记',task:'网站任务',note:'运营想法'}
</script>
