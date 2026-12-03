<template>
 <dialog ref="dialog" class="bindings-dialog" aria-labelledby="bindings-title" @close="emit('close')" @cancel="saving&&$event.preventDefault()">
  <form @submit.prevent="save"><fieldset :disabled="saving">
   <div class="field-heading"><h1 id="bindings-title">网址绑定</h1><IconButton icon="close" label="关闭网址绑定" autofocus @click="dialog?.close()" /></div>
   <p class="hint">按域名或路径打开工具，仅存本机。</p>
   <div v-for="(rule,index) in rules" :key="index" class="binding-row">
    <input v-model="rule.enabled" type="checkbox" :aria-label="'启用绑定 '+(index+1)" />
    <input v-model.trim="rule.pattern" :aria-label="'网址 '+(index+1)" placeholder="example.com/wp-admin" autocapitalize="none" spellcheck="false" required maxlength="1000" />
    <select v-model="rule.tool" :aria-label="'工具 '+(index+1)"><option v-for="tool in bindingTools" :key="tool.key" :value="tool.key">{{ tool.label }}</option></select>
    <IconButton icon="delete" :label="'删除绑定 '+(index+1)" @click="rules.splice(index,1)" />
   </div>
   <p v-if="error" class="binding-error" role="alert">{{ error }}</p>
   <div class="binding-actions"><button type="button" :disabled="rules.length>=32" @click="rules.push({pattern:'',tool:'context',enabled:true})"><ActionIcon name="plus" />添加</button><button class="primary" type="submit">{{ saving?'正在保存…':'保存绑定' }}</button></div>
  </fieldset></form>
 </dialog>
</template>
<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {bindingTools,registrarBinding,validateToolBindings,type ToolBinding} from '../tool-bindings'
import {rpc} from '../rpc'
import IconButton from './IconButton.vue'
import ActionIcon from './ActionIcon.vue'
const props=defineProps<{initial:ToolBinding[];owner:string|null}>(),emit=defineEmits<{close:[];saved:[rules:ToolBinding[]]}>()
const dialog=ref<HTMLDialogElement>(),rules=ref<ToolBinding[]>([...props.initial.map(rule=>({...rule})),...(props.initial.length>=32||props.initial.some(rule=>rule.pattern===registrarBinding.pattern)?[]:[{...registrarBinding}])]),saving=ref(false),error=ref('')
async function save(){
 if(saving.value)return
 saving.value=true;error.value=''
 try{const value=validateToolBindings(rules.value);await rpc({type:'TOOL_DRAFT',key:'bindings:global',value:{version:2,rules:value},owner:props.owner});emit('saved',value);dialog.value?.close()}
 catch(cause){error.value=(cause as Error).message}finally{saving.value=false}
}
onMounted(()=>dialog.value?.showModal())
</script>
