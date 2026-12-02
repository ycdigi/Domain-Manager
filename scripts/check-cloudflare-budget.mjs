// Read-only Cloudflare APIs/Analytics. Never executes SQL or records visits in D1.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { quotaWindow, quotaLevel, storageLevel, sumMetrics } from './cloudflare-budget-model.mjs'
const args=process.argv.slice(2),day=args.find(a=>/^\d{4}-\d{2}-\d{2}$/.test(a))
if(args.some(a=>a!==day&&a!=='--json'))throw Error('用法: npm run cf:usage -- [YYYY-MM-DD] [--json]')
const window=quotaWindow(day),account=process.env.CLOUDFLARE_ACCOUNT_ID||'f6c04c77943973d3651481ed28e913f2'
let token=process.env.CLOUDFLARE_API_TOKEN
const apiKey=process.env.CLOUDFLARE_API_KEY,email=process.env.CLOUDFLARE_EMAIL
if(apiKey&&!email)throw Error('CLOUDFLARE_API_KEY 需要同时设置 CLOUDFLARE_EMAIL')
if(!token&&!apiKey){
 const legacy=path.join(os.homedir(),'.wrangler/config/default.toml')
 const current=path.join(os.homedir(),'Library/Preferences/.wrangler/config/default.toml')
 const file=fs.existsSync(legacy)?legacy:current
 const read=()=>fs.existsSync(file)?fs.readFileSync(file,'utf8'):''
 let config=read(),expires=config.match(/^expiration_time\s*=\s*"([^"]+)"/m)?.[1]
 if(!config||expires&&Date.parse(expires)<=Date.now()){
  const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','whoami'],{encoding:'utf8',timeout:30000})
  if(result.status!==0)throw Error('Cloudflare 登录不可用，请先运行 wrangler login')
  config=read()
 }
 token=config.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1]
}
if(!token&&!apiKey)throw Error('缺少 Cloudflare 只读访问凭据')
const authHeaders=apiKey?{'X-Auth-Key':apiKey,'X-Auth-Email':email}:{Authorization:'Bearer '+token}
const api=async(route,body)=>{
 const response=await fetch('https://api.cloudflare.com/client/v4'+route,{method:body?'POST':'GET',headers:{...authHeaders,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)})
 const data=await response.json()
 if(!response.ok||data.success===false)throw Error(`Cloudflare ${route.split('?')[0]} HTTP ${response.status}`)
 return data
}
const graphql=async(field)=>{
 const data=await api('/graphql',{query:`{viewer{accounts(filter:{accountTag:"${account}"}){${field}}}}`})
 if(data.errors?.length)throw Error(data.errors.map(e=>e.message).join('; '))
 const values=data.data?.viewer?.accounts
 if(!values?.length)throw Error('账户 Analytics 未返回数据，不能按零计')
 return values[0]
}
const dateFilter=`datetime_geq:"${window.start}",datetime_leq:"${window.end}"`
const fields={
 d1:`d1AnalyticsAdaptiveGroups(limit:1000,filter:{datetimeHour_geq:"${window.start}",datetimeHour_leq:"${window.end}"}){dimensions{databaseId} sum{readQueries writeQueries rowsRead rowsWritten}}`,
 workers:`workersInvocationsAdaptive(limit:1000,filter:{${dateFilter}}){dimensions{scriptName status} sum{requests errors} quantiles{cpuTimeP99}}`,
 pages:`pagesFunctionsInvocationsAdaptiveGroups(limit:1000,filter:{${dateFilter}}){dimensions{scriptName status} sum{requests errors}}`
}
const results=await Promise.allSettled(Object.entries(fields).map(async([name,field])=>[name,await graphql(field)]))
const datasets={},unverified=[]
for(let i=0;i<results.length;i++){const r=results[i];if(r.status==='fulfilled'){const [name,data]=r.value;const rows=Object.values(data)[0];if(rows.length>=1000){unverified.push(name+': 达到分组上限，不能确认完整');continue}datasets[name]=rows}else unverified.push(Object.keys(fields)[i]+': '+r.reason.message)}
const inventory=await Promise.allSettled([api(`/accounts/${account}/d1/database?per_page=100&page=1`),api(`/accounts/${account}/subscriptions`)])
let databases=[],subscription='unverified'
if(inventory[0].status==='fulfilled'){
 const list=inventory[0].value.result
 if(list.length>=100)unverified.push('D1 目录达到分页上限')
 databases=await Promise.all(list.map(async db=>{try{const detail=(await api(`/accounts/${account}/d1/database/${db.uuid}`)).result;return {id:db.uuid,name:db.name,bytes:detail.file_size??db.file_size,storage_status:storageLevel(detail.file_size??db.file_size)}}catch{unverified.push(db.name+': 存储未核验');return {id:db.uuid,name:db.name,bytes:null,storage_status:'unknown'}}}))
}else unverified.push('D1 账户目录不可读')
if(inventory[1].status==='fulfilled')subscription=inventory[1].value.result.map(s=>({name:s.rate_plan?.public_name||s.rate_plan?.id||s.id,status:s.state}));else unverified.push('订阅/套餐状态不可读（不据此宣称为免费套餐）')
const complete=Boolean(datasets.d1&&datasets.workers&&datasets.pages)
const reads=datasets.d1?sumMetrics(datasets.d1,'rowsRead'):null,writes=datasets.d1?sumMetrics(datasets.d1,'rowsWritten'):null
const requests=complete?sumMetrics(datasets.workers,'requests')+sumMetrics(datasets.pages,'requests'):null
const storageBytes=inventory[0].status==='fulfilled'&&databases.length<100&&databases.every(db=>Number.isFinite(db.bytes))?databases.reduce((sum,db)=>sum+db.bytes,0):null
const cpuWatch=(datasets.workers||[]).filter(row=>row.quantiles?.cpuTimeP99>10000).map(row=>({script:row.dimensions.scriptName,cpu_time_p99_us:row.quantiles.cpuTimeP99,note:'P99 超过 Free 10ms 标称 CPU 预算，需结合错误与发布后指标复核；不据此推断付费或已被限制。'}))
const report={account,quota_day_utc:window.day,period:window,next_reset_shanghai:quotaWindow().reset_shanghai,subscription,analytics_coverage_complete:complete,analytics_lag_notice:'Analytics 可能延迟；日终数据稳定后再验收。请求量来自 Cloudflare 自适应统计。',account_totals:{rows_read:reads,rows_written:writes,dynamic_requests:requests,total_storage_bytes:storageBytes,database_count:inventory[0].status==='fulfilled'?databases.length:null},free_quota_status:{reads:quotaLevel(reads,5000000),writes:quotaLevel(writes,100000),requests:quotaLevel(requests,100000),account_storage:quotaLevel(storageBytes,5000000000)},cpu_watch:cpuWatch,operating_targets:{reads_144_sites:1500000,reads_300_sites:3000000,writes:10000,dynamic_requests:20000,acceptance:window.complete&&complete&&unverified.length===0?'等待核对代表性使用与指标目标':'未验收：配额日未结束、覆盖或套餐核验不完整'},databases,datasets,unverified}
console.log(JSON.stringify(report,null,2))
