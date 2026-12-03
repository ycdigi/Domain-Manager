export function readRenewalPage(){
 const selection=window.getSelection()?.toString()||''
 const result={title:document.title,url:location.href,text:selection,visible_text:document.body.innerText.slice(0,100000)}
 if(selection.trim())return result
 const values:string[]=[]
 for(const table of document.querySelectorAll('table,[role="table"],[role="grid"]')){
  if(!table.getClientRects().length)continue
  let columns:{domain:number;expiry:number}|null=null
  for(const row of table.querySelectorAll('tr,[role="row"]')){
   if(!row.getClientRects().length||row.closest('table,[role="table"],[role="grid"]')!==table)continue
   const cells=Array.from(row.querySelectorAll('th,td,[role="columnheader"],[role="cell"],[role="gridcell"]')).filter(cell=>cell.getClientRects().length).map(cell=>(cell as HTMLElement).innerText.replace(/\s+/g,' ').trim())
   const domain=cells.findIndex(cell=>/^(?:domains?(?:\s*\(\d+\))?|域名)\s*$/i.test(cell)),expiry=cells.findIndex(cell=>/^(?:expir(?:ation|y|es)(?:\s*date)?|到期(?:日期|时间)?)\s*[?？]?$/i.test(cell))
   if(domain>=0&&expiry>=0){columns={domain,expiry};continue}
   if(!columns)continue
   const names=[...new Set((cells[columns.domain]?.match(/\b[a-z0-9](?:[a-z0-9-]*\.)+[a-z]{2,}\b/gi)||[]).map(name=>name.toLowerCase()))]
   const date=cells[columns.expiry]
   if(names.length===1&&date)values.push(names[0]+'\t'+date)
  }
 }
 if(values.length)result.visible_text='Domain\tExpiration\n'+values.join('\n')
 return result
}
