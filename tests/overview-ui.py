"""Real MV3 overview, zero metrics, filtering, arrows and responsive one-column rows."""
import pathlib,tempfile,shutil
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='overview-ui-') as tmp,sync_playwright() as p:
 ext=str(pathlib.Path(tmp)/'extension');shutil.copytree(root/'dist-extension 4',ext);ctx=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+ext,'--load-extension='+ext],viewport=dict(width=430,height=900))
 worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker');base='chrome-extension://'+worker.url.split('/')[2]
 page=ctx.new_page();page.goto(base+'/sidepanel.html');expect(page.get_by_role('button',name='登录并连接',exact=True)).to_be_visible()
 worker.evaluate("chrome.storage.local.set({connection:{origin:'https://example.test',token:'fixture'},draftOwner:'https://example.test|fixture',sites:{origin:'https://example.test',saved_at:Date.now(),items:[]}})")
 page.reload()
 rows=[]
 for i in range(300):rows.append(dict(id=i+1,name='Website '+str(i+1),domain='site'+str(i+1)+'.test',stage='增长',batch_ids=[1] if i==299 else [],saved_at='2026-12-04T00:00:00Z',next_update_at='2026-12-24T00:00:00Z',gsc=dict(property='https://example.test/',period_start='2026-11-01',period_end='2026-11-28',summary=dict(clicks=0,impressions=100,ctr=0,position=12),daily=[]),daily=[dict(date='2026-11-01',clicks=0,impressions=100,ctr=0,position=12)],seo=dict(dr=12,previous_dr=10,keywords=80,previous_keywords=100,captured_at='2026-12-04',previous_at='2026-11-01')))
 page.evaluate("rows=>{const send=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=message=>message.type==='API'&&message.path==='/api/website-overview'?Promise.resolve({ok:true,data:rows}):message.type==='API'&&message.path==='/api/batches'?Promise.resolve({ok:true,data:[{id:1,name:'重点批次'}]}):message.type==='REPLICA'?Promise.resolve({ok:true,data:{available:true,syncedAt:'2026-12-04T00:00:00Z'}}):send(message)}",rows)
 page.get_by_role('button',name='总览',exact=True).click();expect(page.get_by_role('heading',name='网站总览 300 站')).to_be_visible()
 expect(page.locator('.overview-row')).to_have_count(300)
 expect(page.locator('.overview-row').first).to_contain_text('DR：12 ↑');expect(page.locator('.overview-row').first).to_contain_text('关键词：80 ↓')
 assert page.locator('.gsc-performance').count()<20
 for width in [320,430,640]:
  page.set_viewport_size(dict(width=width,height=900));page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
  boxes=page.locator('.overview-row').evaluate_all('rows=>rows.slice(0,3).map(r=>({x:r.getBoundingClientRect().x,y:r.getBoundingClientRect().y}))');assert len(set(b['x'] for b in boxes))==1 and boxes[1]['y']>boxes[0]['y']
 page.get_by_label('批次',exact=True).select_option('1');expect(page.locator('.overview-row')).to_have_count(1);expect(page.get_by_role('link',name='打开网站：Website 300',exact=True)).to_have_attribute('href','https://site300.test');expect(page.get_by_label('Website 300的阶段',exact=True)).to_have_value('增长')
 page.get_by_role('searchbox').fill('site300.test');expect(page.locator('.overview-row')).to_have_count(1);expect(page.locator('.overview-row')).to_contain_text('Website 300')
 page.screenshot(path='/tmp/domain-manager-overview.png');ctx.close()
print('Overview MV3 passed: 300 rows, lazy charts, search, DR/keyword arrows, 320/430/640px')
