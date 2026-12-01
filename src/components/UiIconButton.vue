<template>
 <el-tooltip :content="description||label" :show-after="250" :enterable="false" :persistent="false" :trigger="['hover','focus']" :trigger-keys="[]" placement="top" popper-class="ui-icon-tooltip">
  <el-button v-bind="$attrs" :icon="icons[icon]" :aria-label="$attrs['aria-label'] || label" class="ui-icon-button" :class="{'has-caption':!!caption}"><template v-if="caption" #default>{{ caption }}</template></el-button>
 </el-tooltip>
</template>
<script setup lang="ts">
import {Refresh,CopyDocument,EditPen,Delete,View,Search,Download,Close,RefreshLeft,Setting,FolderAdd,Remove,Hide,Star,StarFilled,Clock,Box,Back,ArrowDown,ArrowRight,Plus,Check,Link,SwitchButton,QuestionFilled} from '@element-plus/icons-vue'
import '../styles/shared/icon-buttons.css'
defineOptions({inheritAttrs:false})
const icons={refresh:Refresh,copy:CopyDocument,edit:EditPen,delete:Delete,view:View,search:Search,download:Download,close:Close,reset:RefreshLeft,settings:Setting,'add-batch':FolderAdd,remove:Remove,hide:Hide,star:Star,'star-filled':StarFilled,history:Clock,archive:Box,back:Back,down:ArrowDown,right:ArrowRight,plus:Plus,check:Check,link:Link,disable:SwitchButton,help:QuestionFilled}
defineProps<{icon:keyof typeof icons;label:string;caption?:string;description?:string}>()
</script>
