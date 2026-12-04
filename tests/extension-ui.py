"""Run the unpacked extension in an isolated Chromium test profile, never a user's profile."""
import json,tempfile,pathlib,subprocess,re,shutil,threading,datetime
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
ROOT=pathlib.Path(__file__).resolve().parents[1]
reader=subprocess.check_output(['node','--input-type=module','-e',"import {transformSync} from 'esbuild';import fs from 'node:fs';process.stdout.write(transformSync(fs.readFileSync('extension/src/gsc-reader.ts','utf8'),{loader:'ts',format:'iife',globalName:'Reader'}).code)"],cwd=ROOT,text=True)
def fixture(english=False):
 stats=[('Total clicks' if english else '总点击次数','20,000'),('Total impressions' if english else '总曝光次数','100,000'),('Average CTR' if english else '平均点击率','20%'),('Average position' if english else '平均排名','12.4')]
 cards=''.join('<div role="button"><div title="'+label+'">'+label+'</div><div title="'+value+'">'+('20K' if value=='20,000' else value)+'</div></div>' for label,value in stats)
 rows=''.join('<tr><td data-label="PAGES" data-string-value="https://example.test/'+str(i)+'">https://example.test/'+str(i)+'</td><td data-label="CLICKS" data-numeric-value="'+str(30-i)+'">'+str(30-i)+'</td><td data-label="IMPRESSIONS" data-numeric-value="1000">1000</td></tr>' for i in range(10))
 return '<!doctype html><html lang="en"><head><meta charset="UTF-8"></head><body><button role="radio" aria-checked="true">'+('3 months' if english else '3 个月')+'</button><button>'+('Search type: Web' if english else '搜索类型：网页（文本）')+'</button><div role="tab" aria-selected="true">'+('Pages' if english else '网页')+'</div>'+cards+'<div role="application" aria-label="chart"><div aria-live="off" aria-atomic="true">'+('Chart from August 29, 2026 to November 28, 2026' if english else '图表，包含从 2026年8月29日到 2026年11月28日的总点击次数')+'</div></div><div data-initial-page-size="10"><table><thead><tr><th data-label="PAGES">Top pages</th><th data-label="CLICKS" aria-sort="descending">Clicks</th><th data-label="IMPRESSIONS">Impressions</th></tr></thead><tbody>'+rows+'</tbody></table><div>'+('1-10 of 12' if english else '第 1-10 行，共 12 行')+'</div><button aria-label="'+('Previous page' if english else '上一页')+'" disabled>Prev</button></div></body></html>'
def daily_fixture(english=False):
 html=fixture(english)
 html=html.replace('>Pages</div>' if english else '>网页</div>','>Dates</div>' if english else '>日期</div>')
 dates=[datetime.date(2026,8,29)+datetime.timedelta(days=i) for i in range(92)]
 rows=''.join('<tr><td data-label="DATE" data-string-value="'+d.isoformat()+'">'+(d.strftime('%B %d, %Y') if english else d.isoformat())+'</td><td data-label="CLICKS" data-numeric-value="'+str(i)+'">'+str(i)+'</td><td data-label="IMPRESSIONS" data-numeric-value="1000">1000</td><td data-label="CTR" data-numeric-value="0.02">2%</td><td data-label="POSITION" data-numeric-value="12.4">12.4</td></tr>' for i,d in enumerate(dates))
 html=re.sub(r'<tbody>.*?</tbody>','<tbody>'+rows+'</tbody>',html)
 return html.replace('data-initial-page-size="10"','data-initial-page-size="100"').replace('data-label="PAGES">Top pages','data-label="DATE">Date').replace('1-10 of 12','1-92 of 92').replace('第 1-10 行，共 12 行','第 1-92 行，共 92 行')
requests=[];list_reads=[];snapshots=[];prompt_fail=True
sites=[dict(id=1,domains=['example.test'])]
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def do_PATCH(self):self.respond()
 def respond(self):
  path=self.path.removeprefix('/api/');body=json.loads(self.rfile.read(int(self.headers['Content-Length']))) if self.command!='GET' else None;status=200
  if path=='login':data={'token':'fixture-session'}
  elif path=='websites?view=extension':list_reads.append(path);data=sites
  elif path=='websites/1/extension-context?view=gsc':data=dict(gsc_saved_at=None)
  elif path=='websites/1/extension-context':data=dict(website=dict(id=1,name='Example',next_action=None,page_count=0,calculator_count=None,article_count=None,content_stats_updated_date='2026-12-01'),tasks=[],domains=[],gsc=None)
  elif path.startswith('prompts?'):data=dict(revision='a'*64,unchanged='revision=' in path,**({} if 'revision=' in path else dict(items=[])))
  elif path=='prompts' and prompt_fail:status=409;data=dict(existing_id=9)
  elif path=='prompts/9':data=dict(id=9,title='Existing',content='Original body')
  elif path=='websites/1/top-pages':
   requests.append((path,body));data={**body,'gsc_saved_at':datetime.datetime.now(datetime.timezone.utc).isoformat()};snapshots.append(data)
  else:requests.append((path,body));data=body
  self.send_response(status);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(dict(status=status,message='已有同名提示词' if status==409 else '成功',data=data)).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_address[1])
