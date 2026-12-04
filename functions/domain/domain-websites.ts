import { normalizeDomain } from '../utils/domain-validation'
import type { RenewalValues } from '../../shared/domain-renewal'

export const domainWebsiteStatements=(db:D1Database,domain:string,expected:RenewalValues={},id?:number)=>{
 const entries=Object.entries(expected),where=`lower(rtrim(domain,'.'))=? AND website_id IS NULL${id===undefined?'':' AND id=?'}${entries.map(([key])=>` AND ${key} IS ?`).join('')}`
 const values=[normalizeDomain(domain),...(id===undefined?[]:[id]),...entries.map(([,value])=>value)]
 return [
  db.prepare(`INSERT INTO websites(name) SELECT lower(rtrim(domain,'.')) FROM domains WHERE ${where} RETURNING id`).bind(...values),
  db.prepare(`UPDATE domains SET website_id=last_insert_rowid(),is_primary=1,domain_role='主域名' WHERE ${where} RETURNING *`).bind(...values)
 ]
}
