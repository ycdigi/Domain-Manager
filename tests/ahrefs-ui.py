"""Exercise the actual MV3 reader and local no-request gate with isolated fixtures."""
import json,tempfile,pathlib,shutil,threading,subprocess,re
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
ROOT=pathlib.Path(__file__).resolve().parents[1]
reads=[];writes=[];latest=None
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def respond(self):
  global latest
  body=json.loads(self.rfile.read(int(self.headers['Content-Length']))) if self.command=='POST' else None
  if self.path=='/api/login':data={'token':'fixture'}
  elif self.path=='/api/websites?view=extension':data=[{'id':1,'domains':['example.test']}]
  elif self.path=='/api/extension-catalog?kind=domains':data=[{'id':7,'domain':'example.test'}]
  elif self.path.startswith('/api/domain-seo'):
   if self.command=='GET':reads.append(self.path);data=[{'domain_id':7,'domain':'example.test','latest':latest}]
   else:
    import datetime
    writes.append(body);item=body['items'][0];latest={'organic_keywords':item['metrics']['organic_keywords'],'saved_at':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')};data=[{'domain_id':7,'domain':'example.test','latest':latest,'reason':'saved'}]
  else:data={'website':{'id':1,'name':'Example'},'domains':[],'tasks':[]}
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps({'status':200,'data':data}).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_port)
reader=subprocess.check_output(['node','--input-type=module','-e',"import {transformSync} from 'esbuild';import fs from 'node:fs';process.stdout.write(transformSync(fs.readFileSync('extension/src/ahrefs-reader.ts','utf8'),{loader:'ts',format:'iife',globalName:'AhrefsReader'}).code)"],cwd=ROOT,text=True)
def card(domain,keywords=28,loaded=True,mode='subdomains',target=None):
 link='/site-explorer/overview?mode='+mode+'&volume_type=monthly&target='+(target or domain+'%2F')
 values='<span id="test-DomainRatingCurrent">3</span><span id="test-RefDomainsCurrent">1.1K</span><span id="test-OrgTrafficCurrent">404</span><span id="test-OrgKeywordsCurrent">'+str(keywords)+'</span>' if loaded else ''
 return '<section><h3><a href="'+link+'">'+domain+'</a></h3><a href="/site-explorer/organic-keywords?target='+domain+'">Organic keywords</a>'+values+'<div id="test-HealthScore">Health Score <a href="/site-audit/1/overview">60</a></div><svg><text>99999</text></svg></section>'
