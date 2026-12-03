"""Current-page Organic keywords parsing and MV3 capture with isolated fixtures."""
import json,pathlib,subprocess,tempfile,shutil,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate
ROOT=pathlib.Path(__file__).resolve().parents[1]
URL='https://app.ahrefs.com/site-explorer/organic-keywords?target=www.example.test%2F&mode=subdomains&country=allByLocation&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=2&offset=0'
def fixture(position=3):
 return '''<!doctype html><meta charset="utf-8"><h4>4 keywords</h4><button role="radio">3 Dec 2026</button><table><thead><tr><td></td><th colspan="2">Keyword</th><th>Volume</th><th>KD</th><th>CPC</th><th>Est. organic traffic</th><th>Position</th><th>URL</th><th>Intents</th></tr></thead><tbody><tr><td></td><td>🇺🇸</td><td><a href="/keywords-explorer/google/us/overview?keyword=boat">boat lien search</a></td><td>100</td><td>0</td><td>1.19</td><td>13</td><td>'''+str(position)+'''</td><td><a href="https://www.example.test/guides/check/">https://www.example.test/guides/check/</a><button>1 more</button></td><td>I C</td></tr><tr><td></td><td>🇬🇧</td><td><a href="/keywords-explorer/google/gb/overview?keyword=boat">boat lien search</a></td><td>1.2K</td><td>N/A</td><td>—</td><td>0</td><td>7</td><td><a href="https://www.example.test/other/">https://www.example.test/other/</a></td><td>I</td></tr></tbody></table>'''
reader=subprocess.check_output(['node','--input-type=module','-e',"import {transformSync} from 'esbuild';import fs from 'node:fs';process.stdout.write(transformSync(fs.readFileSync('extension/src/ahrefs-keywords-reader.ts','utf8'),{loader:'ts',format:'iife',globalName:'KeywordsReader'}).code)"],cwd=ROOT,text=True)
writes=[];reads=[];state=dict(fail=False,saved=[])
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def respond(self):
  reads.append((self.command,self.path));status=200;message='成功'
  if self.path=='/api/websites?view=extension':data=[dict(id=1,domains=['example.test']),dict(id=2,domains=['other.test'])]
  elif self.path=='/api/websites/1/ahrefs-keywords':
   writes.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))));data=dict(id=1,created=True,saved_at='2026-12-03 08:00:00',keyword_count=2,page_count=1)
   if state['fail']:status=500;message='fixture save failed'
   else:
    state['saved'].append(writes[-1]);data['page_count']=len({item['source_url'] for item in state['saved']});data['keyword_count']=len({(row['country'],row['keyword']) for item in state['saved'] for row in item['rows']})
  else:data=[]
  self.send_response(status);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(dict(status=status,message=message,data=data)).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_port)
