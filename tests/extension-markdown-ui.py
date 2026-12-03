"""Real unpacked MV3: local drafts, worker isolation, imports, permissions and downloads."""
import json,tempfile,pathlib,shutil,threading,subprocess,re,io
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
from PIL import Image,ImageStat,ImageDraw
ROOT=pathlib.Path(__file__).resolve().parents[1]
requests=[];articles=[]
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def respond(self):
  requests.append((self.command,self.path))
  if self.path=='/api/login':data={'token':'fixture'}
  elif self.path=='/api/websites?view=extension':data=[{'id':1,'domains':['example.test']},{'id':2,'domains':['second.test']}]
  elif re.fullmatch(r'/api/websites/[12]/articles',self.path):
   site=int(self.path.split('/')[3])
   if self.command=='POST':
    body=json.loads(self.rfile.read(int(self.headers['Content-Length'])));data=next((row for row in articles if row['website_id']==site and row['markdown']==body['markdown']),None)
    created=data is None
    if data is None:
     data={**body,'id':len(articles)+1,'website_id':site,'created_at':'2026-12-03T00:00:00Z'};articles.append(data)
    data={**{key:value for key,value in data.items() if key!='markdown'},'created':created}
   else:data={'items':[{key:value for key,value in row.items() if key!='markdown'} for row in articles if row['website_id']==site],'has_more':False}
  elif re.fullmatch(r'/api/websites/[12]/articles/\d+',self.path):data=next(row for row in articles if row['website_id']==int(self.path.split('/')[3]) and row['id']==int(self.path.split('/')[-1]))
  elif self.path.startswith('/api/websites/1/extension-context'):data={'website':{'id':1,'name':'Example'},'domains':[],'tasks':[]}
  else:raise AssertionError(self.path)
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps({'status':200,'data':data}).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_address[1])
with tempfile.TemporaryDirectory(prefix='domain-markdown-test-') as tmp,sync_playwright() as p:
 unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked);manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
 assert 'clipboardWrite' in manifest['optional_permissions'] and 'clipboardWrite' not in manifest['permissions']
 context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':1000},accept_downloads=True)
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
 base='chrome-extension://'+worker.url.split('/')[2];panel=context.new_page();errors=[];assets=[]
 panel.on('pageerror',lambda error:errors.append(str(error)));panel.on('request',lambda request:assets.append(request.url))
 panel.goto(base+'/sidepanel.html');panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();expect(panel.get_by_role('button',name='更多工具',exact=True)).to_be_enabled()
 expect_tool(panel,'MD');assert not any('/pdf.js' in url for url in assets)
 tool=panel.get_by_role('region',name='Markdown 工具');source=tool.get_by_label('原始 Markdown',exact=False)
 for name in ['复制 Markdown','复制 HTML','PDF','Word']:
  button=tool.get_by_role('button',name=name,exact=True);assert not button.evaluate("el=>Array.from(el.childNodes).some(node=>node.nodeType===3&&node.textContent.trim())")
  expect(button).to_have_css('border-top-color','rgba(0, 0, 0, 0)');assert button.bounding_box()['width']<=44
 site=tool.get_by_role('combobox',name='Site · 所属网站',exact=True);expect(site).to_be_visible();expect(tool.get_by_role('button',name='Site',exact=True)).to_have_count(0);assert site.evaluate('el=>getComputedStyle(el).backgroundImage!=="none"')
 for name in ['复制 HTML','Word']:expect(tool.get_by_role('button',name=name,exact=True).locator('svg path').first).to_have_css('fill','none')
 for name,color in [('复制 Markdown','rgb(36, 41, 47)'),('复制 HTML','rgb(227, 79, 38)'),('PDF','rgb(209, 36, 47)'),('Word','rgb(24, 90, 189)')]:expect(tool.get_by_role('button',name=name,exact=True)).to_have_css('color',color)
 expect(source).to_be_enabled();expect(panel.get_by_label('目标网站')).to_have_count(0)
 # The editor must leave output actions visible in a shorter sidebar.
 panel.set_viewport_size({'width':320,'height':600})
 # ResizeObserver fits labels after viewport changes; measure only the resulting layout.
 expect(panel.get_by_role('toolbar',name='快捷工具')).not_to_have_class(re.compile('icons-only'))
 assert tool.locator('.md-output-buttons').bounding_box()['y']+tool.locator('.md-output-buttons').bounding_box()['height']<=600
 logout=panel.get_by_role('contentinfo').get_by_role('button',name='更多操作',exact=True)
 last=panel.get_by_role('button',name='Prompt：添加提示词',exact=True).bounding_box();assert 7.9<=logout.bounding_box()['x']-last['x']-last['width']<=8.1,logout.bounding_box()
 assert logout.bounding_box()['y']>=tool.locator('.md-output').bounding_box()['y']+tool.locator('.md-output').bounding_box()['height']
 short_editor_height=source.bounding_box()['height'];assert short_editor_height>=160
 panel.set_viewport_size({'width':430,'height':1000})
 assert source.bounding_box()['height']>=short_editor_height+300
 before=list(requests);assert not panel.evaluate("chrome.permissions.contains({permissions:['clipboardWrite']})")
 expect(tool.get_by_role('checkbox',name='HTML',exact=True)).not_to_be_checked();expect(tool.get_by_role('checkbox',name='纯文本',exact=True)).not_to_be_checked()
 text='### H2: 中文测试\n正文 [22]\n\n| 名称 | 点击 |\n| 示例 | 12 |\n\n```md\n### H2: code\n[22]\n```'
 source.fill(text);expect(tool.get_by_role('button',name='复制 HTML',exact=True)).to_be_enabled();tool.get_by_role('button',name='整理标题').click();expect(source).to_have_value(text.replace('### H2: 中文测试','## 中文测试'))
 tool.get_by_role('button',name='预览',exact=True).click();expect(tool.locator('.md-document h2')).to_have_text('中文测试');expect(tool.locator('.md-document table')).to_be_visible();expect(tool.locator('.md-document pre')).to_contain_text('[22]')
 tool.get_by_role('button',name='复制 HTML',exact=True).click();expect(tool.get_by_role('status').last).to_contain_text('HTML 已复制')
 tool.get_by_role('button',name='HTML',exact=True).click()
 assert '<table>' in tool.get_by_label('处理后的 HTML').input_value()
 tool.get_by_role('button',name='编辑',exact=True).click()
 assert '正文 [22]' in source.input_value()
 # Navigation flushes before unmount even with no debounce wait, and raw input survives reopen.
 source.fill('# 待保存\n原文 [22]');navigate(panel,'录入');navigate(panel,'MD');expect(source).to_have_value('# 待保存\n原文 [22]')
 panel.reload();expect(source).to_have_value('# 待保存\n原文 [22]');expect(tool.get_by_role('button',name='复制 Markdown',exact=True)).to_be_enabled()
 # Denied permission stays manual; the permission boundary is controlled for both outcomes.
 expect(tool.locator('.md-options>summary')).to_have_count(0);expect(tool.get_by_role('checkbox',name='HTML',exact=True)).to_be_visible()
 panel.evaluate("()=>{window.realRequest=chrome.permissions.request;chrome.permissions.request=async()=>false}")
 tool.get_by_role('checkbox',name='HTML',exact=True).click();expect(tool.get_by_role('checkbox',name='HTML',exact=True)).not_to_be_checked();expect(tool.get_by_role('alert')).to_contain_text('未允许')
 panel.evaluate("()=>{chrome.permissions.request=async()=>true;window.realContains=chrome.permissions.contains;chrome.permissions.contains=async()=>true;window.copies=[];navigator.clipboard.writeText=async text=>{window.copies.push(text)}}")
 tool.get_by_role('checkbox',name='HTML',exact=True).check();expect(tool.get_by_role('checkbox',name='HTML',exact=True)).to_be_checked()
 source.fill('ordinary typing '*30);expect(tool.get_by_role('button',name='复制 HTML',exact=True)).to_be_enabled();assert panel.evaluate('window.copies.length')==0
 long_text='# 自动复制\n'+'正文 '*120
 source.evaluate('(el,text)=>{el.select();const data=new DataTransfer();data.setData("text/plain",text);el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}))}',long_text)
 expect(tool.get_by_role('status').last).to_contain_text('HTML 已复制');assert '<h1>自动复制</h1>' in panel.evaluate('window.copies[0]')
 tool.get_by_role('checkbox',name='纯文本',exact=True).check();expect(tool.get_by_role('checkbox',name='HTML',exact=True)).not_to_be_checked()
 source.evaluate('(el,text)=>{el.select();const data=new DataTransfer();data.setData("text/plain",text);el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}))}','# Plain\n\n**Bold** [链接文字](https://example.test)')
 expect(tool.get_by_role('status').last).to_contain_text('纯文本已复制');assert panel.evaluate('window.copies.at(-1)')=='Plain\n\nBold 链接文字'
 copied=panel.evaluate('window.copies.length');source.evaluate('(el)=>{el.select();const data=new DataTransfer();data.setData("text/plain",el.value);el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}))}');panel.wait_for_function('(count)=>window.copies.length===count+1',arg=copied);assert panel.evaluate('window.copies.at(-1)')=='Plain\n\nBold 链接文字'
 # A revoked auto permission must not disable explicit manual copy.
 panel.evaluate("()=>{chrome.permissions.contains=async()=>false}")
 tool.get_by_role('button',name='复制 HTML',exact=True).click();expect(tool.get_by_role('status').last).to_contain_text('HTML 已复制')
 # File import keeps default manual copy available; Word does not load PDF machinery.
 tool.get_by_role('checkbox',name='纯文本',exact=True).uncheck();source.fill('');tool.locator('input[type=file]').set_input_files({'name':'sample.markdown','mimeType':'text/markdown','buffer':'# 导入测试\n\n正文 [22]'.encode()});expect(source).to_have_value('# 导入测试\n\n正文 [22]');expect(tool.get_by_role('button',name='Word',exact=True)).to_be_enabled()
 with panel.expect_download() as info:tool.get_by_role('button',name='Word',exact=True).click()
 download=info.value;doc=pathlib.Path(tmp)/download.suggested_filename;download.save_as(doc);assert doc.suffix=='.doc';value=doc.read_text();assert '导入测试' in value and '[22]' not in value and 'xmlns:w=' in value
 assert not any('/pdf.js' in url for url in assets)
 # Add/edit/reorder/delete/restore rules via the actual UI.
 tool.get_by_role('button',name='规则',exact=True).click();tool.get_by_role('button',name='添加规则',exact=True).click();rule=tool.locator('.md-rules details').last;rule.get_by_label('规则名称',exact=True).fill('自定义');rule.get_by_label('正则表达式',exact=True).fill('正文');rule.get_by_label('替换为',exact=True).fill('替换完成');rule.get_by_role('button',name='上移',exact=True).click()
 custom=tool.locator('details').filter(has=panel.locator('summary',has_text='自定义'));custom.locator('summary').click() if custom.get_attribute('open') is None else None
 custom.get_by_label('正则表达式',exact=True).fill('[');expect(tool.get_by_role('alert').last).to_contain_text('表达式或修饰符无效');custom.get_by_label('正则表达式',exact=True).fill('正文')
 tool.get_by_role('button',name='HTML',exact=True).click();expect(tool.get_by_label('处理后的 HTML')).to_have_value(re.compile('替换完成'))
 tool.get_by_role('button',name='规则',exact=True).click();custom.get_by_role('button',name='删除规则',exact=True).click();assert tool.locator('summary',has_text='自定义').count()==0
 panel.reload();expect(tool.get_by_role('button',name='添加规则',exact=True)).to_be_visible();assert tool.locator('summary',has_text='自定义').count()==0
 panel.once('dialog',lambda dialog:dialog.accept());tool.get_by_role('button',name='恢复默认规则',exact=True).click()
 # Actual Worker termination: catastrophic regex never blocks UI or permits stale output.
 tool.get_by_role('button',name='添加规则',exact=True).click();rule=tool.locator('.md-rules details').last;rule.get_by_label('规则名称',exact=True).fill('耗时规则');rule.get_by_label('正则表达式',exact=True).fill('(a+)+$')
 tool.get_by_role('button',name='编辑',exact=True).click();source.fill('a'*100+'!');expect(tool.get_by_role('alert').last).to_contain_text('超过 2 秒',timeout=8000);expect(tool.get_by_role('button',name='复制 HTML',exact=True)).to_be_disabled()
 tool.get_by_role('button',name='规则',exact=True).click();slow=tool.locator('.md-rules details').last;slow.locator('summary').click() if slow.get_attribute('open') is None else None;slow.get_by_label('启用').uncheck();expect(tool.get_by_role('button',name='复制 HTML',exact=True)).to_be_enabled()
 tool.get_by_role('button',name='编辑',exact=True).click();source.fill('# 最新内容');source.fill('# 最终版本');tool.get_by_role('button',name='预览',exact=True).click();expect(tool.locator('.md-document h1')).to_have_text('最终版本')
 # A storage write failure preserves source and blocks leaving the tool until saved.
 tool.get_by_role('button',name='编辑',exact=True).click();panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value?Promise.reject(new Error('fixture storage full')):window.realSend(message)}")
 source.fill('保存失败也不能丢失');navigate(panel,'录入');expect(source).to_have_value('保存失败也不能丢失');expect(panel.get_by_role('alert')).to_contain_text('保存失败')
 panel.get_by_role('button',name='关闭提示',exact=True).click();expect(panel.get_by_role('alert')).to_have_count(0)
 panel.evaluate('()=>{chrome.runtime.sendMessage=window.realSend}');navigate(panel,'录入');navigate(panel,'MD');expect(source).to_have_value('保存失败也不能丢失')
 # Clipboard failures and unsupported files are visible and keep all source text.
 panel.evaluate("()=>{navigator.clipboard.writeText=async()=>{throw new Error('fixture denied')}}");expect(tool.get_by_role('button',name='复制 HTML',exact=True)).to_be_enabled();tool.get_by_role('button',name='复制 HTML',exact=True).click();expect(tool.get_by_role('alert').last).to_contain_text('复制失败')
 tool.locator('input[type=file]').set_input_files({'name':'wrong.txt','mimeType':'text/plain','buffer':b'no'});expect(tool.get_by_role('alert').last).to_contain_text('仅支持');expect(source).to_have_value('保存失败也不能丢失')
 # Local image + Chinese, table and multi-page PDF use the production lazy exporter.
 image=Image.new('RGB',(180,80),'#075ab9');draw=ImageDraw.Draw(image);draw.rectangle((8,8,172,72),fill='#f9b029');buffer=io.BytesIO();image.save(buffer,format='PNG')
 source.fill('# 中文导出测试\n\n| 名称 | 点击 |\n| 中文数据 | 120 |\n\n'+('\n\n## 小节标题\n\n这是一段用于检查多页导出的中文正文，表格与图片也应保留。'*70)+'\n\n')
 tool.locator('input[type=file]').set_input_files({'name':'example.png','mimeType':'image/png','buffer':buffer.getvalue()});expect(source).to_have_value(re.compile('data:image/png;base64,'));expect(tool.get_by_role('button',name='PDF',exact=True)).to_be_enabled()
 colors=panel.evaluate('getComputedStyle(document.body).backgroundColor')
 with panel.expect_download(timeout=60000) as info:tool.get_by_role('button',name='PDF',exact=True).click()
 pdf=pathlib.Path('/tmp/domain-markdown-export.pdf');info.value.save_as(pdf)
 details=subprocess.check_output(['pdfinfo',str(pdf)],text=True);pages=int(re.search(r'Pages:\s+(\d+)',details).group(1));assert pages>=2,details
 subprocess.run(['pdftoppm','-scale-to','850','-png',str(pdf),'/tmp/domain-markdown-page'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 for index in range(1,pages+1):
  file=pathlib.Path('/tmp/domain-markdown-page-'+str(index).zfill(len(str(pages)))+'.png');im=Image.open(file).convert('L');assert ImageStat.Stat(im).stddev[0]>2,(index,'blank page')
 assert panel.evaluate('getComputedStyle(document.body).backgroundColor')==colors
 expect(tool.get_by_role('status').last).to_contain_text('PDF 已导出');assert any('/pdf.js' in url for url in assets)
 # Compact surfaces at all requested widths, no horizontal overflow, keyboard reachable actions.
 captures=[]
 for width in [320,430,640]:
  panel.set_viewport_size({'width':width,'height':900})
  for label in ['编辑','预览','HTML','规则']:
   tool.get_by_role('button',name=label,exact=True).click();assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,label)
   if width==430:
    panel.evaluate('scrollTo(0,0)');captures.append(Image.open(io.BytesIO(panel.screenshot())).convert('RGB'))
 tool.get_by_role('button',name='编辑',exact=True).click();source.focus();panel.keyboard.press('Tab');expect(tool.get_by_role('button',name='复制 Markdown',exact=True)).to_be_focused()
 copy_button=tool.get_by_role('button',name='复制 Markdown',exact=True);expect(panel.get_by_role('tooltip')).to_be_visible();tip=panel.get_by_role('tooltip').bounding_box();assert tip['x']>=0 and tip['y']>=0 and tip['x']+tip['width']<=640 and tip['y']+tip['height']<=900
 panel.keyboard.press('Escape');expect(panel.get_by_role('tooltip')).to_have_count(0)
 panel.evaluate("()=>{navigator.clipboard.writeText=async()=>{}}");copy_button.click();expect(copy_button).to_be_focused();expect(copy_button).to_be_enabled();expect(tool.locator('.inline-notice')).to_contain_text('Markdown 已复制');expect(tool.locator('.inline-notice')).to_have_count(0,timeout=3500);expect(copy_button).to_be_focused()
 sheet=Image.new('RGB',(430*4,900));[sheet.paste(im,(i*430,0)) for i,im in enumerate(captures)];sheet.save('/tmp/domain-markdown-surfaces.png')
 assert requests==before,(before,requests)
 # Site is a direct URL dropdown; only explicit confirmation writes the complete raw article.
 raw='# Article library\n\n**Full raw content** [22]';source.fill(raw);expect(tool.get_by_role('button',name='复制 Markdown',exact=True)).to_be_enabled()
 site.focus();site.select_option('1');library=tool.get_by_role('dialog',name='确认添加文章',exact=True);expect(library).to_be_visible();expect(library.get_by_label('文章标题',exact=True)).to_have_value('Article library');expect(library.get_by_label('文章正文',exact=True)).to_have_value(raw);expect(library).to_contain_text('example.test');assert not articles
 library.get_by_label('文章标题',exact=True).fill('Confirmed title');library.get_by_role('button',name='取消',exact=True).click();expect(library).to_have_count(0);assert not articles;expect(source).to_have_value(raw);expect(site).to_be_focused();expect(site).to_have_value('')
 site.select_option('1');expect(library.get_by_label('文章标题',exact=True)).to_have_value('Confirmed title');panel.keyboard.press('Escape');expect(library).to_have_count(0);expect(site).to_have_value('');assert not articles
 for width in [320,430,640]:
  panel.set_viewport_size({'width':width,'height':900});site.select_option('1');expect(library).to_be_visible();expect(library).to_be_in_viewport(ratio=1);assert library.bounding_box()['x']>=0 and library.bounding_box()['x']+library.bounding_box()['width']<=width;assert panel.evaluate('document.documentElement.scrollWidth<=window.innerWidth');expect(library.get_by_role('button',name='确认入库',exact=True)).to_be_in_viewport()
  if width==320:panel.screenshot(path='/tmp/domain-article-confirmation.png')
  library.get_by_role('button',name='取消',exact=True).click();expect(library).to_have_count(0);expect(site).to_have_value('')
 site.select_option('1');library.get_by_role('button',name='确认入库',exact=True).click();expect(library).to_have_count(0);expect(site).to_have_value('');assert articles[0]['markdown']==raw and articles[0]['title']=='Confirmed title';expect(tool.locator('.inline-notice')).to_contain_text('2026-12-03')
 site.select_option('1');library.get_by_role('button',name='确认入库',exact=True).click();expect(library).to_have_count(0);expect(site).to_have_value('');assert len(articles)==1;expect(tool.locator('.inline-notice')).to_contain_text('文章已在库中')
 site.select_option('2');expect(library).to_contain_text('second.test');assert len(articles)==1;library.get_by_role('button',name='确认入库',exact=True).click();expect(library).to_have_count(0);expect(site).to_have_value('');assert len(articles)==2 and articles[1]['website_id']==2
 site.select_option('1');library.get_by_label('文章标题',exact=True).fill('');expect(library.get_by_role('button',name='确认入库',exact=True)).to_be_disabled();library.get_by_label('文章标题',exact=True).fill('Confirmed title')
 panel.evaluate("()=>{window.articleSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='API'&&message.method==='POST'&&message.path.endsWith('/articles')?new Promise(resolve=>window.releaseArticle=()=>window.articleSend(message).then(resolve)):window.articleSend(message)}")
 library.get_by_role('button',name='确认入库',exact=True).click();expect(library.get_by_role('button',name='正在保存…',exact=True)).to_be_disabled();expect(library.get_by_role('button',name='取消',exact=True)).to_be_disabled();panel.keyboard.press('Escape');expect(library).to_be_visible();expect(panel.get_by_role('button',name='更多工具',exact=True)).to_be_disabled();panel.evaluate('window.releaseArticle()');expect(library).to_have_count(0);expect(site).to_have_value('');panel.evaluate('chrome.runtime.sendMessage=window.articleSend');assert len(articles)==2
 site.select_option('1');panel.evaluate("()=>{window.articleSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='API'&&message.method==='POST'&&message.path.endsWith('/articles')?Promise.resolve({ok:false,error:'fixture article save failed'}):window.articleSend(message)}");library.get_by_role('button',name='确认入库',exact=True).click();expect(library.get_by_role('alert')).to_contain_text('原文已保留');expect(library.get_by_label('文章正文',exact=True)).to_have_value(raw);panel.evaluate('chrome.runtime.sendMessage=window.articleSend');library.get_by_role('button',name='取消',exact=True).click();expect(source).to_have_value(raw)
 panel.evaluate('chrome.permissions.request=async()=>true');tool.get_by_role('checkbox',name='纯文本',exact=True).check();navigate(panel,'录入');navigate(panel,'MD');panel.reload();expect(tool.get_by_role('checkbox',name='纯文本',exact=True)).to_be_checked();expect(tool.get_by_role('checkbox',name='HTML',exact=True)).not_to_be_checked()
 site.select_option('1');expect(library.get_by_label('文章标题',exact=True)).to_have_value('Confirmed title');library.get_by_role('button',name='取消',exact=True).click()
 panel.get_by_role('button',name='更多工具',exact=True).focus();expect(site).to_have_css('border-top-style','solid');expect(site).to_have_css('border-top-width','1px');expect(site).not_to_have_css('border-top-color','rgba(0, 0, 0, 0)')
 site.focus();expect(site).to_have_css('outline-width','0px');expect(site).to_have_css('border-top-color','rgb(32, 107, 234)');expect(site).to_have_css('box-shadow','none')
 panel.screenshot(path='/tmp/domain-select-focus.png');panel.get_by_role('button',name='更多工具',exact=True).focus();panel.screenshot(path='/tmp/domain-select-default.png')
 panel.emulate_media(forced_colors='active');site.focus();expect(site).to_have_css('outline-width','1px');source.focus();expect(source).to_have_css('outline-width','1px');panel.emulate_media(forced_colors='none')
 assert not errors,errors
 # Unsupported Markdown versions stay intact and are never initialized over.
 navigate(panel,'录入');saved_tools=worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');return toolDrafts}")
 panel.goto('about:blank')
 future={'version':99,'source':'future draft keep','rules':[],'view':'edit'}
 worker.evaluate("value=>chrome.storage.local.set({toolDrafts:{'markdown:global':value}})",future)
 panel.goto(base+'/sidepanel.html');expect_tool(panel,'MD');expect(panel.get_by_role('alert')).to_contain_text('本机草稿格式不受支持')
 assert worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');return toolDrafts['markdown:global']}")==future
 panel.goto('about:blank');worker.evaluate("toolDrafts=>chrome.storage.local.set({toolDrafts})",saved_tools);panel.goto(base+'/sidepanel.html');navigate(panel,'MD')
 # Explicit logout clears the local tool draft; subsequent same-user login starts empty.
 panel.get_by_role('button',name='更多操作',exact=True).click();panel.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('menuitem',name='退出',exact=True).click();expect(panel.get_by_label('密码',exact=True)).to_be_visible();stored=worker.evaluate("chrome.storage.local.get('toolDrafts')");assert not stored.get('toolDrafts')
 panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();navigate(panel,'MD');expect(source).to_have_value('')
 context.close()
 print('Markdown MV3 passed: imports, draft/permission/failure cases, Worker timeout, PDF '+str(pages)+' pages, Word .doc, 320/430/640px')
http.shutdown()
