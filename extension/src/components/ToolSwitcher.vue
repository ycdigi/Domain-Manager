<template>
 <nav class="tool-switcher" aria-label="收集入口">
  <div class="tool-primary">
   <button v-for="entry in primaryEntries" :key="entry.key" type="button" :aria-current="current===entry.key?'page':undefined" :disabled="busy" @click="emit('change',entry.key)">{{ entry.label }}</button>
  </div>
  <button ref="trigger" type="button" class="tool-more" aria-label="更多工具" :aria-current="secondaryEntry?'page':undefined" :title="secondaryEntry?secondaryEntry.label+' · 更多工具':'更多工具'" aria-haspopup="menu" :aria-expanded="expanded" :disabled="busy" v-bind="invoker" @click="enterMenu=$event.detail===0" @keydown.down.prevent="openMenu"><span v-if="secondaryEntry">{{ secondaryEntry.label }}</span><ActionIcon name="more" /></button>
  <div :id="menuId" ref="menu" class="tool-menu" popover="auto" @toggle="toggled">
   <div focusgroup="menu nomemory" :role="nativeFocus?undefined:'menu'" aria-label="工具" @keydown="menuKey">
    <div role="group" aria-label="工具选择">
     <button v-for="entry in secondaryEntries" :key="entry.key" type="button" role="menuitemradio" :aria-label="entry.label" :aria-checked="current===entry.key" :tabindex="nativeFocus?undefined:-1" :disabled="busy" @pointermove="($event.currentTarget as HTMLButtonElement).focus({preventScroll:true})" @click="choose(entry.key)">{{ entry.label }}</button>
    </div>
   </div>
  </div>
 </nav>
</template>
<script setup lang="ts">
import {onBeforeUnmount,onMounted,computed,ref,useId} from 'vue'
import ActionIcon from './ActionIcon.vue'
const props=defineProps<{current:string;busy:boolean}>()
const emit=defineEmits<{change:[key:string]}>()
const entries=[{key:'overview',label:'总览'},{key:'context',label:'网站'},{key:'site-search',label:'Site'},{key:'renewal',label:'续费'},{key:'maintenance',label:'维护'},{key:'gsc',label:'GSC'},{key:'quick',label:'录入'},{key:'prompts',label:'提示词'},{key:'income',label:'收入'},{key:'markdown',label:'MD'}]
const primaryEntries=entries.slice(0,5),secondaryEntries=entries.slice(5)
const secondaryEntry=computed(()=>secondaryEntries.find(entry=>entry.key===props.current))
const menuId='tool-menu-'+useId().replace(/[^a-z0-9-]/gi,''),trigger=ref<HTMLButtonElement>(),menu=ref<HTMLElement>(),expanded=ref(false)
const nativeFocus='focusGroup' in HTMLElement.prototype
const invoker='commandForElement' in HTMLButtonElement.prototype?{commandfor:menuId,command:'toggle-popover'}:{popovertarget:menuId}
let enterMenu=false
const items=()=>Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[])
function position(){
 if(!expanded.value||CSS.supports('position-area','block-end'))return
 menu.value?.style.setProperty('position-area','none');menu.value?.style.setProperty('position-anchor','auto');menu.value?.style.setProperty('margin-block','0')
 const t=trigger.value?.getBoundingClientRect(),m=menu.value?.getBoundingClientRect()
 if(t&&m){menu.value!.style.left=Math.max(8,Math.min(t.left,innerWidth-m.width-8))+'px';menu.value!.style.top=Math.max(8,t.bottom+4+m.height<=innerHeight-8?t.bottom+4:t.top-m.height-4)+'px'}
}
function toggled(){expanded.value=Boolean(menu.value?.matches(':popover-open'));position();if(expanded.value&&enterMenu)items()[0]?.focus();enterMenu=false}
function openMenu(){enterMenu=true;if(expanded.value){items()[0]?.focus();enterMenu=false}else trigger.value?.click()}
function close(){trigger.value?.focus({preventScroll:true});menu.value?.hidePopover()}
function choose(key:string){close();emit('change',key)}
function menuKey(event:KeyboardEvent){
 if(event.key==='Tab'){close();return}
 if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return}
 if(!['Home','End',...(!nativeFocus?['ArrowUp','ArrowDown']:[])].includes(event.key))return
 const buttons=items(),index=buttons.indexOf(document.activeElement as HTMLButtonElement)
 event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus()
}
const outsideFocus=(event:FocusEvent)=>{if(menu.value?.matches(':popover-open')&&!menu.value.contains(event.target as Node)&&event.target!==trigger.value)menu.value.hidePopover()}
onMounted(()=>{if(!('source' in ToggleEvent.prototype)){trigger.value?.style.setProperty('anchor-name','--'+menuId);menu.value?.style.setProperty('position-anchor','--'+menuId)}window.addEventListener('resize',position);document.addEventListener('scroll',position,true);document.addEventListener('focusin',outsideFocus)})
onBeforeUnmount(()=>{window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);document.removeEventListener('focusin',outsideFocus)})
</script>
