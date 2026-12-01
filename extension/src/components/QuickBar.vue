<template>
 <footer class="panel-footer" aria-label="快捷操作">
  <div ref="bar" class="quick-bar" :class="{'icons-only':compact}" role="toolbar" aria-label="快捷工具" aria-controls="workspace" focusgroup="toolbar wrap" @keydown="barKey" @focusin="remember">
   <div class="quick-actions" role="group" aria-label="快捷入口">
   <button v-for="(item,index) in actions" :key="item.key" type="button" class="quick-action" :class="{'collector-ready':item.ready}" :aria-label="item.name" :title="item.reason||item.name" :aria-disabled="busy||item.disabled||false" :tabindex="nativeFocus?undefined:index===active?0:-1" @click="!busy&&!item.disabled&&emit('action',item.key)"><img v-if="item.image" :src="item.image" class="collector-icon" width="16" height="16" alt="" aria-hidden="true" /><ActionIcon v-else :name="item.icon" /><span>{{ item.label }}</span></button>
   </div>
   <button id="quick-more-trigger" type="button" class="quick-action quick-more" title="更多操作" aria-label="更多操作" aria-haspopup="menu" :aria-expanded="expanded" :tabindex="nativeFocus?undefined:active===actions.length?0:-1" popovertarget="quick-more-menu" :disabled="busy" @click="enterMenu=$event.detail===0" @keydown.down.prevent="openMenu"><ActionIcon name="more" /></button>
  </div>
  <div id="quick-more-menu" ref="menu" class="quick-menu" popover="auto" @toggle="toggled">
   <div focusgroup="menu nomemory" :role="nativeFocus?undefined:'menu'" aria-labelledby="quick-more-trigger" @keydown="menuKey">
    <button v-for="item in moreActions" :key="item.key" type="button" :role="nativeFocus?undefined:'menuitem'" tabindex="-1" :disabled="busy" @click="choose(item.key)"><ActionIcon :name="item.icon" />{{ item.label }}</button>
    <hr />
    <button type="button" :role="nativeFocus?undefined:'menuitem'" tabindex="-1" :disabled="busy" @click="choose('logout')"><ActionIcon name="logout" />退出</button>
   </div>
  </div>
 </footer>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import ActionIcon from './ActionIcon.vue'
