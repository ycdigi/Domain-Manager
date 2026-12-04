#!/bin/bash
set -eu
cd "$(dirname "$0")"
printf 'Chrome 插件 ID（chrome://extensions 中查看）：'
IFS= read -r extension_id
python3 - "$extension_id" <<'PY'
import json,os,pathlib,re,shlex,sys
extension_id=sys.argv[1]
if not re.fullmatch('[a-p]{32}',extension_id):raise SystemExit('插件 ID 无效，未修改安装')
base=pathlib.Path.home()/'Library/Application Support/Domain Manager'
hosts=pathlib.Path.home()/'Library/Application Support/Google/Chrome/NativeMessagingHosts'
base.mkdir(parents=True,exist_ok=True,mode=0o700);hosts.mkdir(parents=True,exist_ok=True)
os.chmod(base,0o700)
replica=base/'business_replica.py';replica.write_bytes(pathlib.Path('business_replica.py').read_bytes());replica.chmod(0o600)
source=base/'local_cache.py';source.write_bytes(pathlib.Path('local_cache.py').read_bytes());source.chmod(0o600)
launcher=base/'cache-host';launcher.write_text('#!/bin/sh\nexec '+shlex.quote(sys.executable)+' '+shlex.quote(str(source))+'\n');launcher.chmod(0o700)
config=base/'config.json'
if not config.exists():config.write_text(json.dumps({'origins':['https://domain-manager-4j0.pages.dev']}));config.chmod(0o600)
host=hosts/'com.domain_manager.cache.json'
old=json.loads(host.read_text()) if host.exists() else {}
origins=list(dict.fromkeys(old.get('allowed_origins',[])+['chrome-extension://'+extension_id+'/']))
host.write_text(json.dumps({'name':'com.domain_manager.cache','description':'Domain Manager shared local cache','path':str(launcher),'type':'stdio','allowed_origins':origins},indent=2));host.chmod(0o600)
print('安装完成。请重新加载插件和网站；原缓存与已授权插件均保留。')
PY
printf '按回车关闭。'
read -r _
