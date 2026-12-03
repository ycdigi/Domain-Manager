"""Website keyword history uses metadata first and compares only compatible partial pages."""
import json,re
from playwright.sync_api import sync_playwright,expect
row=dict(keyword='boat lien search',country='us',position=3,volume=100,kd=0,cpc=1.19,traffic=13,url='https://example.test/new/',intents='I C')
base=dict(website_id=1,domain='example.test',country='allByLocation',row_count=2,page_offset=0,page_limit=50,captured_at='2026-12-03T08:00:00Z',saved_at='2026-12-03 08:00:00')
current=dict(base,id=3,report_date='2026-12-03',scope='same',source_url='https://app.ahrefs.com/site-explorer/organic-keywords',rows=[row,dict(row,keyword='current only')])
old=dict(base,id=2,report_date='2026-12-01',scope='same',source_url=current['source_url'],rows=[dict(row,position=8,url='https://example.test/old/'),dict(row,keyword='old only')])
other=dict(old,id=1,scope='different',report_date='2026-11-30')
snapshots=[current,old,other];reads=[];state=dict(fail=False,hold=None)
site=dict(id=1,name='Example',stage='验证',lifecycle='active',ownership='自营网站',platform='Astro',priority_order=0,next_action_status='待做',adsense_connected='未知',gsc_connected='未知',domains=[dict(id=1,website_id=1,domain='example.test',is_primary=1)])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch();page=browser.new_page(viewport=dict(width=1280,height=1000));errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('auth_token',btoa(JSON.stringify({token:'keyword-fixture'})))")
 def api(route):
  path=route.request.url.split('?')[0].split('/api/')[-1];reads.append(path)
  if path=='websites':data=[site]
  elif path=='websites/1':data=site
  elif path=='workspace-summary':data=dict(unread_count=0,counts=dict(total=0))
  elif path=='websites/1/ahrefs-keywords':data=dict(items=[{key:value for key,value in item.items() if key not in ['rows','scope','source_url']} for item in snapshots],has_more=False)
  elif re.fullmatch('websites/1/ahrefs-keywords/[123]',path):
   if state['fail']:route.fulfill(status=500,json=dict(status=500,message='fixture detail failed'));return
   if state['hold'] is True:state['hold']=route;return
   data=next(item for item in snapshots if item['id']==int(path.split('/')[-1]))
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route('http://127.0.0.1:5173/api/**',api);page.goto('http://127.0.0.1:5173/home?site=1&section=content');page.wait_for_load_state('networkidle')
 drawer=page.locator('.website-detail-drawer');expect(drawer).to_be_visible();summary=drawer.get_by_text('Ahrefs 关键词排名',exact=True);expect(summary).to_be_visible();assert not any('ahrefs-keywords' in path for path in reads)
 summary.click();selection=drawer.get_by_label('关键词快照',exact=True);expect(selection.locator('option')).to_have_count(4);assert not any(re.search('ahrefs-keywords/\d+',path) for path in reads)
 selection.select_option('3');table=drawer.get_by_role('region',name='关键词排名明细',exact=True);expect(table).to_contain_text('current only')
 compare=drawer.get_by_label('对照关键词快照',exact=True);compare.select_option('2');expect(table).to_contain_text('↑ 5');expect(table).to_contain_text('未在对照页出现');expect(table).not_to_contain_text('old only');expect(table).to_contain_text('原 URL')
 before=len(reads);compare.select_option('');compare.select_option('2');assert len(reads)==before
 compare.select_option('1');expect(drawer.get_by_text('报告范围不同或日期不可比，仅展示当前页。',exact=True)).to_be_visible();expect(table).not_to_contain_text('↑ 5')
 drawer.get_by_label('筛选采集关键词',exact=True).fill('current');expect(table.locator('tbody tr')).to_have_count(1);drawer.get_by_label('筛选采集关键词',exact=True).fill('')
 state['fail']=True;drawer.get_by_role('button',name='刷新关键词历史',exact=True).click();selection.select_option('3');expect(drawer.get_by_role('alert')).to_contain_text('fixture detail failed')
 state['fail']=False;selection.select_option('');selection.select_option('3');expect(table).to_contain_text('current only')
 drawer.get_by_role('button',name='刷新关键词历史',exact=True).click();state['hold']=True;selection.select_option('3');expect(drawer.get_by_role('status').filter(has_text='正在读取关键词明细')).to_be_visible()
 selection.select_option('2');expect(table).to_contain_text('old only');held=state['hold'];assert held is not True;held.fulfill(json=dict(status=200,data=current));state['hold']=None;expect(table).not_to_contain_text('current only')
 for width in [390,768,1280]:
  page.set_viewport_size(dict(width=width,height=1000));expect(table).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/tmp/domain-ahrefs-keywords-web.png',full_page=True)
 assert not errors,errors;browser.close();print('Keyword website UI passed: on-demand metadata/body loading, country/scope/date guards, partial-page comparison, URL changes, in-page reuse, failure retry, stale reads, local filtering and mobile layout')
