<template><div class="workspace-page"><WorkspaceHeading title="关键词库" subtitle="Ahrefs 翻页采集、自动去重累加与跨期排名对比"><UiIconButton icon="refresh" label="刷新关键词库" :loading="loading" @click="library?.load(true)" /></WorkspaceHeading><WebsiteKeywords ref="library" @busy="loading=$event" /></div></template>
<script setup lang="ts">
import {ref} from 'vue'
import WorkspaceHeading from '../components/WorkspaceHeading.vue'
import WebsiteKeywords from '../components/WebsiteKeywords.vue'
import UiIconButton from '../components/UiIconButton.vue'
const loading=ref(false),library=ref<InstanceType<typeof WebsiteKeywords>>()
</script>
