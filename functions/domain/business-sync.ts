import schema from '../../shared/business-schema.json'
import {businessColumns,replicaProtocol,type SyncManifest} from '../../shared/business-sync'
import {legacyGithubToken} from '../../shared/github-token'
export async function syncManifest(db:D1Database):Promise<SyncManifest>{
 const rows=(await db.prepare('SELECT name,version FROM business_versions').all<{name:string;version:number}>()).results||[]
 return {protocol:replicaProtocol,tables:Object.fromEntries(Object.entries(businessColumns).map(([name,columns])=>{const version=rows.find(row=>row.name===name)?.version;if(version===undefined)throw Error('sync migration missing');const definition=schema[name as keyof typeof schema];return [name,{version,columns:[...columns],types:Object.fromEntries(columns.map(c=>[c,(definition.types as Record<string,string>)[c]])),foreignKeys:definition.foreignKeys.filter(fk=>columns.includes(fk.from)&&Object.prototype.hasOwnProperty.call(businessColumns,fk.table))}]}))}
}
export async function syncPage(db:D1Database,table:string,version:number,after:number){
 if(!Object.prototype.hasOwnProperty.call(businessColumns,table))throw Error('invalid table')
 if(!Number.isSafeInteger(version)||version<0||!Number.isSafeInteger(after)||after<0)throw Error('invalid cursor')
 const [state,result]=await db.batch([db.prepare('SELECT version FROM business_versions WHERE name=?').bind(table),db.prepare(`SELECT rowid AS _sync_rowid,${businessColumns[table].map(c=>'"'+c+'"').join(',')} FROM "${table}" WHERE rowid>? ORDER BY rowid LIMIT 100`).bind(after)])
 if((state.results?.[0] as {version:number}|undefined)?.version!==version)throw Error('sync version changed')
 const rows:Record<string,unknown>[]=[];let bytes=0
 for(const raw of result.results||[]){const row={...(raw as Record<string,unknown>)};if(table==='provider_accounts'&&row.provider==='github'&&legacyGithubToken(row.memo))row.memo='';const size=new TextEncoder().encode(JSON.stringify(row)).length;if(size>12*1024*1024)throw Error('sync row too large');if(rows.length&&bytes+size>512*1024)break;rows.push(row);bytes+=size}
 return {table,version,rows,next:rows.length<(result.results?.length||0)||result.results?.length===100?rows[rows.length-1]?._sync_rowid??null:null}
}
