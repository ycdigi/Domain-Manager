"""Lightweight Top 10 paste/recognize/add and cumulative row comparison."""
import base64,json,os
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('TOP_PAGES_TEST_URL','http://127.0.0.1:5173')
assert BASE.startswith('http://127.0.0.1:')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True);page=browser.new_page(viewport={'width':1172,'height':875})
 page.add_init_script("localStorage.setItem('auth_token',"+json.dumps(base64.b64encode(json.dumps({'token':'fixture'}).encode()).decode())+")")
 sites=[dict(id=1,name='Example',platform='Astro',stage='验证',lifecycle='active',ownership='自营网站',priority_order=0,adsense_connected='未知',gsc_connected='未知',domains=[dict(id=1,domain='example.test',is_primary=1)])]
 snapshots=[];writes=[];fail=False
 def handle(route):
  req=route.request;path=req.url.split('/api/')[-1].split('?')[0]
  data=sites if path=='websites' else dict(counts=dict(total=0),items=[]) if path=='work-queue' else []
  if path=='websites/1/site-search':data=[dict(id=2,domain='example.test',query='site:example.test',scope='same',estimated_count=35,captured_at='2026-12-02T00:00:00Z',source_url='https://www.google.com/search?q=site%3Aexample.test'),dict(id=1,domain='example.test',query='site:example.test',scope='same',estimated_count=30,captured_at='2026-11-01T00:00:00Z',source_url='https://www.google.com/search?q=site%3Aexample.test')]
  if path=='websites/1/top-pages':
   if req.method=='POST':
    if fail:route.fulfill(status=500,json=dict(status=500,message='保存失败',data=None));return
    data=req.post_data_json;writes.append(data);snapshots[:]=[s for s in snapshots if s['recorded_date']!=data['recorded_date']]+[data]
   else:data=snapshots
  route.fulfill(json=dict(status=200,message='成功',data=data))
 page.route(BASE+'/api/**',handle);page.goto(BASE+'/home');page.wait_for_load_state('networkidle')
 row=page.locator('.site-summary-row');row.locator('td').nth(0).click(position={'x':235,'y':55})
 panel=page.get_by_role('region',name='Example Top 10 链接',exact=True);expect(panel).to_be_visible()
 # Panel spans exactly the available table width, including after horizontal scroll.
 wrap=page.locator('.portfolio-table-wrap');assert abs(panel.bounding_box()['width']-wrap.evaluate('(el)=>el.clientWidth'))<=1
 wrap.evaluate('(el)=>el.scrollLeft=200');assert abs(panel.bounding_box()['x']-wrap.bounding_box()['x'])<=1
 wrap.evaluate('(el)=>el.scrollLeft=0');row.locator('label.el-checkbox').click();expect(panel).to_be_visible()
 def add(letters,date,fail_save=False):
  panel.get_by_role('button',name='添加记录',exact=True).click();dialog=page.get_by_role('dialog',name='添加 Top 10 记录')
  raw='URL\t展示\t点击\n'+'\n'.join('https://example.test/'+c+'\t1000\t10' for c in letters)
  dialog.get_by_label('粘贴 Top 10 内容').fill(raw);expect(dialog.get_by_role('button',name='添加',exact=True)).to_have_count(0);dialog.get_by_role('button',name='识别',exact=True).click();expect(dialog.get_by_label('URL 1',exact=True)).to_have_value('https://example.test/'+letters[0]);assert len(writes)==len(snapshots)
  dialog.get_by_label('记录日期',exact=True).fill(date);dialog.get_by_role('button',name='添加',exact=True).click()
  if fail_save:expect(dialog.get_by_role('alert')).to_contain_text('保存失败');expect(dialog.get_by_label('URL 1',exact=True)).to_have_value('https://example.test/'+letters[0]);return dialog
  expect(dialog).not_to_be_visible()
 add('abcdefghij','2026-12-01');expect(panel.locator('.top-pages-table tbody tr')).to_have_count(10)
 fail=True;dialog=add('cdefghijkl','2026-12-02',True);fail=False;dialog.get_by_role('button',name='添加',exact=True).click();expect(dialog).not_to_be_visible()
 expect(panel.locator('.top-pages-table tbody tr')).to_have_count(12);expect(panel.locator('.is-new')).to_have_count(2);expect(panel.locator('.is-down')).to_have_count(2)
 for letter in 'ab':
  dropped=panel.get_by_role('row').filter(has=page.get_by_role('link',name='https://example.test/'+letter,exact=True));expect(dropped).to_contain_text('下降');expect(dropped).to_contain_text('2026-12-02')
 page.screenshot(path='/tmp/domain-top-pages.png',full_page=True)
 page.get_by_role('button',name='展开网页表现：Example').click();expect(panel).not_to_be_visible();page.get_by_role('button',name='展开网页表现：Example').focus();page.keyboard.press('Enter');expect(panel).to_be_visible();expect(panel.locator('.is-down')).to_have_count(2)
 # Copy the full canonical URL without navigation or additional API calls.
 page.evaluate("()=>{window.copiedUrls=[];navigator.clipboard.writeText=async value=>window.copiedUrls.push(value)}")
 copy=panel.get_by_role('button',name='复制 URL：https://example.test/a',exact=True);copy.click();assert page.evaluate('window.copiedUrls')==['https://example.test/a'];expect(copy).to_be_focused();expect(copy).to_be_enabled();expect(page.get_by_text('URL 已复制',exact=True)).to_be_visible()
 # The same expanded row renders actual daily values, and switching metrics changes the curve.
 snapshots.append(dict(recorded_date='2026-12-03',pages=[dict(url='https://example.test/a',clicks=10,impressions=100)],gsc=dict(property='https://example.test/',period_start='2026-08-29',period_end='2026-11-28',preset='3_months',search_type='web',filters=[],sort='clicks_desc',summary=dict(clicks=10000,impressions=1250000,ctr=0.8,position=12),daily=[dict(date='2026-11-26',clicks=10,impressions=10000,ctr=0.1,position=8),dict(date='2026-11-27',clicks=0,impressions=20000,ctr=0,position=12),dict(date='2026-11-28',clicks=20,impressions=30000,ctr=0.07,position=16)])))
 page.evaluate("()=>{for(const key of Object.keys(localStorage))if(key.startsWith('domain-manager.read-cache.v1:')&&key.endsWith(encodeURIComponent('/api/websites/1/top-pages')))localStorage.removeItem(key)}")
 page.reload();page.get_by_role('button',name='展开网页表现：Example').click()
 chart=panel.get_by_role('region',name='整站每日趋势',exact=True);expect(chart).to_be_visible()
 expect(panel.get_by_role('heading',name='Top 10 链接',exact=True)).to_have_count(0)
 expect(panel.get_by_text('查看每日数值',exact=True)).to_have_count(0);expect(panel.locator('table')).to_have_count(1)
 expect(chart.locator('.gsc-chart-line')).to_have_count(2)
 clicks=chart.get_by_role('button',name='总点击次数',exact=True);impressions=chart.get_by_role('button',name='总展示次数',exact=True)
 expect(clicks).to_have_attribute('aria-pressed','true');expect(impressions).to_have_attribute('aria-pressed','true');expect(clicks.locator('strong')).to_have_text('10K');expect(impressions.locator('strong')).to_have_text('1.3M');expect(impressions.locator('strong')).to_have_attribute('title','1,250,000')
 clicks.click();expect(chart.locator('.gsc-chart-line')).to_have_count(1);expect(impressions).to_have_attribute('aria-pressed','true')
 chart.get_by_role('button',name='平均点击率',exact=True).click();chart.get_by_role('button',name='平均排名',exact=True).click();expect(chart.locator('.gsc-chart-line')).to_have_count(3)
 expect(chart.locator('.gsc-axes')).to_have_count(0)
 graph=chart.get_by_role('img',name='整站每日搜索表现趋势，使用左右方向键查看每日数值',exact=True);graph.focus();page.keyboard.press('End');expect(chart.get_by_role('status')).to_contain_text('2026-11-28');expect(chart.get_by_role('status')).to_contain_text('0.07%');expect(chart.get_by_role('status')).to_contain_text('30,000');page.keyboard.press('ArrowLeft');expect(chart.get_by_role('status')).to_contain_text('2026-11-27')
 page.keyboard.press('Escape');expect(chart.get_by_role('status')).to_have_count(0)
 clicks.click();chart.get_by_role('button',name='平均点击率',exact=True).click();chart.get_by_role('button',name='平均排名',exact=True).click()
 clicks.click();impressions.click();expect(chart.locator('.gsc-chart-line')).to_have_count(0);expect(chart.get_by_text('选择指标查看趋势',exact=True)).to_be_visible()
 clicks.click();expect(chart.locator('.gsc-axes>span')).to_have_count(1);impressions.click();expect(chart.locator('.gsc-chart-line')).to_have_count(2)
 # Copy denial is actionable and does not lose the expanded table.
 page.evaluate("()=>{navigator.clipboard.writeText=async()=>{throw new Error('denied')};document.execCommand=()=>false}")
 panel.get_by_role('button',name='复制 URL：https://example.test/a',exact=True).click();expect(page.get_by_text('复制失败，请手动选择 URL 复制',exact=True)).to_be_visible();expect(panel).to_be_visible()
 graph.hover(position={'x':graph.bounding_box()['width']*.97,'y':60});expect(chart.get_by_role('status')).to_contain_text('2026-11-28')
 page.get_by_role('button',name='展开网页表现：Example').hover();expect(chart.get_by_role('status')).to_have_count(0)
 page.screenshot(path='/tmp/domain-gsc-daily-chart.png',full_page=True)
 for width in [390,768,1600]:
  page.set_viewport_size({'width':width,'height':1000});page.wait_for_function("Math.abs(document.querySelector('.top-pages').getBoundingClientRect().width-document.querySelector('.portfolio-table-wrap').clientWidth)<=1")
  assert panel.locator('.gsc-performance').bounding_box()['width']<=panel.bounding_box()['width']
  svg_box=graph.bounding_box()
  for axis in chart.locator('.gsc-axes>span').all():
   box=axis.bounding_box();assert box['x']+box['width']<=svg_box['x']-3 if axis.get_attribute('data-side')=='left' else box['x']>=svg_box['x']+svg_box['width']+3,(width,box,svg_box)
  assert chart.locator('.gsc-chart-dates').bounding_box()['width']==svg_box['width']
  copy=panel.get_by_role('button',name='复制 URL：https://example.test/a',exact=True);box=copy.bounding_box();link=copy.locator('xpath=..').get_by_role('link').bounding_box();assert box['x']>=link['x']+link['width']-1
  assert box['width']>=24 and box['height']>=24
  assert panel.locator('.gsc-metrics').evaluate('el=>el.scrollWidth<=el.clientWidth')
  if width==390:
   urls=panel.get_by_role('region',name='累计 URL 列表',exact=True);assert urls.evaluate('node=>node.scrollWidth>node.clientWidth');urls.focus();expect(urls).to_be_focused()
  if width==390:page.screenshot(path='/tmp/domain-gsc-chart-mobile.png',full_page=True)
 page.set_viewport_size({'width':1172,'height':875})
 page.set_viewport_size({'width':1600,'height':1000});page.wait_for_function("Math.abs(document.querySelector('.top-pages').getBoundingClientRect().width-document.querySelector('.portfolio-table-wrap').clientWidth)<=1")
 history=page.locator('.site-search-history');history.locator('summary').click();expect(history.get_by_role('region',name='Google Site 数量历史').locator('tbody tr')).to_have_count(2);expect(history.locator('tbody tr').first).to_contain_text('+5');expect(history.get_by_role('columnheader',name='估算数量')).to_be_visible()
 page.screenshot(path='/tmp/domain-site-history-web.png',full_page=True)
 browser.close()
print('Top 10 UI passed: full width, row/keyboard expansion, recognize before add, save retry, 2 new/2 dropped dated rows, persistence across reopen, GSC metric cards/multiple curves/keyboard day values, compact URL-only table, exact URL copy and denied clipboard')
