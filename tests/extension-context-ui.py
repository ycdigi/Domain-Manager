"""Website context and tool drafts in isolated MV3 profiles with local fixture APIs."""
import json,pathlib,shutil,tempfile,threading,re,sys,traceback,time
from datetime import datetime,timezone,timedelta
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
ROOT=pathlib.Path(__file__).resolve().parents[1]
reads=[];writes=[];created=[];unfavorited=False;gsc_saved_at=None;search_history=[];income_history=[];renewal_domains=None
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def do_PATCH(self):self.respond()
 def respond(self):
  global unfavorited,gsc_saved_at
  path=self.path
  if self.command!='GET':
   body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
   if path!='/api/login':writes.append((path,body))
  else:reads.append(path)
  if path=='/api/login':data={'token':'fixture'}
  elif path=='/api/websites?view=extension':data=[{'id':1,'domains':['example.test'],'stage':'增长'},{'id':2,'domains':['second.test'],'stage':'验证'}]+created
  elif path=='/api/websites' and self.command=='POST':created.append({'id':3,'domains':[body['domain']['domain']]});data={'website':{'id':3},'domains':[{'id':9,'domain':body['domain']['domain'],'website_id':3}]}
  elif path=='/api/domains' and self.command=='POST':data={'id':9,'website_id':body['website_id'],'domain':body['domain']}
  elif path=='/api/domains/sync' and self.command=='POST':
   data=[]
   for item in body['items']:
    current=next((row for row in renewal_domains if row['domain'].lower().rstrip('.')==item['domain']),None) if renewal_domains is not None else None
    changes=item['changes']
    if current and all(current.get(key)==value for key,value in changes.items()):status='unchanged'
    elif current and (not item.get('id') or current['id']!=item['id'] or any(current.get(key) not in [value,changes[key]] for key,value in item.get('expected',{}).items())):status='conflict'
    elif current:current.update(changes);status='updated'
    else:
     website_id=max([row['id'] for row in created] or [2])+1
     created.append(dict(id=website_id,domains=[item['domain']],stage='待评估'))
     current=dict(id=max([row['id'] for row in renewal_domains] or [0])+1,domain=item['domain'],website_id=website_id,is_primary=1,domain_role='主域名',status='离线',service_type='网站',**changes);renewal_domains.append(current);status='created'
    data.append(dict(domain=item['domain'],status=status,record=current,website_created=status=='created',message='数据库资料已变化，请刷新后核对；未覆盖' if status=='conflict' else ''))
  elif re.fullmatch('/api/websites/[0-9]+',path) and self.command=='PATCH' and body.get('lifecycle')=='stopped':
   website_id=int(path.split('/')[-1])
   if renewal_domains is not None:
    for row in renewal_domains:
     if row.get('website_id')==website_id:row['website_lifecycle']='stopped'
   data=dict(id=website_id,lifecycle='stopped')
  elif self.command=='POST' and path.endswith('/top-pages'):
   gsc_saved_at=datetime.now(timezone.utc).isoformat();data={**body,'gsc_saved_at':gsc_saved_at}
  elif path.endswith('/site-search') and self.command=='POST':
   saved=datetime.now(timezone.utc);data={'saved':True,'next_update_at':(saved+timedelta(days=20,milliseconds=1)).isoformat(),'history':[{**body,'id':1,'saved_at':saved.isoformat(),'scope':json.dumps(['https://www.google.com',body['query'],'','','','','',''],separators=(',',':'))}]}
  elif path.endswith('/site-search'):data=search_history if '/1/' in path else []
  elif path.startswith('/api/prompts/'):
   unfavorited=True;data=dict(id=21,title='Last favorite',category_name=None,category_id=None,content='favorites last raw',is_favorite=0,created_at='2026-12-01',updated_at='2026-12-01')
  elif path=='/api/extension-catalog?kind=domains':data=renewal_domains if renewal_domains is not None else [{'id':7,'domain':'example.test','website_id':1}]
  elif path=='/api/extension-catalog?kind=accounts':data=[{'id':1,'name':'GH','provider':'github','status':'正常'}]
  elif path=='/api/extension-catalog?kind=resources':data=[]
  elif path=='/api/extension-catalog?kind=missing-github':data=[{'id':1,'name':'Example','domain':'example.test'},{'id':2,'name':'Second','domain':'second.test'}]
  elif path=='/api/extension-catalog?kind=adsense':data=[{'id':3,'name':'AdSense A'},{'id':4,'name':'AdSense B'}]
  elif path.startswith('/api/adsense/income') or path.endswith('/income?view=extension'):data=income_history if '/1/' in path else []
  elif path.startswith('/api/domain-seo'):data=[{'domain_id':7,'domain':'example.test','latest':None}]
  elif path.startswith('/api/prompts?'):
   revision=('b' if unfavorited else 'a')*64;unchanged='revision='+revision in path;items=[dict(id=1,title='First favorite',category_name=None,category_id=None,content='favorites first raw',is_favorite=1,created_at='2026-12-01',updated_at='2026-12-01'),dict(id=21,title='Last favorite',category_name=None,category_id=None,content='favorites last raw',is_favorite=0 if unfavorited else 1,created_at='2026-12-01',updated_at='2026-12-01')];data=dict(revision=revision,unchanged=unchanged,**({} if unchanged else dict(items=items)))
  elif path.endswith('extension-context?view=gsc'):data={'gsc_saved_at':gsc_saved_at}
  else:
   site_id=2 if '/2/' in path else 1;assets=[row for row in renewal_domains or [] if row.get('website_id')==site_id]
   data={'website':{'id':site_id,'name':'Second' if '/2/' in path else 'Example','lifecycle':assets[0].get('website_lifecycle','active') if assets else 'active','stage':'增长','platform':'其他','ownership':'未分类','gsc_connected':'未知','adsense_connected':'未知','next_action':None,'next_action_status':'待做','gsc_saved_at':gsc_saved_at},'domains':assets,'tasks':[],'gsc':None}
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

@contextmanager
def fixture(p,delay_init=False,saved_at=None,legacy_menu=False,permission_gesture=False):
 global unfavorited,gsc_saved_at
 gsc_saved_at=saved_at
 reads.clear();writes.clear();created.clear();unfavorited=False
 with tempfile.TemporaryDirectory(prefix='domain-context-test-') as tmp:
  unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked)
  manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*','https://search.google.com/*','https://app.ahrefs.com/*','https://example.test/*','https://second.test/*','https://www.perplexity.ai/*','https://perplexity.ai/*','https://www.google.com/*','https://www.dynadot.com/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
  context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':900})
  if legacy_menu:context.add_init_script("delete HTMLButtonElement.prototype.commandForElement;delete HTMLElement.prototype.focusGroup;delete ToggleEvent.prototype.source;const supports=CSS.supports.bind(CSS);CSS.supports=(...args)=>args[0]==='position-area'?false:supports(...args)")
  context.route('https://search.google.com/**',lambda route:route.fulfill(content_type='text/html',body=gsc_fixture('breakdown=date' in route.request.url).replace('example.test','second.test' if 'second.test' in route.request.url else 'example.test')))
  context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=ahrefs_fixture()))
  context.route('https://second.test/**',lambda route:route.fulfill(content_type='text/html',body='<p>Second site</p>'))
  context.route('https://example.test/**',lambda route:route.fulfill(content_type='text/html',body='<html><head><meta charset="UTF-8"><title>Example title</title></head><body><pre id="selection">运营.检查页面\n保留提示词原文</pre></body></html>'))
  worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
  page=context.new_page();panel=context.new_page();errors=[];panel.on('pageerror',lambda e:errors.append(str(e)))
  if delay_init:
   deadline=time.monotonic()+5
   while not worker.evaluate("Boolean(globalThis.chrome?.storage?.local)"):
    assert time.monotonic()<deadline,'MV3 storage not ready'
    time.sleep(0.01)
   worker.evaluate("()=>{globalThis.realGet=chrome.storage.local.get.bind(chrome.storage.local);globalThis.initRead=new Promise(resolve=>globalThis.initStarted=resolve);globalThis.initGate=new Promise(resolve=>globalThis.releaseInit=resolve);chrome.storage.local.get=async(...args)=>{globalThis.initStarted();await globalThis.initGate;return globalThis.realGet(...args)}}")
  panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html')
  if delay_init:
   expect(panel.get_by_label('服务地址',exact=True)).to_be_disabled();worker.evaluate('async()=>{await globalThis.initRead;chrome.storage.local.get=globalThis.realGet;globalThis.releaseInit()}')
  if permission_gesture:
   panel.evaluate("""service=>{const contains=chrome.permissions.contains.bind(chrome.permissions),request=chrome.permissions.request.bind(chrome.permissions);let gesture=false;document.addEventListener('click',()=>{gesture=true;setTimeout(()=>gesture=false,0)},true);chrome.permissions.contains=async options=>{if(options.origins?.includes(service+'/*')){await new Promise(resolve=>setTimeout(resolve,30));return false}return contains(options)};chrome.permissions.request=options=>{if(!gesture)return Promise.reject(new Error('permission request lost user gesture'));return request(options)}}""",origin)
  panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();expect_tool(panel,'MD');navigate(panel,'网站');panel.get_by_label('目标网站',exact=True).select_option('1')
  try:
   yield context,worker,panel,page
   assert not errors,errors
  finally:context.close()

def picker(panel):return panel.get_by_label('目标网站',exact=True)
def nav(panel,label):navigate(panel,label)
def visit(page,domain='example.test',mode='page'):
 page.goto(gsc_url.replace('example.test',domain)+mode);page.bring_to_front()
def collect(panel):resume_gsc_observer(panel);panel.get_by_role('button',name='读取当前 GSC 页面',exact=True).evaluate('el=>el.click()')

def follow(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  picker(panel).select_option('1')
  visit(page,'second.test','date');expect(picker(panel)).to_have_value('1')
  page.locator('body').evaluate("el=>el.append(document.createTextNode('loaded'))");expect(picker(panel)).to_have_value('1')
  visit(page,'example.test');expect(picker(panel)).to_have_value('1')
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  page.goto('https://second.test/article');page.bring_to_front();expect_tool(panel,'网站');expect(picker(panel)).to_have_value('2')
  context.route('https://unknown.test/**',lambda route:route.fulfill(content_type='text/html',body='<p>Unknown</p>'))
  page.goto('https://unknown.test/');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'网站',preserve_page=True);expect(picker(panel)).to_have_value('');expect(panel.get_by_role('img',name='当前页面未匹配网站',exact=True)).to_be_visible();expect(panel.get_by_text('当前网页未授权',exact=True)).to_have_count(0)
  assert not writes

