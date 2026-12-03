"""Article library acceptance against fixture APIs; no remote data or browser profile."""
import json,re
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
articles=[dict(id=index,website_id=1 if index%2 else 2,title='文章 '+str(index),created_at='2026-12-02 16:00:00',markdown='# 原文 '+str(index)+'\n\n**正文** [22]\n<script>throw new Error("must stay text")</script>') for index in range(1,24)]
reads=[];state=dict(fail=False,detail_fail=False,hold=None)
with sync_playwright() as runtime:
 browser=runtime.chromium.launch();page=browser.new_page(viewport=dict(width=1280,height=900));errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
 def api(route):
  parsed=urlparse(route.request.url);path=parsed.path;query=parse_qs(parsed.query);reads.append(path+('?' + parsed.query if parsed.query else ''))
  if path=='/api/workspace-summary':data=dict(unread_count=0,counts=dict(total=0))
  elif path=='/api/websites' and query.get('view')==['extension']:data=[dict(id=1,domains=['first.test']),dict(id=2,domains=['second.test'])]
  elif path=='/api/articles':
   if state['fail']:route.fulfill(status=500,json=dict(status=500,message='fixture listing failed'));return
   selected=[row for row in reversed(articles) if (not query.get('website_id') or row['website_id']==int(query['website_id'][0])) and (not query.get('before') or row['id']<int(query['before'][0]))]
   data=dict(items=[{key:value for key,value in row.items() if key!='markdown'} for row in selected[:20]],has_more=len(selected)>20)
  elif re.fullmatch(r'/api/websites/[12]/articles/\d+',path):
   if state['hold'] is True:state['hold']=route;return
   if state['detail_fail']:route.fulfill(status=500,json=dict(status=500,message='fixture detail failed'));return
   data=next(row for row in articles if row['id']==int(path.split('/')[-1]) and row['website_id']==int(path.split('/')[3]))
  elif path=='/api/prompt-categories':data=dict(items=[],total=0,favorites=0,uncategorized=0)
  elif path=='/api/prompts':data=dict(items=[],total=0,page=1,page_size=30)
  else:raise AssertionError(route.request.url)
  route.fulfill(json=dict(status=200,data=data))
 page.route(re.compile(r'^http://127\.0\.0\.1:5173/api/'),api)
 page.add_init_script("if(!localStorage.getItem('auth_token'))localStorage.setItem('auth_token',btoa(JSON.stringify({token:'article-fixture'})));navigator.clipboard.writeText=async text=>{window.copiedArticle=text}")
 page.goto('http://127.0.0.1:5173/prompts');page.wait_for_load_state('networkidle');assert not any('/articles' in url for url in reads)
 page.get_by_role('button',name='文章库',exact=True).click();expect(page.get_by_role('heading',name='文章库',exact=True)).to_be_visible()
 listing=page.get_by_role('region',name='文章列表',exact=True);rows=listing.locator('tbody tr');expect(rows).to_have_count(20)
 assert len([url for url in reads if url.startswith('/api/articles')])==1;assert not any(re.search(r'/articles/\d+',url) for url in reads)
 expect(rows.first).to_contain_text('2026-12-03');expect(rows.first).to_contain_text('first.test')
 page.get_by_role('button',name='文章 23',exact=True).click();detail=page.get_by_role('region',name='文章正文',exact=True);expect(detail.locator('pre')).to_have_text(articles[-1]['markdown']);assert len([url for url in reads if re.search(r'/articles/\d+',url)])==1
 page.get_by_role('button',name='文章 23',exact=True).click();expect(detail.locator('pre')).to_have_text(articles[-1]['markdown']);assert len([url for url in reads if re.search(r'/articles/\d+',url)])==1
 detail.get_by_role('button',name='复制文章 Markdown',exact=True).click();expect(detail.get_by_role('status')).to_contain_text('已复制');assert page.evaluate('window.copiedArticle')==articles[-1]['markdown']
 assert not page.evaluate('JSON.stringify(localStorage).includes("must stay text")')
 page.get_by_role('button',name='更多文章',exact=True).click();expect(rows).to_have_count(23);assert len(set(rows.locator('button').all_text_contents()))==23
 select=page.get_by_role('combobox',name='所属网站',exact=True);select.select_option('2');expect(rows).to_have_count(11);expect(detail).to_have_count(0);assert all('second.test' in row.inner_text() for row in rows.all())
 select.select_option('1');expect(rows).to_have_count(12);before=len(reads);select.select_option('2');expect(rows).to_have_count(11);assert len(reads)==before
 state['detail_fail']=True;page.get_by_role('button',name='文章 22',exact=True).click();expect(detail.get_by_role('alert')).to_contain_text('fixture detail failed');state['detail_fail']=False;detail.get_by_role('button',name='重试读取正文',exact=True).click();expect(detail.locator('pre')).to_have_text(articles[-2]['markdown'])
 state['hold']=True;page.get_by_role('button',name='文章 20',exact=True).click();page.wait_for_function("document.querySelector('[aria-label=\"文章正文\"]').textContent.includes('正在读取')");select.select_option('1');expect(rows).to_have_count(12)
 held=state['hold'];assert held is not True;held.fulfill(json=dict(status=200,data=articles[19]));state['hold']=None;expect(detail).to_have_count(0)
 state['fail']=True;page.get_by_role('button',name='刷新文章库',exact=True).click();expect(page.get_by_role('alert')).to_contain_text('fixture listing failed');expect(rows).to_have_count(12);state['fail']=False;page.get_by_role('button',name='刷新文章库',exact=True).click();expect(page.get_by_role('alert')).to_have_count(0);expect(listing).to_have_attribute('aria-busy','false')
 before=len(reads);page.reload();expect(rows).to_have_count(12);assert len([url for url in reads[before:] if url.startswith('/api/articles')])==0;assert not any(re.search(r'/articles/\d+',url) for url in reads[before:])
 for width in [390,768,1280]:
  page.set_viewport_size(dict(width=width,height=900));expect(listing).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/tmp/domain-articles-page.png',full_page=True)
 page.get_by_role('button',name='文章 23',exact=True).click();expect(detail.locator('pre')).to_have_text(articles[-1]['markdown']);before=len(reads);page.get_by_role('button',name='提示词库',exact=True).click();page.get_by_role('button',name='文章库',exact=True).click();expect(rows).to_have_count(12);expect(detail).to_have_count(0);assert not any(url.startswith('/api/articles') for url in reads[before:])
 page.get_by_role('button',name='文章 23',exact=True).click();expect(detail.locator('pre')).to_have_text(articles[-1]['markdown']);assert len([url for url in reads[before:] if re.search(r'/articles/\d+',url)])==1
 before=len(reads);page.evaluate("localStorage.setItem('auth_token',btoa(JSON.stringify({token:'another-article-fixture'})))");page.reload();expect(rows).to_have_count(12);assert len([url for url in reads[before:] if url.startswith('/api/articles')])==1;expect(detail).to_have_count(0)
 articles.clear();page.get_by_role('button',name='刷新文章库',exact=True).click();expect(page.get_by_text('还没有保存文章。',exact=True)).to_be_visible();assert not errors,errors
 browser.close();print('Article library UI passed: navigation, metadata-only list, cursor, filters, cache, lazy full text, retry, stale reads, mobile and empty state')
