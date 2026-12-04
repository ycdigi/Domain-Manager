"""MV3 preferences, draft safety, storage failures and real native side panel scope."""
import json,pathlib,tempfile,shutil,subprocess,re
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='domain-settings-') as tmp,sync_playwright() as runtime:
 extension=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',extension)
 context=runtime.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(extension),'--load-extension='+str(extension)],viewport=dict(width=430,height=900))
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker');base='chrome-extension://'+worker.url.split('/')[2]
 panel=context.new_page();panel.goto(base+'/sidepanel.html');expect(panel.get_by_role('button',name='登录并连接',exact=True)).to_be_visible()
 worker.evaluate("chrome.storage.local.set({connection:{origin:'https://example.test',token:'fixture'},draftOwner:'https://example.test|fixture',sites:{origin:'https://example.test',saved_at:Date.now(),items:[]}})")
 context.route('https://example.test/api/**',lambda route:route.fulfill(json=dict(status=200,data=[])))
 panel.reload();source=panel.get_by_label('原始 Markdown',exact=True);expect(source).to_be_visible()
 panel.evaluate("()=>{window.savedDraftSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value?Promise.resolve({ok:false,error:'fixture draft blocked'}):window.savedDraftSend(message)}")
 source.fill('# Settings draft\n\nKeep this raw content [22]');panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='设置',exact=True).click();expect(panel.get_by_role('alert')).to_contain_text('fixture draft blocked');expect(panel.get_by_role('dialog',name='设置',exact=True)).to_have_count(0);expect(source).to_have_value('# Settings draft\n\nKeep this raw content [22]')
 panel.evaluate('chrome.runtime.sendMessage=window.savedDraftSend');panel.keyboard.press('Escape')
 def settings():
  panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='设置',exact=True).click();dialog=panel.get_by_role('dialog',name='设置',exact=True);expect(dialog).to_be_visible();return dialog
 dialog=settings();checkbox=dialog.get_by_role('checkbox',name='跨标签页保持侧栏',exact=True);expect(checkbox).to_be_checked()
 assert worker.evaluate("chrome.storage.local.get('toolDrafts')")['toolDrafts']['markdown:global']['source']=='# Settings draft\n\nKeep this raw content [22]'
 checkbox.uncheck();dialog.get_by_role('button',name='保存设置',exact=True).click();expect(dialog.get_by_role('status',name='设置保存结果',exact=True)).to_contain_text('下次点击');expect(checkbox).not_to_be_checked();panel.keyboard.press('Escape');expect(dialog).to_have_count(0);expect(source).to_have_value('# Settings draft\n\nKeep this raw content [22]')
 panel.reload();dialog=settings();expect(checkbox).not_to_be_checked()
 panel.evaluate("()=>{window.savedSettingsSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='PANEL_SETTINGS'&&message.value?Promise.resolve({ok:false,error:'fixture settings write failed'}):window.savedSettingsSend(message)}")
 dialog.get_by_role('button',name='恢复默认',exact=True).click();expect(checkbox).to_be_checked();dialog.get_by_role('button',name='保存设置',exact=True).click();expect(dialog.get_by_role('alert')).to_contain_text('fixture settings write failed');assert worker.evaluate("chrome.storage.local.get('panelSettings')")['panelSettings']['keepAcrossTabs'] is False
 panel.evaluate('chrome.runtime.sendMessage=window.savedSettingsSend');dialog.get_by_role('button',name='关闭设置',exact=True).click();expect(dialog).to_have_count(0)
 worker.evaluate("chrome.storage.local.remove(['connection','draftOwner','toolDrafts','draft','sites','cache'])");panel.reload();expect(panel.get_by_role('button',name='登录并连接',exact=True)).to_be_visible();assert worker.evaluate("chrome.storage.local.get('panelSettings')")['panelSettings']['keepAcrossTabs'] is False
 worker.evaluate("chrome.storage.local.set({connection:{origin:'https://example.test',token:'fixture'},draftOwner:'https://example.test|fixture'})");panel.reload();dialog=settings();expect(checkbox).not_to_be_checked();dialog.get_by_role('button',name='恢复默认',exact=True).click();dialog.get_by_role('button',name='保存设置',exact=True).click();expect(dialog.get_by_role('status',name='设置保存结果',exact=True)).to_contain_text('设置已保存')
 for width in [320,430,640]:
  panel.set_viewport_size(dict(width=width,height=900));expect(dialog).to_be_in_viewport(ratio=1);assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
 panel.screenshot(path='/tmp/domain-panel-settings.png');dialog.get_by_role('button',name='关闭设置',exact=True).click()
 probe=extension/'probe.js'
 bundle="""import {build} from 'esbuild';await build({stdin:{contents:`import {createPanelSettings} from './extension/src/panel-settings.ts';window.nativePanel=createPanelSettings(chrome);window.opened=[];window.closed=[];chrome.sidePanel.onOpened?.addListener(event=>window.opened.push(event));chrome.sidePanel.onClosed?.addListener(event=>window.closed.push(event));document.querySelector('#open').onclick=async()=>{try{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});await window.nativePanel.open(tab);window.result='opened'}catch(error){window.result=error.message}}`,resolveDir:process.cwd()},bundle:true,format:'iife',outfile:process.argv[1]});"""
 subprocess.run(['node','--input-type=module','-e',bundle,str(probe)],cwd=ROOT,check=True)
 (extension/'probe.html').write_text('<!doctype html><meta charset="UTF-8"><button id="open">打开测试侧栏</button><script src="probe.js"></script>')
 native=context.new_page();native.goto(base+'/probe.html');native.wait_for_function('window.nativePanel');native.evaluate('window.nativePanel.ready')
 assert not native.evaluate('window.opened')
 native.get_by_role('button',name='打开测试侧栏',exact=True).click();native.wait_for_function('window.result');assert native.evaluate('window.result')=='opened';assert native.evaluate('chrome.sidePanel.getOptions({})')['enabled'] is True
 native.evaluate('window.nativePanel.save({version:1,keepAcrossTabs:false})');native.evaluate('window.result=null');native.get_by_role('button',name='打开测试侧栏',exact=True).click();native.wait_for_function('window.result');assert native.evaluate('window.result')=='opened'
 tab=native.evaluate('chrome.tabs.getCurrent()');assert native.evaluate('chrome.sidePanel.getOptions({})')['enabled'] is False;assert native.evaluate('id=>chrome.sidePanel.getOptions({tabId:id})',tab['id'])['enabled'] is True
 another=context.new_page();another.goto('about:blank');another.bring_to_front();native.bring_to_front();assert native.evaluate('chrome.sidePanel.getOptions({})')['enabled'] is False
 native.evaluate('window.nativePanel.save({version:1,keepAcrossTabs:true})');native.evaluate('window.result=null');native.get_by_role('button',name='打开测试侧栏',exact=True).click();native.wait_for_function('window.result');assert native.evaluate('window.result')=='opened';assert native.evaluate('chrome.sidePanel.getOptions({})')['enabled'] is True;assert native.evaluate('id=>chrome.sidePanel.getOptions({tabId:id})',tab['id'])['enabled'] is False
 if native.evaluate('Boolean(chrome.sidePanel.onOpened)'):assert any('tabId' in event for event in native.evaluate('window.opened')) and any('tabId' not in event for event in native.evaluate('window.opened'))
 service_probe=extension/'service-probe.js'
 subprocess.run(['node','--input-type=module','-e',"import {build} from 'esbuild';await build({stdin:{contents:`import {createPanelSettings} from './extension/src/panel-settings.ts';globalThis.makeGesturePanel=createPanelSettings;globalThis.gesturePanel=createPanelSettings(chrome);`,resolveDir:process.cwd()},bundle:true,format:'esm',outfile:process.argv[1]});",str(service_probe)],cwd=ROOT,check=True)
 worker.evaluate(service_probe.read_text());worker.evaluate('globalThis.gesturePanel.ready')
 worker.evaluate("chrome.runtime.onMessage.addListener((message,sender,reply)=>{if(message.type!=='GESTURE_PROBE')return;const opening=message.direct?chrome.sidePanel.open({windowId:message.tab.windowId}):globalThis.gesturePanel.open(message.tab);opening.then(()=>reply('opened'),error=>reply(error.message));return true})")
 def gesture(direct):
  native.evaluate("({tab,direct})=>{window.result=null;document.querySelector('#open').onclick=()=>chrome.runtime.sendMessage({type:'GESTURE_PROBE',tab,direct}).then(result=>window.result=result)}",dict(tab=tab,direct=direct))
  native.get_by_role('button',name='打开测试侧栏',exact=True).click();native.wait_for_function('window.result');return native.evaluate('window.result')
 assert gesture(True)=='opened'
 result=gesture(False);assert result=='opened',result
 for keep in [False,True,False]:
  worker.evaluate('keep=>globalThis.gesturePanel.save({version:1,keepAcrossTabs:keep})',keep)
  result=gesture(False);assert result=='opened',result
  assert native.evaluate('chrome.sidePanel.getOptions({})')['enabled'] is keep
  assert native.evaluate('id=>chrome.sidePanel.getOptions({tabId:id})',tab['id'])['enabled'] is not keep
 worker.evaluate("()=>{const get=chrome.storage.local.get.bind(chrome.storage.local);globalThis.gesturePanel=globalThis.makeGesturePanel({...chrome,storage:{local:{...chrome.storage.local,get:key=>new Promise(resolve=>globalThis.releaseSettings=()=>resolve(get(key)))}}})}")
 result=gesture(False);assert result=='opened',result
 worker.evaluate('globalThis.releaseSettings()');worker.evaluate('globalThis.gesturePanel.ready')
 context.close();print('Settings MV3 passed: defaults, restore, drafts, persistent preference, write failure, 320/430/640px and real page/service-worker user gestures with native Chrome sidePanel APIs')
