<template><component :is="icons[name]" class="action-icon" aria-hidden="true" focusable="false" /></template>
<script setup lang="ts">
import {icons,type IconName} from './icons'
defineProps<{name:IconName}>()
</script>
