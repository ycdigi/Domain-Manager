// A content token, not a timestamp: cosmetic DOM updates must not trigger new reads.
export function collectorRevision(kind:'gsc'|'ahrefs',result:any){
 const content=kind==='ahrefs'?{items:result.items?.map(({domain,metrics}:any)=>({domain,metrics})),skipped:result.skipped}:{pages:result.pages,daily:result.daily,gsc:result.gsc}
 const value=JSON.stringify(content);let hash=2166136261
 for(let index=0;index<value.length;index++)hash=Math.imul(hash^value.charCodeAt(index),16777619)
 return (hash>>>0).toString(36)
}
