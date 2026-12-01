"""Icon-only auxiliary actions keep names, tooltips and real event handlers across workspace routes."""
import base64,json,os,re
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('WORKSPACE_ICONS_TEST_URL','http://127.0.0.1:5180')
assert BASE.startswith('http://127.0.0.1:')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True);page=browser.new_page(viewport={'width':1172,'height':875});errors=[];reads=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 token=base64.b64encode(json.dumps({'token':'fixture'}).encode()).decode();page.add_init_script('localStorage.setItem("auth_token",'+json.dumps(token)+')')
 site=dict(id=1,name='Example',stage='验证',lifecycle='active',ownership='自营网站',platform='Astro',priority_order=0,adsense_connected='未知',gsc_connected='未知',domains=[dict(id=7,domain='example.test',is_primary=1)])
 domain=dict(id=7,website_id=1,domain='example.test',registrar='r',registrar_date='2026-01-01',expiry_date='2027-01-01',service_type='网站',domain_role='主域名',status='在线',is_primary=1)
 def handle(route):
  path=route.request.url.split('/api/')[-1].split('?')[0];reads.append(path)
  if path=='websites':data=[site]
  elif path=='domains':data=[domain]
  elif path=='work-queue':data=dict(counts=dict(monitor=0,next_action=0,task=0,batch=0,total=0),items=[])
  elif path=='monitor':data=dict(monitors=[],incidents=[],unread_count=0,runner=None)
  elif path=='finance':data=dict(websites=[site],website_income=[],website_effort=[])
  elif path=='prompts':data=dict(items=[],total=0,page=1,page_size=20)
  elif path=='prompt-categories':data=dict(items=[],total=0,uncategorized=0,favorites=0)
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route(BASE+'/api/**',handle)
 for width in [390,1172]:
  page.set_viewport_size({'width':width,'height':875})
  for route in ['home','website-management','domains','resources','monitor','work','batches','finance','adsense','prompts']:
   print(width,route,flush=True);page.goto(BASE+'/'+route);page.wait_for_load_state('networkidle');button=page.get_by_role('button',name=re.compile('^刷新(?:域名)?$')).first;expect(button).to_be_enabled();assert button.inner_text().strip()=='',(route,button.inner_text());assert button.locator('svg').count()==1,route
   rect=button.bounding_box();assert rect['width']>=30 and rect['height']>=30,(route,rect)
   icon=button.locator('svg').bounding_box();assert abs(icon['x']+icon['width']/2-rect['x']-rect['width']/2)<=1.5,(route,'icon not centered',rect,icon)
   button.focus();expect(page.get_by_role('tooltip').filter(has_text='刷新')).to_be_visible();page.keyboard.press('Escape')
   if route=='home':
    for key in ['Enter','Space']:
     with page.expect_request(re.compile(re.escape(BASE)+'/api/'),timeout=5000):button.press(key)
     expect(button).to_be_enabled()
   before=len(reads)
   with page.expect_request(re.compile(re.escape(BASE)+'/api/')):button.click()
   expect(button).to_be_enabled();assert len(reads)>before,route
   if route=='home' and width==1172:page.screenshot(path='/tmp/domain-main-icons-home.png',full_page=True)
   assert not errors,(route,errors)
 page.goto(BASE+'/domains');page.wait_for_load_state('networkidle');page.get_by_role('button',name='编辑',exact=True).click();expect(page.get_by_role('dialog',name='编辑域名',exact=True)).to_be_visible();page.get_by_role('dialog',name='编辑域名',exact=True).get_by_role('button',name='取消',exact=True).click()
 page.get_by_role('button',name='删除',exact=True).click();expect(page.get_by_role('dialog',name='删除域名',exact=True)).to_be_visible();page.get_by_role('dialog',name='删除域名',exact=True).get_by_role('button',name='取消',exact=True).click();assert not errors,errors
 page.goto(BASE+'/prompts');page.wait_for_load_state('networkidle');search=page.get_by_role('textbox',name='搜索提示词',exact=True);search.fill('example')
 with page.expect_request(lambda request:'/api/prompts?' in request.url and 'q=example' in request.url):search.press('Enter')
 expect(page.get_by_role('button',name='搜索',exact=True)).to_be_enabled();search.fill('second')
 with page.expect_request(lambda request:'/api/prompts?' in request.url and 'q=second' in request.url):page.get_by_role('button',name='搜索',exact=True).click()
 search.fill('third');search_button=page.get_by_role('button',name='搜索',exact=True);search_button.focus()
 with page.expect_request(lambda request:'/api/prompts?' in request.url and 'q=third' in request.url,timeout=5000):search_button.press('Enter')
 # The shared paste editor is reached from both entry points; recognition stays local.
 for width,route in [(390,'home'),(1172,'prompts')]:
  page.set_viewport_size({'width':width,'height':875});page.goto(BASE+'/'+route);page.wait_for_load_state('networkidle')
  page.get_by_role('button',name='新增提示词',exact=True).click();editor=page.get_by_role('dialog',name='新增提示词',exact=True)
  editor.get_by_label('粘贴原始内容',exact=True).fill('运营.检查页面\n保留原始正文。')
  before=len(reads);editor.get_by_role('button',name='识别',exact=True).press('Enter')
  expect(editor.get_by_label('标题',exact=True)).to_have_value('检查页面');expect(editor.get_by_label('正文',exact=True)).to_have_value('保留原始正文。');assert len(reads)==before
  page.screenshot(path=f'/tmp/domain-prompt-compact-{width}.png',full_page=True)
  editor.get_by_role('button',name='取消',exact=True).click();page.get_by_role('button',name='放弃修改',exact=True).click();expect(editor).not_to_be_visible()
 assert not errors,errors
 browser.close()
print('Workspace icon actions passed: 10 routes x 2 widths, no refresh text, SVG/name/tooltip, actual refresh requests, edit/delete dialogs')
