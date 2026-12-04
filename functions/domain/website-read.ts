import {websiteIncomeRowsCte,scopedWebsiteIncomeRowsCte} from './website-income'
import {websiteStages} from '../../shared/website-classification'
import {isWebsiteNew} from '../../shared/website-newness'

export const readWebsites = async (db:D1Database,params:URLSearchParams,detailId?:number) => {
    const summary=params.get('view')==='summary'
    const paged=summary||params.get('view')==='page'
    const scoped=paged||detailId!==undefined
    const limit=Number(params.get('limit')||100),cursor=Number(params.get('cursor')||0)
    if(paged&&(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(cursor)||cursor<0))throw new Error('invalid_pagination')
    const pageIds=paged?(await db.prepare('SELECT id FROM websites WHERE id>? ORDER BY id LIMIT ?').bind(cursor,limit+1).all<{id:number}>()).results||[]:[]
    const ids=detailId===undefined?pageIds.slice(0,limit).map(row=>row.id):[detailId]
    if(paged&&!ids.length)return {items:[],next_cursor:null}
    const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit' }).format(new Date())
    const incomeCte=scoped?scopedWebsiteIncomeRowsCte(ids):websiteIncomeRowsCte
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    const where: string[] = scoped?['w.id IN (SELECT value FROM json_each(?))']:[]
    const values: (string|number)[] = scoped?[JSON.stringify(ids)]:[]
    if (params.has('stage')) { where.push('w.stage = ?'); values.push(params.get('stage') || '') }
    if (params.has('lifecycle')) { where.push('w.lifecycle = ?'); values.push(params.get('lifecycle') || '') }
    const [rows, incomeRows, incomeTotals] = await Promise.all([db.prepare(`
        SELECT w.*,
            EXISTS(SELECT 1 FROM website_top_page_snapshots WHERE website_id=w.id AND gsc_saved_at IS NOT NULL AND gsc_json IS NOT NULL) AS has_gsc_snapshot,
            (SELECT a.name FROM adsense_accounts a WHERE a.id=w.adsense_account_id) AS adsense_account_name,
            (SELECT json_object('id',r.id,'account_id',r.account_id,'provider',r.provider,'provider_name',COALESCE(a.provider_name,CASE r.provider WHEN 'cloudflare' THEN 'Cloudflare' WHEN 'vhost' THEN '虚拟主机' ELSE 'VPS' END),'name',r.name,'ip_address',r.ip_address,'resource_url',r.resource_url,'status',r.status)
             FROM website_resources wr JOIN provider_resources r ON r.id=wr.resource_id LEFT JOIN provider_accounts a ON a.id=r.account_id WHERE wr.website_id=w.id AND wr.role='托管' AND wr.is_primary=1) AS hosting_json,
            (SELECT json_object('id',r.id,'name',r.name,'resource_url',r.resource_url,'account_id',r.account_id,'status',r.status)
             FROM website_resources wr JOIN provider_resources r ON r.id=wr.resource_id WHERE wr.website_id=w.id AND wr.role='代码仓库' AND wr.is_primary=1 AND r.provider='github') AS repository_json,
            (SELECT json_group_array(json_object('id', d.id, 'domain', d.domain, 'domain_role', d.domain_role, 'is_primary', d.is_primary, 'registrar', d.registrar, ${summary?'':"'registrar_link', d.registrar_link,"} 'registrar_date', d.registrar_date, 'expiry_date', d.expiry_date, ${summary?'':"'dns_config', d.dns_config,"} 'renewal_price', d.renewal_price, 'renewal_currency', d.renewal_currency, 'renewal_period_months', d.renewal_period_months, 'renewal_price_checked_date', d.renewal_price_checked_date, 'service_type', d.service_type, 'status', d.status, ${summary?'':"'memo', d.memo,"} 'last_status_check_at', d.last_status_check_at, 'seo_dr', json_extract(seo.metrics_json,'$.dr'), 'seo_referring_domains', json_extract(seo.metrics_json,'$.referring_domains'), 'seo_keywords', seo.organic_keywords, 'seo_saved_at', seo.saved_at))
             FROM domains d LEFT JOIN domain_seo_snapshots seo ON seo.id=(SELECT id FROM domain_seo_snapshots WHERE domain_id=d.id AND domain=lower(rtrim(d.domain,'.')) ORDER BY saved_at DESC,id DESC LIMIT 1) WHERE d.website_id = w.id ORDER BY d.is_primary DESC, d.domain) AS domains_json,
            (SELECT json_object('estimated_count',s.estimated_count,'domain',s.domain,'query',s.query,'captured_at',s.captured_at,'source_url',s.source_url,
                'previous_count',(SELECT p.estimated_count FROM website_search_snapshots p WHERE p.website_id=s.website_id AND p.domain=s.domain AND p.scope=s.scope AND (p.captured_at,p.id)<(s.captured_at,s.id) ORDER BY p.captured_at DESC,p.id DESC LIMIT 1))
             FROM website_search_snapshots s JOIN domains d ON d.website_id=s.website_id AND (s.domain=lower(rtrim(d.domain,'.')) OR s.domain='www.'||lower(rtrim(d.domain,'.')) OR 'www.'||s.domain=lower(rtrim(d.domain,'.')))
             WHERE s.website_id=w.id AND d.id=(SELECT id FROM domains WHERE website_id=w.id ORDER BY is_primary DESC,domain LIMIT 1) ORDER BY s.captured_at DESC,s.id DESC LIMIT 1) AS site_search_json,
            (SELECT COUNT(*) FROM website_tasks t WHERE t.website_id = w.id AND t.task_type <> 'SEO复查' AND t.status <> '已完成') AS open_task_count,
            (SELECT COUNT(*) FROM website_tasks t WHERE t.website_id = w.id AND t.task_type = 'SEO复查' AND t.status IN ('待做', '待跟进')) AS review_count,
            ${summary?'NULL':"(SELECT json_object('week_start', e.week_start, 'hours', e.hours) FROM website_effort e WHERE e.website_id=w.id ORDER BY e.week_start DESC LIMIT 1)"} AS latest_effort_json,
            (SELECT json_group_array(DISTINCT wr.resource_id) FROM website_resources wr WHERE wr.website_id=w.id) AS resource_ids_json,
            (SELECT json_group_array(batch_id) FROM (SELECT batch_id FROM website_batch_members WHERE website_id=w.id AND membership_status='active' ORDER BY batch_id)) AS batch_ids_json,
            (SELECT json_group_array(account_id) FROM website_accounts WHERE website_id=w.id) AS direct_account_ids_json,
            (SELECT json_group_array(account_id) FROM (SELECT r.account_id FROM website_resources wr JOIN provider_resources r ON r.id=wr.resource_id WHERE wr.website_id=w.id AND r.account_id IS NOT NULL UNION SELECT wa.account_id FROM website_accounts wa WHERE wa.website_id=w.id)) AS provider_account_ids_json,
            (SELECT json_group_array(json_object('id',a.id,'provider',a.provider,'provider_name',a.provider_name,'name',a.name)) FROM (SELECT pa.id,pa.provider,pa.provider_name,pa.name FROM provider_accounts pa WHERE pa.id IN (SELECT r.account_id FROM website_resources wr JOIN provider_resources r ON r.id=wr.resource_id WHERE wr.website_id=w.id UNION SELECT wa.account_id FROM website_accounts wa WHERE wa.website_id=w.id) ORDER BY pa.id) a) AS provider_accounts_json,
            (SELECT GROUP_CONCAT(DISTINCT r.provider || ': ' || r.name) FROM website_resources wr JOIN provider_resources r ON r.id = wr.resource_id WHERE wr.website_id = w.id) AS resource_names
        FROM websites w ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY CASE w.stage ${websiteStages.map((stage,index) => `WHEN '${stage}' THEN ${index}`).join(' ')} ELSE ${websiteStages.length} END, w.lifecycle, w.priority_order, w.id
    `).bind(...values).all<Record<string, unknown>>(), summary?Promise.resolve({results:[]}):db.prepare(`
        ${incomeCte}
        , latest_months AS (
            SELECT website_id, MAX(income_month) AS income_month
            FROM website_income_rows
            WHERE income_month <= ? ${scoped?'AND website_id IN (SELECT value FROM json_each(?))':''}
            GROUP BY website_id
        )
        SELECT income.id, income.website_id, income.income_month, income.source, income.currency, income.amount, income.origin
        FROM website_income_rows income
        JOIN latest_months latest ON latest.website_id=income.website_id
        WHERE income.income_month=? OR income.income_month=latest.income_month
        ORDER BY income.website_id, income.income_month DESC, income.currency COLLATE NOCASE, income.source COLLATE NOCASE
    `).bind(currentMonth,...(scoped?[JSON.stringify(ids)]:[]), currentMonth).all<{ id: number | null; website_id: number; income_month: string; source: string; currency: string; amount: number; origin: string }>(), db.prepare(`
        ${incomeCte}
        SELECT website_id, upper(trim(currency)) AS currency, SUM(amount) AS amount
        FROM website_income_rows
        WHERE NOT (lower(trim(source)) = 'adsense' AND upper(trim(currency)) = 'CNY') ${scoped?'AND website_id IN (SELECT value FROM json_each(?))':''}
        GROUP BY website_id, upper(trim(currency))
        ORDER BY website_id, currency
    `).bind(...(scoped?[JSON.stringify(ids)]:[])).all<{ website_id: number; currency: string; amount: number }>()])
    const incomeByWebsite = new Map<number, Array<{ id: number | null; website_id: number; income_month: string; source: string; currency: string; amount: number; origin: string }>>()
    const incomeTotalsByWebsite = new Map<number, Array<{ currency: string; amount: number }>>()
    for (const item of incomeRows.results || []) {
        const entries = incomeByWebsite.get(item.website_id) || []
        entries.push(item)
        incomeByWebsite.set(item.website_id, entries)
    }
    for (const item of incomeTotals.results || []) incomeTotalsByWebsite.set(item.website_id, [...(incomeTotalsByWebsite.get(item.website_id) || []), { currency: item.currency, amount: Number(item.amount) }])
    const items=(rows.results || []).map(row => {
        const { has_gsc_snapshot: hasGscSnapshot, site_search_json: siteSearchJson, hosting_json: hostingJson, repository_json: repositoryJson, domains_json: domainsJson, latest_effort_json: effortJson, resource_ids_json: resourceIds, batch_ids_json: batchIds, direct_account_ids_json: directAccountIds, provider_account_ids_json: accountIds, provider_accounts_json: accountsJson, ...site } = row
        const domains = JSON.parse(String(domainsJson || '[]'))
        const siteIncomes = incomeByWebsite.get(Number(site.id)) || []
        const currentIncome = siteIncomes.filter(item => item.income_month === currentMonth)
        const latestMonth = siteIncomes[0]?.income_month
        const latestIncome = latestMonth ? siteIncomes.filter(item => item.income_month === latestMonth) : null
        const presentIncome = ({ income_month: _month, website_id: _websiteId, ...item }: typeof siteIncomes[number]) => item
        return {
            ...site,
            id:Number(site.id),
            gsc_connected:hasGscSnapshot?'已开通':site.gsc_connected,
            site_search: siteSearchJson ? JSON.parse(String(siteSearchJson)) : null,
            hosting: hostingJson ? JSON.parse(String(hostingJson)) : null,
            repository: repositoryJson ? JSON.parse(String(repositoryJson)) : null,
            industry: site.industry,
            domains,
            is_new_site: isWebsiteNew(site.new_site_override as number | null | undefined, domains.find((domain: { is_primary?: number }) => domain.is_primary)?.registrar_date || domains[0]?.registrar_date, today),
            ...(summary?{}:{current_income:currentIncome.map(presentIncome),latest_income:latestMonth&&latestIncome?{month:latestMonth,items:latestIncome.map(presentIncome)}:null,latest_effort:effortJson?JSON.parse(String(effortJson)):null}),
            income_totals: incomeTotalsByWebsite.get(Number(site.id)) || [],
            resource_ids: JSON.parse(String(resourceIds || '[]')),
            batch_ids: JSON.parse(String(batchIds || '[]')),
            direct_account_ids: JSON.parse(String(directAccountIds || '[]')),
            provider_account_ids: JSON.parse(String(accountIds || '[]')),
            provider_accounts: JSON.parse(String(accountsJson || '[]')),
        }
    }).filter(site => params.get('new') === '1' ? site.is_new_site : params.get('new') === '0' ? !site.is_new_site : true)
    return paged?{items:items.sort((a,b)=>Number(a.id)-Number(b.id)),next_cursor:pageIds.length>limit?String(ids[ids.length-1]):null}:items
}