def gsc_isolation(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel)
  expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2)
  visit(page,mode='date');expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel)
  expect(panel.get_by_role('button',name='保存 GSC 记录')).to_be_enabled()
  picker(panel).select_option('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0)
  picker(panel).select_option('1');expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled()
  visit(page,'second.test','date');expect(picker(panel)).to_have_value('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0)
  expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_disabled()
  visit(page,'example.test');expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  panel.reload();expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible();assert not writes

def income_scopes(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'收入');scope=panel.get_by_label('收入主体',exact=True)
  amount=panel.get_by_label('收入金额',exact=True);expect(amount).to_be_enabled();amount.fill('12');panel.get_by_label('收入来源',exact=True).fill('Affiliate');panel.get_by_label('统计月份',exact=True).fill('2026-11')
  scope.select_option('adsense');account=panel.get_by_label('AdSense 账号',exact=True);account.select_option('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('')
  panel.get_by_label('美元金额',exact=True).fill('21');panel.get_by_label('统计月份',exact=True).fill('2026-11')
  scope.select_option('website');expect(amount).to_have_value('12');expect(panel.get_by_label('收入来源',exact=True)).to_have_value('Affiliate')
  scope.select_option('adsense');expect(account).to_have_value('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('21')
  account.select_option('4');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('');account.select_option('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('21')
  confirmed=panel.get_by_label('已确认收入主体、月份和金额口径');confirmed.check();panel.get_by_label('美元金额',exact=True).fill('22');expect(confirmed).not_to_be_checked()
  confirmed.check();panel.get_by_role('button',name='读取已有值并预览',exact=True).click();expect(panel.get_by_role('button',name='确认保存',exact=True)).to_be_visible();confirmed.uncheck();expect(panel.get_by_role('button',name='确认保存',exact=True)).to_have_count(0)
  nav(panel,'MD');nav(panel,'收入');expect(account).to_have_value('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('22');assert not writes
  scope.select_option('website');picker(panel).select_option('2');expect(amount).to_have_value('');amount.fill('33');nav(panel,'MD');nav(panel,'网站');picker(panel).select_option('1');nav(panel,'收入');expect(amount).to_have_value('12');picker(panel).select_option('2');expect(amount).to_have_value('33')

def maintenance_kinds(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'维护');kind=panel.get_by_label('维护用途',exact=True);url=panel.get_by_label('新的维护地址',exact=True);expect(url).to_be_enabled();url.fill('https://github.com/acme/project')
  kind.select_option('wordpress');expect(url).to_have_value('');url.fill('https://example.test/wp-admin/')
  kind.select_option('github');expect(url).to_have_value('https://github.com/acme/project')
  picker(panel).select_option('2');expect(url).to_have_value('');picker(panel).select_option('1');expect(url).to_have_value('https://github.com/acme/project')
  nav(panel,'MD');nav(panel,'维护');expect(url).to_have_value('https://github.com/acme/project');assert not writes

def ahrefs_restore(p):
 with fixture(p) as (context,worker,panel,page):
  page.goto('https://app.ahrefs.com/dashboard?tab=overview');page.bring_to_front();button=panel.get_by_role('button',name='读取 Ahrefs 当前页',exact=True);expect(button).to_be_enabled();button.evaluate('el=>el.click()')
  rows=panel.get_by_role('region',name='Ahrefs 指标').locator('tbody tr');expect(rows).to_have_count(1)
  nav(panel,'MD');nav(panel,'录入');expect(rows).to_have_count(1)
  before=list(reads);panel.reload();expect(rows).to_have_count(1);assert reads==before and not writes

def draft_failure(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'录入');panel.get_by_label('录入内容').select_option('note');field=panel.get_by_label('想法内容',exact=True);field.fill('Draft A')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failDraft=true;chrome.runtime.sendMessage=message=>message.type==='DRAFT'&&window.failDraft?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('Draft A latest');visit(page,'second.test');expect(panel.get_by_role('alert')).to_be_visible();expect(picker(panel)).to_have_value('1');expect(field).to_have_value('Draft A latest')
  panel.evaluate('window.failDraft=false');panel.keyboard.press('Escape');panel.get_by_role('button',name=re.compile('使用当前网站')).evaluate('el=>el.click()');expect(picker(panel)).to_have_value('2');expect(field).to_have_value('')
  picker(panel).select_option('1');expect(field).to_have_value('Draft A latest');assert not writes

def prompt_restore(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'提示词');search=panel.get_by_role('searchbox',name='搜索提示词');search.fill('raw query');expect(panel.get_by_text('没有匹配的提示词',exact=True)).to_be_visible()
  before=list(reads);search.fill('favorites first raw');expect(panel.locator('.prompt-list tbody tr')).to_have_count(1);assert reads==before
  search.fill('raw query');nav(panel,'MD');nav(panel,'提示词');expect(search).to_have_value('raw query');expect(panel.get_by_text('没有匹配的提示词',exact=True)).to_be_visible();assert len(reads)==len(before)+1 and 'revision=' in reads[-1]
  panel.reload();expect_tool(panel,'MD');nav(panel,'提示词');expect(search).to_have_value('raw query');expect(panel.get_by_text('没有匹配的提示词',exact=True)).to_be_visible();assert not writes

def counts_source(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'录入');panel.get_by_text('识别内容数量',exact=True).click()
  context.route(origin+'/wp-admin/**',lambda route:route.fulfill(content_type='text/html',body='<ul class="subsubsub"><li class="publish"><span class="count">(123)</span></li></ul>'))
  page.goto(origin+'/wp-admin/edit.php');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'录入',preserve_page=True);panel.get_by_label('目标网站',exact=True).evaluate("el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))}");expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');panel.get_by_text('识别内容数量',exact=True).click();panel.get_by_role('button',name='读取 WordPress 已发布数',exact=True).evaluate('el=>el.click()')
  apply=panel.get_by_role('button',name='检查后带入数量',exact=True);expect(apply).to_be_visible();expect(apply).to_be_disabled()
  panel.get_by_label('已核对来源归属').check();apply.click();expect(panel.get_by_label('文章数量',exact=True)).to_have_value('123');assert not writes

def stale_capture(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel);expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.pauseCapture=true;chrome.runtime.sendMessage=async message=>{if(message.type==='CAPTURE_GSC'&&window.pauseCapture){window.pauseCapture=false;await new Promise(resolve=>window.releaseCapture=resolve)}return window.realSend(message)}}")
  panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(picker(panel)).to_be_disabled();visit(page,'second.test');expect(picker(panel)).to_have_value('1')
  panel.evaluate('window.releaseCapture()');expect(panel.get_by_role('alert')).to_contain_text('页面已变化');expect(picker(panel)).to_have_value('2');expect(panel.locator('.gsc-url a[href^="https://second.test/"]')).to_have_count(2)
  panel.keyboard.press('Escape');visit(page);expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible();assert not writes

def windows(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1')
  own=worker.evaluate('chrome.windows.getLastFocused().then(value=>value.id)')
  other=worker.evaluate('(url)=>chrome.windows.create({url,focused:true})',gsc_url.replace('example.test','second.test')+'page')
  expect(picker(panel)).to_have_value('1');navigate(panel,'GSC',preserve_page=True)
  expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(panel.locator('.gsc-url a[href^="https://example.test/"]')).to_have_count(2);assert not writes
  worker.evaluate('(id)=>chrome.windows.remove(id)',other['id']);worker.evaluate('(id)=>chrome.windows.update(id,{focused:true})',own)

def pending_race(p):
 with fixture(p) as (context,worker,panel,page):
  worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'old',mode:'note',title:'Old',text:'Old text',url:'https://example.test/'}})")
  expect(panel.get_by_role('button',name='载入收集内容',exact=True)).to_be_visible()
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async message=>{if(message.type==='CONSUME_CAPTURE')await new Promise(resolve=>window.releaseConsume=resolve);return window.realSend(message)}}")
  panel.get_by_role('button',name='载入收集内容',exact=True).click();expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Old text\n\n来源：https://example.test/')
  worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'new',mode:'note',title:'New',text:'New text',url:'https://example.test/'}})")
  expect(panel.get_by_text('New',exact=True)).to_be_visible();panel.evaluate('window.releaseConsume()');expect(panel.get_by_role('button',name='移除待载入内容',exact=True)).to_be_enabled()
  expect(panel.get_by_text('New',exact=True)).to_be_visible();expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Old text\n\n来源：https://example.test/');assert not writes

def created_site(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'录入');panel.get_by_label('录入内容').select_option('website')
  for label,value in [('网站名称','New site'),('域名','new.test'),('注册商','Registrar'),('注册日期','2026-01-01'),('到期日期','2027-01-01')]:panel.get_by_label(label,exact=True).fill(value)
  panel.get_by_role('button',name='保存',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('已保存');panel.get_by_label('录入内容').select_option('metrics');expect(picker(panel)).to_have_value('3');expect(picker(panel).locator('option[value="3"]')).to_have_text('new.test')
  assert len(writes)==1 and writes[0][0]=='/api/websites'

def favorite_last(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'提示词');panel.get_by_role('searchbox',name='搜索提示词').fill('favorites');panel.get_by_role('button',name='只看收藏',exact=True).click();expect(panel.locator('.prompt-list tbody tr')).to_have_count(2);panel.get_by_role('button',name='未分类 · Last favorite',exact=True).click()
  panel.get_by_role('button',name='取消收藏：未分类 · Last favorite',exact=True).click();expect(panel.get_by_role('button',name='未分类 · First favorite',exact=True)).to_be_visible();expect(panel.locator('.prompt-list tbody tr')).to_have_count(1);expect(panel.get_by_label('提示词原文',exact=True)).to_have_count(0)
  assert writes==[('/api/prompts/21',{'is_favorite':False})]

def save_target(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1');nav(panel,'录入');panel.get_by_label('录入内容').select_option('note');panel.get_by_label('想法内容',exact=True).fill('Save to A')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async message=>{if(message.type==='API'&&message.method==='POST')await new Promise(resolve=>window.releaseSave=resolve);return window.realSend(message)}}")
  panel.get_by_role('button',name='保存',exact=True).click();expect(picker(panel)).to_be_disabled();visit(page,'second.test');expect(picker(panel)).to_have_value('1');panel.evaluate('window.releaseSave()');expect(picker(panel)).to_have_value('2');expect_tool(panel,'GSC');expect(panel.get_by_role('button',name='Note：添加笔记',exact=True)).to_be_enabled();panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('')
  assert writes==[('/api/websites/1/ai-notes',{'kind':'想法说明','content':'Save to A'})]
  visit(page);expect(picker(panel)).to_have_value('1');expect_tool(panel,'GSC');expect(panel.get_by_role('button',name='Note：添加笔记',exact=True)).to_be_enabled();panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('')

def legacy(p):
 with fixture(p) as (context,worker,panel,page):
  worker.evaluate("chrome.storage.local.set({toolDrafts:{'income:1':{scope:'website',account_id:'',income_month:'2026-11',source:'Affiliate',currency:'USD',amount:'17',raw:'Old A',confirmed:true},'income:2':{scope:'adsense',account_id:'3',income_month:'2026-11',source:'Affiliate',currency:'USD',amount:'27',raw:'Old Adsense',confirmed:true},'renewal:1':{id:'7',raw:'Domain A draft',expiry_date:'2028-01-01',domains:{}},'renewal:2':{id:'8',raw:'Domain B draft',expiry_date:'2029-01-01',domains:{}}}})")
  before=worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');return toolDrafts}")
  nav(panel,'收入');expect(panel.get_by_label('收入主体',exact=True)).to_have_value('website');expect(panel.get_by_label('收入金额',exact=True)).to_have_value('')
  nav(panel,'续费');expect(panel.get_by_text('旧续费草稿待核对',exact=True)).to_have_count(0);expect(panel.get_by_label('续费页面内容',exact=True)).to_have_value('')
  after=worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');return toolDrafts}")
  for key,value in before.items():assert after[key]==value
  assert not writes

def tool_draft_failure(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'维护');field=panel.get_by_label('新的维护地址',exact=True);expect(field).to_be_enabled();field.fill('https://github.com/acme/original')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failTool=true;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value!==undefined&&window.failTool?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('https://github.com/acme/latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败');panel.keyboard.press('Escape');nav(panel,'MD');expect(field).to_have_value('https://github.com/acme/latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败')
  panel.evaluate('window.failTool=false');panel.keyboard.press('Escape');nav(panel,'MD');nav(panel,'维护');expect(field).to_have_value('https://github.com/acme/latest');assert not writes

def legacy_gsc(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel);expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  panel_url=panel.url;panel.goto('about:blank')
  worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');draft.gsc=draft.gscDrafts['1'].gsc;draft.dailyDraft=null;delete draft.version;delete draft.gscDrafts;await chrome.storage.local.set({draft})}")
  before=worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');return draft}")
  panel.goto(panel_url);expect(panel.get_by_role('alert')).to_contain_text('本机草稿格式不受支持')
  assert worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');return draft}")==before
  # Convert a protected copy explicitly, then restore it through the current component.
  import subprocess
  panel.goto('about:blank')
  snapshot=worker.evaluate("async()=>{const {draft,draftOwner,sites,connection}=await chrome.storage.local.get(['draft','draftOwner','sites','connection']);return {draft,draftOwner,sites,connection:{origin:connection.origin}}}")
  with tempfile.TemporaryDirectory(prefix='domain-gsc-copy-') as tmp:
   source=pathlib.Path(tmp)/'input.json';target=pathlib.Path(tmp)/'output.json';source.write_text(json.dumps(snapshot));source.chmod(0o600)
   subprocess.run(['node',str(ROOT/'scripts/migrate-extension-drafts.mjs'),'--input',str(source),'--output',str(target)],check=True,capture_output=True,text=True)
   migrated=json.loads(target.read_text());worker.evaluate("draft=>chrome.storage.local.set({draft})",migrated['draft'])
  panel.goto(panel_url);expect(picker(panel)).to_have_value('2');picker(panel).select_option('1');expect(panel.locator('.gsc-url a[href^="https://example.test/"]')).to_have_count(2);assert not writes

def workbench_shortcut_failure(p):
 with fixture(p) as (context,worker,panel,page):
  card=panel.get_by_role('region',name='当前网站工作台');expect(card.get_by_text('编辑下一步与阶段',exact=True)).to_be_visible();card.get_by_text('编辑下一步与阶段',exact=True).click();field=card.get_by_label('下一步',exact=True)
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failTool=true;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value!==undefined&&window.failTool?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('Workbench latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败');panel.keyboard.press('Escape');card.get_by_role('button',name='添加任务',exact=True).click();expect(field).to_have_value('Workbench latest')
  panel.evaluate('window.failTool=false');panel.keyboard.press('Escape');card.get_by_role('button',name='添加任务',exact=True).click();expect(panel.get_by_label('录入内容',exact=True)).to_have_value('task');nav(panel,'网站');expect(field).to_have_value('Workbench latest');assert not writes

def spa_gsc(p):
 with fixture(p) as (context,worker,panel,page):
  button=panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)
  visit(page,mode='date');expect(button).to_be_enabled();before=list(reads)
  for daily in [False,True,False]:
   page.evaluate("data=>{history.pushState({},'',location.href.replace(/breakdown=(date|page)/,'breakdown='+data.mode));document.body.innerHTML=data.html}",{'mode':'date' if daily else 'page','html':gsc_fixture(daily)})
   expect(button).to_be_enabled();expect_tool(panel,'GSC')
  assert reads==before
  # The inactive tab's late message cannot activate collectors on the current unrelated page.
  other=context.new_page();other.goto('https://second.test/');other.bring_to_front();expect_tool(panel,'网站');expect(button).to_have_count(0)
  page.locator('tbody').evaluate("el=>{el.innerHTML+=' '}");expect_tool(panel,'网站');expect(button).to_have_count(0)
  page.bring_to_front();expect(button).to_be_enabled()
  assert not writes

def spa_ahrefs(p):
 with fixture(p) as (context,worker,panel,page):
  button=panel.get_by_role('button',name='读取 Ahrefs 当前页',exact=True)
  page.goto('https://app.ahrefs.com/dashboard?tab=overview&page=1');page.bring_to_front();expect(button).to_be_enabled();before=list(reads)
  scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True);expect(scope.locator('tbody tr')).to_have_count(1)
  page.evaluate("html=>{history.pushState({},'','/dashboard?tab=overview&page=2');document.body.innerHTML=html}",ahrefs_fixture(False));expect(scope.locator('tbody tr')).to_have_count(1)
  page.locator('body').evaluate('el=>el.innerHTML='+json.dumps(ahrefs_fixture().replace('>28</span>','>30</span>')));expect(scope.locator('tbody tr')).to_contain_text('30');expect(button).to_be_enabled();assert reads==before and not writes

def gsc_cooldown(p):
 from datetime import datetime,timezone
 with fixture(p,saved_at=datetime.now(timezone.utc).isoformat()) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1');button=panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)
  expect(button).to_be_disabled();expect(panel.locator('.gsc-availability')).to_contain_text('下次可更新')
  before=list(reads);button.evaluate('el=>el.click()');expect(panel.get_by_role('alert')).to_have_count(0);assert reads==before and not writes
  nav(panel,'GSC');expect(panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)).to_be_disabled();panel.get_by_text('粘贴补齐',exact=True).click();expect(panel.get_by_role('button',name='识别并预览',exact=True)).to_be_disabled()
  expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_have_count(0)
  # Expiry wakes locally, without a second status read.
  nav(panel,'MD');worker.evaluate("async()=>{const {cache}=await chrome.storage.local.get('cache');const {connection}=await chrome.storage.local.get('connection');const receipt=new Date(Date.now()-20*86400000+1500).toISOString();cache['gsc:1']={origin:connection.origin,saved_at:Date.now(),value:{gsc_saved_at:receipt}};if(cache['context:1']?.value?.website)cache['context:1'].value.website.gsc_saved_at=receipt;await chrome.storage.local.set({cache})}")
  nav(panel,'GSC');expect(button).to_be_enabled();assert reads==before and not writes

