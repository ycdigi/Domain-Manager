<template>
 <section class="page-panel" aria-labelledby="installation-heading">
  <h2 id="installation-heading">安装与恢复</h2>
  <p>新电脑或重装后：安装插件 → 登录网站管理 → 安装本机共享服务 → 检查连接。云端业务数据按需读取，无需迁移缓存。</p>
  <div class="page-actions"><el-button :loading="busy" @click="check">检查安装与版本</el-button><el-button :disabled="busy" @click="download('extension.tar.gz')">下载 Chrome 插件</el-button><el-button :disabled="busy" @click="download('native-macos.tar.gz')">下载 macOS 共享服务</el-button></div>
  <p v-if="status" role="status">{{ status }}</p><p v-if="error" role="alert" class="page-error">{{ error }}</p>
  <p v-if="release">服务器版本 {{ release.version }} · 本机服务 {{ release.nativeVersion }} · {{ release.platform }}</p>
  <p role="status">{{ replicaText }}</p><el-button :loading="syncing" @click="syncReplica">同步完整本地业务数据</el-button>
  <ol>
   <li>解压插件包到固定文件夹。在 Chrome 扩展管理页打开开发者模式，选择“加载已解压的扩展程序”。更新时替换该文件夹内容后点“重新加载”，不要删除插件。</li>
   <li>在插件中登录同一网站管理工作区。启用通知请打开插件“设置 → 通知”。</li>
   <li>macOS 共享服务需要 Python 3。解压后运行 install-macos.command，输入扩展管理页显示的插件 ID。多个 Chrome 配置的 ID 不同时分别运行安装即可。系统阻止打开时，在终端进入解压目录，运行 bash install-macos.command。</li>
   <li>重新加载插件和网站，再点击“检查安装与版本”。Windows／Linux 安装包暂未提供，插件可使用独立缓存。</li>
  </ol>
  <p>Chrome 商店私有版尚未上架，目前需要手动安装和更新。商店版发布后会在这里提供已核验的安装入口。</p>
  <p>本地未提交草稿、未同步修改和登录状态不会从云端自动恢复。重装前先提交需要保留的内容，并在下方导出业务 JSON；JSON 不含密码或 Token。</p>
  <details v-if="release"><summary>安装包校验值（SHA-256）</summary><p v-for="(info,name) in release.files" :key="name" style="overflow-wrap:anywhere">{{ name }}：{{ info.sha256 }}</p></details>
 </section>
</template>
<script setup lang="ts">
import {ref} from 'vue'
import {api} from '../utils/request'
import {useAuth} from '../utils/auth'
import {localInstallationStatus,businessReplicaStatus,syncBusinessReplica} from '../utils/localCache'
const release=ref<{version:string;nativeVersion:number;platform:string;files:Record<string,{sha256:string}>}>(),status=ref(''),error=ref(''),busy=ref(false)
const replicaText=ref('完整业务副本：尚未检查'),syncing=ref(false)
async function syncReplica(){const token=useAuth().getAuthToken()?.token;if(!token)return;syncing.value=true;error.value='';try{const info=await syncBusinessReplica(token);replicaText.value='完整本地业务副本已同步：'+info.syncedAt}catch(e){error.value=(e as Error).message}finally{syncing.value=false}}
async function check(){busy.value=true;error.value='';try{release.value=await api.get('/api/install/release.json');try{const local=await localInstallationStatus();if(local.nativeVersion>=3){const info=await businessReplicaStatus(useAuth().getAuthToken()!.token);replicaText.value=info?.available?'完整本地业务副本 · '+info.syncedAt:'完整副本尚未建立，请同步'}status.value=`插件 ${local.extensionVersion}${local.extensionVersion===release.value?.version?'（与服务器一致）':'（请更新）'} · 本机共享服务${local.available?`已连接 v${local.nativeVersion}${local.nativeVersion===release.value?.nativeVersion?'':'（请更新）'}`:'未连接'} · ID：${local.extensionId}`}catch{status.value='未检测到插件，请安装或重新加载插件后刷新网站。'}}catch(e){error.value=(e as Error).message}finally{busy.value=false}}
async function download(file:string){busy.value=true;error.value='';try{const result=await api.download('/api/install/'+file),url=URL.createObjectURL(result.blob),link=document.createElement('a');link.href=url;link.download='domain-manager-'+file;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){error.value=(e as Error).message}finally{busy.value=false}}
</script>
