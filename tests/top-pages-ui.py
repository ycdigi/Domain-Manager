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
  dialog.get_by_label('粘贴 Top 10 内容').fill(raw);expect(dialog.get_by_role('button',name='添加',exact=True)).to_be_disabled();dialog.get_by_role('button',name='识别',exact=True).click();expect(dialog.get_by_label('URL 1',exact=True)).to_have_value('https://example.test/'+letters[0]);assert len(writes)==len(snapshots)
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
 # The same expanded row renders actual daily values, and switching metrics changes the curve.
 snapshots.append(dict(recorded_date='2026-12-03',pages=[dict(url='https://example.test/a',clicks=10,impressions=100)],gsc=dict(property='https://example.test/',period_start='2026-08-29',period_end='2026-11-28',preset='3_months',search_type='web',filters=[],sort='clicks_desc',summary=dict(clicks=30,impressions=600,ctr=5,position=12),daily=[dict(date='2026-11-26',clicks=10,impressions=100,ctr=10,position=8),dict(date='2026-11-27',clicks=0,impressions=200,ctr=0,position=12),dict(date='2026-11-28',clicks=20,impressions=300,ctr=6.67,position=16)])))
 page.get_by_role('button',name='展开网页表现：Example').click();page.get_by_role('button',name='展开网页表现：Example').click()
 chart=panel.get_by_role('region',name='整站每日趋势',exact=True);expect(chart).to_be_visible();expect(chart.locator('circle')).to_have_count(3)
 clicks_path=chart.locator('path').get_attribute('d');chart.get_by_role('button',name='展示',exact=True).click();assert chart.locator('path').get_attribute('d')!=clicks_path
 expect(chart.get_by_role('img')).to_have_attribute('aria-label','整站每日展示趋势，可在下方查看每日数值')
 chart.get_by_text('查看每日数值',exact=True).click();expect(chart.get_by_role('cell',name='6.67%',exact=True)).to_be_visible();expect(chart.get_by_role('cell',name='2026-11-28',exact=True)).to_be_visible()
 page.screenshot(path='/tmp/domain-gsc-daily-chart.png',full_page=True)
 page.set_viewport_size({'width':1600,'height':1000});page.wait_for_function("Math.abs(document.querySelector('.top-pages').getBoundingClientRect().width-document.querySelector('.portfolio-table-wrap').clientWidth)<=1")
 browser.close()
print('Top 10 UI passed: full width, row/keyboard expansion, recognize before add, save retry, 2 new/2 dropped dated rows, persistence across reopen, daily chart metric switching and exact day values')
