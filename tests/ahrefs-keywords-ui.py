"""Current-page Organic keywords parsing and MV3 capture with isolated fixtures."""
import json,pathlib,subprocess,tempfile,shutil,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate
ROOT=pathlib.Path(__file__).resolve().parents[1]
URL='https://app.ahrefs.com/site-explorer/organic-keywords?target=www.example.test%2F&mode=subdomains&country=allByLocation&currentDate=today&compareDate=dontCompare&volume_type=monthly&limit=50&offset=0'
def fixture(position=3):
 return '''<!doctype html><meta charset="utf-8"><h4>204 keywords</h4><button role="radio">3 Dec 2026</button><table><thead><tr><td></td><th colspan="2">Keyword</th><th>Volume</th><th>KD</th><th>CPC</th><th>Est. organic traffic</th><th>Position</th><th>URL</th><th>Intents</th></tr></thead><tbody><tr><td></td><td>🇺🇸</td><td><a href="/keywords-explorer/google/us/overview?keyword=boat">boat lien search</a></td><td>100</td><td>0</td><td>1.19</td><td>13</td><td>'''+str(position)+'''</td><td><a href="https://www.example.test/guides/check/">https://www.example.test/guides/check/</a><button>1 more</button></td><td>I C</td></tr><tr><td></td><td>🇬🇧</td><td><a href="/keywords-explorer/google/gb/overview?keyword=boat">boat lien search</a></td><td>1.2K</td><td>N/A</td><td>—</td><td>0</td><td>7</td><td><a href="https://www.example.test/other/">https://www.example.test/other/</a></td><td>I</td></tr></tbody></table>'''
reader=subprocess.check_output(['node','--input-type=module','-e',"import {transformSync} from 'esbuild';import fs from 'node:fs';process.stdout.write(transformSync(fs.readFileSync('extension/src/ahrefs-keywords-reader.ts','utf8'),{loader:'ts',format:'iife',globalName:'KeywordsReader'}).code)"],cwd=ROOT,text=True)
writes=[];reads=[];state=dict(fail=False)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def respond(self):
  reads.append((self.command,self.path));status=200;message='成功'
  if self.path=='/api/websites?view=extension':data=[dict(id=1,domains=['example.test']),dict(id=2,domains=['other.test'])]
  elif self.path=='/api/websites/1/ahrefs-keywords':
   writes.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))));data=dict(id=1,created=True,saved_at='2026-12-03 08:00:00')
   if state['fail']:status=500;message='fixture save failed'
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
 expect(panel.get_by_role('button',name='识别 Ahrefs',exact=True)).to_have_attribute('aria-disabled','false');panel.get_by_role('button',name='识别 Ahrefs',exact=True).evaluate('el=>el.click()')
 expect(scope.get_by_role('button',name='确认保存关键词快照',exact=True)).to_be_enabled();assert not writes
 scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()')
 expect(scope.get_by_role('button',name='确认保存关键词快照',exact=True)).to_be_enabled();expect(scope.get_by_label('关键词所属网站',exact=True)).to_have_value('1');assert not writes
 panel.evaluate("()=>{window.keywordPermissionRequest=chrome.permissions.request.bind(chrome.permissions);chrome.permissions.request=async()=>false}");scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('alert')).to_contain_text('未允许读取 Ahrefs');expect(scope.get_by_role('table')).to_contain_text('boat lien search');assert not writes
 panel.evaluate('()=>{chrome.permissions.request=window.keywordPermissionRequest}');scope.get_by_role('button',name='读取当前关键词表格',exact=True).evaluate('el=>el.click()');expect(scope.get_by_role('alert')).to_have_count(0)
 assert not any('ahrefs-keywords' in path for method,path in reads)
 expect(panel.get_by_role('button',name='识别 Ahrefs',exact=True)).to_have_attribute('aria-disabled','false')
 for width in [320,430,640]:
  panel.set_viewport_size(dict(width=width,height=1000))
  panel.wait_for_function('()=>document.documentElement.scrollWidth<=innerWidth')
 scope.get_by_label('关键词所属网站',exact=True).select_option('2');expect(scope.get_by_role('button',name='确认保存关键词快照',exact=True)).to_be_disabled()
 scope.get_by_label('关键词所属网站',exact=True).select_option('1');state['fail']=True;scope.get_by_role('button',name='确认保存关键词快照',exact=True).click();expect(scope.get_by_role('alert')).to_contain_text('fixture save failed');expect(scope.get_by_role('table')).to_contain_text('boat lien search')
 state['fail']=False;scope.get_by_role('button',name='确认保存关键词快照',exact=True).click();expect(scope.get_by_role('status')).to_contain_text('已保存');assert len(writes)==2
 assert writes[0]['rows']==result['rows'];panel.reload();navigate(panel,'录入');panel.get_by_label('录入内容').select_option('ahrefs-keywords');expect(scope.get_by_role('table')).to_contain_text('boat lien search')
 panel.screenshot(path='/tmp/domain-ahrefs-keywords-panel.png');assert not errors,errors
 context.close();http.shutdown();print('Keyword MV3 passed: real reader, colspans, country identity, zero/null metrics, malformed rankings, duplicate rejection, permissioned injection, preview before save, website guard, failure preservation, drafts and 320/430/640px')
