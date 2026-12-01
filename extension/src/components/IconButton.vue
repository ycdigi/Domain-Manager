<template>
 <button v-bind="$attrs" ref="button" :type="type" class="icon-button" :class="{ 'has-label': $slots.default }" :aria-label="label" :aria-describedby="tip?tooltipId:undefined" :disabled="disabled" @mouseenter="hovered=true;showTip()" @mouseleave="hovered=false;hideTip()" @focus="focused=true;showTip()" @blur="focused=false;hideTip()" @keydown.esc="dismiss" @click="dismiss">
  <ActionIcon :name="icon" /><slot />
 </button>
 <Teleport to="body"><span v-if="tip" ref="tooltip" :id="tooltipId" class="icon-tooltip" role="tooltip" :style="{left:left+'px',top:top+'px',maxWidth:maxWidth+'px'}">{{ description?label+' · '+description:label }}</span></Teleport>
</template>
<script setup lang="ts">
import { nextTick,onBeforeUnmount, ref,useId } from 'vue'
import ActionIcon from './ActionIcon.vue'
import type {IconName} from './icons'
defineOptions({inheritAttrs:false})
const props=withDefaults(defineProps<{icon:IconName;label:string;description?:string;disabled?:boolean;type?:'button'|'submit'}>(),{type:'button',disabled:false})
const tooltipId=useId(),tooltip=ref<HTMLElement>()
const button=ref<HTMLButtonElement>(),tip=ref(false),left=ref(0),top=ref(0),maxWidth=ref(280),hovered=ref(false),focused=ref(false)
let timer:ReturnType<typeof setTimeout>|undefined
function showTip(){clearTimeout(timer);if(props.disabled)return;timer=setTimeout(()=>{if(!button.value||(!hovered.value&&!focused.value))return;const rect=button.value.getBoundingClientRect();maxWidth.value=Math.min(280,innerWidth-16);left.value=Math.max(8,Math.min(rect.left,innerWidth-maxWidth.value-8));top.value=rect.bottom+8;if(top.value+44>innerHeight)top.value=Math.max(8,rect.top-44);tip.value=true;void nextTick(()=>{const height=tooltip.value?.getBoundingClientRect().height||44;top.value=rect.bottom+8+height<=innerHeight?rect.bottom+8:Math.max(8,rect.top-height-8)})},300)}
function hideTip(){clearTimeout(timer);tip.value=false;if(hovered.value||focused.value)showTip()}
const dismiss=()=>{clearTimeout(timer);tip.value=false}
// Keyboard focus can scroll a control into view before its hint is shown.
const viewportChanged=()=>{dismiss();if(focused.value)showTip()}
window.addEventListener('scroll',viewportChanged,true);window.addEventListener('resize',viewportChanged)
onBeforeUnmount(()=>{clearTimeout(timer);window.removeEventListener('scroll',viewportChanged,true);window.removeEventListener('resize',viewportChanged)})
</script>
