import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {readWranglerJson} from './lib/wrangler-json.mjs'
const options=process.argv.slice(2),remote=options.includes('--remote'),local=options.includes('--local')
const persistIndex=options.indexOf('--persist-to'),persist=persistIndex<0?null:options[persistIndex+1]
if(remote===local||local&&!persist)throw new Error('明确指定 --remote，或 --local --persist-to <临时目录>')
const directory=mkdtempSync(join(tmpdir(),'domain-keyword-upgrade-'))
try{
 const args=['node_modules/wrangler/bin/wrangler.js','d1','execute','domains-db','--config','wrangler.monitor.jsonc','--env','production',remote?'--remote':'--local',...(persist?['--persist-to',persist]:[]),'--json','--yes']
 const execute=(sql,read=false)=>{
  const file=join(directory,'statement.sql');writeFileSync(file,sql,{mode:0o600})
  return readWranglerJson(execFileSync(process.execPath,[...args,...(read?['--command',sql]:['--file',file])],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['pipe','pipe','pipe']}))
 }
 const literal=value=>value===null?'NULL':typeof value==='number'&&Number.isFinite(value)?String(value):typeof value==='string'?"'"+value.replaceAll("'","''")+"'":(()=>{throw new Error('迁移参数类型无效')})()
 const prepare=sql=>{
  let values=[]
  const statement={bind(...input){values=input;return statement},query(){let index=0;const query=sql.replace(/\?/g,()=>literal(values[index++]));if(index!==values.length)throw new Error('迁移参数数量不匹配');return query},async all(){return execute(statement.query(),true)[0]},async first(){return (await statement.all()).results[0]||null}}
  return statement
 }
 const db={prepare,async batch(statements){return execute(statements.map(statement=>statement.query()).join(';\n')+';')}}
 if(!options.includes('--backfill-only')){
  const columns=(await prepare('PRAGMA table_info(website_keyword_snapshots)').all()).results
  if(!columns.length)throw new Error('请先应用 v1.40，不执行初始化或历史迁移')
  let sql=readFileSync('scripts/migrations/schema-migration-v1.41.0.sql','utf8')
  if(columns.some(column=>column.name==='report_id'))sql=sql.replace(/^ALTER TABLE website_keyword_snapshots[^\n]*\n/m,'')
  execute(sql)
 }
 const bundled=await build({entryPoints:['functions/domain/keyword-reports.ts'],bundle:true,format:'esm',platform:'node',write:false})
 const modulePath=join(directory,'keyword-reports.mjs');writeFileSync(modulePath,bundled.outputFiles[0].text,{mode:0o600})
 const {backfillKeywordReports}=await import(pathToFileURL(modulePath).href)
 const processed=await backfillKeywordReports(db)
 const check=execute('PRAGMA foreign_key_check; SELECT COUNT(*) AS pending FROM website_keyword_snapshots WHERE report_id IS NULL;',true)
 if(check[0].results.length||check[1].results[0].pending)throw new Error('关键词迁移校验失败，请保留现有数据并检查')
 console.log(JSON.stringify({environment:remote?'production':'isolated-local',migration:'v1.41',processed,pending:0,foreign_keys:'ok'}))
}finally{rmSync(directory,{recursive:true,force:true})}
