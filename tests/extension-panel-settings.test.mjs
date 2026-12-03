import assert from 'node:assert/strict'
import {after,test} from 'node:test'
import {createServer} from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const fixture=async(saved)=>{
 const state=saved===undefined?{}:{panelSettings:saved},opened=[],options=new Map(),events={created:[],changed:[]}
 const browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value)},onChanged:{addListener:fn=>events.changed.push(fn)}},tabs:{query:async()=>[{id:1,windowId:10},{id:2,windowId:10},{id:3,windowId:20}],onCreated:{addListener:fn=>events.created.push(fn)}},sidePanel:{setOptions:async value=>options.set(value.tabId??'global',value),open:value=>{opened.push(value);return Promise.resolve()}}}
 const {createPanelSettings}=await server.ssrLoadModule('/extension/src/panel-settings.ts')
 const controller=createPanelSettings(browser);await controller.ready
 return {state,opened,options,browser,controller,events}
}
test('side panels default to a window-scoped user gesture and never open during startup or tab changes',async()=>{
 const {controller,opened,options,events}=await fixture()
 assert.deepEqual(await controller.read(),{version:1,keepAcrossTabs:true});assert.equal(opened.length,0)
 await controller.open({id:1,windowId:10});assert.deepEqual(opened,[{windowId:10}])
 assert.equal(options.get('global').enabled,true)
 for(const fn of events.created)await fn({id:4,windowId:20})
 assert.equal(opened.length,1)
})
test('settings select real tab-scoped options and restore the global panel without reopening on tab events',async()=>{
 const {controller,state,opened,options,events}=await fixture({version:1,keepAcrossTabs:false})
 assert.equal(options.get('global').enabled,false);assert.equal(options.get(2).path,'sidepanel.html')
 await controller.open({id:2,windowId:10});assert.deepEqual(opened,[{tabId:2}])
 for(const fn of events.created)await fn({id:4,windowId:20})
 assert.equal(options.get(4).enabled,true);assert.equal(opened.length,1)
 await controller.save({version:1,keepAcrossTabs:true})
 assert.equal(state.panelSettings.keepAcrossTabs,true);assert.equal(options.get('global').enabled,false)
 await controller.open({id:3,windowId:20});assert.deepEqual(opened.at(-1),{windowId:20})
 assert.equal(options.get('global').enabled,true);assert.equal(options.get(2).enabled,false)
})
test('setting failures reject without changing the saved preference or claiming success',async()=>{
 const {controller,browser,state}=await fixture()
 browser.storage.local.set=async()=>{throw new Error('disk full')}
 await assert.rejects(controller.save({version:1,keepAcrossTabs:false}),/disk full/)
 assert.equal(state.panelSettings,undefined);assert.equal((await controller.read()).keepAcrossTabs,true)
 browser.storage.local.set=async value=>Object.assign(state,value);await controller.save({version:1,keepAcrossTabs:false})
 browser.sidePanel.setOptions=async()=>{throw new Error('Chrome unavailable')}
 await assert.rejects(controller.open({id:1,windowId:10}),/Chrome unavailable/)
 assert.equal((await controller.read()).keepAcrossTabs,false)
})
test('panel settings reject unsupported versions and malformed values before browser effects',async()=>{
 const {readBridgeRequest}=await server.ssrLoadModule('/extension/src/protocol.ts')
 for(const value of [null,{},[],{version:1,keepAcrossTabs:'false'},{version:2,keepAcrossTabs:true},{version:1,keepAcrossTabs:true,secret:'x'}])assert.throws(()=>readBridgeRequest({type:'PANEL_SETTINGS',value}),/设置/)
 assert.deepEqual(readBridgeRequest({type:'PANEL_SETTINGS',value:{version:1,keepAcrossTabs:false}}).value,{version:1,keepAcrossTabs:false})
})
test('opening consumes the user gesture before asynchronous configuration settles',async()=>{
 const {controller,browser,opened}=await fixture()
 await controller.save({version:1,keepAcrossTabs:false})
 let release,started
 const prepared=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve),original=browser.sidePanel.setOptions
 browser.sidePanel.setOptions=async value=>{if(value.tabId===undefined){started();await gate}await original(value)}
 let gesture=true
 browser.sidePanel.open=value=>{assert.equal(gesture,true,'opening must occur in the synchronous user gesture');opened.push(value);return Promise.resolve()}
 const opening=controller.open({id:2,windowId:10});gesture=false;await prepared
 const saving=controller.save({version:1,keepAcrossTabs:true});release();await Promise.all([opening,saving])
 assert.deepEqual(opened,[{tabId:2}]);assert.equal((await controller.read()).keepAcrossTabs,true)
})
