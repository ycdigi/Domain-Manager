"""Local fixtures for Query import, page scope and visible GSC DOM extraction."""
import pathlib,subprocess,json
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
reader=subprocess.check_output(['node','--input-type=module','-e',"import{transformSync}from'esbuild';import fs from'node:fs';console.log(transformSync(fs.readFileSync('extension/src/gsc-query-reader.ts','utf8'),{loader:'ts',format:'iife',globalName:'Reader'}).code)"],cwd=root,text=True)
fixture='<button>Search type: Web</button><div role="tab" aria-selected="true">Queries</div><table><thead><tr><th data-label="QUERIES">Queries</th></tr></thead><tbody><tr><td data-label="QUERIES">test query</td><td data-label="CLICKS">2</td><td data-label="IMPRESSIONS">100</td><td data-label="POSITION">12.4</td></tr></tbody></table>'
with sync_playwright() as runtime:
 browser=runtime.chromium.launch();page=browser.new_page(viewport=dict(width=1280,height=1000))
 page.route('https://search.google.com/**',lambda route:route.fulfill(body=fixture,content_type='text/html'))
 base='https://search.google.com/search-console/performance/search-analytics?resource_id=https%3A%2F%2Fexample.test%2F&breakdown=query&start_date=2026-11-01&end_date=2026-11-28'
 for extra,valid in [('',True),('&page=https%3A%2F%2Fexample.test%2Fa',False),('&page=https%3A%2F%2Fexample.test%2Fa&page_filter=exact',True),('&query=hidden',False)]:
  page.goto(base+extra);page.add_script_tag(content=reader);data=page.evaluate('Reader.readGscQueries()');assert ('error' not in data)==valid,data
  if valid:assert data['rows'][0]['position']==12.4
 page.add_init_script("localStorage.setItem('auth_token',btoa(JSON.stringify({token:'fixture'})))")
 saved=[];tasks=[];report=dict(id=1,property='https://example.test/',period_start='2026-11-01',period_end='2026-11-28',page=None,country='',device='',coverage='partial')
 def api(route):
  path=urlparse(route.request.url).path;query=parse_qs(urlparse(route.request.url).query)
  if path.endswith('gsc-queries'):
   if route.request.method=='POST':saved.append(route.request.post_data_json);data=dict(id=1)
   elif 'report_id' in query:data=dict(report=report,items=[dict(query='test query',clicks=2,impressions=100,ctr=2,position=12.4)],next_cursor=None)
   else:data=[report] if saved else []
  elif path.endswith('/tasks'):
   tasks.append(route.request.post_data_json);data=dict(id=3)
  elif path.endswith('keywords'):data=dict(country_options=[],items=[],summary=dict(keywords=0,pages=0,ranked_pages=0,top10_pages=0),countries=[],ranks=[],dates=[],next_cursor=None)
  elif path.endswith('websites'):data=[dict(id=1,domains=['example.test'])]
  elif path.endswith('workspace-summary'):data=dict(unread_count=0,counts=dict(total=0))
  else:data=[]
  route.fulfill(json=dict(status=200,data=data))
 page.route('http://127.0.0.1:5173/api/**',api);page.goto('http://127.0.0.1:5173/keywords?website_id=1')
 page.get_by_role('button',name='导入 Query 表格',exact=True).click()
 page.get_by_label('GSC 资源',exact=True).fill('https://example.test/');page.get_by_label('开始日期',exact=True).fill('2026-11-01');page.get_by_label('结束日期',exact=True).fill('2026-11-28')
 page.get_by_label('查询表格',exact=True).fill('Query\tClicks\tImpressions\tPosition\ntest query\t2\t100\t12.4')
 page.get_by_role('button',name='确认保存样本',exact=True).click();expect(page.get_by_role('region',name='GSC 查询表现',exact=True)).to_contain_text('test query')
 assert len(saved)==1 and saved[0]['page'] is None
 page.get_by_role('button',name='创建 SEO 任务',exact=True).click()
 page.get_by_label('目标页面',exact=True).fill('https://example.test/tool/')
 page.get_by_label('具体优化动作',exact=True).fill('补充计算示例与相关内链')
 page.get_by_role('button',name='确认创建任务',exact=True).click()
 expect(page.get_by_role('status').filter(has_text='SEO 任务已创建')).to_be_visible()
 assert len(tasks)==1 and tasks[0]['task_type']=='SEO'
 assert tasks[0]['target_url']=='https://example.test/tool/'
 assert tasks[0]['query_source']==dict(report_id=1,query='test query') and 'baseline' not in tasks[0]
 for width in [390,768,1280]:
  page.set_viewport_size(dict(width=width,height=1000));page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/tmp/domain-manager-gsc-query.png',full_page=True);browser.close()
print('GSC Query fixture UI passed: explicit scope, exact-page guard, TSV import, list and responsive layout')
