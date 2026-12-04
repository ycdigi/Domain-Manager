import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {readWranglerJson} from './lib/wrangler-json.mjs'

process.umask(0o077)
const options=process.argv.slice(2),remote=options.includes('--remote'),local=options.includes('--local'),apply=options.includes('--apply')
const persistIndex=options.indexOf('--persist-to'),persist=persistIndex<0?null:options[persistIndex+1]
assert(remote!==local&&(!local||persist),'明确指定 --remote，或 --local --persist-to <隔离目录>；写入另加 --apply')
const directory=mkdtempSync(join(tmpdir(),'domain-websites-'))
try{
 const args=['node_modules/wrangler/bin/wrangler.js','d1','execute','domains-db','--config','wrangler.monitor.jsonc','--env','production',remote?'--remote':'--local',...(persist?['--persist-to',persist]:[]),'--json','--yes']
 const execute=(sql,write=false)=>{
  const file=join(directory,'statements.sql');writeFileSync(file,sql,{mode:0o600})
  return readWranglerJson(execFileSync(process.execPath,[...args,...(write?['--file',file]:['--command',sql])],{encoding:'utf8',maxBuffer:8*1024*1024,stdio:['pipe','pipe','pipe']}))
 }
 const rows=execute('SELECT id,domain FROM domains WHERE website_id IS NULL ORDER BY id')[0].results
 if(!apply){console.log(JSON.stringify({environment:remote?'production':'isolated-local',mode:'plan',count:rows.length,domains:rows}));}
 else{
  const bundle=await build({entryPoints:['functions/domain/domain-websites.ts'],bundle:true,format:'esm',platform:'node',write:false}),modulePath=join(directory,'domain-websites.mjs')
  writeFileSync(modulePath,bundle.outputFiles[0].text,{mode:0o600})
  const {domainWebsiteStatements}=await import(pathToFileURL(modulePath).href)
  const literal=value=>typeof value==='number'&&Number.isSafeInteger(value)?String(value):typeof value==='string'?"'"+value.replaceAll("'","''")+"'":(()=>{throw new Error('关联参数无效')})()
  const db={prepare(sql){return{bind(...values){let index=0;const query=sql.replace(/\?/g,()=>literal(values[index++]));assert.equal(index,values.length);return query}}}}
  if(rows.length)execute(rows.flatMap(row=>domainWebsiteStatements(db,row.domain,{},row.id)).join(';\n')+';',true)
  const check=execute('PRAGMA foreign_key_check; SELECT COUNT(*) AS unassigned FROM domains WHERE website_id IS NULL;'+(rows.length?`SELECT COUNT(*) AS linked FROM domains WHERE id IN (${rows.map(row=>Number(row.id)).join(',')}) AND website_id IS NOT NULL;`:''))
  assert.deepEqual(check[0].results,[],'外键核验失败')
  console.log(JSON.stringify({environment:remote?'production':'isolated-local',mode:'apply',considered:rows.length,linked:rows.length?check[2].results[0].linked:0,remaining:check[1].results[0].unassigned,foreign_keys:'ok'}))
 }
}finally{rmSync(directory,{recursive:true,force:true})}
