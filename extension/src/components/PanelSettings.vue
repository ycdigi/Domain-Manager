<template>
 <dialog ref="dialog" class="bindings-dialog" aria-labelledby="panel-settings-title" :closedby="saving?'none':'closerequest'" @close="emit('close')" @cancel="saving&&$event.preventDefault()">
  <form @submit.prevent="save">
   <div class="field-heading"><h1 id="panel-settings-title">设置</h1><IconButton icon="close" label="关闭设置" :disabled="saving" autofocus @click="dialog?.close()" /></div>
   <p role="status" aria-label="本机共享缓存连接">{{ cacheStatus }}</p>
   <fieldset :disabled="saving||loading||!ready">
   <label class="check"><input v-model="settings.keepAcrossTabs" type="checkbox" aria-describedby="panel-mode-help" />跨标签页保持侧栏</label>
   <p id="panel-mode-help" class="hint">开启后，点击插件图标打开的侧栏在当前窗口跨网页保持。关闭后仅在打开它的标签页显示。更改将在下次点击插件图标时生效。</p>
   <p class="hint">首次打开及浏览器重启后需要点击图标；主动关闭后不会自动弹出。左右位置请在 Chrome 设置中调整。</p>
   <p v-if="saving" class="hint" role="status">正在保存设置…</p>
   <div class="binding-actions"><button type="button" @click="settings={...defaultPanelSettings}"><ActionIcon name="reset" />恢复默认</button><button class="primary" type="submit"><ActionIcon name="save" />保存设置</button></div>
  </fieldset></form>
  <NotificationSettings />
  <ErrorNotice v-model="error"><IconButton v-if="!ready" icon="refresh" label="重试读取设置" @click="load" /></ErrorNotice>
  <InlineNotice v-model="notice" aria-label="设置保存结果" />
 </dialog>
</template>
<script setup lang="ts">
import NotificationSettings from './NotificationSettings.vue'
import {onMounted,ref,watch} from 'vue'
import {defaultPanelSettings,type PanelSettings} from '../panel-settings'
import {rpc} from '../rpc'
import ActionIcon from './ActionIcon.vue'
import IconButton from './IconButton.vue'
import ErrorNotice from './ErrorNotice.vue'
import InlineNotice from './InlineNotice.vue'
const emit=defineEmits<{close:[];busy:[value:boolean]}>(),dialog=ref<HTMLDialogElement>(),settings=ref<PanelSettings>({...defaultPanelSettings}),loading=ref(false),ready=ref(false),saving=ref(false),error=ref(''),notice=ref('')
const cacheStatus=ref('正在检查本机共享缓存…')
async function load(){loading.value=true;error.value='';try{settings.value=await rpc({type:'PANEL_SETTINGS'});const state=await rpc({type:'STATE'});cacheStatus.value=state.sharedCache?'已连接本机共享缓存':'本机共享缓存未连接：'+(state.sharedCacheError||'当前使用此 Chrome 配置的缓存');ready.value=true}catch(cause){error.value='无法读取侧栏设置：'+(cause as Error).message}finally{loading.value=false}}
async function save(){if(saving.value||!ready.value)return;saving.value=true;error.value='';notice.value='';try{settings.value=await rpc({type:'PANEL_SETTINGS',value:{...settings.value}});notice.value='设置已保存，下次点击插件图标时生效'}catch(cause){error.value='设置保存失败：'+(cause as Error).message}finally{saving.value=false}}
watch(saving,value=>emit('busy',value),{flush:'sync'})
onMounted(()=>{dialog.value?.showModal();void load()})
</script>
