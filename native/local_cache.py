#!/usr/bin/env python3
"""Chrome native host. All profiles share one protected SQLite cache; no TCP listener."""
import contextlib
from business_replica import Replica
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HOST = 'com.domain_manager.cache'
MAX_BYTES = 16 * 1024 * 1024
CACHE_BYTES = 64 * 1024 * 1024

class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self, req, fp, code, msg, headers, newurl):
  return None

def remote_request(origin, path, token, method, body):
 request = urllib.request.Request(origin + path, data=body.encode() if body is not None else None,
  headers={'Authorization':'Bearer '+token,'Content-Type':'application/json','User-Agent':'DomainManagerLocalCache/1.0'}, method=method)
 try:
  response = urllib.request.build_opener(NoRedirect).open(request, timeout=20)
 except urllib.error.HTTPError as error:
  response = error
 with response:
  data = response.read(MAX_BYTES + 1)
  if len(data) > MAX_BYTES: raise ValueError('响应超过本机服务的 16 MB 上限')
  text = data.decode('utf-8')
  if 'application/json' not in response.headers.get('Content-Type',''):
   raise ValueError('服务未返回 JSON，请更新配套网站服务')
  json.loads(text)
  return {'status':response.code,'body':text}

def cache_ttl(path):
 parsed = urllib.parse.urlsplit(path)
 if re.search(r'credentials|backups?|export|/copy(?:/|$)|/income(?:/|$)|^/api/finance', parsed.path): return 0
 # Explicit public business-data endpoints only; unknown future endpoints are fresh reads.
 if not re.fullmatch(r'/api/(?:websites(?:/\d+(?:/(?:gsc-queries|top-pages|extension-context|site-search|ahrefs-keywords(?:/\d+)?|keyword-reports/\d+|articles(?:/\d+)?|tasks|work-records|monitor|operations|ai-notes))?)?|domains|domain-seo|keywords|articles(?:/\d+)?|prompts(?:/\d+)?|prompt-categories|extension-catalog|website-management|gsc/accounts|resources(?:/accounts|/links|/account-links)?|adsense/accounts|notifications|workspace-summary|work-queue|batches(?:/\d+(?:/members)?)?|monitor)', parsed.path): return 0
 return 60 if parsed.path == '/api/monitor' else 300

