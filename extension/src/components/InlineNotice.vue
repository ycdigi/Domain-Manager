<template><p v-if="modelValue" class="inline-notice" role="status" aria-atomic="true">{{ modelValue }}</p></template>
<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
const props=defineProps<{modelValue:string}>(),emit=defineEmits<{ 'update:modelValue':[value:string] }>()
let timer:ReturnType<typeof setTimeout>|undefined
watch(()=>props.modelValue,value=>{clearTimeout(timer);if(value)timer=setTimeout(()=>emit('update:modelValue',''),value.includes('复制')?2000:3000)},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>clearTimeout(timer))
</script>
