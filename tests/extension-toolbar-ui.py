"""Fixed quick actions in an isolated MV3 profile, using only local fixture APIs."""
import json,pathlib,shutil,tempfile,threading,re
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
ROOT=pathlib.Path(__file__).resolve().parents[1]
reads=[];writes=[]
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def respond(self):
  path=self.path
  if self.command=='POST':
   body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
   if path!='/api/login':writes.append((path,body))
  else:reads.append(path)
  if path=='/api/login':data={'token':'fixture'}
  elif path=='/api/websites?view=extension':data=[{'id':1,'domains':['example.test']}]
  elif path=='/api/extension-catalog?kind=domains':data=[{'id':7,'domain':'example.test','website_id':1}]
  elif path.startswith('/api/domain-seo'):data=[{'domain_id':7,'domain':'example.test','latest':None}]
  elif path.startswith('/api/prompts?'):data={'revision':'a'*64,'unchanged':'revision=' in path,**({} if 'revision=' in path else {'items':[]})}
  elif path.endswith('extension-context?view=gsc'):data={'gsc_saved_at':None}
  else:data={'website':{'id':1,'name':'Example','ownership':'未分类','gsc_connected':'未知','adsense_connected':'未知'},'domains':[],'tasks':[],'gsc':None}
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps({'status':200,'data':data}).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_port)
gsc_url='https://search.google.com/search-console/performance/search-analytics?resource_id=https%3A%2F%2Fexample.test%2F&num_of_months=3&breakdown='
def gsc_fixture(daily=False):
 cards=''.join('<button>'+name+'<span title="'+value+'">'+value+'</span></button>' for name,value in [('Total clicks','3'),('Total impressions','30'),('Average CTR','10%'),('Average position','5')])
 rows=''.join('<tr><td data-label="'+('DATE' if daily else 'PAGES')+'" data-string-value="'+('2026-11-'+str(28+i) if daily else 'https://example.test/'+str(i))+'">'+('2026-11-'+str(28+i) if daily else 'https://example.test/'+str(i))+'</td><td data-label="CLICKS">'+str(2-i)+'</td><td data-label="IMPRESSIONS">15</td></tr>' for i in range(2))
 return '<!doctype html><html><body><button role="radio" aria-checked="true">3 months</button><button>Search type: Web</button><div role="tab" aria-selected="true">'+('Dates' if daily else 'Pages')+'</div>'+cards+'<div role="application" aria-label="chart"><span aria-live="off">August 30, 2026 to November 29, 2026</span></div><div data-initial-page-size="100"><table><thead><tr><th data-label="'+('DATE' if daily else 'PAGES')+'">'+('Date' if daily else 'Top pages')+'</th><th data-label="CLICKS" aria-sort="descending">Clicks</th><th>Impressions</th></tr></thead><tbody>'+rows+'</tbody></table><span>1-2 of 2</span><button aria-label="Previous page" disabled>Prev</button></div></body></html>'
def ahrefs_fixture(loaded=True):
 values=''.join('<span id="'+key+'">'+value+'</span>' for key,value in [('test-DomainRatingCurrent','3'),('test-RefDomainsCurrent','389'),('test-OrgTrafficCurrent','404'),('test-OrgKeywordsCurrent','28')]) if loaded else ''
 return '<html><body><section><h3><a href="/site-explorer/overview?mode=subdomains&volume_type=monthly&target=example.test%2F">Example</a></h3><a href="/site-explorer/organic-keywords?target=example.test">Organic keywords</a>'+values+'</section></body></html>'
