<template><div class="workspace-page"><WorkspaceHeading title="文章库" subtitle="按网站保存完整原文，点击标题才读取正文"><UiIconButton icon="refresh" label="刷新文章库" :loading="loading" @click="library?.load(true)" /></WorkspaceHeading><WebsiteArticles ref="library" @busy="loading=$event" /></div></template>
<script setup lang="ts">
import {ref} from 'vue'
import WorkspaceHeading from '../components/WorkspaceHeading.vue'
import WebsiteArticles from '../components/WebsiteArticles.vue'
import UiIconButton from '../components/UiIconButton.vue'
const loading=ref(false),library=ref<InstanceType<typeof WebsiteArticles>>()
</script>
