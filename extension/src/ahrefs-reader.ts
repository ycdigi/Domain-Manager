// Injected into the user-opened dashboard. Reads rendered DOM only, never cookies or hidden state.
export function readAhrefsPage(){
 if(location.origin!=='https://app.ahrefs.com'||location.pathname!=='/dashboard')return {error:'请在 Ahrefs Dashboard 概览页读取'}
 const count=(text:string|undefined,integer=true)=>{
  const match=String(text||'').trim().replace(/,/g,'').match(/^(\d+(?:\.\d+)?)([KMB])?$/i)
  if(!match)return null
  const value=Number(match[1])*({K:1e3,M:1e6,B:1e9}[match[2]?.toUpperCase() as 'K']||1)
  return Number.isFinite(value)&&(!integer||Number.isSafeInteger(value))&&value>=0?value:null
 }
 const items:any[]=[],skipped:any[]=[],seen=new Set<string>(),captured_at=new Date().toISOString()
 for(const heading of document.querySelectorAll('h3')){
  const link=heading.querySelector('a[href*="/site-explorer/overview?"]') as HTMLAnchorElement|null
  if(!link)continue
  const url=new URL(link.href),target=url.searchParams.get('target')||''
  let host:string
  try{const parsed=new URL('https://'+target);if(parsed.pathname!=='/'||parsed.search||parsed.hash||parsed.username||parsed.port)throw new Error();host=parsed.hostname.toLowerCase()}catch{skipped.push({domain:target,reason:'不是整域名项目'});continue}
  if(url.searchParams.get('mode')!=='subdomains'||url.searchParams.get('volume_type')!=='monthly'){skipped.push({domain:host,reason:'统计口径不匹配'});continue}
  let card:HTMLElement|null=heading
  while(card&&!card.querySelector('[id="test-OrgKeywordsCurrent"]')&&!card.querySelector('a[href*="/site-explorer/organic-keywords?"]'))card=card.parentElement
  if(!card||card.querySelectorAll('h3').length!==1){skipped.push({domain:host,reason:'项目结构未识别'});continue}
  const read=(id:string,integer=true)=>count((card!.querySelector(`[id="${id}"]`) as HTMLElement|null)?.innerText,integer)
  const metrics={dr:read('test-DomainRatingCurrent',false),referring_domains:read('test-RefDomainsCurrent'),organic_traffic:read('test-OrgTrafficCurrent'),organic_keywords:read('test-OrgKeywordsCurrent'),health_score:null as number|null,crawl_status:null as string|null}
  if([metrics.dr,metrics.referring_domains,metrics.organic_traffic,metrics.organic_keywords].some(value=>value===null)){skipped.push({domain:host,reason:'核心指标未加载'});continue}
  const health=card.querySelector('[id="test-HealthScore"]') as HTMLElement|null
  if(health){const text=health.innerText;metrics.crawl_status=text.includes('Crawl failed')?'Crawl failed':text.includes('Crawl error')?'Crawl error':null
   if(!metrics.crawl_status){const score=Array.from(health.querySelectorAll('a')).map(a=>count(a.innerText)).find(value=>value!==null&&value<=100);metrics.health_score=score??null}
  }
  if(seen.has(host)){skipped.push({domain:host,reason:'同域名项目重复'});continue}seen.add(host)
  items.push({domain:host,metrics,captured_at})
 }
 return {items,skipped,source_url:location.href,captured_at}
}
