"""Durable business replica. Caller holds the workspace fence; no arbitrary page SQL."""
import json,sqlite3,os,re,uuid,contextlib
from datetime import datetime,timedelta,timezone
from pathlib import Path
TABLES=set('prompt_categories prompts websites domains website_search_snapshots domain_seo_snapshots website_income website_effort website_tasks website_click_snapshots website_top_page_snapshots gsc_accounts website_gsc_accounts website_work_records website_articles website_keyword_snapshots website_gsc_query_reports website_gsc_query_entries website_keyword_reports website_keyword_entries website_operations website_ai_notes website_ai_note_versions adsense_accounts adsense_income provider_accounts provider_resources website_resources website_accounts website_monitors website_monitor_checks website_monitor_incidents website_batches website_batch_members website_batch_reviews'.split())
def quote(name):
 if not isinstance(name,str) or not re.fullmatch('[a-z][a-z0-9_]*',name):raise ValueError('Invalid replica identifier')
 return '"'+name+'"'
def today(clock):return datetime.fromtimestamp(clock(),timezone(timedelta(hours=8))).date().isoformat()
class Replica:
 def __init__(self,path,remote,clock):self.path=Path(path);self.remote=remote;self.clock=clock
 @contextlib.contextmanager
 def connect(self):
  db=sqlite3.connect(self.path);os.chmod(self.path,0o600);db.row_factory=sqlite3.Row
  db.executescript('CREATE TABLE IF NOT EXISTS _replica_state(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE IF NOT EXISTS _replica_stage(name TEXT,rid INTEGER,body TEXT,PRIMARY KEY(name,rid));')
  try:
   with db:yield db
  finally:db.close()
 def get(self,db,key,default=None):
  row=db.execute('SELECT value FROM _replica_state WHERE key=?',(key,)).fetchone();return json.loads(row[0]) if row else default
 def put(self,db,key,value):db.execute('INSERT OR REPLACE INTO _replica_state VALUES(?,?)',(key,json.dumps(value)))
 def status(self):
  with self.connect() as db:
   return {'available':bool(self.get(db,'manifest')),'generation':self.get(db,'generation'),'checkedDay':self.get(db,'checkedDay'),'syncedAt':self.get(db,'syncedAt'),'dirty':self.get(db,'dirty',False),'pending':bool(self.get(db,'pending')),'error':self.get(db,'error',''),'retryAt':self.get(db,'retryAt',0),'tables':list(self.get(db,'manifest',{}).get('tables',{}))}
 def dirty(self):
  with self.connect() as db:self.put(db,'dirty',True);self.put(db,'checkedDay',None);self.put(db,'pending',None);db.execute('DELETE FROM _replica_stage')
 def fail(self,error):
  if str(error)=='同步暂未成功，请稍后或手动同步':return
  with self.connect() as db:self.put(db,'error',str(error));self.put(db,'retryAt',self.clock()+300)
 def validate(self,m):
  if m.get('protocol')!=3 or not isinstance(m.get('tables'),dict) or not m['tables']:raise ValueError('Unsupported replica protocol')
  for name,info in m['tables'].items():
   if name not in TABLES or not isinstance(info.get('version'),int) or info['version']<0:raise ValueError('Invalid business table')
   cols=info.get('columns');
   if not isinstance(cols,list) or not cols or len(cols)!=len(set(cols)):raise ValueError('Invalid columns')
   for kind in info.get('types',{}).values():
    if kind.upper() not in ['TEXT','INTEGER','REAL','DATETIME','NUMERIC','BLOB','']:raise ValueError('Invalid column type')
   for col in cols:
    quote(col)
    if col in ['ciphertext','password','token','secret']:raise ValueError('Credential column excluded')
 def reconcile(self,db,pending,latest):
  self.validate(latest)
  changed=[n for n,info in latest['tables'].items() if pending['manifest']['tables'].get(n)!=info]
  if not changed:raise ValueError('版本冲突但清单未更新，请稍后重试')
  rounds=pending.get('rechecks',0)+1
  if rounds>8:raise ValueError('云端持续变化，已保留下载进度，请稍后同步')
  for name in changed:db.execute('DELETE FROM _replica_stage WHERE name=?',(name,))
  remaining=list(dict.fromkeys(pending['remaining']+changed))
  if pending['remaining'] and pending['remaining'][0] in changed:pending['after']=0
  pending.update(manifest=latest,remaining=remaining,changed=list(dict.fromkeys(pending['changed']+changed)),rechecks=rounds)
  self.put(db,'pending',pending);db.commit()
  return {**self.status(),'complete':False}
 def sync(self,force=False):
  # At most one bounded remote page per call; progress survives Chrome/host restart.
  with self.connect() as db:
   if force:
    self.put(db,'retryAt',0)
    retry=self.get(db,'pending')
    if retry:retry['rechecks']=0;self.put(db,'pending',retry)
    db.commit()
   pending=self.get(db,'pending');active=self.get(db,'manifest',{'tables':{}})
   if not force and self.get(db,'retryAt',0)>self.clock():raise ValueError('同步暂未成功，请稍后或手动同步')
   if not pending and not force and not self.get(db,'dirty') and self.get(db,'checkedDay')==today(self.clock):return {**self.status(),'complete':True}
   if not pending:
    manifest=self.remote('/api/business-sync');self.validate(manifest)
    changed=[name for name,info in manifest['tables'].items() if active['tables'].get(name)!=info]
    if changed and self.get(db,'prunedRows',False):
     for table in ['website_keyword_reports','website_keyword_entries','website_gsc_query_reports','website_gsc_query_entries','website_keyword_snapshots','website_top_page_snapshots','domain_seo_snapshots','website_search_snapshots']:
      if table in manifest['tables'] and table not in changed:changed.append(table)
    if not changed:
     self.put(db,'checkedDay',today(self.clock));self.put(db,'dirty',False);self.put(db,'error','');self.put(db,'retryAt',0);db.commit();return {**self.status(),'complete':True}
    db.execute('DELETE FROM _replica_stage');pending={'manifest':manifest,'remaining':changed[:],'changed':changed,'after':0};self.put(db,'pending',pending);db.commit();return {**self.status(),'complete':False}
   if not pending['remaining']:
    self.put(db,'pending',None);db.execute('DELETE FROM _replica_stage');db.commit();return {**self.status(),'complete':False}
   name=pending['remaining'][0];version=pending['manifest']['tables'][name]['version'];after=pending['after']
   try:page=self.remote('/api/business-sync?table='+name+'&version='+str(version)+'&after='+str(after))
   except ValueError as error:
    if str(error)!='sync version changed':raise
    return self.reconcile(db,pending,self.remote('/api/business-sync'))
   if page.get('table')!=name or page.get('version')!=version or not isinstance(page.get('rows'),list):raise ValueError('Replica page mismatch')
   columns=pending['manifest']['tables'][name]['columns'];last=after
   for row in page['rows']:
    rid=row.get('_sync_rowid')
    if not isinstance(rid,int) or rid<=last or set(row)!=set(columns)|{'_sync_rowid'}:raise ValueError('Invalid replica row')
    if any(isinstance(v,(dict,list)) for v in row.values()):raise ValueError('Invalid SQLite value')
    db.execute('INSERT INTO _replica_stage VALUES(?,?,?)',(name,rid,json.dumps(row)));last=rid
   nxt=page.get('next')
   if nxt is not None and (not page['rows'] or nxt!=last):raise ValueError('Invalid replica cursor')
   if nxt is not None:pending['after']=nxt
   else:pending['remaining'].pop(0);pending['after']=0
   self.put(db,'pending',pending);db.commit()
   if pending['remaining']:return {**self.status(),'complete':False}
   # Validate every table version again before atomically replacing active tables.
   latest=self.remote('/api/business-sync');self.validate(latest)
   if latest!=pending['manifest']:
    return self.reconcile(db,pending,latest)
   manifest=pending['manifest'];changed=pending['changed']
   db.execute('BEGIN IMMEDIATE')
   for name in changed:
    cols=manifest['tables'][name]['columns'];db.execute('DROP TABLE IF EXISTS '+quote(name));db.execute('CREATE TABLE '+quote(name)+'('+','.join(quote(c)+' '+manifest['tables'][name].get('types',{}).get(c,'') for c in cols)+')')
    insert='INSERT INTO '+quote(name)+'(rowid,'+','.join(quote(c) for c in cols)+') VALUES('+','.join('?' for _ in range(len(cols)+1))+')'
    for row in db.execute('SELECT rid,body FROM _replica_stage WHERE name=? ORDER BY rid',(name,)):
     body=json.loads(row['body']);db.execute(insert,[row['rid']]+[body[c] for c in cols])
    for c in ['id','website_id','report_id','domain_id','task_id','keyword_key','account_id','note_id']:
     if c in cols:db.execute('CREATE INDEX '+quote('local_'+name+'_'+c)+' ON '+quote(name)+'('+quote(c)+')')
   for name,definition in manifest['tables'].items():
    for fk in definition.get('foreignKeys',[]):
     parent=fk['table'];column=fk['from'];target=fk['to']
     if parent not in manifest['tables'] or column not in definition['columns'] or target not in manifest['tables'][parent]['columns']:raise ValueError('Invalid relation')
     if db.execute('SELECT 1 FROM '+quote(name)+' c LEFT JOIN '+quote(parent)+' p ON c.'+quote(column)+'=p.'+quote(target)+' WHERE c.'+quote(column)+' IS NOT NULL AND p.'+quote(target)+' IS NULL LIMIT 1').fetchone():raise ValueError('Replica relation validation failed')
   self.put(db,'prunedDay',None);self.put(db,'prunedRows',False)
   self.put(db,'manifest',manifest);self.put(db,'generation',str(uuid.uuid4()));self.put(db,'checkedDay',today(self.clock));self.put(db,'syncedAt',datetime.fromtimestamp(self.clock(),timezone.utc).isoformat());self.put(db,'dirty',False);self.put(db,'pending',None);self.put(db,'error','');self.put(db,'retryAt',0);db.execute('DELETE FROM _replica_stage');db.commit()
   return {**self.status(),'complete':True}
 def reset_pending(self):
  with self.connect() as db:self.put(db,'pending',None);db.execute('DELETE FROM _replica_stage')
 def prune(self,db):
  day=today(self.clock);cutoff=(datetime.fromisoformat(day)-timedelta(days=179)).date().isoformat();manifest=self.get(db,'manifest',{}).get('tables',{})
  if self.get(db,'prunedDay')==day:return
  before=db.total_changes
  def delete(name,where,params=()):
   if name in manifest:db.execute('DELETE FROM '+quote(name)+' WHERE '+where,params)
  for name,col in [('website_keyword_snapshots','report_date'),('website_keyword_reports','report_date'),('website_gsc_query_reports','period_end'),('website_top_page_snapshots','recorded_date'),('domain_seo_snapshots','saved_at'),('website_search_snapshots','saved_at')]:delete(name,col+'<?',(cutoff,))
  if 'websites' in manifest:
   for name in ['website_keyword_snapshots','website_keyword_reports','website_gsc_query_reports','website_top_page_snapshots','website_search_snapshots']:
    delete(name,"website_id IN (SELECT id FROM websites WHERE stage='暂停' OR lifecycle='stopped')")
   if 'domains' in manifest:delete('domain_seo_snapshots',"domain_id IN (SELECT id FROM domains WHERE website_id IN (SELECT id FROM websites WHERE stage='暂停' OR lifecycle='stopped'))")
  for child,parent in [('website_keyword_entries','website_keyword_reports'),('website_gsc_query_entries','website_gsc_query_reports')]:
   if parent in manifest:delete(child,'report_id NOT IN (SELECT id FROM '+quote(parent)+')')
  if 'website_top_page_snapshots' in manifest:
   db.execute("UPDATE website_top_page_snapshots SET gsc_json=json_set(gsc_json,'$.daily',json(COALESCE((SELECT json_group_array(json(value)) FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')>=?),'[]'))) WHERE gsc_json IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(gsc_json,'$.daily') WHERE json_extract(value,'$.date')<?)",(cutoff,cutoff))
  if db.total_changes>before:self.put(db,'prunedRows',True)
  self.put(db,'prunedDay',day);db.commit()
 def query(self,sql,params,generation):
  if not isinstance(sql,str) or len(sql)>100000 or not isinstance(params,list) or not re.match(r'^\s*(SELECT|WITH)\b',sql,re.I):raise ValueError('Read-only query required')
  with self.connect() as db:
   if not self.get(db,'manifest') or self.get(db,'generation')!=generation or self.get(db,'dirty'):raise ValueError('本地副本已变化，请同步后刷新')
   self.prune(db)
   allowed=set(self.get(db,'manifest')['tables'])|{'json_each','json_tree'}
   def authorize(action,a,b,c,d):
    if action==sqlite3.SQLITE_READ:return sqlite3.SQLITE_OK if a in allowed else sqlite3.SQLITE_DENY
    if action==sqlite3.SQLITE_FUNCTION:return sqlite3.SQLITE_DENY if (b or '').lower() in ['load_extension','readfile','writefile'] else sqlite3.SQLITE_OK
    return sqlite3.SQLITE_OK if action in [sqlite3.SQLITE_SELECT,sqlite3.SQLITE_RECURSIVE] else sqlite3.SQLITE_DENY
   db.set_authorizer(authorize);steps=[0]
   def progress():steps[0]+=1;return 1 if steps[0]>10000 else 0
   db.set_progress_handler(progress,1000)
   rows=[dict(row) for row in db.execute(sql,params)]
   if len(json.dumps(rows).encode())>12*1024*1024:raise ValueError('本地查询结果过大，请缩小范围')
   return rows