with tempfile.TemporaryDirectory(prefix='domain-keywords-') as tmp,sync_playwright() as runtime:
 extension=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',extension)
 manifest=json.loads((extension/'manifest.json').read_text());manifest['host_permissions']+=['https://app.ahrefs.com/*',origin+'/*'];(extension/'manifest.json').write_text(json.dumps(manifest))
 context=runtime.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(extension),'--load-extension='+str(extension)],viewport=dict(width=430,height=1000))
 context.route('https://app.ahrefs.com/**',lambda route:route.fulfill(content_type='text/html',body=fixture()))
 page=context.new_page();page.goto(URL);page.add_script_tag(content=reader)
 result=page.evaluate('KeywordsReader.readAhrefsKeywords()');assert len(result['rows'])==2,result
 assert result['report_date']=='2026-12-03' and result['rows'][0]['country']=='us' and result['rows'][0]['position']==3 and result['rows'][0]['kd']==0
 assert result['rows'][1]['volume']==1200 and result['rows'][1]['kd'] is None and result['rows'][1]['cpc'] is None
 page.set_content(fixture().replace('>3</td>','>New 3 2</td>'));assert 'error' in page.evaluate('KeywordsReader.readAhrefsKeywords()')
 page.set_content(fixture().replace('>7</td>','>—</td>'));assert 'error' in page.evaluate('KeywordsReader.readAhrefsKeywords()')
 page.set_content(fixture().replace('google/gb/','google/us/'));assert 'error' in page.evaluate('KeywordsReader.readAhrefsKeywords()')
 page.goto(URL.replace('allByLocation','all'));page.add_script_tag(content=reader);assert 'error' in page.evaluate('KeywordsReader.readAhrefsKeywords()')
 page.goto(URL)
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker');base='chrome-extension://'+worker.url.split('/')[2]
 worker.evaluate("origin=>chrome.storage.local.set({connection:{origin,token:'fixture'},draftOwner:origin+'|fixture'})",origin)
 panel=context.new_page();panel.goto(base+'/sidepanel.html');errors=[];panel.on('pageerror',lambda error:errors.append(str(error)))
 expect(panel.get_by_label('原始 Markdown',exact=True)).to_be_visible();page.close();page=context.new_page();page.goto(URL);page.bring_to_front()
 expect(panel.get_by_label('录入内容')).to_have_value('ahrefs-keywords')
 scope=panel.get_by_role('region',name='Ahrefs 关键词',exact=True)
 expect(scope.get_by_role('button',name='读取当前关键词表格',exact=True)).to_be_enabled();scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()')
 expect(scope.get_by_role('button',name='确认网站并开始自动采集',exact=True)).to_be_enabled();assert not writes
 scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()')
 expect(scope.get_by_role('button',name='确认网站并开始自动采集',exact=True)).to_be_enabled();expect(scope.get_by_label('关键词所属网站',exact=True)).to_have_value('1');assert not writes
 panel.evaluate("()=>{window.keywordPermissionRequest=chrome.permissions.request.bind(chrome.permissions);chrome.permissions.request=async()=>false}");scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('alert')).to_contain_text('未允许读取 Ahrefs');expect(scope.get_by_role('table')).to_contain_text('boat lien search');assert not writes
 panel.evaluate('()=>{chrome.permissions.request=window.keywordPermissionRequest}');scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('alert')).to_have_count(0)
 assert not any('ahrefs-keywords' in path for method,path in reads)
 expect(scope.get_by_role('button',name='读取当前关键词表格',exact=True)).to_be_enabled()
 for width in [320,360,430,640]:
  panel.set_viewport_size(dict(width=width,height=1000))
  panel.wait_for_function('()=>document.documentElement.scrollWidth<=innerWidth')
  controls=scope.get_by_role('group',name='关键词采集操作',exact=True)
  expect(controls.get_by_label('录入内容',exact=True)).to_have_value('ahrefs-keywords');expect(controls.get_by_label('关键词所属网站',exact=True)).to_have_value('1')
  expect(controls.get_by_role('link',name='打开关键词库',exact=True)).to_have_attribute('href',origin+'/keywords?website_id=1')
  assert controls.get_by_role('button',name='读取当前关键词表格',exact=True).inner_text()==''
  assert controls.get_by_role('link',name='打开关键词库',exact=True).inner_text()==''
  boxes=controls.locator('select,button,a').evaluate_all('nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}})')
  assert len(boxes)==4 and max(box['top'] for box in boxes)<min(box['bottom'] for box in boxes) and all(boxes[index]['right']<=boxes[index+1]['left'] for index in range(3)),(width,boxes)
  expect(scope.get_by_role('heading',name='当前页关键词',exact=True)).to_have_count(0);expect(scope.locator('.data-source')).to_have_count(0)
  help=scope.get_by_role('button',name='关键词采集规则',exact=True);help.click();expect(scope.get_by_role('tooltip')).to_contain_text('不会代替你翻页');panel.keyboard.press('Escape')
 controls.get_by_label('录入内容',exact=True).focus();panel.keyboard.press('Tab');expect(controls.get_by_label('关键词所属网站',exact=True)).to_be_focused();panel.keyboard.press('Tab');expect(controls.get_by_role('button',name='读取当前关键词表格',exact=True)).to_be_focused();panel.keyboard.press('Tab');expect(controls.get_by_role('link',name='打开关键词库',exact=True)).to_be_focused()
 controls.get_by_label('录入内容',exact=True).select_option('metrics');expect(panel.get_by_label('录入内容',exact=True)).to_have_value('metrics');panel.get_by_label('录入内容',exact=True).select_option('ahrefs-keywords')
 expect(controls.get_by_label('关键词所属网站',exact=True)).to_have_value('1');expect(scope.get_by_role('table')).to_contain_text('boat lien search');expect(panel.locator('#quick-kind')).to_have_count(1);assert not writes
 panel.get_by_role('button',name='关键词采集规则',exact=True).evaluate('el=>el.blur()')
 first_row=fixture().split('<tbody>')[1].split('</tr>')[0]+'</tr>';long_fixture=fixture().split('<tbody>')[0].replace('4 keywords','100 keywords')+'<tbody>'+''.join(first_row.replace('boat lien search','preview keyword '+str(index)) for index in range(100))+'</tbody></table>'
 page.goto(URL.replace('limit=2','limit=100'));page.locator('body').evaluate('(body,html)=>body.innerHTML=html',long_fixture);page.bring_to_front();scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.locator('tbody tr')).to_have_count(100);assert not writes
 for width,height in [(320,600),(320,1000),(430,600),(430,1000),(640,1000)]:
  panel.set_viewport_size(dict(width=width,height=height));button_box=scope.get_by_role('button',name='确认网站并开始自动采集',exact=True).bounding_box();footer_box=panel.get_by_role('contentinfo').bounding_box();table_region=scope.get_by_role('region',name='关键词采集预览',exact=True);table_box=table_region.bounding_box()
  assert 0<=footer_box['y']-button_box['y']-button_box['height']<=20,(height,button_box,footer_box)
  assert 0<=button_box['y']-table_box['y']-table_box['height']<=16,(height,button_box,table_box)
  assert panel.locator('main').evaluate('el=>el.scrollHeight<=el.clientHeight+1'),(width,height)
  table_region.evaluate('el=>el.scrollTop=el.scrollHeight');assert table_region.evaluate('el=>el.scrollTop>0');assert scope.get_by_role('button',name='确认网站并开始自动采集',exact=True).bounding_box()==button_box
  assert abs(scope.locator('thead th').first.bounding_box()['y']-table_box['y'])<=2
  table_region.evaluate('el=>el.scrollTop=0')
 panel.set_viewport_size(dict(width=430,height=1000));panel.screenshot(path='/tmp/domain-keywords-compact.png',full_page=True)
 page.goto(URL);page.bring_to_front();scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.locator('tbody tr')).to_have_count(2);assert not writes
 scope.get_by_label('关键词所属网站',exact=True).select_option('2');expect(scope.get_by_role('button',name='确认网站并开始自动采集',exact=True)).to_be_disabled()
 scope.get_by_label('关键词所属网站',exact=True).select_option('1');state['fail']=True;page.bring_to_front();scope.get_by_role('button',name='确认网站并开始自动采集',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('alert')).to_contain_text('fixture save failed');expect(scope.get_by_role('table')).to_contain_text('boat lien search')
 state['fail']=False;scope.get_by_role('button',name='继续采集',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('button',name='暂停采集',exact=True)).to_be_visible();assert len(writes)==2
 pause_box=scope.get_by_role('button',name='暂停采集',exact=True).bounding_box();assert 0<=panel.get_by_role('contentinfo').bounding_box()['y']-pause_box['y']-pause_box['height']<=20
 assert writes[0]['rows']==result['rows'];panel.reload();navigate(panel,'录入');panel.get_by_label('录入内容').select_option('ahrefs-keywords');expect(scope.get_by_role('table')).to_contain_text('boat lien search');expect(scope.get_by_role('button',name='暂停采集',exact=True)).to_be_visible()
 def wait_saved(count):
  deadline=time.monotonic()+10
  while len(state['saved'])<count and time.monotonic()<deadline:time.sleep(.05)
  assert len(state['saved'])==count,(len(state['saved']),count)
 panel.close();page.bring_to_front()
 page.evaluate("url=>{history.pushState({},'',url);document.body.classList.add('pagination-changing')}",URL.replace('offset=0','offset=2'));page.wait_for_timeout(500);assert len(state['saved'])==1
 page.locator('tbody').evaluate("(element,html)=>{element.innerHTML=new DOMParser().parseFromString(html,'text/html').querySelector('tbody').innerHTML}",fixture().replace('boat lien search','second page search'));wait_saved(2)
 page.evaluate("()=>document.body.classList.add('cosmetic')");page.wait_for_timeout(500);assert len(state['saved'])==2
 page.goto(URL);wait_saved(2);page.wait_for_timeout(500);assert len(state['saved'])==2
 page.goto(URL+'&keywordRules=changed');page.wait_for_timeout(500);assert len(state['saved'])==2
 panel=context.new_page();panel.goto(base+'/sidepanel.html');navigate(panel,'录入');panel.get_by_label('录入内容').select_option('ahrefs-keywords');expect(panel.get_by_role('region',name='Ahrefs 关键词',exact=True).get_by_text('报告范围已变化，请重新确认开始',exact=True)).to_be_visible()
 assert not errors,errors
 context.close();http.shutdown();print('Keyword MV3 passed: parsing, website guard, explicit start, outbox retry, sidepanel reload/close, automatic pagination, stale table rejection, repeat/cosmetic deduplication, report isolation and narrow layout')
