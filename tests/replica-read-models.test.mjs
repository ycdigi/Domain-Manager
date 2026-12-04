import assert from 'node:assert/strict'
import {test,after} from 'node:test'
import {createServer} from 'vite'
import {database} from './helpers/database.mjs'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'});after(()=>server.close())
test('replica trusted read routes use only replicated tables and no writes',async()=>{
 const store=database();store.init()
 try{
 const {businessColumns}=await server.ssrLoadModule('/shared/business-sync.ts'),{replicaRoutes}=await server.ssrLoadModule('/extension/src/replica-routes.ts'),{issueSessionToken}=await server.ssrLoadModule('/functions/utils/auth.ts')
 store.sql("INSERT INTO websites(id,name) VALUES(1,'Site'); INSERT INTO domains(id,website_id,domain,registrar,registrar_date,expiry_date,service_type) VALUES(1,1,'example.test','r','2026-01-01','2027-01-01','网站')")
 // Make missing runtime/secret tables observable rather than silently serving from the full server schema.
 for(const {name} of store.sql("SELECT name FROM sqlite_schema WHERE type='trigger'"))store.sql(`DROP TRIGGER "${name}"`)
 for(const {name} of store.sql("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"))if(!businessColumns[name])store.sql(`DROP TABLE "${name}"`)
 const token=await issueSessionToken('test','secret')
 const paths=['/api/websites?view=summary&limit=100','/api/websites?view=extension','/api/websites/1','/api/websites/1/extension-context','/api/websites/1/top-pages','/api/websites/1/tasks','/api/websites/1/articles','/api/articles','/api/keywords?view=library','/api/finance','/api/workspace-summary','/api/work-queue','/api/prompts','/api/website-overview']
 for(const path of paths){const u=new URL(path,'https://test'),route=replicaRoutes.find(r=>r.pattern.test(u.pathname));assert.ok(route,path);const match=u.pathname.match(route.pattern),response=await route.read({env:{DB:store.db,USER:'test',PASS:'secret'},params:Object.fromEntries(route.keys.map((k,i)=>[k,match[i+1]])),request:new Request(u,{headers:{Authorization:'Bearer '+token}})});assert.equal(response.status,200,path+': '+await response.text())}
 }finally{store.close()}
})
