import {keywordIdentity} from '../../shared/keyword-reports'
import {isValidDate} from '../utils/domain-validation'

// Aggregate entries, not snapshot JSON. Older reports cannot inflate current totals.
export async function readKeywordLibrary(db:D1Database,params:URLSearchParams){
 const mode=params.get('group')||'keywords',url=params.get('url')||''
 if(!['keywords','pages'].includes(mode)||url.length>4096||url&&!/^https?:\/\//.test(url))throw new Error('页面查询参数无效')
 const site=params.get('website_id'),date=params.get('date'),comparison=params.get('comparison_date'),country=params.get('country')||'',search=params.get('q')||'',cursor=params.get('cursor')
 if(site&&(!/^[1-9]\d*$/.test(site)||!Number.isSafeInteger(Number(site)))||date&&(!site||!isValidDate(date))||comparison&&(!date||!isValidDate(comparison)||comparison>=date)||country&&!/^[a-z]{2}$/.test(country)||search.length>500)throw new Error('关键词查询参数无效')
 let after:any[]|null=null
 if(cursor){try{after=JSON.parse(cursor);if(!Array.isArray(after)||after.length!==(mode==='pages'?2:3)||!Number.isSafeInteger(after[0])||after[0]<1||typeof after[1]!=='string'||(mode==='pages'?after[1].length>4096:!/^[a-z]{2}$/.test(after[1])||typeof after[2]!=='string'||after[2].length>500))throw Error()}catch{throw new Error('关键词游标无效')}}
 const values:unknown[]=[]
 const conditions:string[]=[]
 if(site){conditions.push('r.website_id=?');values.push(Number(site))}
 if(date){conditions.push('r.report_date=?');values.push(date)}
 else conditions.push('NOT EXISTS(SELECT 1 FROM website_keyword_reports n WHERE n.website_id=r.website_id AND n.domain=r.domain AND n.scope=r.scope AND (n.report_date,n.id)>(r.report_date,r.id))')
 const cte=`WITH ranked AS (
 SELECT e.*,r.website_id,r.domain,r.scope,r.report_date,
 (SELECT domain FROM domains WHERE website_id=r.website_id ORDER BY is_primary DESC,id LIMIT 1) AS primary_domain,
 ROW_NUMBER() OVER(PARTITION BY r.website_id,e.country,e.keyword_key ORDER BY r.report_date DESC,e.captured_at DESC,r.id DESC) AS priority
 FROM website_keyword_reports r JOIN website_keyword_entries e ON e.report_id=r.id WHERE ${conditions.join(' AND ')}
 ), filtered AS (SELECT * FROM ranked WHERE priority=1 ${country?'AND country=?':''} ${search?'AND instr(keyword_key,?)>0':''} ${url?'AND url=?':''})`
 if(country)values.push(country);if(search)values.push(keywordIdentity(search));if(url)values.push(url)
 const previous=comparison?`(SELECT p.position FROM website_keyword_reports pr JOIN website_keyword_entries p ON p.report_id=pr.id WHERE pr.website_id=f.website_id AND pr.domain=f.domain AND pr.scope=f.scope AND pr.report_date=? AND p.country=f.country AND p.keyword_key=f.keyword_key LIMIT 1)`:'NULL'
 const queries=[
 db.prepare(`${cte} SELECT COUNT(*) AS keywords,COUNT(DISTINCT url) AS pages,COUNT(DISTINCT CASE WHEN position>0 THEN url END) AS ranked_pages,COUNT(DISTINCT CASE WHEN position BETWEEN 1 AND 10 THEN url END) AS top10_pages FROM filtered`).bind(...values),
 db.prepare(`${cte} SELECT country AS label,COUNT(*) AS value FROM filtered GROUP BY country ORDER BY value DESC,country`).bind(...values),
 db.prepare(`${cte} SELECT CASE WHEN position BETWEEN 1 AND 3 THEN '1–3' WHEN position BETWEEN 4 AND 10 THEN '4–10' WHEN position BETWEEN 11 AND 20 THEN '11–20' WHEN position BETWEEN 21 AND 50 THEN '21–50' WHEN position BETWEEN 51 AND 100 THEN '51–100' WHEN position>100 THEN '100+' ELSE '未知' END AS label,COUNT(*) AS value FROM filtered GROUP BY label`).bind(...values),
 mode==='pages'?db.prepare(`${cte} SELECT website_id,primary_domain,url,COUNT(*) AS keyword_count,SUM(CASE WHEN position BETWEEN 1 AND 10 THEN 1 ELSE 0 END) AS top10_keywords,MIN(CASE WHEN position>0 THEN position END) AS best_position,MAX(captured_at) AS captured_at FROM filtered ${after?'WHERE (website_id,url)>(?,?)':''} GROUP BY website_id,url ORDER BY website_id,url LIMIT 51`).bind(...values,...(after||[])):
 db.prepare(`${cte} SELECT f.*,${previous} AS previous_position FROM filtered f ${after?'WHERE (website_id,country,keyword_key)>(?,?,?)':''} ORDER BY website_id,country,keyword_key LIMIT 51`).bind(...values,...(comparison?[comparison]:[]),...(after||[])),
 db.prepare(`SELECT DISTINCT report_date FROM website_keyword_reports ${site?'WHERE website_id=?':'WHERE 0'} ORDER BY report_date DESC`).bind(...(site?[Number(site)]:[])),
 db.prepare(`${cte} SELECT DISTINCT country FROM ranked WHERE priority=1 ORDER BY country`).bind(...values)
 ]
 const result=await db.batch<Record<string,any>>(queries),rows=result[3]!.results||[],page=rows.slice(0,50).map(row=>({...row,website_id:row.website_id,country:row.country,keyword_key:row.keyword_key,url:row.url,change:row.previous_position==null?null:Number(row.previous_position)-Number(row.position),previous_url:null})),last=page[page.length-1]
 return {country_options:result[5]!.results.map(row=>row.country),summary:result[0]!.results[0],countries:result[1]!.results,ranks:result[2]!.results,items:page,dates:site?result[4]!.results.map(row=>row.report_date):[],next_cursor:rows.length>50&&last?JSON.stringify(mode==='pages'?[last.website_id,last.url]:[last.website_id,last.country,last.keyword_key]):null}
}
