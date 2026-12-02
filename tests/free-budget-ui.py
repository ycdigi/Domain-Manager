"""Cache, visibility, six-window coordination and save receipts using the real frontend."""
import base64, json
from collections import Counter
from playwright.sync_api import sync_playwright, expect
site=dict(id=1,name='Budget site',stage='验证',lifecycle='active',ownership='自营网站',platform='Astro',priority_order=0,next_action_status='待做',adsense_connected='未知',gsc_connected='未知',domains=[])
reads=Counter();errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 context=browser.new_context(viewport=dict(width=1440,height=900))
 token=base64.b64encode(json.dumps({'token':'free-budget-fixture'}).encode()).decode()
 context.add_init_script(f"if(!sessionStorage.getItem('budget-auth-initialized')){{sessionStorage.setItem('budget-auth-initialized','yes');if(!localStorage.getItem('auth_token'))localStorage.setItem('auth_token',{json.dumps(token)})}}")
 def route(r):
  path=r.request.url.split('/api/')[-1].split('?')[0]
  reads[(r.request.method,path)]+=1
  data=[]
  if path=='workspace-summary':data=dict(unread_count=0,counts=dict(monitor=0,next_action=0,task=0,batch=0,total=0),generated_at='2026-12-02T00:00:00Z')
  elif path=='websites':data=[site]
  elif path=='websites/1':site.update(r.request.post_data_json);data=site
  r.fulfill(json=dict(status=200,message='成功',data=data))
 context.route('http://127.0.0.1:5173/api/**',route)
 pages=[]
 for i in range(6):
  page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.clock.install(time=1796169600000)
  page.goto('http://127.0.0.1:5173/home');expect(page.get_by_role('button',name='Budget site',exact=True)).to_be_visible();pages.append(page)
 assert reads[('GET','workspace-summary')]==1,reads
 assert reads[('GET','websites')]==1,reads
 assert reads[('GET','monitor')]==reads[('GET','work-queue')]==0,reads
 for page in pages:
  page.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'))")
 before=reads.copy()
 for page in pages:page.clock.fast_forward(1200000)
 assert reads==before,('hidden page polled',reads,before)
 page=pages[0]
 page.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'))")
 page.wait_for_timeout(100)
 assert reads[('GET','websites')]==2,reads
 assert reads[('GET','workspace-summary')]==2,reads
 before=reads.copy();page.get_by_role('textbox',name='搜索网站或域名',exact=True).fill('Budget');page.wait_for_timeout(400)
 assert reads==before,('local filter fetched',reads,before)
 page.close();page=pages[1]
 page.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'))")
 page.clock.fast_forward(300001);page.wait_for_timeout(100)
 assert reads[('GET','websites')]==3,('takeover failed',reads)
 before=reads[('GET','websites')]
 result=page.evaluate("async()=>{const api=await import('/src/api/websites.ts');await api.updateWebsite(1,{name:'Saved locally'});return (await api.getWebsites())[0].name}")
 assert result=='Saved locally';assert reads[('GET','websites')]==before,reads
 page.evaluate("localStorage.removeItem('auth_token')")
 for other in pages[2:]:expect(other.get_by_role('heading',name='登录',exact=False)).to_be_visible()
 assert not errors,errors
 context.close();browser.close()
print('PASS: six windows, hidden polling, expiry, takeover, local filters, immediate save, logout isolation')