def defer_gsc_observer(panel):
 panel.evaluate("""()=>{const original=chrome.runtime.sendMessage;let resume;const gate=new Promise(resolve=>resume=resolve);chrome.runtime.sendMessage=async message=>{if(message.type==='WATCH_COLLECTOR')await gate;return original(message)};window.resumeGscWatch=()=>{chrome.runtime.sendMessage=original;resume();window.resumeGscWatch=null}}""")
def resume_gsc_observer(panel):
 panel.evaluate('()=>window.resumeGscWatch?.()')

def interactive_gsc(page):
 page.evaluate("""templates=>{
  window.reportMode='page';window.pageSize='10';window.prepClicks=[];
  window.renderReport=()=>{document.body.innerHTML=templates[window.reportMode].replace('data-initial-page-size="100"','data-initial-page-size="'+window.pageSize+'"')+'<button role="tab" id="switch-report">'+(window.reportMode==='page'?'Dates':'Pages')+'</button><select aria-label="每页行数"><option>10</option><option>100</option></select>';document.querySelector('select').value=window.pageSize;history.pushState({},'',location.href.replace(/breakdown=(page|date)/,'breakdown='+window.reportMode))};
  document.addEventListener('click',e=>{if(e.target.id==='switch-report'){window.prepClicks.push('tab');window.reportMode=window.reportMode==='page'?'date':'page';window.renderReport()}});
  document.addEventListener('change',e=>{if(e.target.matches('select')){window.prepClicks.push('rows:'+e.target.value);window.pageSize=e.target.value;window.renderReport()}});window.renderReport();
 }""",{'page':gsc_fixture(),'date':gsc_fixture(True)})

def gsc_prepare(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page);interactive_gsc(page);button=panel.get_by_role('button',name='读取当前 GSC 页面',exact=True);resume_gsc_observer(panel)
  expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000)
  heading=panel.locator('.gsc-preview-heading');expect(heading.get_by_role('heading')).to_have_count(0);expect(heading).to_contain_text('08-30');expect(heading).to_contain_text('11-29');expect(panel.locator('.preview > p').filter(has_text='https://example.test/')).to_have_count(0)
  expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000)
  expect(page).to_have_url(re.compile('breakdown=date'));expect(page.get_by_label('每页行数')).to_have_value('100');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert not writes
  assert page.evaluate('window.prepClicks')==['tab','rows:100']
  # URL copies the full address, not its shortened display text.
  panel.evaluate("()=>{window.copiedURL='';navigator.clipboard.writeText=async text=>window.copiedURL=text}");panel.get_by_role('button',name='复制 URL：https://example.test/0',exact=True).click();assert panel.evaluate('window.copiedURL')=='https://example.test/0'
  # Reopening and responsive widths retain one heading action and do not overflow.
  for width in [320,390,430,640]:
   panel.set_viewport_size({'width':width,'height':900});bar=panel.get_by_role('toolbar',name='快捷工具');expect(bar).not_to_have_class(re.compile('icons-only'));expect(heading.get_by_role('button')).to_have_count(1);assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth'),width

def gsc_saved_gate(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel)
  visit(page,mode='date');expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel)
  panel.get_by_role('button',name='保存 GSC 记录',exact=True).evaluate('el=>el.click()')
  button=panel.get_by_role('button',name='读取当前 GSC 页面',exact=True);expect(button).to_be_disabled();expect(panel.locator('.gsc-availability')).to_contain_text('下次可更新');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_have_count(0);assert len(writes)==1
  before=list(reads);button.evaluate('el=>el.click()');assert reads==before and len(writes)==1

def gsc_prepare_custom(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);interactive_gsc(page)
  page.evaluate("""()=>{const render=window.renderReport;window.renderReport=()=>{render();document.querySelectorAll('[role=tab]').forEach(el=>el.textContent=el.textContent==='Dates'?'天':'网页');const select=document.querySelector('select');select.outerHTML='<div id="rows-control" role="listbox" aria-label="每页行数"><span>'+window.pageSize+'</span><div id="row-options" hidden><div role="option">10</div><div role="option">100</div></div></div>'};document.addEventListener('click',e=>{if(e.target.matches('[role=option]')){window.prepClicks.push('custom:'+e.target.textContent);window.pageSize=e.target.textContent;window.renderReport()}else if(e.target.closest('#rows-control'))document.querySelector('#row-options').hidden=false});window.renderReport()}""")
  expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();collect(panel);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert page.evaluate('window.pageSize')=='100';assert page.evaluate('window.prepClicks')==['tab','custom:100'];assert not writes

def gsc_prepare_cancel(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page);interactive_gsc(page)
  page.evaluate("document.addEventListener('click',e=>{if(e.target.id==='switch-report')document.body.innerHTML='<div role=progressbar>Loading</div>'})")
  resume_gsc_observer(panel);expect(page.get_by_role('progressbar')).to_be_visible();expect(panel.get_by_role('navigation').get_by_role('button',name='更多工具',exact=True)).to_be_disabled()
  panel.evaluate("()=>{window.savedCancelSend=chrome.runtime.sendMessage;window.delayedPageReads=[];chrome.runtime.sendMessage=async message=>{const reply=await window.savedCancelSend(message);if(message.type==='CURRENT_PAGE')await new Promise(resolve=>window.delayedPageReads.push(resolve));return reply}}")
  other=context.new_page();other.goto('https://second.test/');other.bring_to_front();expect(panel.get_by_role('alert')).to_contain_text(re.compile('切换|变化'));assert not writes
  panel.evaluate('()=>{chrome.runtime.sendMessage=window.savedCancelSend;window.delayedPageReads.forEach(resolve=>resolve())}')
  page.bring_to_front();expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2)

def gsc_prepare_clipped_options(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page);interactive_gsc(page)
  # GSC clips the closed list's options rather than removing their layout boxes.
  # Only the selected option is a trigger; menu choices live in a separate popup.
  page.evaluate("""()=>{const render=window.renderReport;window.renderReport=()=>{render();const select=document.querySelector('select');select.outerHTML='<div id="rows-control" role="listbox" aria-label="每页行数" aria-expanded="false"><div id="row-trigger" style="height:24px;overflow:hidden">'+['10','100'].map(value=>'<div role="option" aria-selected="'+(value===window.pageSize)+'">'+value+'</div>').join('')+'</div><div id="row-popup" hidden></div></div>'};document.addEventListener('click',e=>{if(e.target.closest('#row-popup')){window.prepClicks.push('popup:'+e.target.textContent);window.pageSize=e.target.textContent;window.renderReport()}else if(e.target.closest('#row-trigger')){const control=document.querySelector('#rows-control');control.setAttribute('aria-expanded','true');const popup=document.querySelector('#row-popup');popup.hidden=false;popup.innerHTML='<div role="option">10</div><div role="option">100</div>'}});window.renderReport()}""")
  resume_gsc_observer(panel);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000);assert page.evaluate('window.pageSize')=='100';assert page.evaluate('window.prepClicks')==['tab','popup:100'];assert not writes

def gsc_prepare_pages(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page,mode='date');interactive_gsc(page);page.evaluate("window.reportMode='date';window.pageSize='100';window.renderReport()")
  page.evaluate("""()=>{const render=window.renderReport;window.renderReport=()=>{render();if(window.reportMode==='page'){document.querySelector('th[data-label="CLICKS"]').setAttribute('aria-sort','ascending');document.querySelector('[aria-label="Previous page"]').disabled=false}};document.addEventListener('click',e=>{if(e.target.matches('[aria-label="Previous page"]')){window.prepClicks.push('first');e.target.disabled=true}if(e.target.matches('th[data-label="CLICKS"]')){window.prepClicks.push('sort');e.target.setAttribute('aria-sort','descending')}})}""")
  resume_gsc_observer(panel)
  expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000);expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert page.evaluate('window.prepClicks')==['tab','first','sort'];assert not writes

def gsc_prepare_daily_granularity(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page);interactive_gsc(page)
  page.evaluate("""()=>{history.replaceState({},'',location.href+'&time_granularity=WEEK');const render=window.renderReport;window.renderReport=()=>{render();document.body.insertAdjacentHTML('beforeend','<button aria-label="所选时间粒度：每周" id="granularity">每周</button>')};document.addEventListener('click',e=>{if(e.target.id==='granularity')document.body.insertAdjacentHTML('beforeend','<div role="menuitem" id="day-option">每日</div>');if(e.target.id==='day-option'){window.prepClicks.push('daily');history.replaceState({},'',location.href.replace('time_granularity=WEEK','time_granularity=DAY'));window.renderReport()}});window.renderReport()}""")
  resume_gsc_observer(panel);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled(timeout=25000);expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();expect(page).to_have_url(re.compile('time_granularity=DAY'));assert page.evaluate('window.prepClicks')==['tab','daily','rows:100'];assert not writes

def empty_actions(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'续费');expect(panel.get_by_role('button',name='识别资料',exact=True)).to_be_disabled();panel.get_by_label('已有域名',exact=True).select_option('7');expect(panel.get_by_role('button',name='确认更新到期日',exact=True)).to_have_count(0)
  nav(panel,'收入');panel.get_by_text('从月度报表识别',exact=True).click();expect(panel.get_by_role('button',name='识别月度数据',exact=True)).to_be_disabled();expect(panel.get_by_role('button',name='读取已有值并预览',exact=True)).to_be_disabled()
  nav(panel,'维护');expect(panel.get_by_role('button',name='检查并预览',exact=True)).to_be_disabled()
  nav(panel,'提示词');panel.get_by_role('button',name='添加提示词',exact=True).click();expect(panel.get_by_role('button',name='识别',exact=True)).to_be_disabled();assert not writes

def navigation_and_explicit_capture(p):
 with fixture(p) as (context,worker,panel,page):
  trigger=panel.get_by_role('button',name='更多工具',exact=True);expect(trigger).to_be_visible();expect_tool(panel,'网站')
  expect(panel.locator('nav button:visible')).to_have_count(5)
  trigger.focus();panel.keyboard.press('ArrowDown');menu=panel.get_by_role('menu',name='工具');expect(menu.get_by_role('menuitemradio',name='GSC',exact=True)).to_be_focused();panel.keyboard.press('End');expect(menu.get_by_role('menuitemradio',name='MD',exact=True)).to_be_focused();panel.keyboard.press('Escape');expect(trigger).to_be_focused();expect(menu).not_to_be_visible()
  for width in [320,390,430,640]:
   panel.set_viewport_size({'width':width,'height':900});trigger.click();box=menu.bounding_box();assert box['x']>=8 and box['x']+box['width']<=width-8;expect(menu.get_by_role('menuitemradio')).to_have_count(5);panel.keyboard.press('Escape');assert panel.locator('nav').bounding_box()['height']<=44
  card=panel.get_by_role('region',name='当前网站工作台');expect(card.locator('.context-actions')).to_have_count(0);expect(card.get_by_text('暂无待办',exact=True)).to_have_count(1);expect(card.get_by_text('0 项待办',exact=False)).to_have_count(0);expect(card.get_by_role('button',name='添加想法',exact=True)).to_have_count(0)
  panel.evaluate("()=>{window.captures=0;window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async msg=>{if(msg.type.startsWith('CAPTURE_'))window.captures++;return window.realSend(msg)}}")
  page.goto('https://example.test/article');page.bring_to_front();page.locator('#selection').evaluate('el=>{const range=document.createRange();range.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(range)}')
  panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');field=panel.get_by_label('想法内容',exact=True);expect(field).to_have_value('');assert panel.evaluate('window.captures')==0
  panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(field).to_have_value(re.compile('保留提示词原文'));field.fill('Keep note');page.bring_to_front();panel.once('dialog',lambda dialog:dialog.dismiss());panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(field).to_have_value('Keep note')
  before=panel.evaluate('window.captures');panel.get_by_role('button',name='Prompt：添加提示词',exact=True).evaluate('el=>el.click()');raw=panel.get_by_label('粘贴原始内容',exact=True);expect(raw).to_have_value('');assert panel.evaluate('window.captures')==before
  page.bring_to_front();panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(raw).to_have_value(re.compile('保留提示词原文'));expect(panel.get_by_label('正文',exact=True)).to_have_count(0);panel.get_by_role('button',name='识别',exact=True).click();expect(panel.get_by_label('正文',exact=True)).to_have_value('保留提示词原文')
  panel.get_by_label('正文',exact=True).fill('Edited prompt');page.bring_to_front();panel.once('dialog',lambda dialog:dialog.dismiss());panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('正文',exact=True)).to_have_value('Edited prompt')
  panel.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('button',name='读取选中文字',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('正文',exact=True)).to_have_count(0);expect(raw).to_have_value(re.compile('保留提示词原文'))
  before=panel.evaluate('window.captures');navigate(panel,'续费');navigate(panel,'维护');navigate(panel,'收入');navigate(panel,'MD');navigate(panel,'录入');panel.get_by_label('录入内容',exact=True).select_option('work');expect(panel.get_by_role('button',name='带入当前网页资料')).to_have_count(0);assert panel.evaluate('window.captures')==before
  more=panel.get_by_role('button',name='更多操作',exact=True);more.click();expect(panel.locator('#quick-more-menu').get_by_role('menuitem')).to_have_text(['设置','网址绑定','读取 WordPress 已发布数','退出']);expect(panel.locator('#quick-more-menu').get_by_role('menuitem',name='读取 WordPress 已发布数',exact=True)).to_be_visible();panel.keyboard.press('Escape');assert not writes


