import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
const args=process.argv.slice(2),values=name=>args.flatMap((value,index)=>value===name?[args[index+1]]:[])
const ids=values('--extension-id'),origins=values('--origin')
if(process.platform!=='darwin')throw new Error('当前安装入口只支持 macOS')
if(!ids.length||ids.some(id=>!id||!/^[a-p]{32}$/.test(id)))throw new Error('请用 --extension-id 提供 chrome://extensions 显示的插件 ID；多个配置 ID 不同则重复传入')
for(const origin of origins){const url=new URL(origin);if(url.origin!==origin||url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw new Error('工作区地址须为 HTTPS origin，开发环境可用 localhost')}
const directory=path.join(os.homedir(),'Library/Application Support/Domain Manager'),hostDir=path.join(os.homedir(),'Library/Application Support/Google/Chrome/NativeMessagingHosts')
const source=fileURLToPath(new URL('../native/local_cache.py',import.meta.url))
const python=execFileSync('python3',['-c','import sys;print(sys.executable)'],{encoding:'utf8'}).trim()
const hostFile=path.join(hostDir,'com.domain_manager.cache.json'),configFile=path.join(directory,'config.json')
const existing=fs.existsSync(hostFile)?JSON.parse(fs.readFileSync(hostFile,'utf8')):null
const config=fs.existsSync(configFile)?JSON.parse(fs.readFileSync(configFile,'utf8')):{origins:['https://domain-manager-4j0.pages.dev']}
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'"
fs.mkdirSync(directory,{recursive:true,mode:0o700});fs.mkdirSync(hostDir,{recursive:true})
const installedSource=path.join(directory,'local_cache.py')
fs.copyFileSync(fileURLToPath(new URL('../native/business_replica.py',import.meta.url)),path.join(directory,'business_replica.py'));fs.chmodSync(path.join(directory,'business_replica.py'),0o600);
fs.copyFileSync(source,installedSource);fs.chmodSync(installedSource,0o600)
const launcher=path.join(directory,'cache-host')
fs.writeFileSync(launcher,'#!/bin/sh\nexec '+quote(python)+' '+quote(installedSource)+'\n',{mode:0o700});fs.chmodSync(launcher,0o700)
fs.writeFileSync(configFile,JSON.stringify({origins:[...new Set([...config.origins,...origins])]},null,2)+'\n',{mode:0o600})
fs.writeFileSync(hostFile,JSON.stringify({name:'com.domain_manager.cache',description:'Domain Manager shared local cache',path:launcher,type:'stdio',allowed_origins:[...new Set([...(existing?.allowed_origins||[]),...ids.map(id=>'chrome-extension://'+id+'/')])]},null,2)+'\n',{mode:0o600})
console.log('本机缓存服务已注册：'+hostFile+'\nSQLite：'+path.join(directory,'cache.sqlite3')+'\n由 Chrome 按需启动，无需登录启动项。请重新加载插件及网站页面。')
