import sys,tempfile,json,unittest,sqlite3
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'native'))
from business_replica import Replica
class ReplicaTests(unittest.TestCase):
 def test_atomic_resume_delete_readonly_and_generation(self):
  with tempfile.TemporaryDirectory() as tmp:
   data={'protocol':3,'tables':{'websites':{'version':1,'columns':['id','name','stage','lifecycle']}}}
   calls=[]
   def remote(path):
    calls.append(path)
    if '?' not in path:return data
    return {'table':'websites','version':data['tables']['websites']['version'],'rows':[{'_sync_rowid':1,'id':1,'name':'One','stage':'增长','lifecycle':'active'}] if data['tables']['websites']['version']==1 else [],'next':None}
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000)
   while not r.sync()['complete']:pass
   state=r.status();self.assertEqual(r.query('SELECT name FROM websites',[],state['generation'])[0]['name'],'One')
   with self.assertRaises(Exception):r.query('DELETE FROM websites',[],state['generation'])
   with self.assertRaises(Exception):r.query('SELECT * FROM _replica_state',[],state['generation'])
   before=len(calls);self.assertTrue(r.sync()['complete']);self.assertEqual(len(calls),before)
   data['tables']['websites']['version']=2
   self.assertFalse(r.sync(force=True)['complete'])
   self.assertEqual(r.query('SELECT name FROM websites',[],state['generation'])[0]['name'],'One')
   while not r.sync()['complete']:pass
   self.assertEqual(r.query('SELECT * FROM websites',[],r.status()['generation']),[])
   with self.assertRaises(Exception):r.query('SELECT * FROM websites',[],state['generation'])
 def test_resume_pages_does_not_publish_partial_rows(self):
  with tempfile.TemporaryDirectory() as tmp:
   manifest={'protocol':3,'tables':{'websites':{'version':1,'columns':['id','name','stage','lifecycle']}}}
   calls=[];fail=[True]
   def remote(path):
    calls.append(path)
    if '?' not in path:return manifest
    if path.endswith('after=0'):return {'table':'websites','version':1,'rows':[{'_sync_rowid':1,'id':1,'name':'One','stage':'增长','lifecycle':'active'}],'next':1}
    if fail[0]:raise TimeoutError('offline')
    return {'table':'websites','version':1,'rows':[{'_sync_rowid':2,'id':2,'name':'Two','stage':'增长','lifecycle':'active'}],'next':None}
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000)
   r.sync();r.sync()
   with self.assertRaises(TimeoutError):r.sync()
   self.assertFalse(r.status()['available']);fail[0]=False
   self.assertTrue(r.sync()['complete']);self.assertEqual(len(r.query('SELECT * FROM websites',[],r.status()['generation'])),2)
   self.assertEqual(sum(path.endswith('after=0') for path in calls),1)
 def test_full_sync_rejects_broken_foreign_key_without_publishing(self):
  with tempfile.TemporaryDirectory() as tmp:
   manifest={'protocol':3,'tables':{'websites':{'version':1,'columns':['id','name','stage','lifecycle']},'website_articles':{'version':1,'columns':['id','website_id','title'],'foreignKeys':[{'from':'website_id','table':'websites','to':'id'}]}}}
   def remote(path):
    if '?' not in path:return manifest
    name='website_articles' if 'table=website_articles' in path else 'websites'
    return {'table':name,'version':1,'rows':[] if name=='websites' else [{'_sync_rowid':1,'id':1,'website_id':99,'title':'Orphan'}],'next':None}
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000);r.sync();r.sync()
   with self.assertRaisesRegex(ValueError,'relation'):r.sync()
   self.assertFalse(r.status()['available'])
 def test_manual_retry_clears_cooldown_for_following_pages(self):
  with tempfile.TemporaryDirectory() as tmp:
   def remote(path):
    if '?' not in path:return {'protocol':3,'tables':{'websites':{'version':1,'columns':['id','name','stage','lifecycle']}}}
    return {'table':'websites','version':1,'rows':[],'next':None}
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000);r.fail(TimeoutError('original timeout'))
   with self.assertRaises(Exception):r.sync()
   r.fail(ValueError('同步暂未成功，请稍后或手动同步'))
   self.assertEqual(r.status()['error'],'original timeout')
   self.assertFalse(r.sync(force=True)['complete'])
   self.assertTrue(r.sync()['complete'])
 def test_version_change_retries_only_changed_table(self):
  with tempfile.TemporaryDirectory() as tmp:
   versions={'websites':1,'prompts':1};calls=[];changed=[False]
   def remote(path):
    if '?' not in path:return {'protocol':3,'tables':{n:{'version':v,'columns':['id','name']} for n,v in versions.items()}}
    name='websites' if 'table=websites' in path else 'prompts';calls.append(name)
    if name=='prompts' and not changed[0]:versions[name]=2;changed[0]=True;raise ValueError('sync version changed')
    return {'table':name,'version':versions[name],'rows':[],'next':None}
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000)
   for _ in range(10):
    if r.sync()['complete']:break
   self.assertTrue(r.status()['available']);self.assertEqual(calls.count('websites'),1)
 def test_failed_sync_keeps_complete_replica(self):
  with tempfile.TemporaryDirectory() as tmp:
   def remote(path):raise TimeoutError('offline')
   r=Replica(Path(tmp)/'replica.sqlite3',remote,lambda:1000)
   with self.assertRaises(TimeoutError):r.sync()
   self.assertFalse(r.status()['available'])
if __name__=='__main__':unittest.main()