with tempfile.TemporaryDirectory(prefix='domain-extension-test-') as profile, sync_playwright() as p:
 # Test-only install grants access solely to the fixture server, never the production API.
 unpacked=pathlib.Path(profile)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked)
 manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=['https://search.google.com/*',origin+'/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
 context=p.chromium.launch_persistent_context(str(pathlib.Path(profile)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':1000})
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
 ext_id=worker.url.split('/')[2]
 gsc_url='https://search.google.com/search-console/performance/search-analytics?resource_id=https%3A%2F%2Fexample.test%2F&num_of_months=3&breakdown=page'
 context.route('https://search.google.com/**',lambda route:route.fulfill(content_type='text/html',body=daily_fixture() if 'breakdown=date' in route.request.url else fixture()))
 panel=context.new_page();panel.on('pageerror',lambda error:print('Panel error:',error));panel.goto('chrome-extension://'+ext_id+'/sidepanel.html')
 panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('fixture-password');panel.get_by_role('button',name='登录并连接',exact=True).click();
 try:expect(panel.get_by_role('navigation',name='收集入口')).to_be_visible()
 except Exception:
  print('Login screen:',panel.locator('body').inner_text());print('Worker requests:',len(list_reads),len(requests));raise
 navigate(panel,'GSC');expect(panel.get_by_label('目标网站',exact=True)).to_contain_text('example.test')
 # Read the production collector against Chinese and English semantic fixtures.
 gsc=context.new_page();gsc.goto(gsc_url);gsc.add_script_tag(content=reader);captured=gsc.evaluate('Reader.readGscPage()');assert len(captured['pages'])==10 and captured['gsc']['summary']['clicks']==20000 and captured['gsc']['period_start']=='2026-08-29'
 gsc.set_content(fixture(True));gsc.add_script_tag(content=reader);assert gsc.evaluate('Reader.readGscPage().gsc.summary.position')==12.4
 for bad in [fixture().replace('aria-sort="descending"','aria-sort="ascending"'),fixture().replace('第 1-10 行，共 12 行','第 11-20 行，共 12 行'),fixture().replace('<table>','<button aria-label="移除点击次数过滤条件">filter</button><table>'),fixture().replace('<table>','<div jsname="BbxQOb">Clicks > 0</div><table>')]:
  gsc.set_content(bad);gsc.add_script_tag(content=reader)
  error=gsc.evaluate('Reader.readGscPage().error');assert error,error
 worker.evaluate("""()=>{const query=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async options=>{const tabs=await query(options);if(options.active&&tabs[0]?.url===chrome.runtime.getURL('sidepanel.html'))return (await query({windowId:tabs[0].windowId})).filter(tab=>tab.url?.startsWith('https://search.google.com/search-console/performance/search-analytics')).slice(0,1);return tabs}}""")
 gsc.set_content(fixture());gsc.bring_to_front()
 # Invoke the same capture button without moving the active GSC tab out of the side panel's context.
 panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('heading',name='检查后保存')).to_have_count(0);expect(panel.locator('.gsc-preview-heading')).to_be_visible();expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');assert not snapshots;expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_disabled();panel.screenshot(path='/tmp/domain-extension-gsc.png',full_page=True)
 # A rejected reread cannot replace a valid preview or change the selected website.
 gsc.set_content(fixture().replace('https://example.test/1"','https://example.test/0"'));gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('重复 URL');expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr').nth(1).locator('a')).to_have_attribute('href','https://example.test/1');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1')
 gsc.goto(gsc_url.replace('breakdown=page','breakdown=date'));gsc.add_script_tag(content=reader);daily=gsc.evaluate('Reader.readGscPage("daily").daily');assert len(daily)==92 and daily[0]['date']=='2026-08-29' and daily[-1]['clicks']==91 and daily[0]['ctr']==2;expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled()
 gsc.set_content(re.sub(r' data-string-value="[^"]*"','',daily_fixture(True)));gsc.add_script_tag(content=reader);assert len(gsc.evaluate('Reader.readGscPage("daily").daily'))==92
 gsc.set_content(daily_fixture().replace('第 1-92 行，共 92 行','第 1-92 行，共 93 行'));gsc.add_script_tag(content=reader);assert gsc.evaluate('Reader.readGscPage("daily").error')
 # Reader failures must cross the actual MV3 scripting boundary and appear as a dismissible popover.
 panel.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');scroll_before_error=panel.evaluate('scrollY');nav_top=panel.get_by_role('navigation',name='收集入口').evaluate('node=>node.offsetTop')
 gsc.goto(gsc_url.replace('breakdown=page','breakdown=date')+'&page=example.test%2Fcalculator');gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('网页筛选');expect(panel.get_by_role('alert')).to_contain_text('×')
 panel.bring_to_front()
 expect(panel.get_by_role('alert')).to_have_css('position','fixed')
 assert panel.get_by_role('alert').evaluate("node=>node.matches(':popover-open')")
 assert panel.evaluate('scrollY')==scroll_before_error
 assert panel.get_by_role('navigation',name='收集入口').evaluate('node=>node.offsetTop')==nav_top
 panel.set_viewport_size({'width':320,'height':900});box=panel.get_by_role('alert').bounding_box();assert box['x']>=8 and box['x']+box['width']<=312
 panel.screenshot(path='/tmp/domain-extension-error-popover-320.png');panel.set_viewport_size({'width':430,'height':1000})
 panel.get_by_role('button',name='关闭提示',exact=True).click();expect(panel.get_by_role('alert')).to_have_count(0)
 navigate(panel,'GSC')
 expect(panel.get_by_role('region',name='GSC 网页预览').locator('tbody tr')).to_have_count(10)
 expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_visible();expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();assert not snapshots
 # No D1 requests are needed to report or retry a filtered report.
 reads_before_retry=(len(list_reads),len(requests))
 gsc.goto(gsc_url.replace('breakdown=page','breakdown=date'));gsc.set_content(daily_fixture().replace('第 1-92 行，共 92 行','第 1-92 行，共 93 行'));gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('每页行数设为 100',timeout=25000);assert reads_before_retry==(len(list_reads),len(requests));assert not snapshots
 panel.bring_to_front();panel.keyboard.press('Escape');expect(panel.get_by_role('alert')).to_have_count(0)
 gsc.set_content(daily_fixture().replace('<table>','<button>网页：https://example.test/calculator ×</button><table>'));gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('网页筛选');assert reads_before_retry==(len(list_reads),len(requests));panel.screenshot(path='/tmp/domain-extension-gsc-filter-error.png',full_page=True)
 # A different resource/period cannot silently be combined with the captured Top 10.
 gsc.set_content(daily_fixture().replace('2026年11月28日','2026年11月29日'));gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('不同');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_visible();expect(panel.locator('.gsc-preview-heading')).to_contain_text('11-28');expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled()
 gsc.set_content(daily_fixture());gsc.bring_to_front();panel.evaluate("document.querySelector('[aria-label=\"读取当前 GSC 页面\"]').click()")
 panel.set_viewport_size({'width':320,'height':900})
 # The shorter content toolbar keeps its labels visible at narrow widths.
 expect(panel.get_by_role('toolbar',name='快捷工具')).not_to_have_class(re.compile('icons-only'))
 expect(panel.get_by_role('region',name='GSC 整站每日数据预览',exact=True)).to_have_count(0)
 assert panel.locator('.gsc-summary > div').count()==4
 assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
 panel.set_viewport_size({'width':430,'height':1000})
 expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();expect(panel.get_by_role('button',name='保存 GSC 记录',exact=True)).to_be_enabled();panel.screenshot(path='/tmp/domain-extension-gsc.png',full_page=True)
 panel.get_by_role('button',name='保存 GSC 记录',exact=True).click();expect(panel.get_by_role('region',name='GSC 采集',exact=True).locator('.inline-notice[role="status"]')).to_contain_text('GSC 已保存');expect(panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)).to_be_disabled();assert len(snapshots)==1 and len(snapshots[0]['gsc']['daily'])==92
 request_count=len(requests)
 rejection=panel.evaluate("async()=>chrome.runtime.sendMessage({type:'API',path:'/api/websites/1/top-pages',method:'POST',body:{gsc:{}}})")
 assert not rejection['ok'] and '20 天' in rejection['error'];assert len(requests)==request_count
 navigate(panel,'录入');panel.get_by_label('页面总量',exact=True).fill('0');panel.get_by_label('统计日期',exact=True).fill('2026-12-01');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][1]==dict(page_count=0,content_stats_updated_date='2026-12-01');assert len(list_reads)==1
 # All quick entry forms use the existing endpoint shapes.
 panel.get_by_label('录入内容').select_option('work');panel.get_by_label('工作类型').select_option('文章开发');expect(panel.get_by_role('region',name='文章开发计划',exact=True)).to_be_visible();expect(panel.get_by_role('button',name=re.compile('^(保存指标|保存)$'))).to_have_count(0)
 panel.get_by_label('工作类型').select_option('样式调整');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][0]=='websites/1/work-records' and requests[-1][1]['kind']=='样式调整'
 panel.get_by_label('录入内容').select_option('task');panel.get_by_label('任务标题',exact=True).fill('检查页面');panel.get_by_label('任务描述',exact=True).fill('优化标题');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][0]=='websites/1/tasks' and requests[-1][1]['description']=='优化标题'
 panel.get_by_label('录入内容').select_option('note');panel.get_by_label('想法内容',exact=True).fill('下次补充参考资料');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][0]=='websites/1/ai-notes' and requests[-1][1]['kind']=='想法说明'
 panel.get_by_label('录入内容').select_option('website');panel.get_by_label('网站名称',exact=True).fill('New site');panel.get_by_label('域名',exact=True).fill('new.test');panel.get_by_label('注册商',exact=True).fill('Example registrar');panel.get_by_label('注册日期',exact=True).fill('2026-01-01');panel.get_by_label('到期日期',exact=True).fill('2027-01-01');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][0]=='websites' and requests[-1][1]['domain']['domain']=='new.test'
 panel.get_by_label('录入内容').select_option('domain');panel.get_by_label('关联网站',exact=True).select_option('');panel.get_by_label('域名',exact=True).fill('asset.test');panel.get_by_label('注册商',exact=True).fill('Example registrar');panel.get_by_label('注册日期',exact=True).fill('2026-01-01');panel.get_by_label('到期日期',exact=True).fill('2027-01-01');panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('form',name='快捷录入').locator('.inline-notice[role="status"]')).to_contain_text('已保存');assert requests[-1][0]=='domains' and requests[-1][1]['website_id'] is None
 expected_reads=len(list_reads)
 navigate(panel,'提示词');panel.get_by_role('button',name='添加提示词',exact=True).click();raw='【提示词标题】运营.测试\n\\- 原文\nC:\\tools\\run';panel.get_by_label('粘贴原始内容',exact=True).fill(raw);panel.get_by_role('button',name='识别',exact=True).click();expect(panel.get_by_label('正文')).to_have_value('\\- 原文\nC:\\tools\\run');panel.get_by_role('form',name='快捷添加提示词').get_by_role('button',name='添加提示词',exact=True).click();expect(panel.get_by_role('alert')).to_contain_text('已有同名');panel.get_by_role('button',name='查看已有条目',exact=True).click();expect(panel.get_by_text('Original body',exact=True)).to_be_visible();prompt_fail=False;panel.get_by_label('标题',exact=True).fill('新的标题');panel.get_by_role('form',name='快捷添加提示词').get_by_role('button',name='添加提示词',exact=True).click();expect(panel.locator('#prompt-add-form .inline-notice')).to_contain_text('提示词已添加');assert requests[-1][1]['content']=='\\- 原文\nC:\\tools\\run'
 # Local drafts survive sidebar recreation, with no API traffic on a cached reopen.
 panel.get_by_label('粘贴原始内容',exact=True).fill('待整理草稿');panel.reload();navigate(panel,'提示词');expect(panel.get_by_label('粘贴原始内容',exact=True)).to_have_value('待整理草稿');assert len(list_reads)==expected_reads,(expected_reads,len(list_reads),list_reads)
 panel.set_viewport_size({'width':320,'height':900});expect(panel.get_by_role('toolbar',name='快捷工具')).not_to_have_class(re.compile('icons-only'));assert panel.evaluate('document.documentElement.scrollWidth<=window.innerWidth');panel.set_viewport_size({'width':430,'height':1000})
 stored=worker.evaluate('chrome.storage.local.get(null)');assert 'fixture-password' not in json.dumps(stored)
 # Right-click/toolbar captures arrive through trusted local storage and do not overwrite drafts.
 worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'fixture-capture',mode:'prompts',title:'Selected text',text:'运营.从网页收集\\n保持原文',url:'https://example.test/'}})")
 expect(panel.get_by_role('button',name='载入收集内容')).to_be_visible();navigate(panel,'提示词');expect(panel.get_by_label('粘贴原始内容')).to_have_value('待整理草稿')
 panel.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('button',name='载入收集内容').click();expect(panel.get_by_label('粘贴原始内容')).to_have_value('运营.从网页收集\n保持原文')
 panel.get_by_role('button',name='识别',exact=True).click();expect(panel.get_by_label('标题',exact=True)).to_have_value('从网页收集')
 panel.screenshot(path='/tmp/domain-extension-panel.png',full_page=True)
 context.close()
http.shutdown()
print('Extension UI passed: real MV3 worker, Chinese/English Top 10 + 92 daily rows, mismatched dates/incomplete/filtered report rejection with actionable popover errors across real script injection, preview before save, 20-day no-request gate, cached site list, metrics, prompt conflict/raw text, persistent drafts')
