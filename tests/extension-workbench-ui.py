import re
"""Exercise the daily workbench in a real unpacked MV3 extension with local fixtures."""
import json,tempfile,pathlib,shutil,threading,subprocess,hashlib
from urllib.parse import parse_qs,urlsplit
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from extension_navigation import navigate,expect_tool
ROOT=pathlib.Path(__file__).resolve().parents[1]
site=dict(id=1,name='Example',stage='验证',platform='Astro',platform_other=None,ownership='自营网站',computer_name=None,new_site_override=None,page_count=None,calculator_count=None,article_count=None,content_stats_updated_date=None,gsc_connected='未知',adsense_connected='未知',adsense_account_id=None,adsense_account_name=None,adsense_opened_date=None,next_action='检查标题',next_action_due_date='2026-12-05',next_action_status='待做',github_push_url=None,wp_login_url=None,gsc_saved_at=None)
domain=dict(id=1,website_id=1,domain='example.test',registrar='r',registrar_date='2026-01-01',expiry_date='2026-12-10',is_primary=1)
tasks=[dict(id=11,title='优化标题',task_type='SEO',status='待做',due_at=None,completion_summary=None,result_url=None),dict(id=13,title='检查部署',task_type='技术',status='待做',due_at=None,completion_summary=None,result_url=None),dict(id=12,title='复查效果',task_type='SEO复查',status='待跟进',due_at='2026-12-10',completion_summary=None,result_url=None)]
requests=[];context_reads=[];gsc_status_reads=[];prompt_reads=[];fail=False;unauthorized=False;catalog_fail=False;chart_data=None;missing_other=True
prompts=[dict(id=9,title='原文测试',category_name='运营',is_favorite=0,content='\n \r\n\\- 原文\nC:\\tools\\run'),dict(id=10,title='原文测试',category_name='技术',is_favorite=0,content='page two raw')]+[dict(id=index,title='Prompt '+str(index),category_name='Library',is_favorite=0,content='Full body '+str(index)) for index in range(20,45)]
for prompt in prompts:prompt.update(category_id=1,created_at='2026-12-01T00:00:00Z',updated_at='2026-12-01T00:00:00Z')
website_income=[dict(id=1,income_month='2026-11',source='Affiliate',currency='USD',amount=10,origin='website',memo='keep')]
adsense_income=[dict(id=7,adsense_account_id=3,income_month='2026-11',amount_usd=100,amount_cny=700,transfer_date='2026-12-01',memo='keep')]
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.respond()
 def do_POST(self):self.respond()
 def do_PATCH(self):self.respond()
 def do_PUT(self):self.respond()
 def do_DELETE(self):self.respond()
 def respond(self):
  path=self.path.removeprefix('/api/');body=json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or b'null') if self.command!='GET' else None;status=200
  if path=='login':data={'token':'fixture-session'}
  elif path=='websites?view=extension':data=[dict(id=1,domains=['example.test']),dict(id=2,domains=['other.test'])]
  elif path.endswith('extension-context?view=gsc'):gsc_status_reads.append(path);data=dict(gsc_saved_at=None)
  elif path.endswith('extension-context'):
   context_reads.append(path);one='/1/' in path;data=dict(website=site if one else {**site,'id':2,'name':'Other','next_action':'Other action'},domains=[domain] if one else [],tasks=[t for t in tasks if t['status']!='已完成'] if one else [],gsc=chart_data if one else None)
  elif path.startswith('extension-catalog?kind='):
   kind=path.split('kind=')[1];status=500 if catalog_fail else 200;data={'domains':[domain,{**domain,'id':2,'domain':'other.test'}],'accounts':[dict(id=2,name='Cloudflare',provider='cloudflare',status='正常')],'resources':[],'adsense':[dict(id=3,name='AdSense main',currency='USD',status='正常')],'missing-github':([] if site['github_push_url'] else [dict(id=1,name='Example',domain='example.test')])+([dict(id=2,name='Other',domain='other.test')] if missing_other else [])}[kind]
  elif path.startswith('prompts?'):
   prompt_reads.append(path);revision=hashlib.sha256(json.dumps(prompts,sort_keys=True).encode()).hexdigest();unchanged=parse_qs(urlsplit(path).query).get('revision',[''])[0]==revision;data=dict(revision=revision,unchanged=unchanged,**({} if unchanged else dict(items=prompts)))
  elif path=='prompts':
   requests.append((self.command,path,body));data=dict(id=50,category_id=1,is_favorite=0,created_at='2026-12-04',updated_at='2026-12-04',**body);prompts.append(data)
  elif path=='prompts/10':data=dict(id=10,title='原文测试',content='page two raw')
  elif path=='prompts/9':
   if self.command=='DELETE':
    requests.append((self.command,path,body));status=500 if fail else 200
    if status==200:prompts[:]=[prompt for prompt in prompts if prompt['id']!=9]
    data=None
   if self.command=='PATCH':
    requests.append((self.command,path,body))
    if 'is_favorite' in body:prompts[0]['is_favorite']=int(body['is_favorite'])
    else:
     status=500 if fail else 409 if prompts[0]['content'] not in [body['expected_content'],body['content']] else 200
     if status==200:prompts[0]['content']=body['content']
   if self.command!='DELETE':data=prompts[0]
  elif path=='domains/sync':
   requests.append((self.command,path,body));data=[]
   for item in body['items']:
    domain.update(item['changes']);data.append(dict(domain=item['domain'],status='updated',record=domain))
  elif path=='domains/1':requests.append((self.command,path,body));domain.update(body);data=domain
  elif path=='websites/1/tasks':requests.append((self.command,path,body));data=dict(id=14,**body)
  elif path=='websites/1/article-tasks':
   requests.append((self.command,path,body));status=500 if fail else 200;created=[]
   if not fail:
    for title in body['titles']:
     if not any(task['title']==title and task.get('article_request_id') for task in tasks):
      task=dict(id=100+len(tasks),title=title,task_type='内容',status='待做',article_request_id='article_'+hashlib.sha256(title.lower().encode()).hexdigest(),due_at=None,completion_summary=None,result_url=None);tasks.append(task);created.append(task)
   data=dict(created=len(created),skipped=len(body['titles'])-len(created),items=created)
  elif path.startswith('websites/1/tasks/'):
   requests.append((self.command,path,body));status=500 if fail else 200;data=next(task for task in tasks if task['id']==int(path.split('/')[-1]))
   if not fail:data.update(body)
  elif path=='websites/1/extension-resource':requests.append((self.command,path,body));data=dict(id=1,**body)
  elif path in ['websites/1/income','websites/1/income?view=extension']:
   if self.command=='POST':requests.append((self.command,path,body));data=body
   else:data=website_income
  elif path.startswith('adsense/income'):
   if self.command=='POST':requests.append((self.command,path,body));data=body
   else:data=adsense_income
  elif path=='websites/1':
   requests.append((self.command,path,body));status=401 if unauthorized else 500 if fail else 200
   if status==200:site.update(body)
   data=site
  else:raise AssertionError((self.command,path))
  self.send_response(status);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(dict(status=status,message='保存失败' if status==500 else '云端正文已变化，本机修改已保留，请同步后核对' if status==409 else '成功',data=data)).encode())
