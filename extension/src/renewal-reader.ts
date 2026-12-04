export function readRenewalPage(patterns:Array<{field:string;source:string}>){
 const selection=window.getSelection()?.toString()||''
 const result={title:document.title,url:location.href,text:selection,visible_text:document.body.innerText.slice(0,100000),table_text:''}
 const dynadot=location.hostname.replace(/^www\./,'')==='dynadot.com'&&location.pathname.startsWith('/account/domain/name/')
 const currencies=dynadot?[...new Set(Array.from(document.querySelectorAll('.translate-curr-text')).filter(node=>node.getClientRects().length).flatMap(node=>(node.textContent||'').match(/\b[A-Z]{3}\b/g)||[]))]:[]
 const currency=currencies.length===1?currencies[0]:''
 const values:string[]=[]
 for(const table of document.querySelectorAll('table,[role="table"],[role="grid"]')){
  if(!table.getClientRects().length)continue
  let domainColumn=-1,kept:number[]=[],keys:Array<string|undefined>=[],extras:string[]=[]
  for(const row of table.querySelectorAll('tr,[role="row"]')){
   if(!row.getClientRects().length||row.closest('table,[role="table"],[role="grid"]')!==table)continue
   const nodes=Array.from(row.querySelectorAll('th,td,[role="columnheader"],[role="cell"],[role="gridcell"]')).filter(cell=>cell.closest('tr,[role="row"]')===row)
   const cells=nodes.map(cell=>cell.getClientRects().length?(cell as HTMLElement).innerText.replace(/\s+/g,' ').trim():'')
   const mapped=cells.map(cell=>patterns.find(pattern=>new RegExp(pattern.source,'i').test(cell.trim().replace(/[?？:：↑↓\uE000-\uF8FF]/g,'').trim()))?.field),domain=mapped.indexOf('domain'),expiry=mapped.indexOf('expiry_date')
   if(domain>=0&&expiry>=0){
    domainColumn=domain;keys=mapped;kept=keys.flatMap((key,index)=>key?[index]:[])
    extras=[...(dynadot&&!keys.includes('registrar')?['Registrar']:[]),...(currency&&!keys.includes('renewal_currency')?['Currency']:[])]
    values.push([...kept.map(index=>cells[index]),...extras].join('\t'));continue
   }
   if(domainColumn<0)continue
   const names=[...new Set((cells[domainColumn]?.match(/\b[a-z0-9](?:[a-z0-9-]*\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)\b(?![a-z0-9-])/gi)||[]).map(name=>name.toLowerCase()))]
   if(names.length===1){
    const dns=keys.indexOf('dns_config'),dnsNode=nodes[dns]
    if(dnsNode&&/(?:\.{3,}|…)/.test(cells[dns]||'')){
     const full=[dnsNode,...dnsNode.querySelectorAll('[title],[aria-label]')].flatMap(node=>[node.getAttribute('title'),node.getAttribute('aria-label')]).find(value=>value&&!/(?:\.{3,}|…)/.test(value)&&/\b[a-z0-9-]+(?:\.[a-z0-9-]+){2,}\b/i.test(value))
     if(full)cells[dns]=full.replace(/\s+/g,' ').trim()
    }
    values.push([...kept.map(index=>cells[index]||''),...extras.map(label=>label==='Registrar'?'Dynadot':currency)].join('\t'))
   }
  }
 }
 if(values.length){result.table_text=values.join('\n');result.visible_text=result.table_text}
 return result
}
