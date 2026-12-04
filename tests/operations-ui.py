"""Operations panel and visibility-gated task receipts; fixture-only, using the existing Playwright harness."""
import base64,json,os
from collections import Counter
from playwright.sync_api import sync_playwright,expect
origin=os.environ.get('OPERATIONS_UI_URL','http://127.0.0.1:5187')
reads=Counter();errors=[];state={'complete':False};summary_urls=[]
site=dict(id=1,name='Summary fixture',stage='增长',lifecycle='active',ownership='自营网站',platform='WordPress',priority_order=1,adsense_connected='未知',gsc_connected='未知',next_action_status='待做',domains=[dict(id=1,website_id=1,domain='summary.test',is_primary=1,domain_role='主域名',registrar='Fixture registrar',registrar_date='2026-01-01',expiry_date='2027-01-01',status='在线',service_type='网站')])
job_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 page=browser.new_page(viewport={'width':1280,'height':900})
 token=base64.b64encode(json.dumps({'token':'operations-fixture'}).encode()).decode()
 page.add_init_script("localStorage.setItem('auth_token',"+json.dumps(token)+");window.fixtureVisible=true;Object.defineProperty(document,'visibilityState',{get:()=>window.fixtureVisible?'visible':'hidden',configurable:true})")
 page.on('pageerror',lambda error:errors.append(str(error)))
 def handle(route):
  path=route.request.url.split('/api/')[-1].split('?')[0];method=route.request.method;reads[(method,path)]+=1
  data=[];code=200
  if path=='monitor':data={'monitors':[],'incidents':[],'unread_count':0,'runner':None}
  elif path=='workspace-summary':data={'counts':{'total':0},'unread_count':0}
  elif path=='websites':summary_urls.append(route.request.url);data={'items':[site],'next_cursor':None}
  elif path=='websites/1':data=site
  elif path=='operations/overview':data={'enabled':True,'counts':[{'status':'dead','n':1}],'states':[{'name':'scheduler','last_completed_at':'2026-12-04T10:00:00Z','last_error':None}],'incidents':[{'id':'one','severity':'critical','dedupe_key':'system:queue_backlog','opened_at':'2026-12-04T10:00:00Z','resolved_at':None}],'jobs':[{'id':job_id,'type':'domain_check','status':'dead','created_at':'2026-12-04T10:00:00Z','last_error':'network_error'}]}
  elif path=='jobs/'+job_id+'/retry':data={'job_id':job_id,'state':'queued'};code=202
  elif path=='jobs/'+job_id:data={'state':'succeeded' if state['complete'] else 'running','result':{'status':'在线'}}
  route.fulfill(status=code,json={'status':code,'data':data})
 page.route(origin+'/api/**',handle)
 page.goto(origin+'/monitor')
 expect(page.get_by_text('系统运行状态',exact=True)).to_be_visible()
 assert reads[('GET','operations/overview')]==0
 page.get_by_text('系统运行状态',exact=True).click()
 expect(page.get_by_text('critical · system:queue_backlog',exact=False)).to_be_visible()
 panel=page.locator('details').filter(has=page.get_by_text('系统运行状态',exact=True))
 panel.get_by_role('button',name='重试',exact=True).click()
 page.wait_for_function("document.body.innerText.includes('system:queue_backlog')")
 page.wait_for_timeout(800)
 page.evaluate("window.fixtureVisible=false;document.dispatchEvent(new Event('visibilitychange'))")
 page.wait_for_timeout(2400);count=reads[('GET','jobs/'+job_id)]
 page.wait_for_timeout(2400)
 assert reads[('GET','jobs/'+job_id)]==count,'hidden page polled task status'
 assert reads[('POST','jobs/'+job_id+'/retry')]==1
 state['complete']=True
 page.evaluate("window.fixtureVisible=true;document.dispatchEvent(new Event('visibilitychange'))")
 expect(page.get_by_text('重试已完成',exact=True)).to_be_visible(timeout=10000)
 assert reads[('POST','jobs/'+job_id+'/retry')]==1
 page.goto(origin+'/home')
 page.get_by_role('button',name='Summary fixture',exact=True).click()
 dialog=page.get_by_role('dialog',name='Summary fixture',exact=True)
 expect(dialog).to_be_visible()
 assert summary_urls and all('view=summary' in url for url in summary_urls)
 assert reads[('GET','websites/1')]==0,'detail was prefetched before its section opened'
 dialog.get_by_role('tab',name='域名',exact=True).click()
 expect(dialog.get_by_text('Fixture registrar',exact=False)).to_be_visible()
 assert reads[('GET','websites/1')]==1
 dialog.get_by_role('tab',name='基本资料',exact=True).click()
 dialog.get_by_role('tab',name='域名',exact=True).click()
 assert reads[('GET','websites/1')]==1,'five-minute detail cache was bypassed'
 assert not errors,errors
 browser.close()
print('PASS: lazy operations panel, safe incident text, one retry write, hidden polling paused, foreground result, summary projection and lazy cached detail')
