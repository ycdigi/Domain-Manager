import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs';import os from 'node:os';import path from 'node:path'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'});after(()=>server.close())
test('real Python replica serves trusted server read models offline without any HTTP fallback',async()=>{
 const store=database();store.init();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'replica-integration-'))
 try{
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Local site'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'example.test','r','2026-01-01','2027-01-01','网站'); INSERT INTO website_articles(website_id,title,markdown,content_hash) VALUES(1,'Article','# Offline content','hash')")
 const {syncManifest,syncPage}=await server.ssrLoadModule('/functions/domain/business-sync.ts'),manifest=await syncManifest(store.db),responses={'/api/business-sync':manifest}
 for(const [table,info]of Object.entries(manifest.tables)){let after=0;do{const data=await syncPage(store.db,table,info.version,after);responses[`/api/business-sync?table=${table}&version=${info.version}&after=${after}`]=data;after=data.next}while(after!==null)}
 const fixture=path.join(dir,'responses.json');fs.writeFileSync(fixture,JSON.stringify(responses))
 const python=`import sys,json,time\nsys.path.insert(0,'native')\nfrom business_replica import Replica\nfrom pathlib import Path\nresponses=json.load(open(sys.argv[2]))\nr=Replica(Path(sys.argv[1])/'business.sqlite3',lambda path:responses[path],time.time)\nmessage=json.loads(sys.stdin.read())\nif message['replica']=='sync':\n result=r.sync(message.get('force',False))\n while not result['complete']:result=r.sync()\n print(json.dumps(result))\nelif message['replica']=='status':print(json.dumps(r.status()))\nelse:print(json.dumps({'batches':[r.query(q['sql'],q['params'],message['generation']) for q in message['queries']]}))`
 const native=message=>JSON.parse(execFileSync('python3',['-c',python,dir,fixture],{input:JSON.stringify(message),encoding:'utf8'}))
 native({replica:'sync'})
 const browser={runtime:{connectNative(){let listener,disconnect;return {onMessage:{addListener(fn){listener=fn}},onDisconnect:{addListener(fn){disconnect=fn}},disconnect(){},postMessage(message){queueMicrotask(()=>{try{const result=message.type==='status'?{available:true,version:3}:message.replica==='gsc-read'?{items:[]}:native(message);listener({chunk:JSON.stringify(result)});listener({done:true})}catch(e){listener({error:e.message})}})}}}}}
 const {createBusinessReplica}=await server.ssrLoadModule('/extension/src/business-replica.ts'),replica=createBusinessReplica(browser)
 for(const route of ['/api/websites?view=summary&limit=100','/api/websites?view=extension','/api/websites/1','/api/websites/1/articles/1','/api/keywords?view=library','/api/finance','/api/workspace-summary','/api/prompts','/api/work-queue','/api/website-overview']){
 const result=await replica.read({origin:'https://example.test',token:'local',method:'GET',path:route});assert.equal(result.status,200,route);if(route.endsWith('/articles/1'))assert.equal(JSON.parse(result.body).data.markdown,'# Offline content')
 }
 }finally{store.close();fs.rmSync(dir,{recursive:true,force:true})}
})