def url_bindings(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.perplexity.ai/**',lambda route:route.fulfill(content_type='text/html',body='<p>Fixture conversation</p>'))
  panel.evaluate("()=>{window.captures=0;window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async msg=>{if(msg.type.startsWith('CAPTURE_'))window.captures++;return window.realSend(msg)}}")
  page.goto('https://www.perplexity.ai/search/one');page.bring_to_front();expect_tool(panel,'MD')
  navigate(panel,'网站',preserve_page=True);expect_tool(panel,'网站');page.evaluate("document.body.innerHTML='<p>Changed</p>'");expect_tool(panel,'网站')
  page.goto('https://www.perplexity.ai/search/two');page.bring_to_front();expect_tool(panel,'MD')
  visit(page);expect_tool(panel,'GSC');expect(panel.locator('.gsc-preview-heading')).to_be_visible();expect(panel.get_by_text('检查后保存',exact=True)).to_have_count(0)
  page.goto('https://app.ahrefs.com/dashboard');page.bring_to_front();expect(panel.get_by_label('录入内容',exact=True)).to_have_value('ahrefs');expect(panel.get_by_role('region',name='Ahrefs 指标').locator('tbody tr')).to_have_count(1);assert panel.evaluate('window.captures')>=2
  navigate(panel,'录入',preserve_page=True);panel.get_by_label('录入内容',exact=True).select_option('note');panel.get_by_label('想法内容',exact=True).fill('Keep note across automatic routing')
  page.goto('https://www.perplexity.ai/search/three');page.bring_to_front();expect_tool(panel,'MD');expect(panel.get_by_role('button',name='Note：添加笔记',exact=True)).to_be_enabled();panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Keep note across automatic routing')
  panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='网址绑定',exact=True).click();dialog=panel.get_by_role('dialog',name='网址绑定',exact=True);expect(dialog).to_be_visible();expect(dialog.get_by_label('网址 1',exact=True)).to_have_value('perplexity.ai')
  for width in [320,430,640]:
   panel.set_viewport_size({'width':width,'height':900});assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth')
  expect(dialog.get_by_label('网址 4',exact=True)).to_have_value('dynadot.com');dialog.get_by_role('button',name='添加',exact=True).click();dialog.get_by_label('网址 5',exact=True).fill('example.test/wp-admin');dialog.get_by_label('工具 5',exact=True).select_option('quick');before=len(reads);dialog.get_by_role('button',name='保存绑定',exact=True).click();expect(dialog).not_to_be_visible();assert len(reads)==before
  page.goto('https://example.test/wp-admin/edit.php');page.bring_to_front();expect(panel.get_by_label('录入内容',exact=True)).to_have_value('metrics')
  panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='网址绑定',exact=True).click();dialog.get_by_label('网址 1',exact=True).fill('evil.test');panel.keyboard.press('Escape');expect(dialog).not_to_be_visible()
  before=panel.evaluate('window.captures');page.goto('https://www.perplexity.ai/search/four');page.bring_to_front();expect_tool(panel,'MD');assert panel.evaluate('window.captures')==before
  assert not writes



def url_binding_draft_failure(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.perplexity.ai/**',lambda route:route.fulfill(content_type='text/html',body='<p>Fixture</p>'))
  nav(panel,'录入');panel.get_by_label('录入内容',exact=True).select_option('note')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='DRAFT'?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  panel.get_by_label('想法内容',exact=True).fill('Draft must survive automatic routing failure')
  page.goto('https://www.perplexity.ai/search/failure');page.bring_to_front();expect(panel.get_by_role('alert')).to_contain_text('保存失败');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Draft must survive automatic routing failure')
  panel.get_by_role('button',name='关闭提示',exact=True).click();panel.evaluate('chrome.runtime.sendMessage=window.realSend');page.goto('https://www.perplexity.ai/search/retry');page.bring_to_front();expect_tool(panel,'MD');expect(panel.get_by_role('button',name='Note：添加笔记',exact=True)).to_be_enabled();panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');expect(picker(panel)).to_have_value('');picker(panel).select_option('1');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Draft must survive automatic routing failure');assert not writes



def url_binding_permission_refresh(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.perplexity.ai/**',lambda route:route.fulfill(content_type='text/html',body='<p>Fixture</p>'))
  page.goto('https://www.perplexity.ai/search/grant');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'网站',preserve_page=True)
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='CURRENT_PAGE'?window.realSend(message).then(result=>({...result,data:{...result.data,url:''}})):window.realSend(message)}")
  window_id=worker.evaluate('chrome.windows.getCurrent().then(w=>w.id)')
  worker.evaluate('(windowId)=>chrome.runtime.sendMessage({type:"PAGE_CONTEXT_CHANGED",windowId}).catch(()=>{})',window_id);expect_tool(panel,'MD');navigate(panel,'网站',preserve_page=True);expect(panel.get_by_role('img',name='当前网页未授权',exact=True)).to_be_visible();expect(panel.get_by_text('当前网页未授权',exact=True)).to_have_count(0)
  panel.evaluate('chrome.runtime.sendMessage=window.realSend');worker.evaluate('(windowId)=>chrome.runtime.sendMessage({type:"PAGE_CONTEXT_CHANGED",windowId:windowId+999}).catch(()=>{})',window_id);expect_tool(panel,'网站')
  worker.evaluate('(windowId)=>chrome.runtime.sendMessage({type:"PAGE_CONTEXT_CHANGED",windowId}).catch(()=>{})',window_id);expect_tool(panel,'MD');assert not writes



def automatic_report_previews(p):
 with fixture(p) as (context,worker,panel,page):
  page.goto('https://app.ahrefs.com/dashboard');page.bring_to_front();scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True);expect(scope.locator('tbody tr')).to_have_count(1);expect(scope.get_by_text('待保存核对',exact=True)).to_be_visible();assert not any('/api/domain-seo' in url or 'kind=domains' in url for url in reads)
  before=list(reads);stamp=scope.locator('.field-heading').inner_text();page.locator('h3').evaluate("el=>el.classList.add('hover')");expect(scope.locator('tbody tr')).to_have_count(1);assert reads==before
  page.locator('#test-OrgKeywordsCurrent').evaluate("el=>el.textContent='29'");expect(scope.locator('tbody tr')).to_contain_text('29');assert reads==before
  visit(page);expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2);assert not any('view=gsc' in url for url in reads)
  visit(page,mode='date');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_visible();assert not writes



def automatic_daily_page_size(p):
 with fixture(p) as (context,worker,panel,page):
  defer_gsc_observer(panel);visit(page);interactive_gsc(page)
  page.evaluate("""()=>{const render=window.renderReport;window.renderReport=()=>{render();if(window.reportMode==='date'){const tbody=document.querySelector('tbody');const extra=Array.from({length:10},(_,i)=>'<tr><td data-label="DATE" data-string-value="2026-11-'+String(i+1).padStart(2,'0')+'">2026-11-'+String(i+1).padStart(2,'0')+'</td><td data-label="CLICKS">0</td><td data-label="IMPRESSIONS">0</td></tr>').join('');if(window.pageSize==='100')tbody.insertAdjacentHTML('beforeend',extra);document.querySelector('[data-initial-page-size] > span').textContent=window.pageSize==='100'?'1-12 of 12':'1-2 of 12'}};window.reportMode='date';window.renderReport()}""")
  resume_gsc_observer(panel)
  expect(page.get_by_label('每页行数',exact=True)).to_have_value('100')
  expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert page.evaluate('window.prepClicks')==['rows:100','tab'];assert not writes

def ahrefs_pending_domain_confirmation(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=ahrefs_fixture()+ahrefs_fixture().replace('example.test','www.example.test')))
  page.goto('https://app.ahrefs.com/dashboard');page.bring_to_front();scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True);expect(scope.locator('tbody tr')).to_have_count(2);assert not any('kind=domains' in url or '/api/domain-seo' in url for url in reads)
  scope.get_by_role('button',name='确认保存 2 个域名',exact=True).click();scope.locator('details').evaluate('el=>el.open=true');expect(scope.get_by_text('www.example.test · 重复域名，已跳过',exact=True)).to_be_visible();assert any('kind=domains' in url for url in reads);assert len(writes)==1 and writes[0][0]=='/api/domain-seo' and len(writes[0][1]['items'])==1


def tool_menu_fallback(p):
 with fixture(p,legacy_menu=True) as (context,worker,panel,page):
  trigger=panel.get_by_role('button',name='更多工具',exact=True);expect(trigger).to_have_attribute('popovertarget',re.compile('tool-menu-'));assert trigger.get_attribute('commandfor') is None
  trigger.focus();panel.keyboard.press('Enter');menu=panel.get_by_role('menu',name='工具',exact=True);expect(menu.get_by_role('menuitemradio',name='GSC',exact=True)).to_be_focused();panel.keyboard.press('ArrowDown');expect(menu.get_by_role('menuitemradio',name='录入',exact=True)).to_be_focused();panel.keyboard.press('Home');panel.keyboard.press('End');expect(menu.get_by_role('menuitemradio',name='MD',exact=True)).to_be_focused()
  box=menu.bounding_box();assert box['y']>=trigger.bounding_box()['y']+trigger.bounding_box()['height'] and box['x']>=8 and box['x']+box['width']<=422,(box,trigger.bounding_box())
  panel.keyboard.press('Tab');expect(menu).not_to_be_visible();expect(panel.get_by_label('目标网站',exact=True)).to_be_focused()
  trigger.click();expect(menu).to_be_visible();trigger.click();expect(menu).not_to_be_visible();trigger.click();panel.locator('main').click(position={'x':1,'y':1});expect(menu).not_to_be_visible()
  trigger.click();panel.get_by_label('目标网站',exact=True).focus();expect(menu).not_to_be_visible();assert not writes
  footer_more=panel.get_by_role('button',name='更多操作',exact=True);footer_more.click();footer_menu=panel.locator('#quick-more-menu');box=footer_menu.bounding_box();assert box['x']>=8 and box['x']+box['width']<=422 and box['y']+box['height']<=footer_more.bounding_box()['y'];panel.keyboard.press('Escape')

def login_initialization(p):
 with fixture(p,delay_init=True) as (context,worker,panel,page):
  expect(picker(panel)).to_have_value('1');assert not writes

def stage_editor(p):
 from datetime import datetime,timezone
 with fixture(p,saved_at=datetime.now(timezone.utc).isoformat()) as (context,worker,panel,page):
  visit(page);stage=panel.get_by_label('阶段',exact=True);expect(stage).to_have_value('增长')
  stage.select_option('下降');expect(panel.get_by_role('button',name='保存阶段',exact=True)).to_be_enabled();assert not writes
  picker(panel).select_option('2');expect(stage).to_have_value('验证');picker(panel).select_option('1');expect(stage).to_have_value('下降')
  panel.reload();expect(stage).to_have_value('下降');assert not writes
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async message=>message.type==='API'&&message.method==='PATCH'?{ok:false,error:'模拟阶段保存失败'}:window.realSend(message)}")
  panel.get_by_role('button',name='保存阶段',exact=True).click();expect(panel.get_by_role('alert')).to_contain_text('模拟阶段保存失败');expect(stage).to_have_value('下降');assert not writes
  panel.evaluate('chrome.runtime.sendMessage=window.realSend');panel.get_by_role('button',name='关闭提示',exact=True).click();panel.get_by_role('button',name='保存阶段',exact=True).click();expect(panel.get_by_role('button',name='保存阶段',exact=True)).to_have_count(0)
  assert writes==[('/api/websites/1',{'stage':'下降'})],writes
  panel.reload();expect(stage).to_have_value('下降')
  assert not any('view=gsc' in url for url in reads),reads

def ahrefs_filtered(p):
 with fixture(p) as (context,worker,panel,page):
  rows=[dict(domain=domain,reason=reason,metrics=dict(dr=3,referring_domains=389,organic_traffic=404,organic_keywords=28)) for domain,reason in [('new.test','new'),('changed.test','changed'),('interval.test','interval'),('same.test','unchanged'),('saved.test','saved')]]
  worker.evaluate("async rows=>{const saved=await chrome.storage.local.get('toolDrafts');await chrome.storage.local.set({toolDrafts:{...saved.toolDrafts,'ahrefs:global':{version:1,rows,skipped:[{domain:'lazy.test',reason:'未加载'}],capturedAt:'2026-12-01T00:00:00Z'}}})}",rows)
  nav(panel,'录入');panel.get_by_label('录入内容',exact=True).select_option('ahrefs');scope=panel.get_by_role('region',name='Ahrefs 指标',exact=True)
  expect(scope.locator('tbody tr')).to_have_count(2);expect(scope.get_by_role('button',name='确认保存 2 个域名',exact=True)).to_be_visible();expect(scope.locator('summary')).to_have_text('跳过 4 项')
  expect(scope.get_by_text('interval.test',exact=False)).not_to_be_visible();scope.locator('summary').click();expect(scope.get_by_text('interval.test · 未超过 15 天',exact=True)).to_be_visible();assert not writes

def site_search(p):
 with fixture(p) as (context,worker,panel,page):
  context.route(origin+'/home',lambda route:route.fulfill(content_type='text/html',body='<html><body>Website manager fixture</body></html>'))
  manager=context.new_page();manager.goto(origin+'/home');manager.evaluate("()=>{window.siteNotifications=[];window.addEventListener('message',event=>{if(event.source===window&&event.origin===location.origin)window.siteNotifications.push(event.data)})}")
  context.route('https://www.google.com/**',lambda route:route.fulfill(content_type='text/html',body='<html><body><div id="results"><h3>Example result</h3></div></body></html>'))
  page.goto('https://www.google.com/search?q=site%3Asecond.test');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'Site',preserve_page=True)
  expect(picker(panel)).to_have_value('2')
  scope=panel.get_by_role('region',name='Google Site 查询',exact=True);expect(scope.get_by_text('打开 site:域名 搜索，显示结果数量后自动读取。',exact=True)).to_be_visible();before=list(reads)
  search=scope.get_by_role('link',name='打开 Google Site 查询：second.test',exact=True);expect(search).to_have_attribute('href','https://www.google.com/search?q=site%3Asecond.test');expect(search).to_have_attribute('target','_blank');expect(search).to_have_text('')
  page.evaluate("()=>{const el=document.createElement('div');el.id='result-stats';el.textContent='Page 3 of about 35 results (0.12s)';document.body.append(el)}")
  expect(scope.get_by_role('button',name='保存 Site 数量',exact=True)).to_be_enabled();expect(scope.get_by_text('约 35',exact=True)).to_be_visible();assert not writes and reads==before,(reads,before)
  panel.reload();expect_tool(panel,'MD');navigate(panel,'Site');expect(scope.get_by_text('约 35',exact=True)).to_be_visible();assert not writes
  scope.get_by_role('button',name='保存 Site 数量',exact=True).click();expect(scope.get_by_role('button',name='保存 Site 数量',exact=True)).to_have_count(0);expect(scope.get_by_text('已保存',exact=True)).to_be_visible();expect(scope.get_by_text('首次记录',exact=True)).to_be_visible()
  assert len(writes)==1 and writes[0][0]=='/api/websites/2/site-search' and writes[0][1]['estimated_count']==35,writes
  assert manager.evaluate('window.siteNotifications')==[dict(type='domain-manager:site-search-saved',websiteId=2)]
  page.evaluate("document.querySelector('#result-stats').textContent='About 40 results (0.13s)'");expect(scope.get_by_text('+5',exact=True)).to_be_visible();expect(scope.get_by_role('button',name='保存 Site 数量',exact=True)).to_have_count(0);expect(scope.get_by_text('下次可更新：',exact=False)).to_be_visible();assert len(writes)==1
  panel.reload();expect_tool(panel,'MD');navigate(panel,'Site');expect(scope.get_by_text('约 40',exact=True)).to_be_visible();expect(scope.get_by_role('button',name='保存 Site 数量',exact=True)).to_have_count(0);assert reads==before
  scope.locator('summary').click();panel.screenshot(path='/tmp/domain-site-search-plugin.png',full_page=True)
  page.evaluate("document.querySelector('#result-stats').remove()");expect(scope.get_by_text('约 40',exact=True)).to_be_visible();assert len(writes)==1
  page.goto('https://www.google.com/search?q=site%3Aexample.test');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'Site',preserve_page=True);expect(picker(panel)).to_have_value('1');expect(scope.get_by_role('button',name='保存 Site 数量',exact=True)).to_have_count(0)
  search=scope.get_by_role('link',name='打开 Google Site 查询：example.test',exact=True);expect(search).to_have_attribute('href','https://www.google.com/search?q=site%3Aexample.test')
  with context.expect_page() as opened:search.click()
  opened.value.wait_for_url('https://www.google.com/search?q=site%3Aexample.test');opened.value.close();assert len(writes)==1

def site_search_receipt_gate(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.google.com/**',lambda route:route.fulfill(content_type='text/html',body='<html><body><div id="result-stats">About 40 results (0.12s)</div></body></html>'))
  page.goto('https://www.google.com/search?q=site%3Asecond.test');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'Site',preserve_page=True)
  scope=panel.get_by_role('region',name='Google Site 查询',exact=True);save=scope.get_by_role('button',name='保存 Site 数量',exact=True);expect(save).to_be_enabled();before=list(reads)
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=async message=>message.type==='API'&&message.path.endsWith('/site-search')?{ok:true,data:{saved:false,reason:'interval',next_update_at:new Date(Date.now()+20*86400000).toISOString(),history:[]}}:window.realSend(message)}")
  save.click();expect(save).to_have_count(0);expect(scope.get_by_text('已跳过，更新间隔须超过 20 天',exact=True)).to_be_visible();expect(scope.get_by_role('alert')).to_have_count(0)
  panel.reload();expect_tool(panel,'MD');navigate(panel,'Site');expect(scope.get_by_text('约 40',exact=True)).to_be_visible();expect(save).to_have_count(0)
  page.goto('https://www.google.com/search?q=site%3Asecond.test&hl=de');page.bring_to_front();expect_tool(panel,'MD');navigate(panel,'Site',preserve_page=True);expect(save).to_have_count(0);assert not writes and reads==before
  # A persisted receipt expires locally without another remote eligibility read.
  nav(panel,'MD');worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');toolDrafts['site-search:2'].next_update_at=new Date(Date.now()+1500).toISOString();await chrome.storage.local.set({toolDrafts})}")
  page.bring_to_front();nav(panel,'Site');expect(save).to_be_enabled();assert not writes and reads==before


def header_surface_contrast(p):
 with fixture(p) as (context,worker,panel,page):
  for name in ['GSC','Site','录入','网站','提示词','MD']:
   nav(panel,name);panel.mouse.move(12,500);selected=panel.locator('.tool-switcher button[aria-current="page"]')
   expect(selected).to_have_css('background-color','rgb(244, 244, 245)');expect(selected).to_have_css('color','rgb(23, 23, 23)')
   selected.focus();expect(selected).to_have_css('background-color','rgb(244, 244, 245)')
   selected.hover();expect(selected).to_have_css('background-color','rgb(237, 237, 238)');expect(selected).to_have_css('color','rgb(23, 23, 23)')
   panel.mouse.down();expect(selected).to_have_css('background-color','rgb(228, 228, 231)');expect(selected).to_have_css('color','rgb(23, 23, 23)');panel.mouse.up();panel.keyboard.press('Escape')
  assert not writes


def compact_header_forms(p):
 with fixture(p) as (context,worker,panel,page):
  navroot=panel.get_by_role('navigation',name='收集入口',exact=True)
  expect(navroot.get_by_role('button',name='网站',exact=True)).to_be_visible()
  expect(navroot.get_by_role('button',name='续费',exact=True)).to_be_visible()
  expect(navroot.get_by_role('button',name='Site',exact=True)).to_be_visible()
  expect(navroot.get_by_role('button',name='维护',exact=True)).to_be_visible()
  expect(navroot.get_by_role('button',name='更多工具',exact=True)).to_be_visible()
  nav(panel,'GSC')
  for width in [320,390,430,640]:
   panel.set_viewport_size({'width':width,'height':900})
   picker_box=picker(panel).bounding_box();stage=panel.get_by_label('阶段',exact=True);stage_box=stage.bounding_box();refresh=panel.get_by_role('button',name='刷新网站列表',exact=True).bounding_box()
   assert picker_box['x']+picker_box['width']<=refresh['x']
   assert abs(picker_box['y']-refresh['y'])<=1
   assert stage_box['y']>=picker_box['y']+picker_box['height']
   assert not panel.locator('label[for="website-stage"]').count()
   assert float(stage.evaluate('el=>parseFloat(getComputedStyle(el).fontSize)'))>=16
   stage.select_option('下降');expect(panel.get_by_role('button',name='保存阶段',exact=True)).to_be_visible()
   expect(panel.locator('html')).to_have_js_property('scrollWidth',width)
   tops=navroot.locator('button:visible').evaluate_all('(nodes)=>nodes.map(el=>Math.round(el.getBoundingClientRect().top))');assert len(set(tops))==1,tops
   assert navroot.bounding_box()['height']<=44
  panel.set_viewport_size({'width':430,'height':900});panel.screenshot(path='/tmp/domain-0417-stage.png',full_page=True)
  nav(panel,'MD');tool=panel.get_by_role('region',name='Markdown 工具');expect(tool.get_by_role('checkbox',name='HTML',exact=True)).to_be_visible();expect(tool.get_by_role('checkbox',name='纯文本',exact=True)).to_be_visible();expect(tool.locator('.md-options>summary')).to_have_count(0)
  panel.screenshot(path='/tmp/domain-0417-markdown.png',full_page=True)
  for label in ['原始 Markdown']:
   assert float(panel.get_by_label(label,exact=True).evaluate('el=>parseFloat(getComputedStyle(el).fontSize)'))>=16
  assert not writes

cases={'gsc-prepare-pages':gsc_prepare_pages,'gsc-prepare-daily-granularity':gsc_prepare_daily_granularity,'gsc-prepare-clipped-options':gsc_prepare_clipped_options,'gsc-saved-gate':gsc_saved_gate,'gsc-prepare-custom':gsc_prepare_custom,'gsc-prepare-cancel':gsc_prepare_cancel,'gsc-cooldown':gsc_cooldown,'gsc-prepare':gsc_prepare,'empty-actions':empty_actions,'spa-ahrefs':spa_ahrefs,'spa-gsc':spa_gsc,'login-initialization':login_initialization,'follow':follow,'gsc':gsc_isolation,'income':income_scopes,'maintenance':maintenance_kinds,'ahrefs':ahrefs_restore,'draft-failure':draft_failure,'prompts':prompt_restore,'counts':counts_source,'stale':stale_capture,'windows':windows,'pending':pending_race,'created':created_site,'favorite-last':favorite_last,'save-target':save_target,'legacy':legacy,'tool-draft-failure':tool_draft_failure,'legacy-gsc':legacy_gsc,'workbench-shortcut-failure':workbench_shortcut_failure}
cases['navigation-explicit-capture']=navigation_and_explicit_capture
cases['tool-menu-fallback']=tool_menu_fallback
cases['url-bindings']=url_bindings
cases['url-binding-draft-failure']=url_binding_draft_failure
cases['url-binding-permission-refresh']=url_binding_permission_refresh
cases['automatic-report-previews']=automatic_report_previews
cases['automatic-daily-page-size']=automatic_daily_page_size
cases['ahrefs-pending-domain-confirmation']=ahrefs_pending_domain_confirmation
cases['stage-editor']=stage_editor
cases['ahrefs-filtered']=ahrefs_filtered
cases['site-search']=site_search
cases['compact-header-forms']=compact_header_forms
cases['header-surface-contrast']=header_surface_contrast
cases['site-search-receipt-gate']=site_search_receipt_gate
def gsc_compact_autocomplete(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);interactive_gsc(page)
  save=panel.get_by_role('button',name='保存 GSC 记录',exact=True)
  expect(save).to_be_enabled(timeout=25000)
  expect(panel.locator('.gsc-preview-heading')).to_contain_text('08-30 至 11-29')
  assert '2026-' not in panel.locator('.gsc-preview-heading').inner_text()
  expect(panel.get_by_role('button',name='读取整站每日数据',exact=True)).to_have_count(0)
  expect(panel.get_by_role('heading',name='整站每日数据',exact=True)).to_have_count(0)
  expect(panel.get_by_text('检查整站每日数据',exact=True)).to_have_count(0)
  assert panel.locator('.manual').evaluate("el=>Boolean(el.compareDocumentPosition(document.querySelector('.preview')) & Node.DOCUMENT_POSITION_PRECEDING)")
  links=panel.locator('.gsc-url a');assert links.all_text_contents()==['/0','/1']
  assert links.first.get_attribute('href')=='https://example.test/0'
  for width in [320,430,640]:
   panel.set_viewport_size(dict(width=width,height=900))
   boxes=[el.bounding_box() for el in panel.locator('.gsc-summary>div').all()]
   assert len(boxes)==4 and max(b['y'] for b in boxes)-min(b['y'] for b in boxes)<1,boxes
   for metric in panel.locator('.gsc-summary>div').all():
    assert metric.locator('dd').bounding_box()['y']<metric.locator('dt').bounding_box()['y']
    expect(metric).to_have_css('text-align','center');expect(metric.locator('dd')).to_have_css('font-size','28px')
   expect(panel.locator('html')).to_have_js_property('scrollWidth',width)
  panel.set_viewport_size(dict(width=430,height=900));panel.screenshot(path='/tmp/domain-gsc-compact-0.4.19.png',full_page=True)
  assert page.evaluate('window.pageSize')=='100';assert not writes

def gsc_pending_resources(p):
 with fixture(p,saved_at=datetime.now(timezone.utc).isoformat()) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_disabled()
  before=list(reads)
  page.evaluate("""()=>{
   const input=document.createElement('input');input.setAttribute('role','combobox');input.setAttribute('aria-controls','fixture-properties');input.setAttribute('aria-label','https://example.test/');input.setAttribute('aria-expanded','false');input.readOnly=true;
   const list=document.createElement('div');list.id='fixture-properties';list.style.display='none';list.innerHTML=['https://example.test/','https://second.test/','https://foreign.test/'].map(value=>'<div role="option" data-resourceid="'+value+'" aria-setsize="3">'+value+'</div>').join('');
   const trigger=document.createElement('div');trigger.setAttribute('role','button');trigger.setAttribute('aria-haspopup','menu');trigger.append(input);trigger.onclick=e=>{if(e.target===trigger){list.style.display='block';input.setAttribute('aria-expanded','true')}};input.onkeydown=e=>{if(e.key==='Escape'){list.style.display='none';input.setAttribute('aria-expanded','false')}};
   const account=document.createElement('button');account.setAttribute('aria-label','Google Account: Fixture (fixture@example.test)');document.body.append(trigger,list,account)
  }""")
  switch=panel.get_by_role('button',name='切换到 second.test',exact=True);expect(switch).to_be_visible()
  expect(panel.get_by_role('button',name='切换到 foreign.test',exact=True)).to_have_count(0)
  assert reads==before and not writes
  switch.evaluate('el=>el.click()');expect(page).to_have_url(re.compile('resource_id=https%3A%2F%2Fsecond.test%2F'))
  expect(picker(panel)).to_have_value('2');assert not writes

def gsc_resource_retry(p):
 from datetime import datetime,timezone
 with fixture(p,saved_at=datetime.now(timezone.utc).isoformat()) as (context,worker,panel,page):
  visit(page)
  region=panel.get_by_role('region',name='待更新 GSC 网站',exact=True)
  expect(region.get_by_text(re.compile('读取失败'))).to_be_visible()
  before=list(reads)
  page.evaluate("""()=>{
   const trigger=document.createElement('div');trigger.setAttribute('role','button');trigger.setAttribute('aria-haspopup','menu');
   const input=document.createElement('input');input.setAttribute('role','combobox');input.setAttribute('aria-controls','fixture-retry');input.setAttribute('aria-label','https://example.test/');input.setAttribute('aria-expanded','false');trigger.append(input);
   const list=document.createElement('div');list.id='fixture-retry';list.style.display='none';
   trigger.onclick=e=>{if(e.target===trigger){list.style.display='block';input.setAttribute('aria-expanded','true')}};input.onkeydown=e=>{if(e.key==='Escape'){list.style.display='none';input.setAttribute('aria-expanded','false')}};
   document.body.append(trigger,list)
  }""")
  expect(region.get_by_text(re.compile('资源列表未加载'))).to_be_visible(timeout=8000)
  page.evaluate("""()=>{const list=document.getElementById('fixture-retry');for(const value of ['https://example.test/','https://second.test/']){const row=document.createElement('div');row.setAttribute('role','option');row.setAttribute('data-resourceid',value);row.setAttribute('aria-setsize','2');row.textContent=value;list.append(row)}}""")
  refresh=region.get_by_role('button',name='刷新当前账号 GSC 网站',exact=True)
  expect(refresh).to_be_enabled()
  refresh.evaluate('el=>el.click()')
  expect(region.get_by_role('button',name='切换到 second.test',exact=True)).to_be_visible()
  assert page.locator('[aria-controls=fixture-retry]').get_attribute('aria-expanded')=='false'
  assert reads==before and not writes

cases['gsc-resource-retry']=gsc_resource_retry
def gsc_large_metrics(p):
 with fixture(p) as (context,worker,panel,page):
  html=gsc_fixture().replace('title="3">3','title="361">361').replace('title="30">30','title="25524">25524').replace('title="10%">10%','title="1.4%">1.4%').replace('title="5">5','title="30.7">30.7')
  context.route('https://search.google.com/**',lambda route:route.fulfill(content_type='text/html',body=html))
  visit(page);expect(panel.locator('.gsc-summary dd')).to_have_text(['361','25.5K','1.4%','30.7'])
  expect(panel.locator('.gsc-summary dd').nth(1)).to_have_attribute('title','25524')
  for width in [320,390,421,430,640]:
   panel.set_viewport_size(dict(width=width,height=900))
   panel.wait_for_function("""()=>[...document.querySelectorAll('.gsc-summary dd')].every(el=>{const range=document.createRange();range.selectNodeContents(el);const rect=range.getBoundingClientRect();return rect.height<=36&&rect.width<=el.clientWidth+1})""")
   labels=[el.bounding_box() for el in panel.locator('.gsc-summary dt').all()];assert max(x['y'] for x in labels)-min(x['y'] for x in labels)<1,labels
   assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
  for value,formatted in [('9999','9999'),('10000','10K'),('559000','559K'),('999950','1M'),('1250000','1.3M'),('123456789','123.5M')]:
   page.locator('button').filter(has_text='Total impressions').locator('span').evaluate('(el,value)=>{el.textContent=value;el.title=value}',value)
   expect(panel.locator('.gsc-summary dd').nth(1)).to_have_text(formatted)
   expect(panel.locator('.gsc-summary dd').nth(1)).to_have_attribute('title',value)
   panel.set_viewport_size(dict(width=320,height=900))
   panel.wait_for_function("""()=>[...document.querySelectorAll('.gsc-summary dd')].every(el=>{const range=document.createRange();range.selectNodeContents(el);const rect=range.getBoundingClientRect();return rect.height<=36&&rect.width<=el.clientWidth+1})""")
  page.locator('button').filter(has_text='Total impressions').locator('span').evaluate("el=>{el.textContent='25524';el.title='25524'}")
  expect(panel.locator('.gsc-summary dd').nth(1)).to_have_text('25.5K')
  panel.set_viewport_size(dict(width=430,height=900));panel.locator('.gsc-summary').screenshot(path='/tmp/domain-gsc-metrics-fixed.png')

cases['gsc-large-metrics']=gsc_large_metrics
cases['gsc-compact-autocomplete']=gsc_compact_autocomplete
cases['gsc-pending-resources']=gsc_pending_resources
def unsupported_site_cache(p):
 with fixture(p) as (context,worker,panel,page):
  worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');sites.items[0].domains=[{domain:'example.test',is_primary:1}];await chrome.storage.local.set({sites})}")
  expect(panel.get_by_role('alert')).to_contain_text('网站域名格式无效')
  expect(picker(panel).locator('option[value="1"]')).to_have_text('example.test')
  assert worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');return typeof sites.items[0].domains[0]}")=='object'
  assert not writes

cases['unsupported-site-cache']=unsupported_site_cache
def manual_tool_during_page_read(p):
 with fixture(p) as (context,worker,panel,page):
  panel.evaluate("""()=>{window.savedSend=chrome.runtime.sendMessage;window.pausePage=true;chrome.runtime.sendMessage=async message=>{const result=await window.savedSend(message);if(message.type==='CURRENT_PAGE'&&window.pausePage){window.pausePage=false;await new Promise(resolve=>window.releasePage=resolve)}return result}}""")
  page.goto('https://example.test/article');page.bring_to_front();panel.wait_for_function('typeof window.releasePage==="function"')
  panel.get_by_role('button',name='Note：添加笔记',exact=True).evaluate('el=>el.click()');expect(panel.get_by_label('想法内容',exact=True)).to_be_visible();panel.get_by_label('想法内容',exact=True).fill('Manual choice survives late page detection')
  panel.evaluate('window.releasePage()');expect_tool(panel,'录入');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('Manual choice survives late page detection');assert not writes

cases['manual-tool-during-page-read']=manual_tool_during_page_read
def renewal_queue(p):
 global renewal_domains
 today=datetime.now(timezone(timedelta(hours=8))).date()
 renewal_domains=[dict(id=index,website_id=1,domain=name,registrar='Dynadot',registrar_date='2025-01-01',expiry_date=(today+timedelta(days=days)).isoformat(),is_primary=1) for index,name,days in [(7,'example.test',20),(8,'second.test',-1),(9,'far.test',91),(10,'edge.test',90)]]
 try:
  with fixture(p) as (context,worker,panel,page):
   nav(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True);expect(renew.get_by_role('heading',name='域名续费',exact=True)).to_have_count(0)
   queue=renew.get_by_role('region',name='90 天内到期',exact=True);expect(queue.get_by_role('listitem')).to_have_count(3);assert queue.get_by_role('listitem').first.inner_text().startswith('second.test');expect(queue.get_by_text('far.test',exact=True)).to_have_count(0)
   queue.get_by_role('button',name='选择 example.test',exact=True).click();renew.get_by_label('续费页面内容').fill('Keep first');renew.get_by_label('新的到期日').fill('2029-01-01');queue.get_by_role('button',name='选择 second.test',exact=True).click();renew.get_by_label('续费页面内容').fill('Keep second');queue.get_by_role('button',name='选择 example.test',exact=True).click();expect(renew.get_by_label('续费页面内容')).to_have_value('Keep first');expect(renew.get_by_label('新的到期日')).to_have_value('2029-01-01');assert not writes
   for width in [320,360,430,640]:
    panel.set_viewport_size(dict(width=width,height=900));assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth');row=queue.get_by_role('listitem').first
    for button in row.get_by_role('button').all():assert button.bounding_box()['y']<row.bounding_box()['y']+row.bounding_box()['height']
   panel.set_viewport_size(dict(width=430,height=900));panel.screenshot(path='/tmp/domain-panel-renewal.png');panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认更新到期日',exact=True).click();expect(queue.get_by_role('listitem')).to_have_count(2);expect(queue.get_by_text('example.test',exact=True)).to_have_count(0);assert writes==[('/api/domains/sync',dict(items=[dict(domain='example.test',id=7,changes=dict(expiry_date='2029-01-01'),expected=dict(expiry_date=str(today+timedelta(days=20))))]))]
   renewal_domains=[];renew.get_by_role('button',name='刷新域名资料',exact=True).click();expect(queue.get_by_text('暂无 90 天内到期的域名',exact=True)).to_be_visible()
 finally:renewal_domains=None


def dynadot_renewal(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.dynadot.com/**',lambda route:route.fulfill(content_type='text/html',body='<table style="display:none"><tr><th>Domain</th><th>Expiration</th></tr><tr><td>hidden.test</td><td>2030/01/01</td></tr></table><table><tr><th>Domains (1)</th><th>Expiration</th><th>Registered</th><th>DNS Settings</th><th>Renewal Price</th><th>Auth Code</th></tr><tr><td>example.test</td><td>2027/02/26</td><td>2026/02/26</td><td>ns.cloudflare.com</td><td>USD 12.50 / year</td><td>DO-NOT-COLLECT</td></tr></table>'))
  worker.evaluate("async()=>{const {toolDrafts={}}=await chrome.storage.local.get('toolDrafts');toolDrafts['bindings:global']={version:2,rules:[]};await chrome.storage.local.set({toolDrafts})}");panel.reload();page.goto('https://www.dynadot.com/account/domain/name.html');page.bring_to_front();expect_tool(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True);expect(renew.get_by_label('续费页面内容')).to_have_value('');assert not writes
  button=renew.get_by_role('button',name='读取当前页面',exact=True);expect(button).to_be_enabled();button.evaluate('el=>el.click()');expect(renew.get_by_label('新的到期日')).to_have_value('2027-02-26');expect(renew.get_by_label('已有域名')).to_have_value('7');assert 'hidden.test' not in renew.get_by_label('续费页面内容').input_value();assert not writes
  expect(renew.get_by_label('注册日期',exact=True)).to_have_value('2026-02-26');expect(renew.get_by_label('DNS 设置',exact=True)).to_have_value('ns.cloudflare.com');expect(renew.get_by_label('续费报价',exact=True)).to_have_value('12.5');expect(renew.get_by_label('币种',exact=True)).to_have_value('USD');expect(renew.get_by_label('续费月数',exact=True)).to_have_count(0);assert 'DO-NOT-COLLECT' not in renew.get_by_label('续费页面内容').input_value()
  page.evaluate("document.body.innerHTML='<div role=grid><div role=row><span role=columnheader>Registered</span><span role=columnheader>Domain</span><span role=columnheader>Expiration</span></div><div role=row><span role=gridcell>2025/01/01</span><span role=gridcell>example.test</span><span role=gridcell>2027/02/26</span></div></div>'");expect(button).to_be_enabled();button.evaluate('el=>el.click()');expect(renew.get_by_label('新的到期日')).to_have_value('2027-02-26');expect(renew.get_by_label('注册日期',exact=True)).to_have_value('2025-01-01');assert not writes
  navigate(panel,'MD',preserve_page=True);page.evaluate("document.body.append('Changed content')");expect_tool(panel,'MD');page.goto('https://www.dynadot.com/account/domain/name.html?page=2');page.bring_to_front();expect_tool(panel,'续费');expect(renew.get_by_label('新的到期日')).to_have_value('2027-02-26')
  worker.evaluate("async()=>{const {toolDrafts={}}=await chrome.storage.local.get('toolDrafts');toolDrafts['bindings:global']={version:2,rules:[{pattern:'dynadot.com',tool:'renewal',enabled:false}]};await chrome.storage.local.set({toolDrafts})}");panel.reload();expect_tool(panel,'MD');assert not writes

def related_records(p):
 global search_history,income_history
 search_history=[dict(id=1,domain='example.test',query='site:example.test',scope='scope',estimated_count=12,captured_at='2026-11-01T00:00:00Z',saved_at='2026-11-01T00:00:00Z')]
 income_history=[dict(id=1,income_month='2026-11',source='Affiliate',currency='USD',amount=10,origin='website')]
 try:
  with fixture(p) as (context,worker,panel,page):
   nav(panel,'收入');income=panel.get_by_role('region',name='登记月收入',exact=True);expect(income.get_by_role('heading',name='月收入',exact=True)).to_have_count(0);assert not any('/income?' in path for path in reads)
   income.get_by_label('收入金额',exact=True).fill('29');income.get_by_text('最近收入',exact=True).click();table=income.get_by_role('region',name='最近收入记录',exact=True);expect(table.locator('tbody tr')).to_have_count(1);expect(table).to_contain_text('10 USD');expect(income.get_by_label('收入金额',exact=True)).to_have_value('29');before=reads.count('/api/websites/1/income?view=extension');income.get_by_text('最近收入',exact=True).click();income.get_by_text('最近收入',exact=True).click();expect(table).to_be_visible();assert reads.count('/api/websites/1/income?view=extension')==before
   picker(panel).select_option('2');expect(table).to_have_count(0);expect(income.get_by_text('暂无收入记录',exact=True)).to_be_visible();picker(panel).select_option('1');expect(table.locator('tbody tr')).to_have_count(1);expect(income.get_by_label('收入金额',exact=True)).to_have_value('29')
   nav(panel,'Site');site=panel.get_by_role('region',name='Google Site 查询',exact=True);expect(site.get_by_role('heading',name='Google Site 数量',exact=True)).to_have_count(0);assert not any(path.endswith('/site-search') for path in reads);site.get_by_text('历史记录',exact=True).click();expect(site.get_by_role('region',name='本机 Site 数量历史').locator('tbody tr')).to_have_count(1);expect(site).to_contain_text('site:example.test');assert not writes
   picker(panel).select_option('2');site.get_by_text('历史记录',exact=True).click();expect(site.get_by_role('region',name='本机 Site 数量历史')).to_have_count(0);expect(site.get_by_text('暂无历史记录',exact=True)).to_be_visible();picker(panel).select_option('1')
   nav(panel,'录入');panel.get_by_label('录入内容',exact=True).select_option('metrics');reference=panel.get_by_role('region',name='本站录入参考',exact=True);expect(reference.get_by_role('heading',name='已保存指标',exact=True)).to_be_visible();assert panel.locator('.form-section>legend').evaluate("element=>element.getBoundingClientRect().width<=1");panel.get_by_label('录入内容',exact=True).select_option('task');expect(reference.get_by_role('heading',name=re.compile('本站待办'))).to_be_visible();reference.get_by_role('button',name='查看',exact=True).click();expect_tool(panel,'网站');assert not writes
 finally:search_history=[];income_history=[]

def startup_page_switch(p):
 with fixture(p) as (context,worker,panel,page):
  context.route('https://www.dynadot.com/**',lambda route:route.fulfill(content_type='text/html',body='<p>Domains</p>'))
  panel.add_init_script("(()=>{const send=chrome.runtime.sendMessage.bind(chrome.runtime);let held=false;chrome.runtime.sendMessage=async message=>{const result=await send(message);if(message.type==='CURRENT_PAGE'&&!held){held=true;await new Promise(resolve=>window.releaseInitialPage=resolve)}return result}})()")
  panel.reload();panel.wait_for_function('()=>typeof window.releaseInitialPage==="function"');page.goto('https://www.dynadot.com/account/domain/name.html');page.bring_to_front();panel.evaluate('window.releaseInitialPage()');expect_tool(panel,'续费');assert not writes

def binding_limit(p):
 with fixture(p) as (context,worker,panel,page):
  worker.evaluate("async()=>{const {toolDrafts={}}=await chrome.storage.local.get('toolDrafts');toolDrafts['bindings:global']={version:2,rules:Array.from({length:32},(_,index)=>({pattern:'host'+index+'.test',tool:'markdown',enabled:false}))};await chrome.storage.local.set({toolDrafts})}");panel.reload();expect(panel.get_by_role('button',name='更多操作',exact=True)).to_be_enabled();panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='网址绑定',exact=True).click();dialog=panel.get_by_role('dialog',name='网址绑定',exact=True);expect(dialog.locator('.binding-row')).to_have_count(32);dialog.get_by_role('button',name='保存绑定',exact=True).click();expect(dialog).not_to_be_visible();assert not writes

def renewal_sync(p):
 global renewal_domains
 today=datetime.now(timezone(timedelta(hours=8))).date()
 renewal_domains=[dict(id=7,domain='example.test',website_id=1,website_name='Example',website_lifecycle='active',registrar='Dynadot',registrar_date='2026-01-01',expiry_date=str(today+timedelta(days=20)),is_primary=1),dict(id=8,domain='alias.test',website_id=1,website_name='Example',website_lifecycle='active',registrar='Dynadot',registrar_date='2026-01-01',expiry_date=str(today-timedelta(days=1)),is_primary=0)]
 try:
  with fixture(p) as (context,worker,panel,page):
   nav(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True)
   raw='Domain\tRegistered\tExpiration\tDNS\tRenewal Price\tRegistrar\nexample.test\t2026/01/02\t2029/01/01\tns1.host.test ns2.host.test\tUSD 12.50 / year\tDynadot\nnew.test\t2026/02/03\t2028/02/03\tDynadot DNS\tCNY 88 / 2 年\tDynadot'
   renew.get_by_label('续费页面内容',exact=True).fill(raw);renew.get_by_role('button',name='识别资料',exact=True).click()
   rows=renew.locator('.renewal-row');expect(rows).to_have_count(2);expect(rows.nth(0)).to_contain_text('更新');expect(rows.nth(1)).to_contain_text('新增')
   expect(rows.nth(0)).to_contain_text('2026-01-01 → 2026-01-02');expect(rows.nth(0)).to_contain_text('ns1.host.test');assert not writes
   renew.get_by_label('已有域名',exact=True).select_option('8');expect(rows).to_have_count(0);renew.get_by_label('已有域名',exact=True).select_option('');expect(rows).to_have_count(2);expect(renew.get_by_label('续费页面内容',exact=True)).to_have_value(raw)
   for width in [320,360,430,640]:
    panel.set_viewport_size(dict(width=width,height=900));assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
   rows.nth(0).get_by_role('checkbox').check();rows.nth(1).get_by_role('checkbox').check()
   panel.set_viewport_size(dict(width=430,height=900));panel.screenshot(path='/tmp/domain-renewal-review.png',full_page=True)
   panel.once('dialog',lambda dialog:dialog.dismiss());renew.get_by_role('button',name='确认提交 2 项',exact=True).click();assert not writes
   panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 2 项',exact=True).click();expect(renew.get_by_role('status')).to_contain_text('新增 1 · 更新 1')
   assert len(writes)==1 and writes[0][0]=='/api/domains/sync';assert len(writes[0][1]['items'])==2
   assert writes[0][1]['items'][0]['expected']['registrar_date']=='2026-01-01';assert renewal_domains[-1]['website_id'] is not None and renewal_domains[-1]['is_primary']==1
   expect(renew.get_by_role('status')).to_contain_text('新建网站 1')
   expect(rows).to_have_count(0);expect(renew.get_by_label('续费页面内容',exact=True)).to_have_value('')
   nav(panel,'网站');expect(panel.get_by_label('目标网站',exact=True).locator('option').filter(has_text='new.test')).to_have_count(1)
   panel.reload();nav(panel,'续费');expect(renew.locator('.renewal-row')).to_have_count(0)
   queue=renew.get_by_role('region',name='90 天内到期',exact=True);expect(queue.get_by_role('listitem')).to_have_count(1)
   stop=queue.get_by_role('button',name='停止 alias.test 所属网站',exact=True)
   panel.once('dialog',lambda dialog:dialog.dismiss())
   with panel.expect_event('dialog'):stop.click()
   expect(stop).to_be_enabled();assert len(writes)==1
   dialogs=[]
   def accept_stop(dialog):dialogs.append(dialog.message);dialog.accept()
   panel.once('dialog',accept_stop);queue.get_by_role('button',name='停止 alias.test 所属网站',exact=True).click();expect(queue.get_by_role('listitem')).to_have_count(0);expect(queue.get_by_text('暂无 90 天内到期的域名',exact=True)).to_be_visible();assert '整个网站' in dialogs[0] and '自动续费' in dialogs[0]
   assert writes[-1]==('/api/websites/1',dict(lifecycle='stopped'));assert renewal_domains[0]['website_lifecycle']=='stopped'
   panel.reload();nav(panel,'续费');expect(renew.get_by_role('region',name='90 天内到期',exact=True).get_by_role('listitem')).to_have_count(0)
   panel.screenshot(path='/tmp/domain-renewal-stop.png',full_page=True)
 finally:renewal_domains=None

def renewal_conflict(p):
 global renewal_domains
 renewal_domains=[dict(id=7,domain='example.test',website_id=1,website_name='Example',website_lifecycle='active',registrar='Dynadot',registrar_date='2026-01-01',expiry_date='2027-01-01',is_primary=1)]
 try:
  with fixture(p) as (context,worker,panel,page):
   nav(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True)
   renew.get_by_label('续费页面内容',exact=True).fill('Domain\tExpiration\nexample.test\t2028/01/01\nmissing.test\t2028/02/02');renew.get_by_role('button',name='识别资料',exact=True).click()
   changed=renew.locator('.renewal-row[data-domain="example.test"]');missing=renew.locator('.renewal-row[data-domain="missing.test"]');expect(missing).to_contain_text('缺少注册日期');expect(missing.get_by_role('checkbox')).to_be_disabled()
   changed.get_by_role('checkbox').check();renewal_domains[0]['expiry_date']='2030-01-01';panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 1 项',exact=True).click()
   expect(renew.get_by_role('alert')).to_contain_text('未覆盖');expect(renew.locator('.renewal-row')).to_have_count(2);assert renewal_domains[0]['expiry_date']=='2030-01-01'
   renew.get_by_role('button',name='刷新域名资料',exact=True).click();expect(changed).to_contain_text('2030-01-01 → 2028-01-01')
   changed.get_by_role('checkbox').uncheck();missing.get_by_label('注册商',exact=True).fill('Dynadot');missing.get_by_label('注册日期',exact=True).fill('2026-02-02');expect(missing.get_by_role('checkbox')).to_be_enabled();missing.get_by_role('checkbox').check()
   panel.reload();nav(panel,'续费');expect(renew.locator('.renewal-row')).to_have_count(2);expect(renew.locator('.renewal-row[data-domain="missing.test"]').get_by_role('checkbox')).to_be_checked()
   panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 1 项',exact=True).click();expect(renew.get_by_role('status')).to_contain_text('新增 1');expect(renew.locator('.renewal-row')).to_have_count(1);assert len(renewal_domains)==2
 finally:renewal_domains=None

def dynadot_completion(p):
 global renewal_domains
 today=datetime.now(timezone(timedelta(hours=8))).date()
 renewal_domains=[dict(id=7,domain='example.test',website_id=1,website_name='Example',website_lifecycle='stopped',registrar='Dynadot',registrar_date='2026-01-01',expiry_date=str(today-timedelta(days=1)),is_primary=1),dict(id=9,domain='unassigned.test',website_id=None,registrar='Other',registrar_date='2026-01-01',expiry_date=str(today+timedelta(days=90)),is_primary=0)]
 html='<button><span class="translate-curr-text">EN - CAD ($)</span></button><table><tr><th><input type="checkbox"></th><th>Domains (134)</th><th></th><th>Expiration<span>\uf106</span><i>\uf059</i></th><th>Registered</th><th>DNS Settings</th><th>Folder</th><th>Renewal Cost<i>\uf059</i></th><th>Actions</th></tr><tr><td><input type="checkbox"></td><td><a href="/account/domain/name/edit.html?domain_id=1">new.test</a></td><td>  </td><td>2027/11/29</td><td>2026/11/29</td><td><a>NS: hasslo.ns.cloudflare.com noor.ns.cloudflare.com</a></td><td style="display:none">private folder</td><td><span>$11.62</span> - <a>Renew</a></td><td>private action</td></tr><tr><td></td><td>other.test</td><td> </td><td>2028/01/01</td><td>2026/01/01</td><td>Dynadot DNS</td><td>folder</td><td>$15 - Renew</td><td></td></tr></table>'
 try:
  with fixture(p) as (context,worker,panel,page):
   context.route('https://www.dynadot.com/**',lambda route:route.fulfill(content_type='text/html; charset=utf-8',body=html))
   page.goto('https://www.dynadot.com/account/domain/name/list.html');page.bring_to_front();expect_tool(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True)
   queue=renew.get_by_role('region',name='90 天内到期',exact=True);expect(queue.get_by_role('listitem')).to_have_count(1);expect(queue).to_contain_text('unassigned.test');expect(queue.get_by_role('button',name=re.compile('停止'))).to_have_count(0)
   renew.get_by_label('续费页面内容',exact=True).fill('Domain\tExpiration\nnew.test\t2027/11/29');page.bring_to_front();renew.get_by_role('button',name='识别资料',exact=True).evaluate('element=>element.click()');row=renew.locator('.renewal-row');expect(row).to_have_count(1)
   expect(renew.locator('fieldset').first).to_be_enabled()
   expect(row.get_by_label('注册商',exact=True)).to_have_value('Dynadot');expect(row.get_by_label('注册日期',exact=True)).to_have_value('2026-11-29');expect(row.get_by_label('DNS 设置',exact=True)).to_have_value('hasslo.ns.cloudflare.com');expect(row.get_by_label('续费报价',exact=True)).to_have_value('11.62');expect(row.get_by_label('币种',exact=True)).to_have_value('CAD');expect(row.get_by_label('续费月数',exact=True)).to_have_count(0);expect(row.get_by_role('checkbox')).to_be_enabled();assert not writes
   row.get_by_label('注册日期',exact=True).fill('2026-10-01');row.get_by_label('DNS 设置',exact=True).fill('manual DNS');renew.get_by_role('button',name='识别资料',exact=True).click();expect(row.get_by_label('注册日期',exact=True)).to_have_value('2026-10-01');expect(row.get_by_label('DNS 设置',exact=True)).to_have_value('manual DNS')
   panel.reload();expect_tool(panel,'续费');expect(row.get_by_label('注册商',exact=True)).to_have_value('Dynadot');expect(row.get_by_label('注册日期',exact=True)).to_have_value('2026-10-01')
   renew.get_by_role('button',name='读取当前页面',exact=True).evaluate('element=>element.click()');expect(renew.locator('.renewal-row')).to_have_count(2);raw=renew.get_by_label('续费页面内容',exact=True).input_value();assert 'Registrar' in raw and 'Dynadot' in raw and 'Currency' in raw and 'CAD' in raw;assert 'private folder' not in raw and 'private action' not in raw
   page.evaluate("document.querySelector('table tr:nth-child(2) td:nth-child(6) a').textContent='NS: hasslo.ns.cloudflare.com noor.ns....'")
   renew.get_by_role('button',name='读取当前页面',exact=True).evaluate('element=>element.click()');new=renew.locator('.renewal-row[data-domain="new.test"]');expect(new.get_by_label('DNS 设置',exact=True)).to_have_value('hasslo.ns.cloudflare.com');expect(new.get_by_role('checkbox')).to_be_enabled();expect(new).not_to_contain_text('DNS 设置显示截断')
   page.evaluate("document.querySelector('table tr:nth-child(2) td:nth-child(6) a').textContent='Dynadot DNS: 167.88.177.211 www.beleu...'")
   renew.get_by_role('button',name='读取当前页面',exact=True).evaluate('element=>element.click()');expect(new.get_by_label('DNS 设置',exact=True)).to_have_value('167.88.177.211');expect(new.get_by_role('checkbox')).to_be_enabled()
   worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');const row=toolDrafts['renewal:global'].candidates.find(row=>row.domain==='new.test');row.dns_config='NS: helios.dns-parking.com aster.dns-...';row.issues=['DNS 设置显示截断，请补齐完整值或清空以跳过，不会自动写入残缺内容'];await chrome.storage.local.set({toolDrafts})}")
   panel.reload();expect_tool(panel,'续费');expect(new.get_by_label('DNS 设置',exact=True)).to_have_value('helios.dns-parking.com');expect(new.get_by_role('checkbox')).to_be_enabled();expect(new).not_to_contain_text('DNS 设置显示截断')
   page.evaluate("document.querySelector('table tr:nth-child(2) td:nth-child(6) a').textContent='NS: hasslo.ns.... noor.ns.cloudflare.com'")
   renew.get_by_role('button',name='读取当前页面',exact=True).evaluate('element=>element.click()');expect(new).to_contain_text('DNS 设置显示截断');expect(new.get_by_role('checkbox')).to_be_disabled()
   new.get_by_label('DNS 设置',exact=True).fill('NS: hasslo.ns.cloudflare.com noor.ns.cloudflare.com');expect(new.get_by_role('checkbox')).to_be_enabled()
   page.evaluate("document.querySelector('table tr:nth-child(2) td:nth-child(6) a').title='NS: hasslo.ns.cloudflare.com noor.ns.cloudflare.com'")
   renew.get_by_role('button',name='读取当前页面',exact=True).evaluate('element=>element.click()');expect(new.get_by_label('DNS 设置',exact=True)).to_have_value('hasslo.ns.cloudflare.com');expect(new.get_by_role('checkbox')).to_be_enabled()
   for width in [320,430,640]:panel.set_viewport_size(dict(width=width,height=900));assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
   assert not writes;new.get_by_role('checkbox').check();panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 1 项',exact=True).click();expect(renew.get_by_role('status')).to_contain_text('新增 1')
   assert len(writes)==1 and writes[0][0]=='/api/domains/sync';assert writes[0][1]['items'][0]['changes']['dns_config']=='hasslo.ns.cloudflare.com'
 finally:renewal_domains=None

def login_permission_gesture(p):
 with fixture(p,permission_gesture=True) as (context,worker,panel,page):
  expect(panel.get_by_role('navigation',name='收集入口')).to_be_visible();assert not writes

def stopped_site_reminders(p):
 global renewal_domains
 today=datetime.now(timezone(timedelta(hours=8))).date()
 renewal_domains=[dict(id=7,domain='example.test',website_id=1,website_lifecycle='stopped',expiry_date=str(today+timedelta(days=10)))]
 try:
  with fixture(p) as (context,worker,panel,page):
   reminder=panel.get_by_role('region',name='域名到期提醒',exact=True);expect(reminder).to_have_count(0)
   renewal_domains[0]['website_lifecycle']='active';panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(reminder).to_be_visible()
   renewal_domains[0]['website_lifecycle']='stopped';panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(reminder).to_have_count(0);assert not writes
 finally:renewal_domains=None

cases['stopped-site-reminders']=stopped_site_reminders
def renewal_compact_quote(p):
 global renewal_domains
 renewal_domains=[dict(id=7,domain='example.test',website_id=1,website_lifecycle='active',registrar='Dynadot',registrar_date='2026-01-01',expiry_date='2027-01-01',renewal_price=10,renewal_currency='USD',renewal_period_months=24)]
 try:
  with fixture(p) as (context,worker,panel,page):
   nav(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料',exact=True)
   renew.get_by_label('续费页面内容',exact=True).fill('Domain\tRegistered\tExpiration\tDNS\tRenewal Price\tRegistrar\nexample.test\t2026/01/01\t2028/01/01\tns1.host.test\tUSD 12.50 / year\tDynadot');renew.get_by_role('button',name='识别资料',exact=True).click()
   row=renew.locator('.renewal-row');expect(row).not_to_contain_text('续费月数');expect(row.get_by_label('续费月数',exact=True)).to_have_count(0)
   quote=row.get_by_role('group',name='续费报价及币种',exact=True);expect(quote).to_be_visible();expect(quote.get_by_label('续费报价',exact=True)).to_have_value('12.5');expect(quote.get_by_label('币种',exact=True)).to_have_value('USD')
   for width in [320,360,430,640]:
    panel.set_viewport_size(dict(width=width,height=900));expiry=row.get_by_label('新的到期日',exact=True).bounding_box();amount=quote.bounding_box();assert amount['x']>=expiry['x']+expiry['width'] and abs(expiry['y']-amount['y'])<=1
    for control in [quote.get_by_label('续费报价',exact=True),quote.get_by_label('币种',exact=True)]:
     control.focus();expect(quote).to_have_css('border-top-color','rgb(32, 107, 234)');expect(control).to_have_css('border-top-width','0px');expect(control).to_have_css('box-shadow','none')
    assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if width==430:panel.screenshot(path='/tmp/domain-renewal-compact-quote.png',full_page=True)
   labels=row.locator('.renewal-diff dt').all_text_contents();assert '币种' not in labels and '续费月数' not in labels;expect(row.locator('.renewal-diff')).to_contain_text('12.5 USD / 年')
   quote.get_by_label('续费报价',exact=True).fill('0');quote.get_by_label('币种',exact=True).fill('');expect(row.get_by_role('checkbox')).to_be_disabled();assert not writes
   quote.get_by_label('币种',exact=True).fill('cad');expect(quote.get_by_label('币种',exact=True)).to_have_value('CAD');expect(row.get_by_role('checkbox')).to_be_enabled()
   panel.reload();nav(panel,'续费');expect(quote.get_by_label('续费报价',exact=True)).to_have_value('0');expect(quote.get_by_label('币种',exact=True)).to_have_value('CAD')
   row.get_by_role('checkbox').check();panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 1 项',exact=True).click();expect(renew.get_by_role('status')).to_contain_text('更新 1')
   assert len(writes)==1;changes=writes[0][1]['items'][0]['changes'];assert changes['renewal_price']==0 and changes['renewal_currency']=='CAD' and changes['renewal_period_months']==12
 finally:renewal_domains=None

cases['renewal-compact-quote']=renewal_compact_quote
cases['login-permission-gesture']=login_permission_gesture
cases['dynadot-completion']=dynadot_completion
cases['renewal-sync']=renewal_sync
cases['renewal-conflict']=renewal_conflict
cases['binding-limit']=binding_limit
cases['startup-page-switch']=startup_page_switch
cases['renewal-queue']=renewal_queue
cases['dynadot-renewal']=dynadot_renewal
cases['related-records']=related_records

def perplexity_prompts(p):
 with fixture(p) as (context,worker,panel,page):
  phrase='请阅读下面的文章,判断是否有价值。有价值才继续,把可复用的方法提炼成极简的通用提示词,并结合我的业务场景给出迁移方向。'
  context.route('https://www.perplexity.ai/**',lambda route:route.fulfill(content_type='text/html; charset=utf-8',body='<aside>'+phrase+'</aside><main><p id="message">普通对话</p><p style="display:none">'+phrase+'</p></main>'))
  panel.evaluate("()=>{window.promptSignals=[];chrome.runtime.onMessage.addListener(message=>{if(message.type==='COLLECTOR_STATE'&&message.state?.kind==='prompts')window.promptSignals.push(message.state)})}")
  page.goto('https://www.perplexity.ai/search/one');page.bring_to_front();expect_tool(panel,'MD')
  panel.wait_for_function('()=>window.promptSignals.at(-1)?.ready===false')
  page.locator('#message').evaluate('(element,text)=>element.textContent=text',phrase.replace(',','，\n'))
  expect_tool(panel,'提示词');expect(panel.get_by_role('form',name='快捷添加提示词')).to_be_visible();expect(panel.get_by_label('粘贴原始内容',exact=True)).to_have_value('');assert not writes
  navigate(panel,'MD',preserve_page=True)
  page.locator('#message').evaluate("element=>element.textContent='普通对话'");panel.wait_for_function('()=>window.promptSignals.at(-1)?.ready===false')
  page.locator('#message').evaluate('(element,text)=>element.textContent=text',phrase);panel.wait_for_function('()=>window.promptSignals.at(-1)?.ready===true');expect_tool(panel,'MD')
  page.goto('https://www.perplexity.ai/search/manual');page.bring_to_front();expect_tool(panel,'MD');panel.wait_for_function('()=>window.promptSignals.at(-1)?.url.endsWith("/manual")&&window.promptSignals.at(-1)?.ready===false')
  navigate(panel,'维护',preserve_page=True);page.locator('#message').evaluate('(element,text)=>element.textContent=text',phrase);panel.wait_for_function('()=>window.promptSignals.at(-1)?.ready===true');expect_tool(panel,'维护')
  page.goto('https://www.perplexity.ai/search/two');page.bring_to_front();expect_tool(panel,'MD');panel.wait_for_function('()=>window.promptSignals.at(-1)?.url.endsWith("/two")&&window.promptSignals.at(-1)?.ready===false')
  panel.get_by_role('button',name='更多操作',exact=True).click();panel.get_by_role('menuitem',name='设置',exact=True).click();dialog=panel.get_by_role('dialog',name='设置',exact=True);expect(dialog).to_be_visible()
  page.locator('#message').evaluate('(element,text)=>element.textContent=text',phrase);panel.wait_for_function('()=>window.promptSignals.at(-1)?.ready===true');expect(dialog).to_be_visible()
  panel.keyboard.press('Escape');expect_tool(panel,'提示词');assert not writes
  state=panel.evaluate('()=>window.promptSignals.at(-1)');assert set(state)=={'url','kind','ready','reason'} and phrase not in json.dumps(state,ensure_ascii=False)
  navigate(panel,'MD',preserve_page=True);page.evaluate("()=>{history.pushState({},'', '/search/spa');document.querySelector('#message').append(document.createTextNode(' 同页导航'))}")
  expect_tool(panel,'提示词');assert not writes
  context.route('https://perplexity.ai/**',lambda route:route.fulfill(content_type='text/html; charset=utf-8',body='<main><p>'+phrase+'</p></main>'))
  page.goto('https://perplexity.ai/search/article');page.bring_to_front();expect_tool(panel,'提示词');assert not writes

def prompt_editor_layout(p):
 with fixture(p) as (context,worker,panel,page):
  panel.get_by_role('button',name='Prompt：添加提示词',exact=True).click();form=panel.get_by_role('form',name='快捷添加提示词',exact=True)
  expect(form.get_by_label('粘贴原始内容',exact=True)).to_have_css('font-size','14px')
  body='  1. 保留首行缩进。\n\n'+'保留正文原样。\n'*80;raw='【提示词标题】转化.任务分流与询盘交接\n \t\n\n'+body
  form.get_by_label('粘贴原始内容',exact=True).fill(raw)
  for width,height in [(320,600),(360,900),(430,900),(640,900)]:
   panel.set_viewport_size(dict(width=width,height=height));form.get_by_role('button',name='识别',exact=True).click()
   category=form.get_by_label('分类',exact=True);title=form.get_by_label('标题',exact=True);content=form.get_by_label('正文',exact=True);save=form.get_by_role('button',name='添加提示词',exact=True)
   expect(category).to_have_value('转化');expect(category).to_be_focused();expect(title).to_have_value('任务分流与询盘交接');expect(content).to_have_value(body);expect(content).to_have_css('font-size','14px')
   boxes=[element.bounding_box() for element in [category,title,content,save]];assert abs(boxes[0]['y']-boxes[1]['y'])<1 and boxes[0]['x']+boxes[0]['width']<boxes[1]['x']
   assert boxes[0]['width']<=100 and boxes[1]['width']>boxes[0]['width'];assert boxes[2]['height']>=height*0.45,(width,boxes)
   main=panel.locator('main').bounding_box();assert boxes[0]['y']>=main['y'] and boxes[3]['y']+boxes[3]['height']<=main['y']+main['height'],(width,height,boxes,main)
   assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
   panel.keyboard.press('Tab');expect(title).to_be_focused();panel.keyboard.press('Tab');expect(content).to_be_focused()
   panel.screenshot(path='/tmp/domain-prompt-editor-'+str(width)+'.png')
  expect(form.get_by_label('粘贴原始内容',exact=True)).to_have_value(raw);assert not writes

cases['perplexity-prompts']=perplexity_prompts
cases['prompt-editor-layout']=prompt_editor_layout

def prompt_body_expansion(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'提示词');library=panel.get_by_role('region',name='搜索已有提示词',exact=True);expect(library.get_by_role('button',name='同步提示词',exact=True)).to_be_enabled()
  entry=library.get_by_role('button',name='未分类 · First favorite',exact=True);entry.click();body=library.get_by_label('提示词原文',exact=True)
  expect(body).to_have_css('font-size','14px');short=body.bounding_box()['height'];text=('1. 读取项目需求、素材、旧稿和品牌参考，保留原始正文。\n\n'*35)+'最后一行\n'
  body.fill(text)
  for width in [320,430,640]:
   panel.set_viewport_size(dict(width=width,height=900));expect(body).to_have_value(text)
   body.evaluate('element=>element.scrollIntoView({block:"start"})')
   panel.wait_for_function('()=>{const element=document.querySelector(".prompt-original textarea");return element.scrollHeight<=element.clientHeight+1}')
   assert body.bounding_box()['height']>short*3;assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
  entry.click();entry.click();expect(body).to_have_value(text);panel.wait_for_function('()=>{const element=document.querySelector(".prompt-original textarea");return element.scrollHeight<=element.clientHeight+1}')
  library.get_by_role('button',name='取消修改',exact=True).click();expect(body).to_have_value('favorites first raw');assert body.bounding_box()['height']<=short+1
  worker.evaluate("async text=>{const {promptLibrary}=await chrome.storage.local.get('promptLibrary');promptLibrary.items[0].content=text;await chrome.storage.local.set({promptLibrary})}",text)
  expect(body).to_have_value(text);panel.wait_for_function('()=>{const element=document.querySelector(".prompt-original textarea");return element.scrollHeight<=element.clientHeight+1}')
  fallback=panel.evaluate("()=>[...document.styleSheets].flatMap(sheet=>[...sheet.cssRules]).filter(rule=>rule instanceof CSSSupportsRule&&rule.conditionText.replaceAll(' ','')==='not(field-sizing:content)').flatMap(rule=>[...rule.cssRules].map(style=>style.cssText)).join('\\n')")
  assert fallback,'Missing textarea sizing fallback';panel.add_style_tag(content=fallback+'\n.prompt-original textarea{field-sizing:fixed!important}')
  for width in [320,640]:
   panel.set_viewport_size(dict(width=width,height=900));body.fill(text+'追加正文\n')
   panel.wait_for_function('()=>{const element=document.querySelector(".prompt-original textarea");return element.scrollHeight<=element.clientHeight+1}')
  panel.screenshot(path='/tmp/domain-prompt-full-body.png');assert not writes

cases['prompt-body-expansion']=prompt_body_expansion
failed=[]
with sync_playwright() as p:
 for name in sys.argv[1:] or cases:
  try:cases[name](p);print('PASS '+name,flush=True)
  except Exception as error:failed.append(name);print('FAIL '+name+': '+str(error),flush=True);traceback.print_exc()
http.shutdown()
assert not failed,failed
