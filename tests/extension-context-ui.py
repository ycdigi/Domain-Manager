"""Website context and tool drafts in isolated MV3 profiles with local fixture APIs."""
import json,pathlib,shutil,tempfile,threading,re,sys,traceback
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
reads=[];writes=[];created=[];unfavorited=False
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def do_PATCH(self):self.respond()
 def respond(self):
  global unfavorited
  path=self.path
  if self.command!='GET':
   body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
   if path!='/api/login':writes.append((path,body))
  else:reads.append(path)
  if path=='/api/login':data={'token':'fixture'}
  elif path=='/api/websites?view=extension':data=[{'id':1,'domains':['example.test']},{'id':2,'domains':['second.test']}]+created
  elif path=='/api/websites' and self.command=='POST':created.append({'id':3,'domains':[body['domain']['domain']]});data={'website':{'id':3},'domains':[{'id':9,'domain':body['domain']['domain'],'website_id':3}]}
  elif path=='/api/domains' and self.command=='POST':data={'id':9,'website_id':body['website_id'],'domain':body['domain']}
  elif path.startswith('/api/prompts/'):unfavorited=True;data={'id':21,'is_favorite':0}
  elif path=='/api/extension-catalog?kind=domains':data=[{'id':7,'domain':'example.test','website_id':1}]
  elif path=='/api/extension-catalog?kind=accounts':data=[{'id':1,'name':'GH','provider':'github','status':'正常'}]
  elif path=='/api/extension-catalog?kind=resources':data=[]
  elif path=='/api/extension-catalog?kind=adsense':data=[{'id':3,'name':'AdSense A'},{'id':4,'name':'AdSense B'}]
  elif path.startswith('/api/adsense/income') or path.endswith('/income?view=extension'):data=[]
  elif path.startswith('/api/domain-seo'):data=[{'domain_id':7,'domain':'example.test','latest':None}]
  elif path.startswith('/api/prompts?') and 'q=favorites' in path:data={'items':[] if 'page=2' in path and unfavorited else [{'id':21 if 'page=2' in path else 1,'title':'Last favorite' if 'page=2' in path else 'First favorite','is_favorite':1,'excerpt':'Raw'}],'total':20 if unfavorited else 21,'page':2 if 'page=2' in path else 1,'page_size':20}
  elif path.startswith('/api/prompts?'):data={'items':[],'total':0,'page':1,'page_size':20}
  elif path.endswith('extension-context?view=gsc'):data={'gsc_saved_at':None}
  else:data={'website':{'id':2 if '/2/' in path else 1,'name':'Second' if '/2/' in path else 'Example','stage':'增长','next_action':None,'next_action_status':'待做','gsc_saved_at':None},'domains':[],'tasks':[]}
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
def fixture(p,delay_init=False):
 global unfavorited
 reads.clear();writes.clear();created.clear();unfavorited=False
 with tempfile.TemporaryDirectory(prefix='domain-context-test-') as tmp:
  unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension',unpacked)
  manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*','https://search.google.com/*','https://app.ahrefs.com/*','https://example.test/*','https://second.test/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
  context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':900})
  context.route('https://search.google.com/**',lambda route:route.fulfill(content_type='text/html',body=gsc_fixture('breakdown=date' in route.request.url).replace('example.test','second.test' if 'second.test' in route.request.url else 'example.test')))
  context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=ahrefs_fixture()))
  context.route('https://second.test/**',lambda route:route.fulfill(content_type='text/html',body='<p>Second site</p>'))
  context.route('https://example.test/**',lambda route:route.fulfill(content_type='text/html',body='<html><head><meta charset="UTF-8"><title>Example title</title></head><body><pre id="selection">运营.检查页面\n保留提示词原文</pre></body></html>'))
  worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
  panel=context.new_page();errors=[];panel.on('pageerror',lambda e:errors.append(str(e)))
  if delay_init:worker.evaluate("async()=>{const deadline=Date.now()+5000;while(!chrome.storage?.local){if(Date.now()>deadline)throw new Error('MV3 storage not ready');await new Promise(resolve=>setTimeout(resolve,10))}globalThis.realGet=chrome.storage.local.get.bind(chrome.storage.local);globalThis.initRead=new Promise(resolve=>globalThis.initStarted=resolve);chrome.storage.local.get=async(...args)=>{globalThis.initStarted();await new Promise(resolve=>globalThis.releaseInit=resolve);return globalThis.realGet(...args)}}")
  panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html')
  if delay_init:
   expect(panel.get_by_label('服务地址',exact=True)).to_be_disabled();worker.evaluate('async()=>{await globalThis.initRead;chrome.storage.local.get=globalThis.realGet;globalThis.releaseInit()}')
  panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();panel.get_by_label('目标网站').select_option('1')
  page=context.new_page()
  try:
   yield context,worker,panel,page
   assert not errors,errors
  finally:context.close()

