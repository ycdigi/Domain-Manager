<template>
 <div ref="popup" popover="manual" role="alert" aria-atomic="true" class="error error-popover" @toggle="syncOpen"><div class="error-message">{{ modelValue }}<slot /></div><IconButton icon="close" label="关闭提示" @click="close" /></div>
</template>
<script setup lang="ts">
import { nextTick,onBeforeUnmount,onMounted,ref,watch } from 'vue'
import IconButton from './IconButton.vue'
const props=defineProps<{modelValue:string}>(),emit=defineEmits<{'update:modelValue':[value:string]}>(),popup=ref<HTMLElement>()
let previousFocus:HTMLElement|null=null
function restoreFocus(){if(popup.value?.contains(document.activeElement)&&previousFocus?.isConnected)previousFocus.focus({preventScroll:true})}
function close(){restoreFocus();popup.value?.hidePopover();emit('update:modelValue','')}
function syncOpen(){if(!popup.value?.matches(':popover-open')&&props.modelValue){restoreFocus();emit('update:modelValue','')}}
watch(()=>props.modelValue,async value=>{await nextTick();if(value){if(!popup.value?.matches(':popover-open'))previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;for(const other of document.querySelectorAll<HTMLElement>('.error-popover:popover-open'))if(other!==popup.value)other.hidePopover();popup.value?.showPopover()}else{restoreFocus();popup.value?.hidePopover()}},{immediate:true,flush:'post'})
function keydown(event:KeyboardEvent){if(event.key==='Escape'&&!event.defaultPrevented&&popup.value?.matches(':popover-open'))close()}
onMounted(()=>window.addEventListener('keydown',keydown))
onBeforeUnmount(()=>{window.removeEventListener('keydown',keydown);restoreFocus()})
</script>
