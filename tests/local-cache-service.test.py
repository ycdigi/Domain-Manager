import sys
sys.dont_write_bytecode = True
sys.path.insert(0,str(__import__('pathlib').Path(__file__).parents[1]/'native'))
import importlib.util
import json
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
spec = importlib.util.spec_from_file_location('local_cache', Path(__file__).parents[1] / 'native/local_cache.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SharedCacheTests(unittest.TestCase):
 def setUp(self):
  self.temp = tempfile.TemporaryDirectory()
  self.calls = []
  self.value = 1
  self.now = 1000
  self.guard = threading.Lock()
  def remote(origin, path, token, method, body):
   with self.guard: self.calls.append((path, token, method))
   if path == '/api/local-cache-session':
    return {'status': 200 if token != 'bad' else 401, 'body': json.dumps({'status':200 if token != 'bad' else 401,'data':{'workspace':'one' if token != 'other' else 'two'}})}
   time.sleep(.02)
   return {'status':200,'body':json.dumps({'status':200,'data':self.value})}
  self.remote = remote
 def tearDown(self): self.temp.cleanup()
 def service(self): return module.CacheService(Path(self.temp.name), ['https://example.test'], self.remote, lambda:self.now)
 def request(self, token='profile-one', **changes):
  return {'origin':'https://example.test','path':'/api/websites','method':'GET','token':token, **changes}
 def test_notification_claim_is_atomic_across_profiles_and_workspace_scoped(self):
  def claim(token):return self.service().handle(self.request(token,path='/api/notifications',claim=['incident:x:open']))
  with ThreadPoolExecutor(2) as executor: results=list(executor.map(claim,['profile-one','profile-two']))
  self.assertEqual(sum(len(r['claimed']) for r in results),1)
  self.assertEqual(claim('other')['claimed'],['incident:x:open'])
  self.assertEqual(sum(p=='/api/notifications' for p,_,_ in self.calls),0)
 def test_replica_identity_persists_offline_and_logout_revokes_access(self):
  service=self.service()
  request=self.request(path='/api/business-sync',replica='status')
  self.assertFalse(service.handle(request)['available'])
  service.remote=lambda *args:(_ for _ in ()).throw(TimeoutError('offline'))
  self.assertFalse(service.handle(request)['available'])
  self.assertTrue(service.handle({**request,'replica':'forget'})['forgotten'])
  with self.assertRaisesRegex(ValueError,'退出'):service.handle(request)
 def test_local_gsc_is_shared_and_limited_to_once_per_24_hours(self):
  service=self.service();base=self.request(path='/api/business-sync',replica='gsc-save',websiteId=1,snapshot={'gsc':{'summary':{'clicks':1}}})
  self.assertTrue(service.handle(base)['saved'])
  self.assertFalse(service.handle({**base,'token':'profile-two'})['saved'])
  result=service.handle(self.request('profile-two',path='/api/business-sync',replica='gsc-read'))
  self.assertEqual(result['items'][0]['websiteId'],1)
  self.now+=86400;self.assertTrue(service.handle(base)['saved'])
  self.assertFalse(any(path!='/api/local-cache-session' for path,_,_ in self.calls))
 def test_profiles_share_one_database_and_one_concurrent_read(self):
  with ThreadPoolExecutor(2) as executor:
   results=list(executor.map(lambda token:self.service().handle(self.request(token)), ['profile-one','profile-two']))
  self.assertEqual([json.loads(r['body'])['data'] for r in results],[1,1])
  self.assertEqual(sum(p=='/api/websites' for p,_,_ in self.calls),1)
  self.assertEqual(len(list(Path(self.temp.name).glob('*.sqlite3'))),1)
 def test_invalid_session_never_receives_another_profiles_cache(self):
  self.service().handle(self.request())
  self.assertEqual(self.service().handle(self.request('bad'))['status'],401)
  self.service().handle(self.request('other'))
  self.assertEqual(sum(p=='/api/websites' for p,_,_ in self.calls),2)
 def test_writes_invalidate_other_profiles_and_force_refresh_bypasses_cache(self):
  service=self.service();service.handle(self.request());self.value=2
  service.handle(self.request('profile-two',method='PATCH',path='/api/websites/1',body='{}'))
  self.assertEqual(json.loads(service.handle(self.request())['body'])['data'],2)
  self.value=3
  self.assertEqual(json.loads(service.handle(self.request(force=True))['body'])['data'],3)
 def test_secrets_and_finance_are_never_cached(self):
  for path in ['/api/resources/credentials/1','/api/adsense/income?account_id=1']:
   for _ in range(2):self.service().handle(self.request(path=path))
   self.assertEqual(sum(p==path for p,_,_ in self.calls),2)
 def test_rejects_unapproved_origins_and_unsafe_paths(self):
  for changes in [{'origin':'https://evil.test'},{'path':'//evil.test/api/websites'},{'path':'/api/../secret'},{'path':'/api/%2e%2e/secret'}]:
   with self.assertRaises(ValueError):self.service().handle(self.request(**changes))
  self.assertEqual(self.calls,[])
 def test_local_only_does_not_authorize_or_fetch_when_missing(self):
  result=self.service().handle(self.request(localOnly=True))
  self.assertEqual(result['status'],204)
  self.assertEqual(self.calls,[])
  self.service().handle(self.request())
  count=len(self.calls)
  self.assertEqual(self.service().handle(self.request(localOnly=True))['status'],200)
  self.assertEqual(len(self.calls),count)
 def test_failed_write_cannot_resurrect_old_cache(self):
  service=self.service();service.handle(self.request())
  original=service.remote
  def failing(origin,path,token,method,body):
   if method!='GET': raise TimeoutError('ambiguous write')
   return original(origin,path,token,method,body)
  service.remote=failing
  with self.assertRaises(TimeoutError):service.handle(self.request(method='PATCH',path='/api/websites/1',body='{}'))
  self.value=9
  self.assertEqual(json.loads(service.handle(self.request())['body'])['data'],9)
 def test_expiry_and_bounded_disk_storage(self):
  service=self.service();service.handle(self.request());self.now+=301;self.value=4
  self.assertEqual(json.loads(service.handle(self.request())['body'])['data'],4)
  self.assertNotIn('profile-one',(Path(self.temp.name)/'cache.sqlite3').read_bytes().decode('latin1'))

 def test_unrelated_cache_reads_do_not_wait_for_a_slow_remote_path(self):
  started=threading.Event(); release=threading.Event();finished=threading.Event()
  original=self.remote
  def remote(origin,path,token,method,body):
   if path=='/api/websites':started.set();release.wait(3)
   return original(origin,path,token,method,body)
  self.remote=remote
  with ThreadPoolExecutor(2) as executor:
   first=executor.submit(self.service().handle,self.request())
   self.assertTrue(started.wait(1))
   second=executor.submit(self.service().handle,self.request(path='/api/prompts'))
   second.add_done_callback(lambda future:finished.set())
   completed=finished.wait(1)
   release.set();first.result();second.result()
  self.assertTrue(completed,'unrelated GET was serialized behind external IO')

 def test_completed_async_task_invalidates_values_read_while_it_was_running(self):
  original=self.remote
  def remote(origin,path,token,method,body):
   if path=='/api/jobs/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':return {'status':200,'body':json.dumps({'status':200,'data':{'state':'succeeded','result':{'saved':True}}})}
   return original(origin,path,token,method,body)
  self.remote=remote;service=self.service()
  service.handle(self.request())
  self.value=9
  service.handle(self.request(path='/api/jobs/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))
  self.assertEqual(json.loads(service.handle(self.request())['body'])['data'],9)

if __name__=='__main__': unittest.main()