class CacheService:
 def __init__(self, directory, origins, remote=remote_request, clock=time.time):
  self.directory=Path(directory); self.origins=set(origins); self.remote=remote; self.clock=clock
  self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
  os.chmod(self.directory,0o700)
 @contextlib.contextmanager
 def locked(self, shared=False, key=None):
  # Reads share the global fence; a per-path lock coalesces misses without
  # blocking unrelated IO. Writes exclusively fence all reads before invalidation.
  with open(self.directory/'cache.lock','a') as lock:
   os.chmod(lock.name,0o600)
   request_lock=None
   if key is not None:
    request_lock=open(self.directory/('request-'+str(int(hashlib.sha256(key.encode()).hexdigest(),16)%64)+'.lock'),'a')
    os.chmod(request_lock.name,0o600)
   deadline=time.monotonic()+45
   if request_lock is not None:
    while True:
     try:fcntl.flock(request_lock,fcntl.LOCK_EX|fcntl.LOCK_NB);break
     except BlockingIOError:
      if time.monotonic()>deadline:request_lock.close();raise TimeoutError('本机缓存繁忙，请稍后重试')
      time.sleep(.025)
   while True:
    try: fcntl.flock(lock,(fcntl.LOCK_SH if shared else fcntl.LOCK_EX)|fcntl.LOCK_NB); break
    except BlockingIOError:
     if time.monotonic()>deadline:
      if request_lock is not None:request_lock.close()
      raise TimeoutError('本机缓存繁忙，请稍后重试')
     time.sleep(.025)
   try:
    with contextlib.closing(sqlite3.connect(self.directory/'cache.sqlite3')) as db:
     os.chmod(self.directory/'cache.sqlite3',0o600)
     db.executescript('''CREATE TABLE IF NOT EXISTS sessions (origin TEXT, token_hash TEXT, workspace TEXT, expires REAL, PRIMARY KEY(origin,token_hash));
     CREATE TABLE IF NOT EXISTS cache (workspace TEXT, path TEXT, status INTEGER, body TEXT, saved REAL, PRIMARY KEY(workspace,path));
     CREATE TABLE IF NOT EXISTS revoked_sessions(origin TEXT,token_hash TEXT,PRIMARY KEY(origin,token_hash));
     CREATE TABLE IF NOT EXISTS replica_sessions(origin TEXT,token_hash TEXT,workspace TEXT,PRIMARY KEY(origin,token_hash));
     CREATE TABLE IF NOT EXISTS notification_claims (workspace TEXT, event TEXT, saved REAL, PRIMARY KEY(workspace,event));
     CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires);
     CREATE INDEX IF NOT EXISTS idx_cache_saved ON cache(saved);''')
     yield db
   finally:
    fcntl.flock(lock,fcntl.LOCK_UN)
    if request_lock is not None:request_lock.close()
 def handle(self, message):
  if message == {'type':'status'}: return {'available':True,'version':3}
  origin=message.get('origin'); path=message.get('path',''); token=message.get('token',''); method=message.get('method','GET')
  if origin not in self.origins: raise ValueError('本机服务未授权此工作区地址')
  decoded=urllib.parse.unquote(path)
  if not path.startswith('/api/') or any(c in decoded for c in ['\\','\r','\n','#']) or '..' in decoded.split('/') or len(path)>8192:
   raise ValueError('接口路径无效')
  if method not in ['GET','POST','PUT','PATCH','DELETE'] or not isinstance(token,str) or not 1<=len(token)<=8192 or '\n' in token or '\r' in token:
   raise ValueError('请求格式无效')
  body=message.get('body')
  if body is not None and (not isinstance(body,str) or len(body.encode())>MAX_BYTES): raise ValueError('请求正文无效或过大')
  if method=='GET' and body is not None: raise ValueError('GET 不接受正文')
  replica_op=message.get('replica')
  if replica_op is not None and (path!='/api/business-sync' or method!='GET' or replica_op not in ['status','sync','query','forget','gsc-read','gsc-save']):raise ValueError('副本操作无效')
  claim=message.get('claim')
  if claim is not None and (path!='/api/notifications' or method!='GET' or not isinstance(claim,list) or len(claim)>100 or any(not isinstance(key,str) or not 1<=len(key)<=200 for key in claim)):
   raise ValueError('通知标识无效')
  shared=replica_op is None and claim is None and method=='GET' and not message.get('invalidate') and not re.fullmatch(r'/api/jobs/[a-f0-9-]{36}',path)
  with self.locked(shared=shared,key=(origin+'|'+path) if shared else None) as db:
   now=self.clock(); digest=hashlib.sha256(token.encode()).hexdigest()
   if replica_op is not None:
    digest=hashlib.sha256(token.encode()).hexdigest()
    if db.execute('SELECT 1 FROM revoked_sessions WHERE origin=? AND token_hash=?',(origin,digest)).fetchone():raise ValueError('会话已退出，请重新登录')
    known=db.execute('SELECT workspace FROM replica_sessions WHERE origin=? AND token_hash=?',(origin,digest)).fetchone()
    if replica_op=='forget':
     db.execute('INSERT OR IGNORE INTO revoked_sessions VALUES(?,?)',(origin,digest))
     db.execute('DELETE FROM replica_sessions WHERE origin=? AND token_hash=?',(origin,digest));db.execute('DELETE FROM sessions WHERE origin=? AND token_hash=?',(origin,digest));db.commit();return {'forgotten':True}
    if not known:
     session=self.remote(origin,'/api/local-cache-session',token,'GET',None)
     if session['status']!=200:raise ValueError('请联网登录后建立本地副本')
     owner=json.loads(session['body']).get('data',{}).get('workspace')
     if not isinstance(owner,str) or not owner:raise ValueError('工作区身份无效')
     workspace=origin+'|'+owner
     db.execute('INSERT OR REPLACE INTO replica_sessions VALUES(?,?,?)',(origin,digest,workspace));db.commit()
    else:workspace=known[0]
    def fetch_replica(path):
     result=self.remote(origin,path,token,'GET',None)
     if result['status']==401:
      db.execute('DELETE FROM replica_sessions WHERE origin=? AND token_hash=?',(origin,digest));db.commit();raise ValueError('登录已失效，请重新登录')
     if result['status']==409:raise ValueError('sync version changed')
     payload=json.loads(result['body'])
     if result['status']!=200 or payload.get('status')!=200:raise ValueError('完整副本同步接口不可用，请检查服务版本')
     return payload['data']
    replica=Replica(self.directory/('business-'+hashlib.sha256(workspace.encode()).hexdigest()+'.sqlite3'),fetch_replica,self.clock)
    if replica_op in ['gsc-read','gsc-save']:
     db.execute('CREATE TABLE IF NOT EXISTS local_gsc(workspace TEXT,website_id INTEGER,body TEXT,saved REAL,PRIMARY KEY(workspace,website_id))')
     db.execute('DELETE FROM local_gsc WHERE saved<?',(self.clock()-180*86400,))
     if replica_op=='gsc-save':
      site=message.get('websiteId');snapshot=message.get('snapshot')
      if not isinstance(site,int) or site<1 or not isinstance(snapshot,dict) or len(json.dumps(snapshot))>1000000:raise ValueError('本地 GSC 格式无效')
      previous=db.execute('SELECT saved FROM local_gsc WHERE workspace=? AND website_id=?',(workspace,site)).fetchone()
      if previous and self.clock()-previous[0]<86400:return {'saved':False,'savedAt':previous[0]}
      db.execute('INSERT OR REPLACE INTO local_gsc VALUES(?,?,?,?)',(workspace,site,json.dumps(snapshot),self.clock()));db.commit();return {'saved':True,'savedAt':self.clock()}
     rows=db.execute('SELECT website_id,body,saved FROM local_gsc WHERE workspace=?',(workspace,)).fetchall();db.commit()
     return {'items':[{'websiteId':r[0],'snapshot':json.loads(r[1]),'savedAt':r[2]} for r in rows]}
    if replica_op=='status':return replica.status()
    if replica_op=='query':
     queries=message.get('queries')
     if not isinstance(queries,list) or not 1<=len(queries)<=50:raise ValueError('查询批次无效')
     return {'batches':[replica.query(q.get('sql'),q.get('params',[]),message.get('generation')) for q in queries]}

    try:return replica.sync(bool(message.get('force')))
    except Exception as error:
     if str(error)=='sync version changed':replica.reset_pending()
     replica.fail(error);raise
   identity=db.execute('SELECT workspace FROM sessions WHERE origin=? AND token_hash=? AND expires>?',(origin,digest,now)).fetchone()
   if message.get('localOnly') and not identity: return {'status':204,'body':''}
   if not identity or message.get('force'):
    session=self.remote(origin,'/api/local-cache-session',token,'GET',None)
    if session['status']!=200:
     db.execute('DELETE FROM sessions WHERE origin=? AND token_hash=?',(origin,digest)); db.commit(); return session
    data=json.loads(session['body']).get('data')
    if not isinstance(data,dict) or not isinstance(data.get('workspace'),str) or not data['workspace']:
     raise ValueError('服务尚未支持本机共享缓存，请先更新网站服务')
    workspace=origin+'|'+data['workspace']
    db.execute('INSERT OR REPLACE INTO sessions VALUES(?,?,?,?)',(origin,digest,workspace,now+300))
   else: workspace=identity[0]
   db.execute('DELETE FROM sessions WHERE expires<=?',(now,))
   db.execute('DELETE FROM cache WHERE saved<?',(now-86400,))
   db.commit()
   if message.get('invalidate'):
    replica_path=self.directory/('business-'+hashlib.sha256(workspace.encode()).hexdigest()+'.sqlite3')
    if replica_path.exists():Replica(replica_path,None,self.clock).dirty()
    db.execute('DELETE FROM cache WHERE workspace=?',(workspace,)); db.commit(); return {'status':200,'body':'{"status":200,"data":null}'}
   if claim is not None:
    db.execute('DELETE FROM notification_claims WHERE saved<?',(now-180*86400,))
    claimed=[]
    for key in claim:
     if db.execute('INSERT OR IGNORE INTO notification_claims VALUES(?,?,?)',(workspace,key,now)).rowcount: claimed.append(key)
    db.commit()
    return {'claimed':claimed}
   ttl=cache_ttl(path) if method=='GET' else 0
   if ttl and not message.get('force'):
    cached=db.execute('SELECT status,body FROM cache WHERE workspace=? AND path=? AND saved>?',(workspace,path,now-ttl)).fetchone()
    if cached: return {'status':cached[0],'body':cached[1],'cached':True}
   if message.get('localOnly'): return {'status':204,'body':''}
   if method!='GET':
    replica_path=self.directory/('business-'+hashlib.sha256(workspace.encode()).hexdigest()+'.sqlite3')
    if replica_path.exists():Replica(replica_path,None,self.clock).dirty()
    # Invalidate before dispatch, including ambiguous network failures. Never replay writes.
    db.execute('DELETE FROM cache WHERE workspace=?',(workspace,)); db.commit()
   response=self.remote(origin,path,token,method,body)
   if method=='GET' and re.fullmatch(r'/api/jobs/[a-f0-9-]{36}',path) and response['status']==200:
    task=json.loads(response['body']).get('data')
    if isinstance(task,dict) and task.get('state')=='succeeded':
     db.execute('DELETE FROM cache WHERE workspace=?',(workspace,));db.commit()
   if response['status']==401:
    db.execute('DELETE FROM sessions WHERE origin=? AND token_hash=?',(origin,digest)); db.commit()
   if ttl and response['status']==200 and json.loads(response['body']).get('status',200)<400:
    size=len(response['body'].encode())
    while (db.execute('SELECT COALESCE(SUM(length(CAST(body AS BLOB))),0) FROM cache').fetchone()[0]+size)>CACHE_BYTES:
     db.execute('DELETE FROM cache WHERE rowid=(SELECT rowid FROM cache ORDER BY saved LIMIT 1)')
    db.execute('INSERT OR REPLACE INTO cache VALUES(?,?,?,?,?)',(workspace,path,response['status'],response['body'],self.clock())); db.commit()
   return response

def read_exact(stream, size):
 data=b''
 while len(data)<size:
  part=stream.read(size-len(data))
  if not part: raise EOFError('Native message ended early')
  data+=part
 return data

def emit(value):
 data=json.dumps(value,ensure_ascii=True,separators=(',',':')).encode()
 sys.stdout.buffer.write(struct.pack('=I',len(data))+data); sys.stdout.buffer.flush()

def main():
 directory=Path.home()/'Library/Application Support/Domain Manager'
 if sys.platform!='darwin': directory=Path.home()/'.local/share/domain-manager'
 config=json.loads((directory/'config.json').read_text())
 try:
  size=struct.unpack('=I',read_exact(sys.stdin.buffer,4))[0]
  if size>MAX_BYTES: raise ValueError('请求过大')
  message=json.loads(read_exact(sys.stdin.buffer,size))
  result=CacheService(directory,config['origins']).handle(message)
  # Native host -> Chrome messages must each stay below 1 MB.
  text=json.dumps(result,ensure_ascii=True,separators=(',',':'))
  for offset in range(0,len(text),128*1024): emit({'chunk':text[offset:offset+128*1024]})
  emit({'done':True})
 except Exception as error: emit({'error':str(error)})

if __name__=='__main__': main()