def fixture(keywords=28):return '<html><body>'+card('www.example.test',keywords)+card('lazy.test',loaded=False)+card('path.test',target='path.test%2Fblog%2F')+card('wrong.test',mode='exact')+'</body></html>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
 unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked);manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
 context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':1000})
 context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=fixture()))
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker');panel=context.new_page();panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html')
 errors=[];panel.on('pageerror',lambda error:errors.append(str(error)))
 panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click()
 navigate(panel,'录入');panel.get_by_label('录入内容').select_option('ahrefs');expect(panel.get_by_label('目标网站')).to_have_count(0);assert not reads and not writes
 page=context.new_page();page.goto('https://app.ahrefs.com/dashboard?tab=overview');page.add_script_tag(content=reader);captured=page.evaluate('AhrefsReader.readAhrefsPage()');assert len(captured['items'])==1 and len(captured['skipped'])==3,captured;assert captured['items'][0]['metrics']==dict(dr=3,referring_domains=1100,organic_traffic=404,organic_keywords=28,health_score=60,crawl_status=None)
 page.set_content(fixture().replace('>3</span>','>0.5</span>'));assert page.evaluate('AhrefsReader.readAhrefsPage().items[0].metrics.dr')==0.5
 page.set_content(fixture())
 # No activeTab grant or Ahrefs host permission: denied access must stop before reading D1.
 scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True)
 assert not panel.evaluate("chrome.permissions.contains({origins:['https://app.ahrefs.com/*']})")
 panel.evaluate("()=>{window.requestedOrigins=[];chrome.permissions.request=async request=>{window.requestedOrigins.push(request.origins);return false}}")
 page.bring_to_front();expect(panel.get_by_role('contentinfo').get_by_role('button',name='识别 Ahrefs',exact=True)).to_have_count(0)
 panel.evaluate("document.querySelector('[aria-label=\"更多操作\"]').click()")
 expect(panel.get_by_role('menuitem',name='允许读取 Ahrefs',exact=True)).to_be_visible()
 panel.get_by_role('menuitem',name='允许读取 Ahrefs',exact=True).evaluate('el=>el.click()')
 expect(panel.get_by_role('alert')).to_contain_text('未允许读取 Ahrefs');assert not reads and not writes
 panel.get_by_role('button',name='关闭提示',exact=True).evaluate('el=>el.click()');panel.evaluate('window.requestedOrigins=[]')
 page.bring_to_front();navigate(panel,'录入',preserve_page=True);panel.get_by_label('录入内容').select_option('ahrefs');panel.evaluate("document.querySelector('[aria-label=\"Ahrefs 指标\"] button').click()")
 expect(scope.get_by_role('alert')).to_contain_text('未允许读取 Ahrefs')
 assert panel.evaluate('window.requestedOrigins')==[['https://app.ahrefs.com/*']]
 assert not reads and not writes
 # Headless cannot accept Chrome's native bubble. Reopen the same fixture profile with
 # only Ahrefs granted for real injection; the ungranted/denied path above stays covered.
 context.close();manifest['host_permissions'].append('https://app.ahrefs.com/*');(unpacked/'manifest.json').write_text(json.dumps(manifest))
 context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':1000})
 context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=fixture()))
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker');panel=context.new_page();panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html');panel.on('pageerror',lambda error:errors.append(str(error)))
 navigate(panel,'录入');expect(panel.get_by_label('录入内容')).to_have_value('ahrefs');scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True)
 page=context.new_page();page.goto('https://app.ahrefs.com/dashboard?tab=overview');page.bring_to_front()
 try:expect(scope.get_by_role('button',name='确认保存 1 个域名')).to_be_enabled()
 except Exception:
  print('Ahrefs capture state:',scope.inner_text());print('Granted:',panel.evaluate("chrome.permissions.contains({origins:['https://app.ahrefs.com/*']})"));raise
 assert len(reads)==0 and not writes
 # Failed rereads preserve the previous reviewable batch and never query D1.
 panel.evaluate("chrome.permissions.request=async()=>false");page.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"Ahrefs 指标\"] button').click()")
 expect(scope.get_by_role('alert')).to_contain_text('未允许读取 Ahrefs');expect(scope.get_by_role('button',name='确认保存 1 个域名')).to_be_enabled();expect(scope.locator('tbody tr')).to_have_count(1);assert len(reads)==0 and not writes
 panel.evaluate("chrome.permissions.request=async()=>true")
 assert scope.locator('tbody tr').first.locator('td').last.inner_text()=='28'
 panel.get_by_role('button',name='关闭提示',exact=True).evaluate('el=>el.click()')
 for width in [320,360,430,640]:
  panel.set_viewport_size({'width':width,'height':900});expect(panel.get_by_role('toolbar',name='快捷工具')).not_to_have_class(re.compile('icons-only'));assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  assert len(set(panel.get_by_role('navigation',name='收集入口').locator('button:visible').evaluate_all('(nodes)=>nodes.map(n=>Math.round(n.getBoundingClientRect().top))')))==1
  kind=panel.get_by_label('录入内容',exact=True);help=panel.get_by_role('button',name='Ahrefs 更新规则',exact=True)
  expect(panel.locator('label[for="quick-kind"]')).to_have_class('sr-only')
  kind_box=kind.bounding_box();help_box=help.bounding_box();assert kind_box['x']+kind_box['width']<=help_box['x'] and abs(kind_box['y']-help_box['y'])<1,(width,kind_box,help_box)
  for header in scope.locator('thead th').all():
   expect(header).to_have_css('white-space','nowrap')
   assert header.evaluate('el=>el.scrollWidth<=el.clientWidth'),(width,header.inner_text())
  heading=scope.locator('.field-heading');expect(heading).to_contain_text('采集于 ');expect(scope.locator('p.data-source')).to_have_count(0)
  boxes=heading.locator('h2,.hint,button').evaluate_all('nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}})')
  expect(heading.locator('h2')).to_have_count(0);assert len(boxes)==2 and boxes[0]['right']<=boxes[1]['left'] and max(box['top'] for box in boxes)<min(box['bottom'] for box in boxes),(width,boxes)
 panel.set_viewport_size({'width':430,'height':1000});panel.screenshot(path='/tmp/domain-ahrefs-capture-heading.png',full_page=True)
 scope.get_by_role('button',name='确认保存 1 个域名').click();expect(scope.get_by_role('status')).to_contain_text('已保存 1 个域名');assert len(writes)==1 and writes[0]['items'][0]['domain_id']==7 and writes[0]['items'][0]['domain']=='example.test'
 for keywords,message in [(28,'关键词未变'),(29,'未超过 15 天')]:
  page.set_content(fixture(keywords));page.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"Ahrefs 指标\"] button').click()");expect(scope.get_by_role('button',name='读取 Ahrefs 当前页')).to_be_enabled();expect(scope.get_by_role('region',name='Ahrefs 预览')).to_have_count(0);scope.locator('details').evaluate('el=>el.open=true');expect(scope.get_by_text(message,exact=False)).to_be_visible();expect(scope.get_by_role('button',name='确认保存 0 个域名')).to_have_count(0);assert len(reads)==0 and len(writes)==1
  expect(scope.locator('tbody tr')).to_have_count(0)
 panel.reload();expect(panel.get_by_label('录入内容')).to_have_value('ahrefs');page.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"Ahrefs 指标\"] button').click()");expect(scope.get_by_role('button',name='读取 Ahrefs 当前页')).to_be_enabled();scope.locator('details').evaluate('el=>el.open=true');expect(scope.get_by_text('未超过 15 天',exact=False)).to_be_visible();assert len(reads)==0 and len(writes)==1
 panel.screenshot(path='/tmp/domain-ahrefs-plugin.png',full_page=True);assert not errors,errors
 context.close()
http.shutdown();print('Ahrefs MV3 passed: denied optional host access without API reads, granted injection, DOM current metrics, lazy/scope/path rejection, domain matching, preview before save, persistent local 15-day/keywords no-request gate, 320/430/640px')
