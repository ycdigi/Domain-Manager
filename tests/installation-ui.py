"""Installation recovery UI uses authenticated API and reports missing local extension honestly."""
import os
from playwright.sync_api import sync_playwright,expect
origin=os.environ.get('TEST_ORIGIN','http://127.0.0.1:5173')
with sync_playwright() as p:
 browser=p.chromium.launch();page=browser.new_page(viewport=dict(width=1280,height=900))
 page.add_init_script("localStorage.setItem('auth_token',btoa(JSON.stringify({token:'fixture'})))")
 def api(route):
  path=route.request.url
  if path.endswith('/install/release.json'):data=dict(version='0.4.43',nativeVersion=2,platform='macOS (Python 3)',files={'extension.tar.gz':{'sha256':'a'*64}})
  elif 'workspace-summary' in path:data=dict(unread_count=0,counts=dict(total=0))
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route(origin+'/api/**',api)
 page.goto(origin+'/data')
 page.get_by_role('button',name='检查安装与版本',exact=True).click()
 expect(page.get_by_text('未检测到插件，请安装或重新加载插件后刷新网站。',exact=True)).to_be_visible()
 expect(page.get_by_text('服务器版本 0.4.43',exact=False)).to_be_visible()
 for width in [390,768,1280]:
  page.set_viewport_size(dict(width=width,height=900));page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
 browser.close()
print('Installation UI passed: release version, missing-extension state and responsive widths')