http=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=http.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(http.server_address[1])
with tempfile.TemporaryDirectory(prefix='domain-workbench-test-') as tmp,sync_playwright() as p:
 unpacked=pathlib.Path(tmp)/'extension';shutil.copytree(ROOT/'dist-extension 4',unpacked);manifest=json.loads((unpacked/'manifest.json').read_text());manifest['host_permissions']=[origin+'/*','https://other.test/*','https://example.test/*'];(unpacked/'manifest.json').write_text(json.dumps(manifest))
 context=p.chromium.launch_persistent_context(str(pathlib.Path(tmp)/'profile'),channel='chromium',headless=True,args=['--disable-extensions-except='+str(unpacked),'--load-extension='+str(unpacked)],viewport={'width':430,'height':1000})
 worker=context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker');panel=context.new_page();panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html')
 panel.get_by_label('服务地址',exact=True).fill(origin);panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();expect_tool(panel,'MD');navigate(panel,'网站');panel.get_by_label('目标网站',exact=True).select_option('1')
 # Chrome supplies the heading; the fixed footer exposes six actions and keeps logout in More.
 expect(panel.get_by_text('网站管理助手',exact=True)).to_have_count(0)
 assert panel.get_by_role('navigation',name='收集入口').bounding_box()['y']<=16
 expect(panel.get_by_role('button',name='更多操作',exact=True)).to_be_visible()
 expect(panel.get_by_role('menuitem',name='退出',exact=True)).to_have_count(0)
 panel.mouse.move(1,500)
 expect(panel.locator('html')).to_have_css('background-color','rgb(250, 250, 250)')
 expect(panel.locator('nav [aria-current="page"]')).to_have_css('background-color','rgb(244, 244, 245)')
 # Check every plugin surface at sidebar widths, with domain-only options and compact navigation.
 expect(panel.get_by_label('目标网站',exact=True).locator('option[value="1"]')).to_have_text('example.test')
 # An unsupported cache is rejected without implicit conversion; explicit refresh uses the current API.
 original_sites=worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');return sites}")
 worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');sites.items=sites.items.map(site=>({...site,domains:site.domains.map(domain=>({domain,is_primary:1}))}));await chrome.storage.local.set({sites})}")
 unsupported_sites=worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');return sites}")
 panel.reload();expect(panel.get_by_role('alert')).to_contain_text('网站域名格式无效')
 assert worker.evaluate("async()=>{const {sites}=await chrome.storage.local.get('sites');return sites}")==unsupported_sites
 worker.evaluate("sites=>chrome.storage.local.set({sites})",original_sites)
 panel.reload();expect_tool(panel,'MD');navigate(panel,'网站');expect(panel.get_by_label('目标网站',exact=True).locator('option[value="1"]')).to_have_text('example.test');panel.get_by_label('目标网站',exact=True).select_option('1')
 assert panel.locator('.tool-primary button').all_text_contents()==['网站','Site','续费','维护']
 expect(panel.get_by_role('contentinfo').get_by_role('button',name='智能识别 GSC')).to_have_count(0);expect(panel.get_by_role('contentinfo').get_by_role('button',name='识别 Ahrefs')).to_have_count(0)
 assert panel.get_by_role('navigation',name='收集入口').bounding_box()['height']<=44
 assert not gsc_status_reads
 # Rules stay beside the site label; help must not move the capture controls or query the API.
 navigate(panel,'GSC')
 help_button=panel.get_by_role('button',name='GSC 采集规则',exact=True)
 expect(help_button).to_be_visible()
 for width in [320,360,430,640]:
  panel.set_viewport_size({'width':width,'height':900})
  label=panel.locator('label[for="website"]').bounding_box();picker=panel.get_by_label('目标网站',exact=True).bounding_box();refresh=panel.get_by_role('button',name='刷新网站列表',exact=True).bounding_box()
  assert label['x']+label['width']<=picker['x'] and picker['x']+picker['width']<=refresh['x']
  assert abs(label['y']+label['height']/2-(picker['y']+picker['height']/2))<=2
  read=panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)
  expect(read).to_have_class(re.compile(r'icon-button'))
  before_help=read.bounding_box()
  assert before_help['y']>=picker['y']+picker['height']
  assert read.inner_text()==''
  panel.get_by_label('目标网站',exact=True).focus();panel.keyboard.press('Tab');expect(panel.get_by_role('button',name='刷新网站列表',exact=True)).to_be_focused()
  help_button.hover();tip=panel.get_by_role('tooltip',name=re.compile('^Web · 无筛选'));expect(tip).to_be_visible()
  box=tip.bounding_box();assert box['x']>=8 and box['x']+box['width']<=width-8
  tip.hover();expect(tip).to_be_visible()
  panel.keyboard.press('Escape');expect(tip).not_to_be_visible()
  help_button.focus();expect(tip).to_be_visible();panel.keyboard.press('Escape');expect(tip).not_to_be_visible()
  help_button.click();expect(tip).to_be_visible()
  panel.locator('main').click(position={'x':1,'y':1});expect(tip).not_to_be_visible()
  assert panel.get_by_role('button',name='读取当前 GSC 页面',exact=True).bounding_box()==before_help
 assert len(gsc_status_reads)==0 and not requests
 navigate(panel,'网站')
 import io
 from PIL import Image,ImageDraw
 captures=[]
 for width in [320,360,430,640]:
  panel.set_viewport_size({'width':width,'height':900})
  for nav in ['网站','GSC','录入','提示词','续费','维护','收入','MD']:
   navigate(panel,nav);expect(panel.get_by_role('button',name='更多工具',exact=True)).to_be_enabled();expect_tool(panel,nav)
   assert panel.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),(width,nav)
   small_controls=panel.locator('input:not([type=checkbox]):not([type=file]),select,textarea').evaluate_all("nodes=>nodes.filter(el=>el.getClientRects().length&&parseFloat(getComputedStyle(el).fontSize)<16).map(el=>[el.id,getComputedStyle(el).fontSize])");assert not small_controls,(nav,small_controls)
   for control in panel.locator('select:visible:enabled').all():
    panel.get_by_role('button',name='更多工具',exact=True).focus();expect(control).to_have_css('border-top-style','solid');expect(control).to_have_css('border-top-width','1px');expect(control).to_have_css('border-top-color','rgb(133, 133, 142)')
    control.focus();expect(control).to_have_css('border-top-color','rgb(32, 107, 234)');expect(control).to_have_css('outline-width','0px');expect(control).to_have_css('box-shadow','none')
   missing=panel.locator('button').evaluate_all("nodes=>nodes.filter(b=>b.offsetParent!==null&&!b.closest('nav,.md-views,.context-tasks,.prompt-list thead')&&!b.matches('.prompt-title,.setting-toggle,.setting-reset,.site-state,.gsc-metric')&&!b.querySelector('svg,img')).map(b=>b.textContent.trim())");assert not missing,(nav,missing)
   assert panel.get_by_role('navigation',name='收集入口').bounding_box()['height']<=44
   footer=panel.get_by_role('contentinfo');more=footer.get_by_role('button',name='更多操作',exact=True)
   last=footer.get_by_role('button',name='Prompt：添加提示词').bounding_box();assert 7.9<=more.bounding_box()['x']-last['x']-last['width']<=8.1,(width,nav,more.bounding_box())
   assert footer.bounding_box()['y']+footer.bounding_box()['height']<=900
   expect(footer.locator('.quick-action')).to_have_count(4)
   assert footer.bounding_box()['y']>=panel.locator('main').bounding_box()['y']+panel.locator('main').bounding_box()['height']-1
   if width==430:
    panel.evaluate('window.scrollTo(0,0)');captures.append((nav,Image.open(io.BytesIO(panel.screenshot())).convert('RGB')))
   if width==320 and nav=='录入':
    panel.screenshot(path='/tmp/domain-extension-compact-320.png',full_page=True)
  navigate(panel,'录入')
  for kind in ['website','domain','work','task','note','ahrefs','ahrefs-keywords','metrics']:
   panel.get_by_label('录入内容',exact=True).select_option(kind)
   assert panel.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),(width,kind)
   if kind not in ['ahrefs','ahrefs-keywords']:
    expect(panel.locator('.form-section>legend')).to_be_visible()
 sheet=Image.new('RGB',(430*4,928*2),'#e5e7eb');draw=ImageDraw.Draw(sheet)
 for index,(name,capture) in enumerate(captures):
  x=(index%4)*430;y=(index//4)*928;sheet.paste(capture,(x,y+28));draw.text((x+12,y+6),str(index+1),fill='#20242b')
 sheet.save('/tmp/domain-extension-compact-surfaces.png')
 navigate(panel,'录入');panel.get_by_label('页面总量',exact=True).focus();panel.keyboard.press('Tab');expect(panel.get_by_label('计算器数量',exact=True)).to_be_focused();expect(panel.get_by_label('计算器数量',exact=True)).to_have_css('border-top-color','rgb(32, 107, 234)');expect(panel.get_by_label('计算器数量',exact=True)).to_have_css('outline-width','0px')
 assert len(gsc_status_reads)==0
 navigate(panel,'GSC');panel.get_by_label('目标网站',exact=True).select_option('');expect(panel.get_by_role('button',name='读取当前 GSC 页面',exact=True)).to_be_disabled();panel.get_by_label('目标网站',exact=True).select_option('1')
 panel.set_viewport_size({'width':430,'height':1000});navigate(panel,'网站')
 card=panel.get_by_role('region',name='当前网站工作台');expect(card.get_by_role('heading',name='Example',exact=True)).to_be_visible();expect(card.get_by_text('90 天内到期',exact=False)).to_be_visible();expect(card.get_by_role('button',name='刷新本站',exact=True)).to_have_count(0);assert len(context_reads)==1
 card.get_by_text('编辑下一步与阶段',exact=True).click();expect(card.get_by_label('下一步',exact=True)).to_be_visible();card.get_by_label('下一步',exact=True).fill('站点一的草稿')
 panel.get_by_label('目标网站',exact=True).select_option('2');expect(card.get_by_role('heading',name='Other',exact=True)).to_be_visible();card.get_by_text('编辑下一步与阶段',exact=True).click();expect(card.get_by_label('下一步',exact=True)).to_have_value('Other action')
 panel.get_by_label('目标网站',exact=True).select_option('1');expect(card.get_by_label('下一步',exact=True)).to_have_value('站点一的草稿');assert len(context_reads)==2
 panel.reload();expect_tool(panel,'MD');navigate(panel,'网站');expect(card.get_by_label('下一步',exact=True)).to_have_value('站点一的草稿');assert len(context_reads)==2
 site['stage']='增长';panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(card.get_by_role('combobox',name='网站阶段',exact=True)).to_have_value('增长')
 fail=True;card.get_by_role('button',name='保存下一步',exact=True).click();expect(card.get_by_role('alert')).to_contain_text('保存失败');expect(card.get_by_label('下一步',exact=True)).to_have_value('站点一的草稿');fail=False
 card.get_by_role('button',name='保存下一步',exact=True).click();expect(card.get_by_role('status')).to_contain_text('已更新');assert requests[-1]==('PATCH','websites/1',dict(next_action='站点一的草稿'));assert len(context_reads)==4
 card.get_by_role('button',name=re.compile('优化标题')).click()
 task_row=card.locator('.context-tasks li').filter(has=panel.get_by_role('button',name=re.compile('优化标题')))
 expect(task_row.get_by_role('form',name='更新已有任务')).to_be_visible()
 assert task_row.evaluate("row=>row.querySelector('button').getAttribute('aria-controls')===row.querySelector('form').id")
 card.get_by_label('完成摘要').fill('任务一草稿');card.get_by_role('button',name=re.compile('检查部署')).click();card.get_by_label('完成摘要').fill('任务二草稿');card.get_by_role('button',name=re.compile('优化标题')).click();expect(card.get_by_label('完成摘要')).to_have_value('任务一草稿');panel.reload();expect_tool(panel,'MD');navigate(panel,'网站');expect(card.get_by_label('完成摘要')).to_have_value('任务一草稿');card.get_by_label('任务状态',exact=True).select_option('已完成');card.get_by_label('完成摘要').fill('已修改标题');card.get_by_role('button',name='更新任务',exact=True).click();expect(card.get_by_role('status')).to_contain_text('任务已更新');assert requests[-1]==('PUT','websites/1/tasks/11',dict(status='已完成',completion_summary='已修改标题'))
 expect(card.get_by_text('复查：复查效果',exact=False)).to_be_visible();expect(card.get_by_role('button',name=re.compile('复查效果'))).to_have_count(0)
 navigate(panel,'MD')
 worker.evaluate("async site=>{const {toolDrafts={}}=await chrome.storage.local.get('toolDrafts');toolDrafts['site-settings:1']={version:1,editors:{computer_name:{values:{value:'Legacy computer draft',other:'',account:'',opened:''},original:site}},expanded:['computer_name'],countDate:''};await chrome.storage.local.set({toolDrafts})}",site)
 navigate(panel,'网站');settings=card.get_by_role('region',name='常用设置',exact=True)
 expect(settings.get_by_role('heading',name='常用设置',exact=True)).to_have_count(0)
 expect(settings.get_by_role('button',name=re.compile('^管理电脑'))).to_have_count(0)
 before=len(requests)
 settings.get_by_role('button',name=re.compile('^网站名称')).click();settings.get_by_label('网站名称',exact=True).fill('Edited Example')
 settings.get_by_role('button',name=re.compile('^GitHub')).click();settings.get_by_label('GitHub',exact=True).fill('https://github.com/acme/draft')
 settings.get_by_role('button',name='撤销GitHub的修改（未保存）',exact=True).click();expect(settings.get_by_role('button',name='撤销GitHub的修改（未保存）',exact=True)).to_have_count(0)
 settings.get_by_role('button',name=re.compile('^GitHub')).click();settings.get_by_label('GitHub',exact=True).fill('https://example.test/not-a-repository')
 settings.get_by_role('button',name=re.compile('保存全部修改')).click();expect(settings.get_by_role('alert')).to_contain_text('GitHub');assert len(requests)==before
 settings.get_by_label('GitHub',exact=True).fill('https://github.com/acme/project')
 settings.get_by_role('button',name=re.compile('^技术栈')).click();settings.get_by_label('技术栈',exact=True).select_option('WordPress')
 settings.get_by_role('button',name=re.compile('^网站归属')).click();settings.get_by_label('网站归属',exact=True).select_option('企业客户网站')
 settings.get_by_role('button',name=re.compile('^新站标记')).click();settings.get_by_label('新站标记',exact=True).select_option('1')
 expect(settings.get_by_role('button',name=re.compile('^GSC|^页面数|^文章数|^计算器数'))).to_have_count(0)
 expect(settings.get_by_role('button',name=re.compile('保存全部修改'))).to_contain_text('5');assert len(requests)==before
 panel.get_by_label('目标网站',exact=True).select_option('2');panel.get_by_label('目标网站',exact=True).select_option('1');expect(settings.get_by_label('网站名称',exact=True)).to_have_value('Edited Example')
 expect(settings.get_by_label('GitHub',exact=True)).to_have_value('https://github.com/acme/project')
 assert worker.evaluate("async()=>{const {toolDrafts}=await chrome.storage.local.get('toolDrafts');return toolDrafts['site-settings:1'].editors.computer_name.values.value}")=='Legacy computer draft'
 fail=True;settings.get_by_role('button',name=re.compile('保存全部修改')).click();expect(settings.get_by_role('alert')).to_contain_text('保存失败');expect(settings.get_by_label('网站归属',exact=True)).to_have_value('企业客户网站');fail=False
 settings.get_by_role('button',name=re.compile('保存全部修改')).click();expect(settings.get_by_role('button',name=re.compile('撤销.*的修改'))).to_have_count(0)
 assert requests[-1]==('PATCH','websites/1',dict(name='Edited Example',platform='WordPress',platform_other=None,github_push_url='https://github.com/acme/project.git',ownership='企业客户网站',new_site_override=1)) and len(requests)==before+2
 expect(settings.get_by_role('button',name='GitHub acme/project',exact=True)).to_have_attribute('title','GitHub：https://github.com/acme/project.git')
 settings.get_by_role('button',name=re.compile('^GitHub')).click();settings.get_by_label('GitHub',exact=True).fill('');settings.get_by_role('button',name=re.compile('保存全部修改')).click();expect(settings.get_by_role('button',name='GitHub —',exact=True)).to_be_visible();assert requests[-1][2]==dict(github_push_url=None)
 chart_data=dict(data=dict(property='sc-domain:example.test',period_start='2026-09-29',period_end='2026-11-29',preset='3_months',search_type='web',filters=[],sort='clicks_desc',summary=dict(clicks=1214,impressions=190123,ctr=0.64,position=11.8),daily=[dict(date='2026-11-27',clicks=37,impressions=3678,ctr=1,position=25),dict(date='2026-11-28',clicks=0,impressions=0,ctr=0,position=None),dict(date='2026-11-29',clicks=1,impressions=134,ctr=0.75,position=27.1)]),saved_at='2026-12-01T17:38:00Z')
 site['gsc_saved_at']='2026-12-01T17:38:00Z';panel.get_by_role('button',name='刷新网站列表',exact=True).click()
 for width in [320,360,430,640]:
  panel.set_viewport_size({'width':width,'height':1000});metrics=card.locator('.gsc-metric');expect(metrics).to_have_count(4)
  boxes=[metrics.nth(index).bounding_box() for index in range(4)];assert max(box['y'] for box in boxes)-min(box['y'] for box in boxes)<1
  assert [metrics.nth(index).locator('.gsc-metric-label').inner_text().replace('✓','').strip() for index in range(4)]==['总点击','总展示','点击率','排名']
  receipt=card.locator('.context-sync');assert receipt.evaluate('el=>el.scrollWidth<=el.clientWidth')
  module=card.locator('.context-performance');expect(module).to_have_css('background-color','rgb(255, 255, 255)');expect(module).to_have_css('border-radius','12px')
  expect(module.get_by_role('heading')).to_have_count(0);expect(module.get_by_role('button',name='更新 GSC',exact=True)).to_have_count(0);expect(card.locator('.context-title').get_by_role('button',name='更新 GSC',exact=True)).to_be_visible()
  header=card.locator('.context-title');header_boxes=[header.get_by_role('button',name='更新 GSC',exact=True).bounding_box(),header.get_by_role('combobox',name='网站阶段',exact=True).bounding_box(),header.get_by_role('button',name='登记工作',exact=True).bounding_box()];assert max(box['y'] for box in header_boxes)-min(box['y'] for box in header_boxes)<8
  expect(metrics.nth(0)).to_have_css('background-color','rgb(244, 244, 245)');expect(metrics.nth(0)).to_have_css('border-radius','0px')
  for metric in metrics.all():
   label=metric.locator('.gsc-metric-label');assert label.evaluate('el=>el.scrollWidth<=el.clientWidth'),(width,label.inner_text())
   assert float(label.evaluate('el=>parseFloat(getComputedStyle(el).fontSize)'))>=14
   assert metric.locator('strong').evaluate('el=>el.scrollWidth<=el.clientWidth'),(width,metric.inner_text())
  expect(metrics.nth(1).locator('strong')).to_have_text('190.1K');expect(metrics.nth(1).locator('strong')).to_have_attribute('title','190,123')
  expect(module.locator('.gsc-axes [data-side="left"]>span').first).to_have_text('41');expect(module.locator('.gsc-axes [data-side="right"]>span').first).to_have_text('4,100')
  for curve in module.locator('.gsc-chart-line').all():
   values=[float(value) for value in re.findall(r'[,](\d+(?:\.\d+)?)',curve.get_attribute('d'))];assert min(values)>20
  svg_box=module.locator('svg[role="img"]').bounding_box()
  for axis in module.locator('.gsc-axes>span').all():
   for tick in axis.locator('span').all():
    box=tick.bounding_box()
    assert box['x']+box['width']<=svg_box['x']-3 if axis.get_attribute('data-side')=='left' else box['x']>=svg_box['x']+svg_box['width']+3,(width,tick.inner_text(),box,svg_box)
  dates=module.locator('.gsc-chart-dates');assert abs(dates.bounding_box()['x']-svg_box['x'])<1 and abs(dates.bounding_box()['width']-svg_box['width'])<1
  for metric in metrics.all()[:-1]:expect(metric).to_have_css('border-right-width','1px')
  plot=module.locator('svg[role="img"]');plot.focus();panel.keyboard.press('Home');expect(module.locator('.gsc-day-detail')).to_contain_text('3,678');panel.keyboard.press('End');expect(module.locator('.gsc-day-detail')).to_be_visible();panel.keyboard.press('Escape');expect(module.locator('.gsc-day-detail')).to_have_count(0)
  for fraction,date in [(0.01,'2026-11-27'),(0.5,'2026-11-28'),(0.99,'2026-11-29')]:
   plot.hover(position=dict(x=svg_box['width']*fraction,y=60));expect(module.locator('.gsc-day-detail')).to_contain_text(date)
  panel.get_by_label('目标网站',exact=True).hover();expect(module.locator('.gsc-day-detail')).to_have_count(0)
  assert module.bounding_box()['y']<=receipt.bounding_box()['y'] and receipt.bounding_box()['y']+receipt.bounding_box()['height']<=module.bounding_box()['y']+module.bounding_box()['height']
 panel.set_viewport_size({'width':430,'height':1000});panel.get_by_label('目标网站',exact=True).focus();panel.locator('main').evaluate('el=>el.scrollTop=0');panel.screenshot(path='/tmp/domain-unslop-workbench.png')
 panel.set_viewport_size({'width':640,'height':1000});panel.evaluate('async()=>{const tab=await chrome.tabs.getCurrent();await chrome.tabs.setZoom(tab.id,2)}');panel.wait_for_function('()=>innerWidth<=320')
 panel.wait_for_function('()=>document.documentElement.scrollWidth<=innerWidth',timeout=5000)
 expect(card.locator('.gsc-metric')).to_have_count(4);expect(panel.get_by_role('toolbar',name='快捷工具')).to_be_visible()
 panel.evaluate('async()=>{const tab=await chrome.tabs.getCurrent();await chrome.tabs.setZoom(tab.id,1)}')
 panel.set_viewport_size({'width':430,'height':1000})
 # Stage edits use one direct PATCH; failures reset the dropdown and leave next-action drafts untouched.
 card.get_by_text('编辑下一步与阶段',exact=True).click();card.get_by_label('下一步',exact=True).fill('Keep next-action draft')
 stage=card.get_by_role('combobox',name='网站阶段',exact=True);before=len(requests);fail=True;stage.select_option('维护');expect(card.get_by_role('alert')).to_contain_text('保存失败');expect(stage).to_have_value('增长');expect(card.get_by_label('下一步',exact=True)).to_have_value('Keep next-action draft');fail=False
 stage.select_option('维护');expect(card.locator('.inline-notice')).to_contain_text('阶段已更新');assert requests[-1]==('PATCH','websites/1',dict(stage='维护'))
 card.get_by_role('button',name='保存下一步',exact=True).click();expect(card.locator('.inline-notice')).to_contain_text('下一步已更新');assert requests[-1][2]==dict(next_action='Keep next-action draft') and len(requests)==before+3
 # A matched page follows automatically; manual choice is retained within that page.
 source_page=context.new_page()
 context.route('https://example.test/wp-admin/edit.php**',lambda route:route.fulfill(content_type='text/html',body='<ul class="subsubsub"><li class="publish"><a>Published <span class="count">(12)</span></a></li></ul>'))
 before=len(requests);source_page.goto('https://example.test/wp-admin/edit.php');source_page.bring_to_front();expect_tool(panel,'网站');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1')
 detected=card.get_by_role('region',name='识别内容数量',exact=True);expect(detected).to_contain_text('已识别发布文章 12 篇');assert len(requests)==before
 detected.get_by_role('button',name='确认更新文章数',exact=True).evaluate('el=>el.click()');expect(detected).to_have_count(0);assert requests[-1][2]['article_count']==12 and 'calculator_count' not in requests[-1][2] and 'page_count' not in requests[-1][2]
 source_page.goto('https://example.test/wp-admin/edit.php?s=filtered');source_page.bring_to_front();expect(detected).to_contain_text('未筛选');assert len(requests)==before+1
 context.route('https://other.test/**',lambda route:route.fulfill(content_type='text/html',body='<p>Reference</p>'));source_page.goto('https://other.test/article');source_page.bring_to_front();expect_tool(panel,'网站');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('2')
 panel.get_by_label('目标网站',exact=True).select_option('1');expect(panel.get_by_role('button',name=re.compile('使用当前网站$'))).to_be_visible()
 for nav,visible in [('网站',True),('提示词',False),('续费',False),('MD',False),('维护',True)]:
  source_page.bring_to_front();navigate(panel,nav,preserve_page=True)
  suggestion=panel.get_by_role('button',name=re.compile('使用当前网站$'))
  if visible:expect(suggestion).to_be_visible()
  else:expect(suggestion).to_have_count(0)
 suggestion=panel.get_by_role('button',name=re.compile('使用当前网站$'));expect(suggestion).to_be_enabled();suggestion.evaluate('el=>el.click()');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('2')
 expect_tool(panel,'维护')
 panel.get_by_label('目标网站',exact=True).select_option('1');source_page.close()
 # Recognition submits only selected, changed fields with their displayed old values.
 navigate(panel,'续费');renew=panel.get_by_role('region',name='域名续费资料');renew.get_by_label('续费页面内容').fill('Domain: example.test');renew.get_by_role('button',name='识别资料',exact=True).click();expect(renew.get_by_role('alert')).to_be_visible();expect(renew.get_by_label('续费页面内容')).to_have_value('Domain: example.test');renew.get_by_label('续费页面内容').fill('Domain: example.test\nRegistration: 2026-01-01\nExpires: 2028-01-01');renew.get_by_role('button',name='识别资料',exact=True).click();expect(renew.get_by_label('新的到期日')).to_have_value('2028-01-01');expect(renew.get_by_role('alert')).to_have_count(0);renew.locator('.renewal-row').get_by_role('checkbox').check();panel.once('dialog',lambda dialog:dialog.accept());renew.get_by_role('button',name='确认提交 1 项',exact=True).click();expect(renew.get_by_role('status')).to_contain_text('更新 1');assert requests[-1]==('POST','domains/sync',dict(items=[dict(domain='example.test',id=1,changes=dict(expiry_date='2028-01-01'),expected=dict(expiry_date='2026-12-10'))]))
 # Switching domains retains each unfinished expiry edit and raw source.
 renew.get_by_label('新的到期日').fill('2029-01-01');renew.get_by_label('续费页面内容').fill('Domain A draft');renew.get_by_label('已有域名').select_option('2');expect(renew.get_by_label('新的到期日')).to_have_value('');renew.get_by_label('新的到期日').fill('2030-01-01');renew.get_by_label('已有域名').select_option('1');expect(renew.get_by_label('新的到期日')).to_have_value('2029-01-01');expect(renew.get_by_label('续费页面内容')).to_have_value('Domain A draft');panel.reload();expect_tool(panel,'MD');navigate(panel,'续费');expect(renew.get_by_label('新的到期日')).to_have_value('2029-01-01')
 navigate(panel,'提示词');library=panel.get_by_role('region',name='搜索已有提示词');entries=library.locator('.prompt-list tbody tr').filter(has=panel.locator('.prompt-title'));expect(entries).to_have_count(len(prompts))
 expect(library.get_by_role('heading',name='提示词',exact=True)).to_have_count(0);assert library.locator('label[for="prompt-search"]').get_attribute('class')=='sr-only'
 toolbar=library.locator('.prompt-toolbar');assert toolbar.get_by_role('button',name='只看收藏',exact=True).inner_text()==''
 for width in [320,360,430,640]:
  panel.set_viewport_size(dict(width=width,height=900));buttons=toolbar.locator('button');assert len({round(box.bounding_box()['y']) for box in buttons.all()})==1;assert toolbar.get_by_role('button',name='只看收藏').bounding_box()['x']<toolbar.locator('input').bounding_box()['x'];assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
 panel.set_viewport_size(dict(width=430,height=1000));before=len(prompt_reads)
 library.get_by_role('searchbox',name='搜索提示词').fill('原文');expect(entries).to_have_count(2)
 first_row=entries.filter(has=panel.get_by_role('button',name='运营 · 原文测试',exact=True));second_row=entries.filter(has=panel.get_by_role('button',name='技术 · 原文测试',exact=True))
 expect(library.get_by_role('columnheader',name='ID',exact=True)).to_be_visible();expect(first_row.locator('td').first).to_have_text('9')
 first_row.get_by_role('button',name='运营 · 原文测试',exact=True).hover();expect(first_row.get_by_role('button',name='运营 · 原文测试',exact=True)).not_to_have_css('text-decoration-line','underline')
 expect(first_row.get_by_role('button',name='运营 · 原文测试',exact=True)).to_have_css('background-color','rgba(0, 0, 0, 0)')
 assert len(set(first_row.locator('td,th').evaluate_all('cells=>cells.map(cell=>getComputedStyle(cell).backgroundColor)')))==1
 first_row.get_by_role('button',name='运营 · 原文测试',exact=True).hover();panel.mouse.down();expect(first_row.get_by_role('button',name='运营 · 原文测试',exact=True)).to_have_css('box-shadow','none');expect(first_row.get_by_role('button',name='运营 · 原文测试',exact=True)).to_have_css('border-top-width','0px');panel.screenshot(path='/tmp/domain-prompts-title-pressed.png');panel.mouse.move(0,0);panel.mouse.up()
 for row in [first_row,second_row]:expect(row.locator('.prompt-actions button')).to_have_count(4)
 first_row.get_by_role('button',name='收藏：运营 · 原文测试',exact=True).click();expect(library.locator('.inline-notice')).to_contain_text('已更新');assert requests[-1]==('PATCH','prompts/9',dict(is_favorite=True));expect(library.get_by_label('提示词原文',exact=True)).to_have_count(0)
 first_row.get_by_role('button',name='运营 · 原文测试',exact=True).focus();panel.keyboard.press('Enter');displayed_body='\\- 原文\nC:\\tools\\run';expect(library.get_by_label('提示词原文',exact=True)).to_have_value(displayed_body)
 expect(first_row.get_by_role('button',name='运营 · 原文测试',exact=True)).to_have_css('outline-width','0px')
 before_body=len(requests);library.get_by_label('提示词原文',exact=True).fill(displayed_body+'\n临时修改');expect(library.get_by_role('button',name='保存正文',exact=True)).to_be_visible();library.get_by_label('提示词原文',exact=True).fill(displayed_body);expect(library.get_by_role('button',name='保存正文',exact=True)).to_have_count(0)
 panel.evaluate('()=>{window.copied=[];navigator.clipboard.writeText=async text=>window.copied.push(text)}');first_row.get_by_role('button',name='复制正文：运营 · 原文测试',exact=True).click();assert panel.evaluate('window.copied')==[displayed_body];assert len(requests)==before_body and prompts[0]['content'].startswith('\n \r\n')
 original_body=prompts[0]['content'];edited_body=displayed_body+'\n\\- 只修改正文'
 library.get_by_label('提示词原文',exact=True).fill(edited_body);expect(library.get_by_role('button',name='保存正文',exact=True)).to_be_visible();assert prompts[0]['content']==original_body
 navigate(panel,'MD');navigate(panel,'提示词');expect(library.get_by_label('提示词原文',exact=True)).to_have_value(edited_body);expect(library.get_by_role('textbox',name='分类',exact=True)).to_have_count(0);expect(library.get_by_role('textbox',name='标题',exact=True)).to_have_count(0)
 first_row.get_by_role('button',name='收起正文：运营 · 原文测试',exact=True).click();first_row.get_by_role('button',name='修改正文：运营 · 原文测试',exact=True).click();expect(library.get_by_label('提示词原文',exact=True)).to_have_value(edited_body)
 fail=True;library.get_by_role('button',name='保存正文',exact=True).click();expect(library.get_by_role('alert')).to_contain_text('保存失败');expect(library.get_by_label('提示词原文',exact=True)).to_have_value(edited_body);fail=False;library.get_by_role('button',name='关闭提示',exact=True).click()
 library.get_by_role('button',name='保存正文',exact=True).click();expect(library.locator('.inline-notice')).to_contain_text('正文已保存');assert requests[-1]==('PATCH','prompts/9',dict(content=edited_body,expected_content=original_body));expect(library.get_by_role('button',name='保存正文',exact=True)).to_have_count(0)
 assert first_row.evaluate("row=>row.nextElementSibling.querySelector('textarea').value")==prompts[0]['content']
 expect(first_row.get_by_role('button',name='收起正文：运营 · 原文测试',exact=True)).to_have_attribute('aria-expanded','true')
 panel.evaluate('()=>{window.copied=[];navigator.clipboard.writeText=async text=>window.copied.push(text)}');first_row.get_by_role('button',name='复制正文：运营 · 原文测试',exact=True).click();expect(library.locator('.inline-notice')).to_contain_text('已复制');assert panel.evaluate('window.copied')==[prompts[0]['content']]
 local_edit=edited_body+'\n本机未保存';library.get_by_label('提示词原文',exact=True).fill(local_edit);prompts[0]['content']='Cloud revised body'
 library.get_by_role('button',name='保存正文',exact=True).click();expect(library.get_by_role('alert')).to_contain_text('云端正文已变化');expect(library.get_by_label('提示词原文',exact=True)).to_have_value(local_edit);assert prompts[0]['content']=='Cloud revised body'
 first_row.get_by_role('button',name='复制正文：运营 · 原文测试',exact=True).click();assert panel.evaluate('window.copied')[-1]==local_edit;library.get_by_role('button',name='同步提示词',exact=True).click();expect(library.get_by_role('button',name='同步提示词',exact=True)).to_be_enabled();library.get_by_role('button',name='取消修改',exact=True).click();expect(library.get_by_label('提示词原文',exact=True)).to_have_value('Cloud revised body')
 first_row.get_by_role('button',name='收起正文：运营 · 原文测试',exact=True).click();expect(library.get_by_label('提示词原文',exact=True)).to_have_count(0)
 first_row.get_by_role('button',name='修改正文：运营 · 原文测试',exact=True).click();library.get_by_role('searchbox',name='搜索提示词').fill('page two raw');expect(library.get_by_label('提示词原文',exact=True)).to_have_count(0);library.get_by_role('searchbox',name='搜索提示词').fill('原文')
 before=len(prompt_reads);library.get_by_role('button',name='只看收藏').click();expect(entries).to_have_count(1);library.get_by_role('button',name='只看收藏').click();expect(entries).to_have_count(2);assert len(prompt_reads)==before
 second_row.get_by_role('button',name='技术 · 原文测试',exact=True).click();expect(library.get_by_label('提示词原文',exact=True)).to_have_value('page two raw');second_row.get_by_role('button',name='复制正文：技术 · 原文测试',exact=True).click();assert panel.evaluate('window.copied')[-1]=='page two raw'
 assert second_row.evaluate("row=>row.nextElementSibling.querySelector('textarea').value")=='page two raw'
 for width in [320,360,430,640]:
  panel.set_viewport_size(dict(width=width,height=1000))
  panel.wait_for_function('()=>document.documentElement.scrollWidth<=innerWidth')
  assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,panel.evaluate("({width:innerWidth,scroll:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('main *')].filter(el=>el.getBoundingClientRect().right>innerWidth).map(el=>[el.tagName,el.className,el.getBoundingClientRect().right])})"))
  positions=[button.bounding_box()['y'] for button in second_row.locator('.prompt-actions button').all()];assert max(positions)-min(positions)<1,(width,positions)
 panel.set_viewport_size(dict(width=430,height=1000));panel.screenshot(path='/tmp/domain-prompts-inline-body.png')
 panel.evaluate("()=>{navigator.clipboard.writeText=async()=>{throw new Error('fixture clipboard denied')}}");second_row.get_by_role('button',name='收起正文：技术 · 原文测试',exact=True).click();second_row.get_by_role('button',name='复制正文：技术 · 原文测试',exact=True).click();expect(library.get_by_role('alert')).to_contain_text('clipboard denied');expect(library.get_by_label('提示词原文',exact=True)).to_have_value('page two raw');library.get_by_role('button',name='关闭提示',exact=True).click()
 library.get_by_role('button',name='同步提示词',exact=True).click();expect(library.get_by_role('button',name='同步提示词')).to_be_enabled();assert 'revision=' in prompt_reads[-1]
 prompts[1]['content']='Remote revised body';prompts[1]['category_name']='Remote';library.get_by_role('button',name='同步提示词',exact=True).click();expect(library.get_by_role('button',name='同步提示词',exact=True)).to_be_enabled()
 assert worker.evaluate("async()=>{const {promptLibrary}=await chrome.storage.local.get('promptLibrary');return promptLibrary.items.find(item=>item.id===10).content}")=='Remote revised body',(prompt_reads,library.inner_text())
 expect(library.get_by_label('提示词原文',exact=True)).to_have_value('Remote revised body')
 assert worker.evaluate("async()=>{const {promptLibrary}=await chrome.storage.local.get('promptLibrary');return promptLibrary.items.find(item=>item.id===10).content}")=='Remote revised body'
 panel.evaluate("()=>{window.promptSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='PROMPT_LIBRARY'&&!message.localOnly?Promise.resolve({ok:false,error:'offline fixture'}):window.promptSend(message)}");library.get_by_role('button',name='同步提示词').click();expect(library.get_by_role('alert')).to_contain_text('保留本地副本');expect(library.get_by_label('提示词原文',exact=True)).to_have_value('Remote revised body');library.get_by_role('button',name='关闭提示',exact=True).click();panel.evaluate('chrome.runtime.sendMessage=window.promptSend')
 library.get_by_role('searchbox',name='搜索提示词').fill('Remote revised body');expect(entries).to_have_count(1);prompts.pop(1);library.get_by_role('button',name='同步提示词').click();expect(entries).to_have_count(0);expect(library.get_by_label('提示词原文',exact=True)).to_have_count(0)
 library.get_by_role('searchbox',name='搜索提示词').fill('');library.get_by_role('button',name='添加提示词',exact=True).click();adding=panel.get_by_role('form',name='快捷添加提示词');expect(adding).to_be_visible();assert panel.locator('#prompt-add-form').bounding_box()['y']<library.locator('.prompt-list').bounding_box()['y']
 adding.get_by_label('粘贴原始内容',exact=True).fill('运营.新增本地\n \n\n\\- 新正文\nC:\\tools');adding.get_by_role('button',name='识别',exact=True).click();adding.get_by_role('button',name='添加提示词',exact=True).click();expect(library.get_by_role('button',name='运营 · 新增本地',exact=True)).to_be_visible();assert requests[-1][2]['content']=='\\- 新正文\nC:\\tools'
 library.locator('.prompt-toolbar').get_by_role('button',name='添加提示词',exact=True).click();panel.locator('main').evaluate('el=>el.scrollTop=0');panel.screenshot(path='/tmp/domain-prompts-local-library.png')
 navigate(panel,'维护');panel.get_by_label('目标网站',exact=True).select_option('1');maintenance=panel.get_by_role('region',name='维护地址',exact=True)
 expect(maintenance.get_by_role('heading',name='维护地址',exact=True)).to_have_count(0)
 assert not maintenance.locator('label[for="address-kind"]').evaluate("element=>{const box=element.getBoundingClientRect();return box.width>1&&box.height>1}")
 missing=maintenance.get_by_role('region',name='缺少 GitHub 地址',exact=True);expect(missing.get_by_role('listitem')).to_have_count(2)
 panel.get_by_label('目标网站',exact=True).select_option('');expect(maintenance.get_by_role('form')).to_have_count(0);expect(missing.get_by_role('listitem')).to_have_count(2);missing.get_by_role('button',name='切换到 example.test',exact=True).click();expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');assert not any('/0/' in path for path in context_reads)
 expect(missing.get_by_role('button',name='当前网站 example.test',exact=True)).to_be_disabled()
 maintenance.get_by_label('新的维护地址').fill('https://github.com/acme/unsaved-one');before=len(requests)
 panel.evaluate("()=>{window.maintenanceSend=chrome.runtime.sendMessage;chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.value!==undefined?Promise.resolve({ok:false,error:'fixture maintenance draft failed'}):window.maintenanceSend(message)}")
 maintenance.get_by_label('新的维护地址').fill('https://github.com/acme/unsaved-latest');missing.get_by_role('button',name='切换到 other.test',exact=True).click();expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');expect(maintenance.get_by_label('新的维护地址')).to_have_value('https://github.com/acme/unsaved-latest')
 expect(panel.get_by_role('alert').filter(has_text='草稿')).to_be_visible();panel.evaluate('chrome.runtime.sendMessage=window.maintenanceSend');missing.get_by_role('button',name='切换到 other.test',exact=True).click();expect(panel.get_by_label('目标网站',exact=True)).to_have_value('2');expect(maintenance.get_by_label('新的维护地址')).to_have_value('');maintenance.get_by_label('新的维护地址').fill('https://github.com/acme/unsaved-two')
 missing.get_by_role('button',name='切换到 example.test',exact=True).click();expect(maintenance.get_by_label('新的维护地址')).to_have_value('https://github.com/acme/unsaved-latest');assert len(requests)==before
 for width in [320,360,430,640]:
  panel.set_viewport_size(dict(width=width,height=900));row=missing.get_by_role('listitem').filter(has_text='other.test');assert abs(row.locator('span').bounding_box()['y']-row.get_by_role('button').bounding_box()['y'])<10;assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
 panel.set_viewport_size(dict(width=430,height=1000));panel.screenshot(path='/tmp/domain-maintenance-missing.png')
 maintenance.get_by_role('button',name='检查并预览').click();fail=True;maintenance.get_by_role('button',name='确认更新').click();expect(maintenance.get_by_role('alert')).to_be_visible();expect(missing.get_by_role('listitem')).to_have_count(2);expect(maintenance.get_by_label('新的维护地址')).to_have_value('https://github.com/acme/unsaved-latest');fail=False
 # A preview is invalidated as soon as its address changes.
 navigate(panel,'维护');panel.get_by_label('目标网站',exact=True).select_option('1');maintenance=panel.get_by_role('region',name='维护地址',exact=True);maintenance.get_by_label('新的维护地址').fill('https://github.com/acme/demo/tree/main?token=SECRET');maintenance.get_by_role('button',name='检查并预览').click();expect(maintenance.get_by_role('button',name='确认更新')).to_be_visible();maintenance.get_by_label('新的维护地址').fill('https://github.com/acme/other');expect(maintenance.get_by_role('button',name='确认更新')).to_have_count(0);maintenance.get_by_role('button',name='检查并预览').click();maintenance.get_by_role('button',name='确认更新').click();expect(maintenance.get_by_role('status')).to_contain_text('已更新');assert requests[-1]==('PATCH','websites/1',dict(github_push_url='https://github.com/acme/other.git'))
 expect(missing.get_by_role('listitem')).to_have_count(1);expect(missing.get_by_text('example.test',exact=True)).to_have_count(0)
 missing.get_by_role('button',name='切换到 other.test',exact=True).click();expect(maintenance.get_by_label('新的维护地址')).to_have_value('https://github.com/acme/unsaved-two');expect(missing.get_by_role('listitem')).to_have_count(1);panel.get_by_label('目标网站',exact=True).select_option('1')
 maintenance.get_by_label('维护用途').select_option('resource');maintenance.get_by_label('服务账号').select_option('2');maintenance.get_by_label('资源名称').fill('demo');maintenance.get_by_label('项目或仓库地址').fill('https://dash.cloudflare.com/abc/pages/view/demo/production?token=SECRET');maintenance.get_by_role('button',name='检查并预览').click();maintenance.get_by_role('button',name='确认更新').click();expect(maintenance.get_by_role('status')).to_contain_text('已更新');assert requests[-1][2]['resource_url']=='https://dash.cloudflare.com/abc/pages/view/demo' and requests[-1][2]['account_id']==2
 before=len(requests);missing_other=False;maintenance.get_by_label('项目或仓库地址').fill('https://dash.cloudflare.com/abc/pages/view/keep-draft');panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(missing.get_by_role('listitem')).to_have_count(0);expect(missing.get_by_text('均已填写',exact=True)).to_be_visible();expect(maintenance.get_by_label('项目或仓库地址')).to_have_value('https://dash.cloudflare.com/abc/pages/view/keep-draft')
 missing_other=True;site['github_push_url']=None;panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(missing.get_by_role('listitem')).to_have_count(2);site['github_push_url']='https://github.com/acme/other.git';panel.get_by_role('button',name='刷新网站列表',exact=True).click();expect(missing.get_by_role('listitem')).to_have_count(1);assert len(requests)==before
 # Existing month values must be read and previewed; AdSense auxiliary fields survive.
 navigate(panel,'收入');income=panel.get_by_role('region',name='登记月收入',exact=True);income.get_by_text('从月度报表识别',exact=True).click();income.get_by_label('月度报表内容').fill('无月份的报表');income.get_by_role('button',name='识别月度数据').click();expect(income.get_by_role('alert')).to_be_visible();expect(income.get_by_label('月度报表内容')).to_have_value('无月份的报表');income.get_by_label('月度报表内容').fill('月份: 2026-11\n币种: USD\n月收入: 0.00');income.get_by_role('button',name='识别月度数据').click();expect(income.get_by_role('alert')).to_have_count(0);income.get_by_label('收入来源').fill('Affiliate');income.get_by_label('已确认收入主体、月份和金额口径').check();income.get_by_role('button',name='读取已有值并预览').click();expect(income.get_by_text('已有值：10 USD',exact=True)).to_be_visible();income.get_by_role('button',name='确认保存').click();expect(income.get_by_role('status')).to_contain_text('已保存');assert requests[-1][2]['amount']==0 and requests[-1][2]['memo']=='keep'
 income.get_by_label('收入主体',exact=True).select_option('adsense');income.get_by_label('AdSense 账号',exact=True).select_option('3');income.get_by_label('美元金额').fill('120');income.get_by_label('统计月份',exact=True).fill('2026-11');expect(panel.get_by_label('目标网站',exact=True)).to_have_count(0);panel.reload();expect_tool(panel,'MD');navigate(panel,'收入');expect(income.get_by_label('收入主体',exact=True)).to_have_value('adsense');expect(panel.get_by_label('目标网站',exact=True)).to_have_count(0);expect(income.get_by_label('美元金额')).to_have_value('120');income.get_by_label('收入主体',exact=True).select_option('website');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');expect(income.get_by_label('收入来源')).to_have_value('Affiliate');income.get_by_label('收入主体',exact=True).select_option('adsense');expect(income.get_by_label('美元金额')).to_have_value('120');income.get_by_label('已确认收入主体、月份和金额口径').check();income.get_by_role('button',name='读取已有值并预览').click();expect(income.get_by_text('已有值：100 USD',exact=True)).to_be_visible();income.get_by_role('button',name='确认保存').click();expect(income.get_by_role('status')).to_contain_text('已保存');assert requests[-1]==('POST','adsense/income',dict(adsense_account_id=3,income_month='2026-11',amount_usd=120,amount_cny=700,transfer_date='2026-12-01',memo='keep'))
 # Current-page discoveries retain external sources instead of creating an owned website.
 worker.evaluate("chrome.storage.local.set({pendingCapture:{id:'task-source',mode:'task',title:'Reference article',text:'Check calculator accuracy',url:'https://reference.test/article'}})")
 expect(panel.get_by_role('button',name='载入收集内容')).to_be_visible();panel.get_by_role('button',name='载入收集内容').click();expect(panel.get_by_label('录入内容')).to_have_value('task');expect(panel.get_by_label('任务描述',exact=True)).to_have_value('Check calculator accuracy\n\n来源：https://reference.test/article');expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1')
 panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('status')).to_contain_text('已保存');expect(panel.get_by_label('录入内容')).to_have_value('task');panel.get_by_label('录入内容').select_option('metrics');panel.get_by_label('录入内容').select_option('task');expect(panel.get_by_label('任务标题',exact=True)).to_have_value('');expect(panel.get_by_label('任务描述',exact=True)).to_have_value('')
 panel.get_by_label('录入内容').select_option('metrics');panel.get_by_text('识别内容数量',exact=True).click();panel.get_by_label('明确的统计字段').fill('公开页面总量: 124\n文章数量: 30\n计算器数量: 18');panel.get_by_role('button',name='识别统计文字').click();panel.get_by_role('button',name='检查后带入数量').click();expect(panel.get_by_label('页面总量',exact=True)).to_have_value('124');expect(panel.get_by_label('文章数量',exact=True)).to_have_value('30')
 # The real Chrome injection reads a published total, never table rows or All/Draft counts.
 context.route(origin+'/wp-admin/**',lambda route:route.fulfill(content_type='text/html',body='<ul class="subsubsub"><li class="all">All <span class="count">(1,500)</span></li><li class="publish">Published <span class="count">(1,230)</span></li><li class="draft">Draft <span class="count">(270)</span></li></ul><table><tr><td>One row</td></tr><tr><td>Two rows</td></tr></table>'))
 wp=context.new_page();wp.goto(origin+'/wp-admin/edit.php');wp.bring_to_front();expect_tool(panel,'MD');navigate(panel,'录入',preserve_page=True);panel.get_by_label('目标网站',exact=True).evaluate("el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))}");expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');panel.get_by_text('识别内容数量',exact=True).click();panel.evaluate("document.querySelector('[aria-label=\"读取 WordPress 已发布数\"]').click()")
 expect(panel.get_by_text('WordPress 文章列表 · 已发布总数',exact=False)).to_be_visible();expect(panel.get_by_label('文章数量',exact=True)).to_have_value('30');panel.get_by_label('目标网站',exact=True).select_option('2');expect(panel.get_by_role('button',name='检查后带入数量')).to_have_count(0);panel.get_by_label('目标网站',exact=True).select_option('1')
 wp.goto(origin+'/wp-admin/edit.php?s=filtered');wp.bring_to_front();expect_tool(panel,'MD');navigate(panel,'录入',preserve_page=True);panel.get_by_label('目标网站',exact=True).evaluate("el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))}");expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');panel.get_by_text('识别内容数量',exact=True).click();panel.evaluate("document.querySelector('[aria-label=\"读取 WordPress 已发布数\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('未筛选');expect(panel.get_by_label('文章数量',exact=True)).to_have_value('30')
 wp.goto(origin+'/wp-admin/edit.php?plugin_filter=mine');wp.bring_to_front();expect_tool(panel,'MD');navigate(panel,'录入',preserve_page=True);panel.get_by_label('目标网站',exact=True).evaluate("el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))}");expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');panel.get_by_text('识别内容数量',exact=True).click();panel.evaluate("document.querySelector('[aria-label=\"读取 WordPress 已发布数\"]').click()")
 expect(panel.get_by_role('alert')).to_contain_text('未筛选')
 wp.goto(origin+'/wp-admin/edit.php');wp.bring_to_front();expect_tool(panel,'MD');navigate(panel,'录入',preserve_page=True);panel.get_by_label('目标网站',exact=True).evaluate("el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))}");expect(panel.get_by_label('目标网站',exact=True)).to_have_value('1');panel.get_by_text('识别内容数量',exact=True).click();panel.evaluate("document.querySelector('[aria-label=\"读取 WordPress 已发布数\"]').click()")
 expect(panel.get_by_role('button',name='检查后带入数量')).to_be_visible();panel.get_by_label('已核对来源归属').check();panel.get_by_role('button',name='检查后带入数量').click();expect(panel.get_by_label('文章数量',exact=True)).to_have_value('1230');expect(panel.get_by_label('页面总量',exact=True)).to_have_value('124')
 panel.set_viewport_size({'width':320,'height':900});expect(panel.get_by_role('toolbar',name='快捷工具')).not_to_have_class(re.compile('icons-only'));assert panel.evaluate('document.documentElement.scrollWidth<=window.innerWidth');panel.screenshot(path='/tmp/domain-extension-workbench.png',full_page=True)
 # Expired sessions retain same-user drafts, while another login cannot inherit their UI state.
 unauthorized=True;panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('button',name='登录并连接',exact=True)).to_be_visible();unauthorized=False
 panel.get_by_label('用户名',exact=True).fill('fixture');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();expect_tool(panel,'MD');navigate(panel,'录入');expect(panel.get_by_label('文章数量',exact=True)).to_have_value('1230')
 unauthorized=True;panel.get_by_role('button',name=re.compile('^(保存指标|保存)$')).click();expect(panel.get_by_role('button',name='登录并连接',exact=True)).to_be_visible();unauthorized=False
 panel.get_by_label('用户名',exact=True).fill('another');panel.get_by_label('密码',exact=True).fill('secret');panel.get_by_role('button',name='登录并连接',exact=True).click();navigate(panel,'录入');expect(panel.get_by_label('文章数量',exact=True)).to_have_value('')
 # Failed initial catalog reads cannot prevent local draft restore or persistence.
 panel.get_by_label('目标网站',exact=True).select_option('1');catalog_fail=True
 for nav,region,label,value in [('续费','域名续费资料','续费页面内容','offline renewal'),('维护','维护地址','新的维护地址','https://github.com/acme/offline'),('收入','登记月收入','月度报表内容','offline income')]:
  worker.evaluate("chrome.storage.local.remove('cache')")
  navigate(panel,nav);section=panel.get_by_role('region',name=region,exact=True);expect(section.get_by_role('alert')).to_be_visible();
  if nav=='收入':section.get_by_text('从月度报表识别',exact=True).click()
  section.get_by_label(label,exact=True).fill(value);panel.keyboard.press('Escape');expect(section.get_by_role('alert')).to_have_count(0);navigate(panel,'录入');navigate(panel,nav);
  if nav=='收入':section.get_by_text('从月度报表识别',exact=True).click()
  expect(section.get_by_label(label,exact=True)).to_have_value(value)
  if nav in ['维护','收入']:
   retry=section.get_by_role('button',name='重试读取维护资料' if nav=='维护' else '重试读取收入资料',exact=True);expect(retry).to_be_enabled();catalog_fail=False;retry.click();expect(section.get_by_role('alert')).to_have_count(0);expect(section.get_by_label(label,exact=True)).to_have_value(value);catalog_fail=True
 catalog_fail=False
 navigate(panel,'网站');panel.get_by_label('目标网站',exact=True).select_option('1')
 for name,kind in [('登记工作','work'),('添加任务','task')]:
  card.get_by_role('button',name=name,exact=True).click();expect(panel.get_by_label('录入内容')).to_have_value(kind);navigate(panel,'网站')
 card.get_by_role('button',name=re.compile('^(同步|更新) GSC$')).click();expect_tool(panel,'GSC')
 # Local draft write failures must be visible while the current input remains intact.
 navigate(panel,'录入');panel.get_by_label('录入内容').select_option('metrics')
 panel.evaluate("()=>{window.realSend=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=message=>message.type==='DRAFT'?Promise.resolve({ok:false,error:'fixture draft write failed'}):window.realSend(message)}")
 panel.get_by_label('页面总量',exact=True).fill('88');expect(panel.get_by_role('alert')).to_contain_text('本机草稿保存失败');expect(panel.get_by_label('页面总量',exact=True)).to_have_value('88')
 panel.evaluate('chrome.runtime.sendMessage=window.realSend');panel.get_by_label('页面总量',exact=True).fill('89')
 # Article plans retain drafts on failure, never count title-only work, and require explicit URL completion.
 navigate(panel,'录入');panel.get_by_label('录入内容',exact=True).select_option('work');panel.get_by_label('工作类型',exact=True).select_option('文章开发');article=panel.get_by_role('region',name='文章开发计划',exact=True)
 article.get_by_label('文章标题清单',exact=True).fill('1. First article\n2. Second article\n3. First article');before=len(requests);article.get_by_role('button',name='识别文章标题',exact=True).click();expect(article.get_by_role('checkbox')).to_have_count(2);assert len(requests)==before
 panel.evaluate("()=>{window.articleSend=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=message=>message.type==='TOOL_DRAFT'&&message.key==='article-plan:1'&&'value' in message?Promise.resolve({ok:false,error:'fixture draft write failed'}):window.articleSend(message)}")
 article.get_by_label('文章标题清单',exact=True).fill('First article\nSecond article');expect(article.get_by_role('alert')).to_contain_text('本机草稿保存失败')
 panel.get_by_label('工作类型',exact=True).select_option('样式调整');expect(panel.get_by_label('工作类型',exact=True)).to_have_value('文章开发');expect(article.get_by_label('文章标题清单',exact=True)).to_have_value('First article\nSecond article')
 panel.get_by_label('录入内容',exact=True).select_option('metrics');expect(panel.get_by_label('录入内容',exact=True)).to_have_value('work');expect(article).to_be_visible()
 panel.evaluate('chrome.runtime.sendMessage=window.articleSend');article.get_by_label('文章标题清单',exact=True).fill('1. First article\n2. Second article\n3. First article');article.get_by_role('button',name='识别文章标题',exact=True).click()
 navigate(panel,'网站');navigate(panel,'录入');expect(article.get_by_label('文章标题清单',exact=True)).to_have_value('1. First article\n2. Second article\n3. First article')
 fail=True;article.get_by_role('button',name='确认记录 2 个标题',exact=True).click();expect(article.get_by_role('alert')).to_contain_text('保存失败');expect(article.get_by_role('checkbox')).to_have_count(2);fail=False
 article.get_by_role('button',name='确认记录 2 个标题',exact=True).click();expect(article.get_by_label('文章标题清单',exact=True)).to_have_value('');expect(article.get_by_label('待写文章',exact=True).locator('option')).to_have_count(3);assert requests[-1]==('POST','websites/1/article-tasks',dict(titles=['First article','Second article']))
 source_page=context.new_page();context.route('https://example.test/first-article',lambda route:route.fulfill(content_type='text/html',body='<title>First article | Example</title><h1>First article</h1>'));source_page.goto('https://example.test/first-article');source_page.bring_to_front();navigate(panel,'录入',preserve_page=True)
 expect(article.get_by_label('待写文章',exact=True)).to_be_visible();before=len(requests);article.get_by_role('button',name='读取并匹配当前文章',exact=True).click();expect(article.get_by_label('文章 URL',exact=True)).to_have_value('https://example.test/first-article');expect(article.get_by_label('待写文章',exact=True)).not_to_have_value('');assert len(requests)==before
 article.get_by_label('文章 URL',exact=True).fill('https://other.test/wrong');article.get_by_role('button',name='确认 URL 并完成文章开发',exact=True).click();expect(article.get_by_role('alert')).to_contain_text('所属网站');assert len(requests)==before
 article.get_by_label('文章 URL',exact=True).fill('https://example.test/first-article');fail=True;article.get_by_role('button',name='确认 URL 并完成文章开发',exact=True).click();expect(article.get_by_role('alert')).to_contain_text('保存失败');expect(article.get_by_label('文章 URL',exact=True)).to_have_value('https://example.test/first-article');fail=False
 article.get_by_role('button',name='确认 URL 并完成文章开发',exact=True).click();expect(article.locator('.inline-notice')).to_contain_text('已登记一次文章开发');expect(article.get_by_label('待写文章',exact=True).locator('option')).to_have_count(2);assert requests[-1][0]=='PUT' and requests[-1][2]==dict(status='已完成',result_url='https://example.test/first-article')
 assert not any(path.endswith('/work-records') for _,path,_ in requests[before:])
 panel.get_by_label('录入内容',exact=True).select_option('metrics')
 navigate(panel,'提示词');library=panel.get_by_role('region',name='搜索已有提示词',exact=True);library.get_by_role('searchbox',name='搜索提示词').fill('原文测试');first_row=library.locator('.prompt-entry').filter(has=panel.get_by_role('button',name='运营 · 原文测试',exact=True))
 first_row.get_by_role('button',name='删除提示词：运营 · 原文测试',exact=True).click();dialog=panel.get_by_role('dialog',name='删除提示词',exact=True);expect(dialog.get_by_role('button',name='取消',exact=True)).to_be_focused();before=len(requests);dialog.get_by_role('button',name='取消',exact=True).click();expect(dialog).not_to_be_visible();assert len(requests)==before
 first_row.get_by_role('button',name='删除提示词：运营 · 原文测试',exact=True).click();panel.keyboard.press('Escape');expect(dialog).not_to_be_visible();assert len(requests)==before
 fail=True;first_row.get_by_role('button',name='删除提示词：运营 · 原文测试',exact=True).click();dialog.get_by_role('button',name='确认删除',exact=True).click();expect(library.get_by_role('alert')).to_contain_text('保存失败');expect(first_row).to_be_visible();fail=False;library.get_by_role('button',name='关闭提示',exact=True).click()
 first_row.get_by_role('button',name='删除提示词：运营 · 原文测试',exact=True).click();dialog.get_by_role('button',name='确认删除',exact=True).click();expect(first_row).to_have_count(0);assert requests[-1]==('DELETE','prompts/9',None)
 assert not worker.evaluate("async()=>{const {promptLibrary}=await chrome.storage.local.get('promptLibrary');return promptLibrary.items.some(item=>item.id===9)}")
 # Consume an offline-migrated copy through the real current components, without business writes.
 navigate(panel,'网站');panel.close()
 exported=worker.evaluate('chrome.storage.local.get(null)')
 exported['toolDrafts']={'income:1':dict(income_month='2026-11',source='Affiliate',currency='USD',amount='23',raw='migrated income'),'renewal:1':dict(id='1',raw='migrated renewal',expiry_date='2029-01-02',domains={'2':dict(raw='other migrated renewal',expiry_date='2030-02-03')}),'maintenance:1':dict(kind='github',url='https://github.com/acme/migrated')}
 migration_input=pathlib.Path(tmp)/'migration-input.json';migration_output=pathlib.Path(tmp)/'migration-output.json';migration_input.write_text(json.dumps(exported));migration_input.chmod(0o600)
 subprocess.run(['node',str(ROOT/'scripts/migrate-extension-drafts.mjs'),'--input',str(migration_input),'--output',str(migration_output)],check=True,capture_output=True,text=True)
 worker.evaluate('snapshot=>chrome.storage.local.set(snapshot)',json.loads(migration_output.read_text()))
 panel=context.new_page();panel.goto('chrome-extension://'+worker.url.split('/')[2]+'/sidepanel.html');expect_tool(panel,'MD');navigate(panel,'网站');panel.get_by_label('目标网站',exact=True).select_option('1')
 before_migration_reads=len(requests)
 navigate(panel,'收入');income=panel.get_by_role('region',name='登记月收入',exact=True);expect(income.get_by_label('收入金额',exact=True)).to_have_value('23');expect(income.get_by_label('统计月份',exact=True)).to_have_value('2026-11')
 navigate(panel,'续费');renewal=panel.get_by_role('region',name='域名续费资料',exact=True);renewal.get_by_label('已有域名',exact=True).select_option('1');expect(renewal.get_by_label('续费页面内容',exact=True)).to_have_value('migrated renewal');expect(renewal.get_by_label('新的到期日',exact=True)).to_have_value('2029-01-02')
 renewal.get_by_label('已有域名',exact=True).select_option('2');expect(renewal.get_by_label('续费页面内容',exact=True)).to_have_value('other migrated renewal');expect(renewal.get_by_label('新的到期日',exact=True)).to_have_value('2030-02-03')
 navigate(panel,'维护');expect(panel.get_by_label('新的维护地址',exact=True)).to_have_value('https://github.com/acme/migrated')
 assert len(requests)==before_migration_reads
 navigate(panel,'录入');expect(panel.get_by_label('页面总量',exact=True)).to_have_value('89')
 # Logout explicitly clears drafts; cancel keeps both the session and all in-progress fields.
 panel.get_by_role('button',name='更多操作',exact=True).click();panel.once('dialog',lambda dialog:dialog.dismiss());panel.get_by_role('menuitem',name='退出',exact=True).click();expect(panel.get_by_label('页面总量',exact=True)).to_have_value('89')
 panel.get_by_role('button',name='更多操作',exact=True).click();panel.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('menuitem',name='退出',exact=True).click();expect(panel.get_by_role('button',name='登录并连接',exact=True)).to_be_visible()
 assert worker.evaluate("async()=>{const state=await chrome.storage.local.get(['connection','draft','toolDrafts','pendingCapture']);return Object.keys(state).length===0}")
 context.close()
http.shutdown();print('Workbench UI passed: cached context, isolated site/task drafts, stale baselines, failures, renewal, raw prompt copy/favorite, resources, income preservation, page discovery, real WordPress injection, preview isolation, 320px layout')
