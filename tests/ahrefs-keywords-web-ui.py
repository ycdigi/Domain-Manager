"""Independent keyword library reads metadata and pages only, preserving website isolation."""
import re
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
row=dict(keyword='boat lien search',keyword_key='boat lien search',country='us',position=3,volume=100,kd=0,cpc=1.19,traffic=13,url='https://example.test/new/',intents='I C',change=None,previous_url=None)
report=dict(id=3,website_id=1,domain='example.test',scope='same',country='allByLocation',report_date='2026-12-03',keyword_count=180,page_count=2,updated_at='2026-12-03 08:00:00')
old=dict(report,id=2,report_date='2026-12-01');other=dict(report,id=1,scope='different',report_date='2026-11-30')
reads=[];state=dict(fail=False,hold=None)
site=dict(id=1,name='Example',stage='验证',lifecycle='active',ownership='自营网站',platform='Astro',priority_order=0,next_action_status='待做',adsense_connected='未知',gsc_connected='未知',domains=[dict(id=1,website_id=1,domain='example.test',is_primary=1)])
with sync_playwright() as runtime:
 browser=runtime.chromium.launch();page=browser.new_page(viewport=dict(width=1280,height=1000));errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
 page.add_init_script("localStorage.setItem('auth_token',btoa(JSON.stringify({token:'keyword-fixture'})))")
 def api(route):
  parsed=urlparse(route.request.url);path=parsed.path.split('/api/')[-1];query=parse_qs(parsed.query);reads.append((path,query))
  if path=='websites':data=[site] if query.get('view')!=['extension'] else [dict(id=1,domains=['example.test']),dict(id=2,domains=['other.test'])]
  elif path=='websites/1':data=site
  elif path=='workspace-summary':data=dict(unread_count=0,counts=dict(total=0))
  elif path=='keywords' and query.get('view')==['library']:
   if state['fail']:route.fulfill(status=500,json=dict(status=500,message='fixture rows failed'));return
   if state['hold'] is True:state['hold']=route;return
   more='cursor' in query;compared='comparison_date' in query
   entries=[dict(row,keyword='second page')] if more else [dict(row,change=5 if compared else None),dict(row,keyword='current only')]
   if query.get('website_id')==['2']:entries=[]
   if 'q' in query:entries=[item for item in entries if query['q'][0] in item['keyword']]
   data=dict(country_options=['us','de'],items=[dict(item,website_id=1,primary_domain='example.test',domain='example.test') for item in entries],summary=dict(keywords=180,pages=1,ranked_pages=1,top10_pages=1),countries=[dict(label='us',value=180)],ranks=[dict(label='1–3',value=180)],dates=['2026-12-03','2026-12-01'] if query.get('website_id')==['1'] else [],next_cursor=None if more or not entries else 'next')
   if query.get('group')==['pages']:data['items']=[dict(website_id=1,primary_domain='example.test',url=row['url'],keyword_count=180,top10_keywords=100,best_position=3,captured_at='2026-12-03T08:00:00Z')];data['next_cursor']=None
  elif path=='keywords':data=dict(items=[report,old,other],has_more=False)
  elif path=='websites/1/keyword-reports/3':
   if state['fail']:route.fulfill(status=500,json=dict(status=500,message='fixture rows failed'));return
   if state['hold'] is True:state['hold']=route;return
   compared='comparison_id' in query;more='cursor' in query
   rows=[dict(row,keyword='second page')] if more else [dict(row,change=5 if compared else None,previous_url='https://example.test/old/' if compared else None),dict(row,keyword='current only')]
   if 'q' in query:rows=[item for item in rows if query['q'][0] in item['keyword']]
   data=dict(report=report,items=rows,has_more=not more,next_cursor='next' if not more else None)
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route('http://127.0.0.1:5173/api/**',api)
 page.goto('http://127.0.0.1:5173/home?site=1&section=content');drawer=page.locator('.website-detail-drawer');expect(drawer).to_be_visible()
 expect(drawer.get_by_role('table',name='当前页关键词与排名')).to_have_count(0)
 drawer.get_by_role('link',name='查看关键词库',exact=True).click();expect(page).to_have_url(re.compile('/keywords\\?website_id=1'))
 expect(page.get_by_role('heading',name='关键词库',exact=True)).to_be_visible()
 table=page.get_by_role('region',name='关键词排名明细',exact=True);expect(table).to_contain_text('current only')
 page.get_by_role('button',name='按页面',exact=True).click()
 expect(page.get_by_role('region',name='落地页关键词汇总',exact=True)).to_contain_text('180')
 page.get_by_role('button',name='查看关键词',exact=True).click();expect(table).to_contain_text('current only')
 assert any(query.get('url')==[row['url']] for path,query in reads)
 page.get_by_role('button',name='返回页面列表',exact=True).click()
 expect(page.get_by_role('region',name='落地页关键词汇总',exact=True)).to_be_visible()
 page.get_by_role('button',name='按关键词',exact=True).click()
 expect(page.get_by_label('采集报告',exact=True)).to_have_value('')
 website_box=page.get_by_label('所属网站',exact=True).bounding_box();report_box=page.get_by_label('采集报告',exact=True).bounding_box()
 assert abs(website_box['y']-report_box['y'])<2
 country_select=page.get_by_label('国家筛选',exact=True)
 expect(country_select.locator('option')).to_have_count(3)
 country_select.select_option('de');expect(country_select).to_have_value('de')
 country_select.select_option('')
 expect(page.get_by_role('region',name='国家分布',exact=True)).to_be_visible()
 page.get_by_label('采集报告',exact=True).select_option('2026-12-03')
 comparison=page.get_by_label('对照报告',exact=True);expect(comparison.locator('option')).to_have_count(2);comparison.select_option('2026-12-01');expect(table).to_contain_text('↑ 5')
 page.get_by_role('button',name='更多关键词',exact=True).click();expect(table).to_contain_text('second page')
 page.get_by_label('筛选关键词',exact=True).fill('current');page.get_by_role('button',name='查询关键词',exact=True).click();expect(table.locator('tbody tr')).to_have_count(1)
 state['fail']=True;page.get_by_role('button',name='刷新关键词库',exact=True).click();expect(page.get_by_role('alert')).to_contain_text('fixture rows failed')
 state['fail']=False;page.get_by_role('button',name='重试读取关键词',exact=True).click();expect(table).to_contain_text('current only')
 state['hold']=True;page.get_by_role('button',name='刷新关键词库',exact=True).click();expect(page.get_by_role('status').filter(has_text='正在读取关键词')).to_be_visible()
 page.get_by_label('所属网站',exact=True).select_option('2');expect(page.get_by_text('没有匹配的已采集关键词。',exact=True)).to_be_visible()
 held=state['hold'];assert held is not True;held.fulfill(json=dict(status=200,data=dict(country_options=['us','de'],summary=dict(keywords=1,pages=1,ranked_pages=1,top10_pages=1),countries=[],ranks=[],dates=[],items=[row],next_cursor=None)));state['hold']=None
 expect(table).to_have_count(0)
 page.get_by_label('所属网站',exact=True).select_option('1');expect(table).to_be_visible()
 for width in [390,768,1280]:
  page.set_viewport_size(dict(width=width,height=1000));page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
 assert not any('ahrefs-keywords' in path for path,query in reads)
 page.screenshot(path='/tmp/domain-024-keywords-library.png',full_page=True)
 assert not errors,errors;browser.close();print('Keyword library UI passed: independent route, website jump, cumulative reports, page queries, comparisons, retry, stale responses and mobile layout')
