// Read-only release check. An invalid bearer probes routing without database access.
const origin=new URL(process.argv[2]||'https://domain-manager-4j0.pages.dev').origin
const routes=[['/api/keywords',401],['/api/websites/1/keyword-reports/1',401],['/api/workspace-summary',401],['/api/extension-catalog?kind=domains',401],['/api/extension-catalog?kind=missing-github',401],['/api/websites?view=extension',401],['/api/prompts?view=extension-sync',401],['/api/websites/1/extension-context?view=gsc',401],['/api/websites/1/top-pages',401],['/api/domain-seo?ids=1',401],['/api/websites/1/site-search',401],['/api/websites/1/ahrefs-keywords',401],['/api/websites/1/ahrefs-keywords/1',401],['/api/articles',401],['/api/websites/1/articles',401],['/api/websites/1/articles/1',401],['/api/extension-route-probe-missing',404]]
let failures=0
for(const [path,status] of routes){
 try{
  const response=await fetch(origin+path,{headers:{Authorization:'Bearer invalid-release-route-probe'},redirect:'error',signal:AbortSignal.timeout(15000)})
  const type=response.headers.get('Content-Type')||'',json=type.includes('application/json')?await response.json():null
  const valid=response.status===status&&json&&typeof json.message==='string'
  if(!valid)failures++
  console.log(`${valid?'PASS':'FAIL'} ${path} · HTTP ${response.status} · ${type.split(';')[0]}`)
 }catch{failures++;console.log(`FAIL ${path} · 网络请求失败`)}
}
if(failures){console.error(`${failures} 项未通过：请确认配套 Pages Functions 已部署到此服务地址。`);process.exitCode=1}
