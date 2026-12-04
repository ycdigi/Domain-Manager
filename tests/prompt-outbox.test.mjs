import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const v=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'});after(()=>v.close())
test('local prompt saves survive offline replay and preserve scoped pending bodies',async()=>{
 const {createPromptOutbox}=await v.ssrLoadModule('/extension/src/prompt-outbox.ts')
 const data={connection:{token:'one'},draftOwner:'workspace'},store={get:async()=>structuredClone(data),set:async patch=>Object.assign(data,structuredClone(patch))};let online=false,calls=[]
 const send=async msg=>{calls.push(msg);if(!online)throw Error('offline');return {id:42,title:'Title',category_name:'Tools',content:'Body',is_favorite:0}}
 let box=createPromptOutbox(store,send)
 const saved=await box.enqueue({type:'API',path:'/api/prompts',method:'POST',body:{title:'Title',category_name:'Tools',content:'Body'}})
 assert.ok(saved.id<0);assert.equal(calls.length,0)
 await box.flush();assert.equal((await box.overlay(null)).items[0].content,'Body')
 box=createPromptOutbox(store,send);online=true;await box.flush();const view=await box.overlay(null);assert.equal(view.pending_count,0);assert.equal(view.items[0].id,42)
 data.draftOwner='another';assert.equal((await box.overlay(null)).items.length,0)
})
test('category export includes all saved category entries in requested format',async()=>{
 const {copyPromptCategory}=await v.ssrLoadModule('/extension/src/prompt-outbox.ts')
 assert.equal(copyPromptCategory([{id:1,category_name:'工具',title:'A',content:'原文\n第二行'},{id:2,category_name:'其他',title:'B',content:'other'}],'工具'),'分类：工具　提示词标题：A\n提示词正文：\n原文\n第二行')
})
test('ambiguous successful create retries accept only identical existing content',async()=>{
 const {createPromptOutbox}=await v.ssrLoadModule('/extension/src/prompt-outbox.ts');const data={connection:{token:'one'},draftOwner:'w'},store={get:async()=>structuredClone(data),set:async p=>Object.assign(data,structuredClone(p))};let first=true
 const item={id:7,title:'T',category_name:'C',content:'Body'}
 const box=createPromptOutbox(store,async msg=>{if(first){first=false;throw Error('connection lost')}if(msg.method==='POST')throw Object.assign(Error('同名'),{data:{existing_id:7}});return item})
 await box.enqueue({method:'POST',path:'/api/prompts',body:{title:'T',category_name:'C',content:'Body'}});await box.flush();await box.flush();assert.equal((await box.overlay(null)).pending_count,0);assert.equal((await box.overlay(null)).items[0].id,7)
})
test('body conflicts remain durable and never overwrite cloud automatically',async()=>{
 const {createPromptOutbox}=await v.ssrLoadModule('/extension/src/prompt-outbox.ts');const item={id:1,title:'T',content:'old',category_name:null},data={connection:{token:'x'},draftOwner:'w',promptLibrary:{owner:'w',items:[item]}},store={get:async()=>structuredClone(data),set:async p=>Object.assign(data,structuredClone(p))};let calls=0
 const box=createPromptOutbox(store,async()=>{calls++;throw Error('云端正文已变化，本机修改已保留')})
 await box.enqueue({method:'PATCH',path:'/api/prompts/1',body:{content:'my edit',expected_content:'old'}});await box.flush();await box.flush()
 const local=await box.overlay(null);assert.equal(local.items[0].content,'my edit');assert.equal(local.pending_count,1);assert.equal(calls,1);assert.match(local.sync_error,/变化/)
})
