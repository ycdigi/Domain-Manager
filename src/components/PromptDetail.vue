<template>
  <article class="prompt-detail-content">
    <header class="prompt-detail-header">
      <div class="prompt-detail-identity">
        <div class="prompt-detail-title">
          <h2>{{ prompt.title }}</h2>
          <UiIconButton icon="edit" label="编辑" text @click="emit('edit')" />
        </div>
        <div class="prompt-detail-meta"><span class="prompt-category-tag">{{ prompt.category_name || '未分类' }}</span><span>更新于 {{ displayTime(prompt.updated_at) }}</span></div>
      </div>
      <div class="prompt-detail-actions">
        <UiIconButton icon="copy" label="复制正文" caption="正文" type="primary" @click="emit('copy', false)" />
        <UiIconButton icon="copy" label="复制完整格式" caption="完整" @click="emit('copy', true)" />
        <UiIconButton icon="delete" label="删除" type="danger" text @click="emit('delete')" />
      </div>
    </header>
    <section class="prompt-body-section" :aria-labelledby="bodyHeadingId">
      <div class="prompt-body-tabs"><h3 :id="bodyHeadingId">提示词正文</h3></div>
      <div class="prompt-body-panel"><pre class="prompt-body" tabindex="0" aria-label="提示词完整正文">{{ prompt.content }}</pre></div>
    </section>
  </article>
</template>
<script setup lang="ts">
import UiIconButton from './UiIconButton.vue'
import { useId } from 'vue'

import type { Prompt } from '../api/prompts'
defineProps<{prompt:Prompt}>()
const emit=defineEmits<{copy:[full:boolean];edit:[];delete:[]}>()
const bodyHeadingId='prompt-body-'+useId()
const displayTime=(value:string)=>new Date(value).toLocaleString('zh-CN',{hour12:false})
</script>
