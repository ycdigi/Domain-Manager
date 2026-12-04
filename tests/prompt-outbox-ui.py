import pathlib,tempfile,shutil
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
 ext=str(pathlib.Path(tmp)/'extension');shutil.copytree(root/'dist-extension 4',ext)
 ctx=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+ext,'--load-extension='+ext],viewport=dict(width=430,height=900))
 w=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker');page=ctx.new_page();page.goto('chrome-extension://'+w.url.split('/')[2]+'/sidepanel.html');expect(page.get_by_role('button',name='登录并连接',exact=True)).to_be_visible()
 items=[dict(id=i,category_id=1,category_name='工具' if i<3 else '其他',title='Title '+str(i),content='Body '+str(i),is_favorite=0,created_at='2026-01-01',updated_at='2026-01-01') for i in [1,2,3]]
 w.evaluate("items=>chrome.storage.local.set({connection:{origin:'https://example.test',token:'test'},draftOwner:'w',promptLibrary:{version:1,owner:'w',items,revision:'a'.repeat(64),checked_at:Date.now()},sites:{origin:'https://example.test',saved_at:Date.now(),items:[]}})",items)
 ctx.route('https://example.test/**',lambda r:r.abort());page.reload()
 page.get_by_role('button',name='更多工具',exact=True).click();page.get_by_role('menuitemradio',name='提示词',exact=True).click()
 expect(page.get_by_role('table',name='本地提示词列表')).to_be_visible();page.get_by_label('筛选提示词分类',exact=True).select_option('工具')
 expect(page.locator('.prompt-entry')).to_have_count(2)
 page.get_by_role('searchbox',name='搜索提示词',exact=True).fill('Title 1');expect(page.locator('.prompt-entry')).to_have_count(1)
 page.evaluate("()=>{window.copied='';Object.defineProperty(navigator.clipboard,'writeText',{value:async text=>{window.copied=text}})}")
 page.get_by_role('button',name='复制所选分类全部提示词',exact=True).click();page.wait_for_function("window.copied.includes('Title 2')")
 assert page.evaluate('window.copied')=='分类：工具　提示词标题：Title 1\n提示词正文：\nBody 1\n\n分类：工具　提示词标题：Title 2\n提示词正文：\nBody 2'
 page.get_by_role('button',name='修改正文：工具 · Title 1',exact=True).click();page.get_by_label('提示词原文',exact=True).fill('Offline new body');page.get_by_role('button',name='保存正文',exact=True).click()
 expect(page.get_by_text('正文已保存本地，后台同步云端',exact=True)).to_be_visible()
 assert w.evaluate("chrome.storage.local.get('promptOutboxes')")['promptOutboxes']['w']['queue'][0]['item']['content']=='Offline new body'
 for width in [320,430,640]:
  page.set_viewport_size(dict(width=width,height=900));page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/tmp/prompt-outbox-ui.png');ctx.close()
print('Prompt outbox UI passed: offline durable body, category filter, full category copy, responsive widths')
