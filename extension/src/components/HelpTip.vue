<template>
 <button ref="button" type="button" class="icon-button" :aria-label="label" :aria-expanded="open" :aria-controls="id" @mouseenter="hovered=true;showLater()" @mouseleave="hovered=false;closeLater()" @focus="focused=true;show()" @blur="focused=false;closeLater()" @click="pinned=true;show()" @keydown.esc.prevent.stop="close"><ActionIcon name="help" /></button>
 <span ref="tip" :id="id" popover="auto" role="tooltip" class="help-tip" :style="{left:left+'px',top:top+'px'}" @toggle="syncOpen" @mouseenter="inside=true;cancelTimer()" @mouseleave="inside=false;closeLater()" @keydown.esc.prevent.stop="close"><slot /></span>
</template>
<script setup lang="ts">
import { nextTick,onBeforeUnmount,ref,useId } from 'vue'
import ActionIcon from './ActionIcon.vue'
defineProps<{label:string}>()
const id=useId(),button=ref<HTMLButtonElement>(),tip=ref<HTMLElement>(),open=ref(false),left=ref(8),top=ref(8)
const hovered=ref(false),focused=ref(false),inside=ref(false),pinned=ref(false)
let timer:ReturnType<typeof setTimeout>|undefined
const cancelTimer=()=>clearTimeout(timer)
function position(){
 if(!button.value||!tip.value)return
 const anchor=button.value.getBoundingClientRect(),box=tip.value.getBoundingClientRect()
 left.value=Math.max(8,Math.min(anchor.right-box.width,innerWidth-box.width-8))
 top.value=Math.max(8,Math.min(anchor.bottom+4+box.height<=innerHeight-8?anchor.bottom+4:anchor.top-box.height-4,innerHeight-box.height-8))
}
function show(){cancelTimer();tip.value?.showPopover();open.value=true;void nextTick(position)}
function showLater(){cancelTimer();timer=setTimeout(show,300)}
function close(){cancelTimer();tip.value?.hidePopover();pinned.value=false;open.value=false}
function closeLater(){cancelTimer();if(!hovered.value&&!focused.value&&!inside.value&&!pinned.value)timer=setTimeout(close,120)}
function syncOpen(){open.value=tip.value?.matches(':popover-open')||false;if(!open.value){cancelTimer();pinned.value=false}}
function viewportChanged(){if(open.value)position()}
window.addEventListener('resize',viewportChanged);window.addEventListener('scroll',viewportChanged,true)
onBeforeUnmount(()=>{cancelTimer();window.removeEventListener('resize',viewportChanged);window.removeEventListener('scroll',viewportChanged,true)})
</script>