def picker(panel):return panel.get_by_label('目标网站',exact=True)
def nav(panel,label):panel.get_by_role('navigation',name='收集入口').get_by_role('button',name=label,exact=True).click()
def visit(page,domain='example.test',mode='page'):
 page.goto(gsc_url.replace('example.test',domain)+mode);page.bring_to_front()
def collect(panel):panel.get_by_role('button',name='智能识别 GSC',exact=True).evaluate('el=>el.click()')

def follow(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  picker(panel).select_option('1')
  visit(page,'second.test','date');expect(picker(panel)).to_have_value('1')
  page.locator('body').evaluate("el=>el.append(document.createTextNode('loaded'))");expect(picker(panel)).to_have_value('1')
  visit(page,'example.test');expect(picker(panel)).to_have_value('1')
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  page.goto('https://second.test/article');page.bring_to_front();expect(picker(panel)).to_have_value('2')
  context.route('https://unknown.test/**',lambda route:route.fulfill(content_type='text/html',body='<p>Unknown</p>'))
  page.goto('https://unknown.test/');page.bring_to_front();expect(picker(panel)).to_have_value('2');expect(panel.get_by_text('当前网页未授权',exact=True)).to_be_visible()
  assert not writes

def gsc_isolation(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='智能识别 GSC')).to_have_attribute('aria-disabled','false');collect(panel)
  expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2)
  visit(page,mode='date');expect(panel.get_by_role('button',name='智能识别 GSC')).to_have_attribute('aria-disabled','false');collect(panel)
  expect(panel.get_by_role('button',name='确认保存 GSC 记录')).to_be_enabled()
  picker(panel).select_option('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0)
  picker(panel).select_option('1');expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(2);expect(panel.get_by_text('2 天',exact=True)).to_be_visible()
  visit(page,'second.test','date');expect(picker(panel)).to_have_value('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0)
  expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(panel.get_by_text('2 天',exact=True)).to_be_visible()
  visit(page,'example.test');expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  panel.reload();expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible();assert not writes

def income_scopes(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'月收入');scope=panel.get_by_label('收入主体',exact=True)
  amount=panel.get_by_label('收入金额',exact=True);expect(amount).to_be_enabled();amount.fill('12');panel.get_by_label('收入来源',exact=True).fill('Affiliate');panel.get_by_label('统计月份',exact=True).fill('2026-11')
  scope.select_option('adsense');account=panel.get_by_label('AdSense 账号',exact=True);account.select_option('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('')
  panel.get_by_label('美元金额',exact=True).fill('21');panel.get_by_label('统计月份',exact=True).fill('2026-11')
  scope.select_option('website');expect(amount).to_have_value('12');expect(panel.get_by_label('收入来源',exact=True)).to_have_value('Affiliate')
  scope.select_option('adsense');expect(account).to_have_value('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('21')
  account.select_option('4');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('');account.select_option('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('21')
  confirmed=panel.get_by_label('已确认收入主体、月份和金额口径');confirmed.check();panel.get_by_label('美元金额',exact=True).fill('22');expect(confirmed).not_to_be_checked()
  confirmed.check();panel.get_by_role('button',name='读取已有值并预览',exact=True).click();expect(panel.get_by_role('button',name='确认保存',exact=True)).to_be_visible();confirmed.uncheck();expect(panel.get_by_role('button',name='确认保存',exact=True)).to_have_count(0)
  nav(panel,'Markdown');nav(panel,'月收入');expect(account).to_have_value('3');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('22');assert not writes
  scope.select_option('website');picker(panel).select_option('2');expect(amount).to_have_value('');amount.fill('33');nav(panel,'Markdown');nav(panel,'当前网站');picker(panel).select_option('1');nav(panel,'月收入');expect(amount).to_have_value('12');picker(panel).select_option('2');expect(amount).to_have_value('33')

def maintenance_kinds(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'维护地址');kind=panel.get_by_label('维护用途',exact=True);url=panel.get_by_label('新的维护地址',exact=True);expect(url).to_be_enabled();url.fill('https://github.com/acme/project')
  kind.select_option('wordpress');expect(url).to_have_value('');url.fill('https://example.test/wp-admin/')
  kind.select_option('github');expect(url).to_have_value('https://github.com/acme/project')
  picker(panel).select_option('2');expect(url).to_have_value('');picker(panel).select_option('1');expect(url).to_have_value('https://github.com/acme/project')
  nav(panel,'Markdown');nav(panel,'维护地址');expect(url).to_have_value('https://github.com/acme/project');assert not writes

def ahrefs_restore(p):
 with fixture(p) as (context,worker,panel,page):
  page.goto('https://app.ahrefs.com/dashboard?tab=overview');page.bring_to_front();button=panel.get_by_role('button',name='识别 Ahrefs',exact=True);expect(button).to_have_attribute('aria-disabled','false');button.evaluate('el=>el.click()')
  rows=panel.get_by_role('region',name='Ahrefs 指标').locator('tbody tr');expect(rows).to_have_count(1)
  nav(panel,'Markdown');nav(panel,'快捷录入');expect(rows).to_have_count(1)
  before=list(reads);panel.reload();expect(rows).to_have_count(1);assert reads==before and not writes

def draft_failure(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'快捷录入');panel.get_by_label('录入内容').select_option('note');field=panel.get_by_label('想法内容',exact=True);field.fill('Draft A')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failDraft=true;chrome.runtime.sendMessage=message=>message.type==='DRAFT'&&window.failDraft?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('Draft A latest');visit(page,'second.test');expect(panel.get_by_role('alert')).to_be_visible();expect(picker(panel)).to_have_value('1');expect(field).to_have_value('Draft A latest')
  panel.evaluate('window.failDraft=false');panel.keyboard.press('Escape');panel.get_by_role('button',name='使用当前网站',exact=True).click();expect(picker(panel)).to_have_value('2');expect(field).to_have_value('')
  picker(panel).select_option('1');expect(field).to_have_value('Draft A latest');assert not writes

def prompt_restore(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'提示词');search=panel.get_by_role('searchbox',name='搜索提示词');search.fill('raw query');panel.get_by_role('button',name='搜索',exact=True).click();expect(panel.get_by_text('没有匹配的提示词',exact=True)).to_be_visible()
  before=list(reads);nav(panel,'Markdown');nav(panel,'提示词');expect(search).to_have_value('raw query');expect(panel.get_by_text('没有匹配的提示词',exact=True)).to_be_visible();assert reads==before
  panel.reload();expect(search).to_have_value('raw query');assert reads==before and not writes

def counts_source(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'快捷录入');panel.get_by_text('识别内容数量',exact=True).click()
  context.route(origin+'/wp-admin/**',lambda route:route.fulfill(content_type='text/html',body='<ul class="subsubsub"><li class="publish"><span class="count">(123)</span></li></ul>'))
  page.goto(origin+'/wp-admin/edit.php');page.bring_to_front();panel.get_by_role('button',name='读取 WordPress 已发布数',exact=True).evaluate('el=>el.click()')
  apply=panel.get_by_role('button',name='检查后带入数量',exact=True);expect(apply).to_be_visible();expect(apply).to_be_disabled()
  panel.get_by_label('已核对来源归属').check();apply.click();expect(panel.get_by_label('文章数量',exact=True)).to_have_value('123');assert not writes

def stale_capture(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('button',name='智能识别 GSC')).to_have_attribute('aria-disabled','false');collect(panel);expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.pauseCapture=true;chrome.runtime.sendMessage=async message=>{if(message.type==='CAPTURE_GSC'&&window.pauseCapture){window.pauseCapture=false;await new Promise(resolve=>window.releaseCapture=resolve)}return window.realSend(message)}}")
  panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(picker(panel)).to_be_disabled();visit(page,'second.test');expect(picker(panel)).to_have_value('1')
  panel.evaluate('window.releaseCapture()');expect(panel.get_by_role('alert')).to_contain_text('页面已变化');expect(picker(panel)).to_have_value('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0)
  panel.keyboard.press('Escape');visit(page);expect(picker(panel)).to_have_value('1');expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible();assert not writes

def windows(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1')
  own=worker.evaluate('chrome.windows.getLastFocused().then(value=>value.id)')
  other=worker.evaluate('(url)=>chrome.windows.create({url,focused:true})',gsc_url.replace('example.test','second.test')+'page')
  expect(picker(panel)).to_have_value('1');panel.get_by_role('button',name='GSC 采集',exact=True).evaluate('el=>el.click()')
  expect(panel.get_by_role('button',name='读取当前 GSC 页面')).to_be_enabled();panel.get_by_role('button',name='读取当前 GSC 页面').evaluate('el=>el.click()');expect(panel.get_by_role('region',name='GSC 网页预览')).to_contain_text('example.test');assert not writes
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
  nav(panel,'快捷录入');panel.get_by_label('录入内容').select_option('website')
  for label,value in [('网站名称','New site'),('域名','new.test'),('注册商','Registrar'),('注册日期','2026-01-01'),('到期日期','2027-01-01')]:panel.get_by_label(label,exact=True).fill(value)
  panel.get_by_role('button',name='保存',exact=True).click();expect(panel.get_by_role('status')).to_contain_text('已保存');panel.get_by_label('录入内容').select_option('metrics');expect(picker(panel)).to_have_value('3');expect(picker(panel).locator('option[value="3"]')).to_have_text('new.test')
  assert len(writes)==1 and writes[0][0]=='/api/websites'

def favorite_last(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'提示词');panel.get_by_role('searchbox',name='搜索提示词').fill('favorites');panel.get_by_label('只看收藏').check();expect(panel.get_by_text('未分类 · First favorite',exact=True)).to_be_visible();panel.get_by_role('button',name='下一页',exact=True).click();expect(panel.get_by_text('未分类 · Last favorite',exact=True)).to_be_visible()
  panel.get_by_role('button',name='取消收藏',exact=True).click();expect(panel.get_by_text('未分类 · First favorite',exact=True)).to_be_visible();expect(panel.get_by_role('button',name='上一页',exact=True)).to_have_count(0)
  assert writes==[('/api/prompts/21',{'is_favorite':False})]

def save_target(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(picker(panel)).to_have_value('1');nav(panel,'快捷录入');panel.get_by_label('录入内容').select_option('note');panel.get_by_label('想法内容',exact=True).fill('Save to A')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async message=>{if(message.type==='API'&&message.method==='POST')await new Promise(resolve=>window.releaseSave=resolve);return window.realSend(message)}}")
  panel.get_by_role('button',name='保存',exact=True).click();expect(picker(panel)).to_be_disabled();visit(page,'second.test');expect(picker(panel)).to_have_value('1');panel.evaluate('window.releaseSave()');expect(picker(panel)).to_have_value('2');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('')
  assert writes==[('/api/websites/1/ai-notes',{'kind':'想法说明','content':'Save to A'})]
  visit(page);expect(picker(panel)).to_have_value('1');expect(panel.get_by_label('想法内容',exact=True)).to_have_value('')

def legacy(p):
 with fixture(p) as (context,worker,panel,page):
  worker.evaluate("chrome.storage.local.set({toolDrafts:{'income:1':{scope:'website',account_id:'',income_month:'2026-11',source:'Affiliate',currency:'USD',amount:'17',raw:'Old A',confirmed:true},'income:2':{scope:'adsense',account_id:'3',income_month:'2026-11',source:'Affiliate',currency:'USD',amount:'27',raw:'Old Adsense',confirmed:true},'renewal:1':{id:'7',raw:'Domain A draft',expiry_date:'2028-01-01',domains:{}},'renewal:2':{id:'8',raw:'Domain B draft',expiry_date:'2029-01-01',domains:{}}}})")
  nav(panel,'月收入');expect(panel.get_by_label('收入主体',exact=True)).to_have_value('adsense');expect(panel.get_by_label('美元金额',exact=True)).to_have_value('27');panel.get_by_label('收入主体',exact=True).select_option('website');expect(panel.get_by_label('收入金额',exact=True)).to_have_value('17');expect(panel.get_by_label('已确认收入主体、月份和金额口径')).not_to_be_checked()
  nav(panel,'域名续费');expect(panel.get_by_text('旧续费草稿待核对',exact=True)).to_be_visible();panel.get_by_text('旧续费草稿待核对',exact=True).click();panel.get_by_role('button',name='example.test · 载入草稿',exact=True).click();expect(panel.get_by_label('续费页面内容',exact=True)).to_have_value('Domain A draft');nav(panel,'Markdown');nav(panel,'域名续费');expect(panel.get_by_label('续费页面内容',exact=True)).to_have_value('Domain A draft');assert not writes

def tool_draft_failure(p):
 with fixture(p) as (context,worker,panel,page):
  nav(panel,'维护地址');field=panel.get_by_label('新的维护地址',exact=True);expect(field).to_be_enabled();field.fill('https://github.com/acme/original')
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failTool=true;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value!==undefined&&window.failTool?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('https://github.com/acme/latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败');panel.keyboard.press('Escape');nav(panel,'Markdown');expect(field).to_have_value('https://github.com/acme/latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败')
  panel.evaluate('window.failTool=false');panel.keyboard.press('Escape');nav(panel,'Markdown');nav(panel,'维护地址');expect(field).to_have_value('https://github.com/acme/latest');assert not writes

def legacy_gsc(p):
 with fixture(p) as (context,worker,panel,page):
  visit(page);expect(panel.get_by_role('button',name='智能识别 GSC')).to_have_attribute('aria-disabled','false');collect(panel);expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible()
  visit(page,'second.test');expect(picker(panel)).to_have_value('2')
  worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');draft.gsc=draft.gscDrafts['1'].gsc;draft.dailyDraft=null;delete draft.version;delete draft.gscDrafts;await chrome.storage.local.set({draft})}")
  panel.reload();expect(picker(panel)).to_have_value('2');expect(panel.get_by_role('region',name='GSC 网页预览')).to_have_count(0);picker(panel).select_option('1');expect(panel.get_by_role('region',name='GSC 网页预览')).to_contain_text('example.test');assert not writes
  worker.evaluate("async()=>{const {draft}=await chrome.storage.local.get('draft');draft.manual.property='https://second.test/';draft.manual.raw='https://second.test/ 20 2';delete draft.version;delete draft.gscDrafts;await chrome.storage.local.set({draft})}");panel.reload();expect(panel.get_by_role('region',name='GSC 网页预览')).to_be_visible();picker(panel).select_option('2');panel.get_by_text('粘贴补齐',exact=True).click();expect(panel.get_by_label('网页榜单（URL、展示、点击）',exact=True)).to_have_value('https://second.test/ 20 2')

def workbench_shortcut_failure(p):
 with fixture(p) as (context,worker,panel,page):
  card=panel.get_by_role('region',name='当前网站工作台');expect(card.get_by_text('编辑下一步与阶段',exact=True)).to_be_visible();card.get_by_text('编辑下一步与阶段',exact=True).click();field=card.get_by_label('下一步',exact=True)
  panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;window.failTool=true;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value!==undefined&&window.failTool?Promise.resolve({ok:false,error:'fixture disk full'}):window.realSend(message)}")
  field.fill('Workbench latest');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败');panel.keyboard.press('Escape');card.get_by_role('button',name='添加任务',exact=True).click();expect(field).to_have_value('Workbench latest')
  panel.evaluate('window.failTool=false');panel.keyboard.press('Escape');card.get_by_role('button',name='添加任务',exact=True).click();expect(panel.get_by_label('录入内容',exact=True)).to_have_value('task');nav(panel,'当前网站');expect(field).to_have_value('Workbench latest');assert not writes

def spa_gsc(p):
 with fixture(p) as (context,worker,panel,page):
  button=panel.get_by_role('button',name='智能识别 GSC',exact=True)
  visit(page,mode='date');expect(button).to_have_attribute('aria-disabled','false');before=list(reads)
  for daily in [False,True,False]:
   page.evaluate("data=>{history.pushState({},'',location.href.replace(/breakdown=(date|page)/,'breakdown='+data.mode));document.body.innerHTML=data.html}",{'mode':'date' if daily else 'page','html':gsc_fixture(daily)})
   expect(button).to_have_attribute('aria-disabled','false');expect(button).to_have_attribute('title','读取整站每日数据' if daily else '读取网页 Top 10')
  assert reads==before
  # The inactive tab's late message cannot activate collectors on the current unrelated page.
  other=context.new_page();other.goto('https://second.test/');other.bring_to_front();expect(button).to_have_attribute('aria-disabled','true')
  page.locator('tbody').evaluate("el=>{el.innerHTML+=' '}");expect(button).to_have_attribute('aria-disabled','true')
  page.bring_to_front();expect(button).to_have_attribute('aria-disabled','false')
  assert not writes

def spa_ahrefs(p):
 with fixture(p) as (context,worker,panel,page):
  button=panel.get_by_role('button',name='识别 Ahrefs',exact=True)
  page.goto('https://app.ahrefs.com/dashboard?tab=overview&page=1');page.bring_to_front();expect(button).to_have_attribute('aria-disabled','false');before=list(reads)
  page.evaluate("html=>{history.pushState({},'','/dashboard?tab=overview&page=2');document.body.innerHTML=html}",ahrefs_fixture(False));expect(button).to_have_attribute('aria-disabled','true')
  page.locator('body').evaluate('el=>el.innerHTML='+json.dumps(ahrefs_fixture()));expect(button).to_have_attribute('aria-disabled','false');assert reads==before and not writes

def login_initialization(p):
 with fixture(p,delay_init=True) as (context,worker,panel,page):
  expect(picker(panel)).to_have_value('1');assert not writes

cases={'spa-ahrefs':spa_ahrefs,'spa-gsc':spa_gsc,'login-initialization':login_initialization,'follow':follow,'gsc':gsc_isolation,'income':income_scopes,'maintenance':maintenance_kinds,'ahrefs':ahrefs_restore,'draft-failure':draft_failure,'prompts':prompt_restore,'counts':counts_source,'stale':stale_capture,'windows':windows,'pending':pending_race,'created':created_site,'favorite-last':favorite_last,'save-target':save_target,'legacy':legacy,'tool-draft-failure':tool_draft_failure,'legacy-gsc':legacy_gsc,'workbench-shortcut-failure':workbench_shortcut_failure}
failed=[]
with sync_playwright() as p:
 for name in sys.argv[1:] or cases:
  try:cases[name](p);print('PASS '+name,flush=True)
  except Exception as error:failed.append(name);print('FAIL '+name+': '+str(error),flush=True);traceback.print_exc()
http.shutdown()
assert not failed,failed
