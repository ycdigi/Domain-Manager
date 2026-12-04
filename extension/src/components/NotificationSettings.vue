<template>
 <section aria-labelledby="notification-title">
  <h2 id="notification-title">通知</h2>
  <p class="hint">开启后每五分钟检查异常、恢复及到期复查。Chrome 退出时不保证即时提醒，下次启动补读。</p>
  <label class="check"><input v-model="settings.enabled" type="checkbox" />启用系统通知与图标未读数</label>
  <div class="binding-actions"><label>免打扰开始<select v-model.number="settings.quietStart"><option v-for="hour in 24" :key="hour" :value="hour-1">{{ hour-1 }}:00</option></select></label><label>免打扰结束<select v-model.number="settings.quietEnd"><option v-for="hour in 24" :key="hour" :value="hour-1">{{ hour-1 }}:00</option></select></label></div>
  <p class="hint">按本机时间；开始与结束相同表示不启用免打扰。弹窗只显示提醒类型，不显示网站内容。</p>
  <div class="binding-actions"><button :disabled="busy" @click="save"><ActionIcon name="save" />保存通知设置</button><button :disabled="busy||!settings.enabled" @click="load('refresh')"><ActionIcon name="refresh" />检查通知</button><button :disabled="busy||!state.items?.length" @click="load('read')"><ActionIcon name="read" />全部已读</button></div>
  <p v-if="error||state.error" role="alert">{{ error||state.error }}</p><p v-if="notice" role="status">{{ notice }}</p>
  <p v-if="state.shared===false" class="hint">本机共享服务未连接，当前仅在此 Chrome 配置内去重。</p>
  <p v-if="state.truncated" class="hint">仅显示最近 50 条事件和 50 项复查，完整工作请在网站查看。</p>
  <ul><li v-for="item in state.items||[]" :key="item.key"><strong>{{ item.title }}</strong> · {{ item.detail }} <button @click="open(item.path)">查看</button></li></ul>
  <p v-if="!state.items?.length" class="hint">暂无已读取的通知。</p>
 </section>
</template>
<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {rpc} from '../rpc'
import {defaultNotifications} from '../notifications'
import ActionIcon from './ActionIcon.vue'
declare const chrome:any
const settings=ref({...defaultNotifications}),state=ref<any>({}),error=ref(''),notice=ref(''),busy=ref(false)
async function load(action:'status'|'refresh'|'read'='status'){busy.value=true;error.value='';try{const result=await rpc({type:'NOTIFICATIONS',action});settings.value=result.settings;state.value=result.state}catch(e){error.value=(e as Error).message}finally{busy.value=false}}
async function save(){busy.value=true;error.value='';notice.value='';try{if(settings.value.enabled&&!await chrome.permissions.request({permissions:['notifications']}))throw Error('未获得系统通知权限');const result=await rpc({type:'NOTIFICATIONS',action:'save',value:{...settings.value}});state.value=result.state;notice.value='通知设置已保存'}catch(e){error.value=(e as Error).message}finally{busy.value=false}}
async function open(path:string){const connection=await rpc({type:'STATE'});if(['/monitor','/work'].includes(path))await chrome.tabs.create({url:connection.origin+path})}
onMounted(()=>{void load()})
</script>