with tempfile.TemporaryDirectory(prefix='domain-toolbar-test-') as tmp,sync_playwright() as p:
 unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked)
 manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*','https://search.google.com/*','https://app.ahrefs.com/*','https://example.test/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
 context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':900})
 context.route('https://search.google.com/**',lambda route:route.fulfill(content_type='text/html',body=gsc_fixture('breakdown=date' in route.request.url)))
 context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=ahrefs_fixture()))
 context.route('https://example.test/**',lambda route:route.fulfill(content_type='text/html',body='<html><head><meta charset="UTF-8"><title>Example title</title></head><body><pre id="selection">运营.检查页面\n保留提示词原文</pre></body></html>'))
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
 panel=context.new_page();errors=[];panel.on('pageerror',lambda e:errors.append(str(e)));panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html')
 panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();expect_tool(panel,'MD');navigate(panel,'网站');panel.get_by_label('目标网站',exact=True).select_option('1')
 # The compact tool trigger stays legible through hover, press and busy states.
 selected=panel.get_by_role('navigation',name='收集入口',exact=True).get_by_role('button',name='网站',exact=True)
 selected.hover();expect(selected).to_have_css('background-color','rgb(237, 237, 238)');expect(selected).to_have_css('color','rgb(23, 23, 23)')
 panel.mouse.down();expect(selected).to_have_css('background-color','rgb(228, 228, 231)');expect(selected).to_have_css('color','rgb(23, 23, 23)');panel.mouse.up();panel.keyboard.press('Escape')
 panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async message=>{if(message.type==='SITES'&&message.force)await new Promise(resolve=>window.releaseRefresh=resolve);return window.realSend(message)}}")
 panel.get_by_role('button',name='刷新网站列表',exact=True).evaluate('el=>el.click()');expect(selected).to_be_disabled();selected.hover()
 expect(selected).to_have_css('color','rgb(115, 115, 115)');expect(selected).to_have_css('opacity','1')
 panel.evaluate('window.releaseRefresh()');expect(selected).to_be_enabled();panel.evaluate('chrome.runtime.sendMessage=window.realSend')
 bar=panel.get_by_role('toolbar',name='快捷工具');gsc=bar.get_by_role('button',name='智能识别 GSC');ahrefs=bar.get_by_role('button',name='识别 Ahrefs');more=bar.get_by_role('button',name='更多操作')
 expect(gsc).to_have_attribute('aria-disabled','true');expect(ahrefs).to_have_attribute('aria-disabled','true');expect(gsc.locator('img')).to_have_css('filter','grayscale(1)');expect(ahrefs.locator('img')).to_have_css('filter','grayscale(1)')
 expect(bar.get_by_role('button',name='Task：添加任务')).to_have_count(0)
 assert bar.locator('.quick-action span').all_text_contents()==['MD','Note','Prompt','GSC','Ahrefs']
 # All five icon + label actions stay visible, and footer does not cover the scrollable workspace.
 for width in [320,360,390,430,640]:
  panel.set_viewport_size({'width':width,'height':600});expect(bar).to_be_visible()
  if width<=390:expect(bar).to_have_class(re.compile('icons-only'))
  else:expect(bar).not_to_have_class(re.compile('icons-only'))
  for button in bar.locator('button').all():
   expect(button).to_be_visible();box=button.bounding_box();assert box['height']==32,(width,box)
   assert button.locator('svg,img').count()==1
  boxes=bar.locator('button').evaluate_all('nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right}})')
  assert len({round(b['y'],1) for b in boxes})==1,(width,boxes)
  assert all(b['x']>=8 and b['right']<=more.bounding_box()['x'] for b in boxes[:-1]),(width,boxes)
  gaps=[boxes[i+1]['x']-boxes[i]['right'] for i in range(len(boxes)-2)]
  assert all(gap>=7.9 for gap in gaps) and max(gaps)-min(gaps)<1,(width,boxes)
  assert abs(more.bounding_box()['x']+32-(width-8))<1,(width,boxes)
  assert 7.9<=more.bounding_box()['x']-boxes[-2]['right']<=8.1,(width,boxes)
  if width==320:expect(bar).to_have_class(re.compile('icons-only'))
  if width>=430:assert all(label.bounding_box()['width']>0 for label in bar.locator('.quick-actions span').all()),width
  assert more.bounding_box()['x']+more.bounding_box()['width']<=width-8
  if width==320:
   more.focus();panel.keyboard.press('ArrowLeft');expect(ahrefs).to_be_focused();assert ahrefs.bounding_box()['x']>=8 and ahrefs.bounding_box()['x']+ahrefs.bounding_box()['width']<=more.bounding_box()['x'];panel.keyboard.press('Home')
  footer=panel.get_by_role('contentinfo').bounding_box();main=panel.locator('main').bounding_box()
  assert footer['y']+footer['height']<=600 and main['y']+main['height']<=footer['y']+1
  assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
 # Determine the first width that shows every complete label with the existing 8px gaps.
 minimum=None
 for width in range(390,431):
  panel.set_viewport_size({'width':width,'height':600});panel.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  if 'icons-only' not in bar.get_attribute('class'):
   minimum=width;break
 assert minimum is not None
 for label in bar.locator('.quick-actions span').all():assert label.evaluate('el=>el.clientWidth>=el.scrollWidth')
 panel.set_viewport_size({'width':minimum-1,'height':600});expect(bar).to_have_class(re.compile('icons-only'))
 print('Minimum width for full footer labels: '+str(minimum)+' CSS px',flush=True)
 panel.set_viewport_size({'width':430,'height':900})
 # Force the Chrome 116 positioning fallback, then also exercise native anchoring below.
 panel.evaluate("()=>{window.savedSupports=CSS.supports;CSS.supports=(...args)=>args[0]==='position-area'?false:window.savedSupports(...args)}")
 more.focus();panel.keyboard.press('ArrowDown');menu=panel.locator('#quick-more-menu').get_by_role('menu');expect(menu).to_be_visible();expect(menu.get_by_role('menuitem').first).to_be_focused()
 box=menu.bounding_box();assert box['y']+box['height']<=more.bounding_box()['y'] and box['x']>=8 and box['x']+box['width']<=422
 panel.keyboard.press('End');expect(menu.get_by_role('menuitem',name='退出',exact=True)).to_be_focused();panel.keyboard.press('Escape');expect(menu).not_to_be_visible();expect(more).to_be_focused();panel.evaluate('CSS.supports=window.savedSupports')
 more.click();expect(menu).to_be_visible();panel.locator('nav').click(position={'x':250,'y':1});expect(menu).not_to_be_visible()
 more.focus();panel.keyboard.press('ArrowLeft');expect(ahrefs).to_be_focused();panel.keyboard.press('Home');expect(bar.get_by_role('button',name='打开 Markdown')).to_be_focused()
 page=context.new_page();page.goto(gsc_url+'date');page.bring_to_front();expect(gsc).to_have_attribute('aria-disabled','false');expect(gsc).to_have_class(re.compile('collector-ready'));expect(gsc.locator('img')).to_have_css('filter','none')
 initial=list(reads)
 # Visible DOM, not just the host, controls availability. A mutation re-enables it without navigating.
 page.locator('tbody').evaluate("el=>{window.savedRows=el.innerHTML;el.innerHTML=''}");expect(gsc).to_have_attribute('aria-disabled','true')
 page.locator('tbody').evaluate('el=>el.innerHTML=window.savedRows');expect(gsc).to_have_attribute('aria-disabled','false');assert reads==initial and not writes
 # Daily first, pages second: same-resource data merges, no automatic save.
 panel.evaluate("document.querySelector('[aria-label=\"智能识别 GSC\"]').click()")
 expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_disabled()
 page.goto(gsc_url+'page');page.bring_to_front();expect(gsc).to_have_attribute('aria-disabled','false');panel.evaluate("document.querySelector('[aria-label=\"智能识别 GSC\"]').click()")
 expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert not writes
 # Long preview scrolls while the bottom bar stays put.
 before=bar.bounding_box();panel.locator('main').evaluate('el=>el.scrollTop=el.scrollHeight');assert bar.bounding_box()==before
 daily_before=worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');return draft.gsc.gsc.daily}")
 page.goto(gsc_url+'date'+'&page=example.test%2Fone');page.bring_to_front();expect(gsc).to_have_attribute('aria-disabled','true');assert worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');return draft.gsc.gsc.daily}")==daily_before
 page.goto('https://app.ahrefs.com/dashboard?tab=overview');page.bring_to_front();expect(gsc).to_have_attribute('aria-disabled','true');expect(ahrefs).to_have_attribute('aria-disabled','false')
 initial=list(reads);page.locator('#test-OrgKeywordsCurrent').evaluate("el=>el.textContent='—'");expect(ahrefs).to_have_attribute('aria-disabled','true');page.locator('#test-OrgKeywordsCurrent').evaluate("el=>el.textContent='28'");expect(ahrefs).to_have_attribute('aria-disabled','false');assert reads==initial
 panel.evaluate("document.querySelector('[aria-label=\"识别 Ahrefs\"]').click()")
 expect(panel.get_by_role('region',name='Ahrefs 指标').get_by_role('button',name='确认保存 1 个域名')).to_be_enabled();assert not writes
 page.goto('https://example.test/article');page.bring_to_front();expect(ahrefs).to_have_attribute('aria-disabled','true');expect(gsc).to_have_attribute('aria-disabled','true')
 page.locator('#selection').evaluate('el=>{const r=document.createRange();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r)}')
 for name,field in [('Note：添加笔记','想法内容')]:
  page.bring_to_front();panel.evaluate('(name)=>document.querySelector(`[aria-label="${name}"]`).click()',name);expect(panel.get_by_label(field,exact=True)).to_have_value('');panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label(field,exact=True)).to_have_value(re.compile('保留提示词原文'));panel.get_by_label(field,exact=True).fill('Keep '+name)
 # Returning never replaces an existing type-specific draft.
 page.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"Note：添加笔记\"]').click()");expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记')
 page.bring_to_front();expect(panel.get_by_role('button',name='Prompt：添加提示词')).to_have_attribute('aria-disabled','false');panel.evaluate("document.querySelector('[aria-label=\"Prompt：添加提示词\"]').click()");expect(panel.get_by_label('粘贴原始内容',exact=True)).to_have_value('');panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('粘贴原始内容',exact=True)).to_have_value(re.compile('保留提示词原文'));panel.get_by_role('button',name='识别',exact=True).click();expect(panel.get_by_label('正文',exact=True)).to_have_value('保留提示词原文');assert not writes
 bar.get_by_role('button',name='打开 Markdown').click();md_selected=panel.locator('.md-views button[aria-pressed="true"]');md_selected.hover();expect(md_selected).to_have_css('background-color','rgb(237, 237, 238)');expect(md_selected).to_have_css('color','rgb(23, 23, 23)');source=panel.get_by_label('原始 Markdown',exact=False);source.fill('# Keep MD')
 bar.get_by_role('button',name='Note：添加笔记').evaluate('el=>el.click()');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记')
 bar.get_by_role('button',name='打开 Markdown').click();expect(source).to_have_value('# Keep MD')
 more.click();expect(menu).to_be_visible();expect(menu.get_by_role('menuitem',name='月收入',exact=True)).to_have_count(0);panel.keyboard.press('Escape');navigate(panel,'收入');expect_tool(panel,'收入');expect(menu).not_to_be_visible()
 more.click();panel.once('dialog',lambda dialog:dialog.dismiss());menu.get_by_role('menuitem',name='退出',exact=True).click();expect(bar).to_be_visible()
 # Opening Note on an ungranted host succeeds; explicit reading explains activeTab.
 context.route('https://ungranted.test/**',lambda route:route.fulfill(content_type='text/html',body='<html><body>Untrusted fixture</body></html>'))
 page.goto('https://ungranted.test/');page.bring_to_front();before_missing=list(reads)
 panel.evaluate("document.querySelector('[aria-label=\"Note：添加笔记\"]').click()")
 expect(panel.get_by_label('想法内容',exact=True)).to_be_visible()
 expect(panel.get_by_label('目标网站',exact=True)).to_have_value('')
 panel.get_by_label('目标网站',exact=True).select_option('1')
 expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记')
 expect(panel.get_by_role('alert')).to_have_count(0);panel.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(panel.get_by_role('alert')).to_contain_text('当前网页尚未授权');expect(panel.get_by_role('alert')).to_contain_text('工具栏')
 expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记');assert reads==before_missing and not writes
 panel.get_by_role('button',name='关闭提示',exact=True).evaluate('el=>el.click()')
 # Dismiss a stale capture without replacing the open Note draft or calling the API.
 worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'stale',title:'Recharge / Subscription — reference',mode:'note',text:'Stale text',url:'https://example.test/old'}})")
 pending=panel.get_by_label('待载入内容',exact=True);expect(pending).to_be_visible();assert pending.bounding_box()['height']<=44
 expect(pending).to_have_css('background-color','rgba(0, 0, 0, 0)');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记')
 panel.get_by_role('button',name='移除待载入内容',exact=True).click();expect(pending).to_have_count(0)
 assert worker.evaluate("async()=>!(await chrome.storage.local.get('pendingCapture')).pendingCapture")
 expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep Note：添加笔记');assert reads==before_missing and not writes
 worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'preview',title:'Reference article · example.test',mode:'note',text:'New reference',url:'https://example.test/new'}})");expect(pending).to_be_visible()

 panel.screenshot(path='/tmp/domain-extension-quickbar.png');panel.set_viewport_size({'width':320,'height':600});expect(bar).to_have_class(re.compile('icons-only'));panel.screenshot(path='/tmp/domain-extension-quickbar-icons.png');assert not errors,errors;assert not writes
 context.close()
http.shutdown();print('Quickbar MV3 passed: fixed five icon/label actions, 320/360/390/430/640px single row, keyboard More, event-driven readiness without API reads, daily-first GSC merge, filtered GSC disabled, Ahrefs preview, isolated drafts, readable hover/press/busy selection, dismissible compact capture and logout cancel')
