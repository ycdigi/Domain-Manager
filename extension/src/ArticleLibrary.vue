<template>
 <dialog ref="dialog" class="bindings-dialog md-article-dialog" aria-labelledby="article-confirm-title" :closedby="saving?'none':'closerequest'" @close="emit('close')" @cancel="saving&&$event.preventDefault()">
  <form @submit.prevent="save">
   <h1 id="article-confirm-title">确认添加文章</h1>
   <p class="md-article-site">{{ site.domains[0]||'无域名' }}</p>
   <label for="article-title">文章标题</label><input id="article-title" :value="title" maxlength="200" required autofocus :disabled="saving" @input="emit('update:title',($event.target as HTMLInputElement).value)" />
   <label for="article-body">文章正文</label><textarea id="article-body" :value="source" readonly rows="10" spellcheck="false" />
   <p class="hint">保存完整原文，日期为确认入库当天（北京时间），由服务器生成。历史文章可在 Web 端主导航「文章库」查看。</p>
   <ErrorNotice v-model="error" />
   <p v-if="saving" class="hint" role="status">正在保存，请稍候…</p>
   <div class="binding-actions"><button type="button" :disabled="saving" @click="dialog?.close()">取消</button><button class="primary" type="submit" :disabled="saving||!title.trim()||!source.trim()"><ActionIcon name="save" />{{ saving?'正在保存…':'确认入库' }}</button></div>
  </form>
 </dialog>
</template>
<script setup lang="ts">
import {onBeforeUnmount,onMounted,ref,watch} from 'vue'
import type {SiteOption} from './model'
import type {WebsiteArticleReceipt} from '../../shared/website-articles'
import {validateArticle} from '../../shared/website-articles'
import {rpc} from './rpc'
import ActionIcon from './components/ActionIcon.vue'
import ErrorNotice from './components/ErrorNotice.vue'
const props=defineProps<{site:SiteOption;source:string;title:string}>()
const emit=defineEmits<{'update:title':[value:string];close:[];saved:[article:WebsiteArticleReceipt];busy:[value:boolean]}>()
const dialog=ref<HTMLDialogElement>(),error=ref(''),saving=ref(false)
async function save(){
 if(saving.value)return
 const body={title:props.title,markdown:props.source},validation=validateArticle(body)
 if(validation){error.value=validation;return}
 saving.value=true;error.value=''
 try{const article=await rpc({type:'API',method:'POST',path:`/api/websites/${props.site.id}/articles`,body}) as WebsiteArticleReceipt;emit('saved',article);dialog.value?.close()}
 catch(cause){error.value='文章保存失败，原文已保留：'+(cause as Error).message}finally{saving.value=false}
}
watch(saving,value=>emit('busy',value),{flush:'sync'})
onMounted(()=>dialog.value?.showModal())
onBeforeUnmount(()=>emit('busy',false))
</script>