import gscIcon from '../assets/gsc.png'
import ahrefsIcon from '../assets/ahrefs.png'
import type {IconName} from './icons'
import type {CollectorState} from '../collector-watch'
const props=defineProps<{busy:boolean;collector:CollectorState|null;permissionRequired:boolean}>()
const emit=defineEmits<{action:[key:string]}>()
const nativeFocus='focusGroup' in HTMLElement.prototype,compact=ref(false),active=ref(0),bar=ref<HTMLElement>(),menu=ref<HTMLElement>(),expanded=ref(false)
let enterMenu=false
const actions=computed(()=>[
 {key:'markdown',label:'MD',name:'打开 Markdown',icon:'markdown'},
 {key:'note',label:'Note',name:'Note：添加笔记',icon:'note'},
 {key:'prompt',label:'Prompt',name:'Prompt：添加提示词',icon:'prompt'},
 ...(['gsc','ahrefs'] as const).map(key=>({key,label:key==='gsc'?'GSC':'Ahrefs',name:key==='gsc'?'智能识别 GSC':'识别 Ahrefs',icon:key==='gsc'?'chart':'search',image:key==='gsc'?gscIcon:ahrefsIcon,disabled:props.collector?.kind!==key||!props.collector.ready,ready:props.collector?.kind===key&&props.collector.ready,reason:props.collector?.kind===key?props.collector.reason:key==='ahrefs'&&props.permissionRequired?'请在更多操作中允许读取 Ahrefs':'当前页面没有可识别的'+(key==='gsc'?'GSC':'Ahrefs')+'数据'}))
] as {key:string;label:string;name:string;icon:IconName;image?:string;disabled?:boolean;ready?:boolean;reason?:string}[])
const moreActions=computed(()=>[
 ...(props.permissionRequired?[{key:'allow-ahrefs',label:'允许读取 Ahrefs',icon:'connect'}]:[]),
 {key:'counts',label:'读取 WordPress 已发布数',icon:'read'},
 {key:'renewal',label:'域名续费',icon:'refresh'},
 {key:'income',label:'月收入',icon:'chart'},
 {key:'maintenance',label:'维护地址',icon:'link'},
 {key:'website',label:'新增网站',icon:'plus'},
 {key:'domain',label:'新增域名',icon:'plus'},
 {key:'refresh-sites',label:'刷新网站列表',icon:'refresh'}
] as {key:string;label:string;icon:IconName}[])
const trigger=()=>bar.value?.querySelector<HTMLButtonElement>('#quick-more-trigger')
const items=()=>Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[])
function remember(event:FocusEvent){if(nativeFocus)return;const buttons=Array.from(bar.value?.querySelectorAll('button')||[]);const index=buttons.indexOf(event.target as HTMLButtonElement);if(index>=0)active.value=index}
function barKey(event:KeyboardEvent){
 if(nativeFocus||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
 const buttons=Array.from(bar.value?.querySelectorAll<HTMLButtonElement>('button')||[]),index=buttons.indexOf(document.activeElement as HTMLButtonElement)
 if(index<0)return
 event.preventDefault()
 buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length]?.focus()
}
function position(){
 if(!expanded.value||CSS.supports('position-area','block-start'))return
 const t=trigger()?.getBoundingClientRect(),m=menu.value?.getBoundingClientRect()
 if(t&&m){menu.value!.style.left=Math.max(8,Math.min(t.right-m.width,innerWidth-m.width-8))+'px';menu.value!.style.top=Math.max(8,t.top-m.height-8)+'px'}
}
function toggled(){expanded.value=Boolean(menu.value?.matches(':popover-open'));position();if(expanded.value&&enterMenu)items()[0]?.focus();enterMenu=false}
function openMenu(){enterMenu=true;if(expanded.value){items()[0]?.focus();enterMenu=false}else trigger()?.click()}
function choose(key:string){trigger()?.focus({preventScroll:true});menu.value?.hidePopover();emit('action',key)}
function menuKey(event:KeyboardEvent){
 if(event.key==='Tab'){trigger()?.focus({preventScroll:true});menu.value?.hidePopover();return}
 if(event.key==='Escape'){event.preventDefault();event.stopPropagation();trigger()?.focus({preventScroll:true});menu.value?.hidePopover();return}
 if(nativeFocus||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return
 const buttons=items(),index=buttons.indexOf(document.activeElement as HTMLButtonElement)
 event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus()
}
const outsideFocus=(event:FocusEvent)=>{if(expanded.value&&!menu.value?.contains(event.target as Node)&&event.target!==trigger())menu.value?.hidePopover()}
let sizeObserver:ResizeObserver|undefined
function fitLabels(){
 if(!bar.value||!trigger())return
 const buttons=Array.from(bar.value.querySelectorAll<HTMLButtonElement>('.quick-actions button'))
 const group=bar.value.querySelector<HTMLElement>('.quick-actions')!
 const fullWidth=(buttons.length-1)*(parseFloat(getComputedStyle(group).columnGap)||0)+buttons.reduce((total,button)=>{
  const style=getComputedStyle(button),label=button.querySelector('span')!,icon=button.querySelector('svg,img')!
  const padding=['paddingInlineStart','paddingInlineEnd','borderInlineStartWidth','borderInlineEndWidth'].reduce((sum,key)=>sum+(parseFloat(style[key as keyof CSSStyleDeclaration] as string)||0),0)
  return total+Math.max(parseFloat(style.minWidth)||0,label.scrollWidth+icon.getBoundingClientRect().width+padding+parseFloat(style.getPropertyValue('--quick-label-gap')))
 },0)
 compact.value=fullWidth>bar.value.clientWidth-trigger()!.offsetWidth-(parseFloat(getComputedStyle(bar.value).columnGap)||0)
}
onMounted(()=>{sizeObserver=new ResizeObserver(fitLabels);sizeObserver.observe(bar.value!);void document.fonts.ready.then(fitLabels);window.addEventListener('resize',position);document.addEventListener('focusin',outsideFocus)})
onBeforeUnmount(()=>{sizeObserver?.disconnect();window.removeEventListener('resize',position);document.removeEventListener('focusin',outsideFocus)})
</script>
