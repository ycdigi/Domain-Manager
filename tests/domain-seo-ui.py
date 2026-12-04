"""Domain list enrichment and lazy Ahrefs history, using local API fixtures."""
import base64,json,os
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('DOMAIN_SEO_TEST_URL','http://127.0.0.1:5180')
assert BASE.startswith('http://127.0.0.1:')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True);page=browser.new_page(viewport={'width':1172,'height':875});errors=[];history_reads=[];domain_writes=[];html_failure=True
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('auth_token',"+json.dumps(base64.b64encode(json.dumps({'token':'fixture'}).encode()).decode())+")")
 domain=dict(id=7,domain='example.test',website_id=None,registrar='r',registrar_date='2026-01-01',expiry_date='2027-01-01',domain_role='备用域名',service_type='网站',status='在线',seo_saved_at='2026-12-01T00:00:00.000Z',seo_dr=0.5,seo_keywords=40,dns_config='ns1.host.test',renewal_price=20,renewal_currency='USD',renewal_period_months=24,renewal_price_checked_date='2026-12-04')
 metrics=dict(dr=0.5,referring_domains=389,organic_traffic=404,organic_keywords=40,health_score=60,crawl_status=None)
 def handle(route):
  path=route.request.url.split('/api/')[-1].split('?')[0]
  if path=='domains' and html_failure:route.fulfill(content_type='text/html',body='<!doctype html><title>SPA</title>');return
  if path=='domains':data=[domain]
  elif path=='domains/7' and route.request.method=='PATCH':
   body=route.request.post_data_json;domain_writes.append(body);domain.update(body);data=domain
  elif path=='domain-seo':
   history_reads.append(route.request.url);data=[dict(saved_at='2026-12-01T00:00:00.000Z',captured_at='2026-12-01T00:00:00.000Z',metrics=metrics),dict(saved_at='2026-11-01T00:00:00.000Z',captured_at='2026-11-01T00:00:00.000Z',metrics={**metrics,'organic_keywords':28,'health_score':None,'crawl_status':'Crawl error'})]
  elif path=='work-queue':data=dict(counts=dict(total=0),items=[])
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route(BASE+'/api/**',handle);page.goto(BASE+'/domains')
 expect(page.locator('.page-error')).to_contain_text('接口 /api/domains 返回了 HTML');assert not errors
 html_failure=False;page.locator('.page-error').get_by_role('button',name='重试').click()
 budget=page.get_by_label('年化续费预算',exact=True);expect(budget).to_contain_text('USD 10.00');expect(budget).to_contain_text('不是已支付费用');expect(page.get_by_role('cell',name='ns1.host.test',exact=True)).to_be_visible()
 page.get_by_role('button',name='编辑',exact=True).click();editor=page.get_by_role('dialog',name='编辑域名',exact=True);expect(editor.get_by_label('DNS 设置',exact=True)).to_have_value('ns1.host.test');expect(editor.get_by_label('续费报价',exact=True)).to_have_value('20');editor.get_by_label('续费报价',exact=True).fill('0');editor.get_by_label('报价币种',exact=True).fill('');editor.get_by_role('button',name='保存',exact=True).click();expect(page.get_by_text('续费报价和币种须同时填写或同时清空',exact=True)).to_be_visible();assert not domain_writes
 editor.get_by_label('报价币种',exact=True).fill('USD');editor.get_by_label('报价期限（月）',exact=True).fill('12');editor.get_by_label('DNS 设置',exact=True).fill('Dynadot DNS');editor.get_by_role('button',name='保存',exact=True).click();expect(editor).not_to_be_visible();expect(budget).to_contain_text('USD 0.00');assert domain_writes[-1]['renewal_price']==0 and domain_writes[-1]['website_id'] is None
 button=page.get_by_role('button',name='DR 0.5 · 40 词',exact=True);expect(button).to_be_visible();assert not history_reads
 button.click();drawer=page.get_by_role('dialog',name='example.test · Ahrefs',exact=True);expect(drawer).to_be_visible();expect(drawer.get_by_text('（+12）',exact=True)).to_be_visible();expect(drawer.get_by_text('Crawl error',exact=True)).to_be_visible();assert len(history_reads)==1
 drawer.get_by_role('button',name='Close this dialog').click();button.click();expect(page.get_by_role('dialog',name='example.test · Ahrefs',exact=True)).to_be_visible();assert len(history_reads)==1
 page.wait_for_function("()=>{const el=document.querySelector('.el-drawer');if(!el)return false;const rect=el.getBoundingClientRect();return rect.right<=innerWidth+1&&rect.left>=0}")
 # Rules live in one keyboard-accessible help control, not two persistent paragraphs.
 help_button=drawer.get_by_role('button',name='Ahrefs 记录规则',exact=True)
 for width in [390,1172]:
  page.set_viewport_size({'width':width,'height':875});help_button.hover();tip=page.get_by_role('tooltip').filter(has_text='超过 15 天');expect(tip).to_be_visible();box=tip.bounding_box();assert box['x']>=0 and box['x']+box['width']<=width
  help_button.focus();expect(tip).to_be_visible();page.mouse.move(8,850);page.keyboard.press('Tab');expect(tip).not_to_be_visible()
 assert len(history_reads)==1
 page.screenshot(path='/tmp/domain-seo-history.png',full_page=True);assert not errors,errors
 browser.close()
print('Domain assets UI passed: DNS and quote editing, zero-price validation, annual currency budget, HTML diagnosis and cached Ahrefs history')
