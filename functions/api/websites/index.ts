import { queueFavicon } from '../../domain/jobs'
import { cacheDomainFavicon } from '../../domain/favicons'
import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
import { normalizeDomain, todayShanghaiDate, validateDomain } from '../../utils/domain-validation'
import { websiteFields } from '../../../shared/website-edits'
import { prepareWebsiteEdit, WebsiteEditError } from '../../domain/website-edits'
import { readWebsites } from '../../domain/website-read'

const json = (data: unknown, status = 200, message = '成功') => Response.json({ status, message, data }, { status })
const siteFields = new Set<string>(websiteFields)

export const onRequestGet: PagesFunction<Env> = async context => {
    const authError = await checkAuth(context); if (authError) return authError
    try {
        const params = new URL(context.request.url).searchParams
        if (params.get('view') === 'extension') {
            const rows = await context.env.DB.prepare(`SELECT w.id, w.stage,
                (SELECT MAX(gsc_saved_at) FROM website_top_page_snapshots WHERE website_id=w.id) AS gsc_saved_at,
                (SELECT json_group_array(domain) FROM (SELECT domain FROM domains WHERE website_id=w.id ORDER BY is_primary DESC,domain)) AS domains_json
                FROM websites w ORDER BY w.id`).all<{id:number;stage:string;domains_json:string;gsc_saved_at:string|null}>()
            return json((rows.results || []).map(({id,stage,domains_json,gsc_saved_at}) => ({id,stage,domains:JSON.parse(domains_json),gsc_saved_at})))
        }
        const paged=['summary','page'].includes(params.get('view')||'')
        if(paged&&(!Number.isSafeInteger(Number(params.get('limit')||100))||Number(params.get('limit')||100)<1||Number(params.get('limit')||100)>100||!Number.isSafeInteger(Number(params.get('cursor')||0))||Number(params.get('cursor')||0)<0))return json(null,400,'分页参数无效')
        return json(await readWebsites(context.env.DB,params))
    } catch (error) { return json(null, 500, error instanceof Error ? error.message : '获取网站失败') }
}

export const onRequestPost: PagesFunction<Env> = async context => {
    const authError = await checkAuth(context); if (authError) return authError
    try {
        const body = await context.request.json() as Record<string, unknown>
        if (Object.keys(body).some(key => key !== 'domain' && !siteFields.has(key))) return json(null, 400, '网站创建包含不支持的字段')
        const domain = body.domain as Record<string, unknown> | undefined
        const fields = await prepareWebsiteEdit(context.env.DB, Object.fromEntries(Object.entries(body).filter(([key]) => siteFields.has(key))), 'human')
        if (!domain || typeof domain !== 'object') return json(null, 400, '新建网站必须同时提供一个域名')
        const domainError = validateDomain({ ...domain, status: domain.status || '在线' } as never, fields.ownership==='企业客户网站')
        if (domainError) return json(null, 400, domainError)
        const name = typeof fields.name === 'string' ? fields.name.trim() : ''
        if (!name) return json(null, 400, '网站名称必填')
        const db = context.env.DB
        const domainName = String(domain.domain)
        const duplicate = await db.prepare("SELECT id FROM domains WHERE lower(rtrim(domain, '.')) = ? LIMIT 1").bind(normalizeDomain(domainName)).first()
        if (duplicate) return json(null, 409, '该域名已存在')
        const siteColumns = ['name', ...Object.keys(fields).filter(key => key !== 'name')]
        const siteValues = [name, ...siteColumns.slice(1).map(key => fields[key])]
        const placeholders = siteColumns.map(() => '?').join(', ')
        const statements = [
            db.prepare(`INSERT INTO websites (${siteColumns.join(', ')}) VALUES (${placeholders}) RETURNING id`).bind(...siteValues),
            db.prepare(`INSERT INTO domains (website_id, domain, registrar, registrar_link, registrar_date, expiry_date, service_type, status, memo, domain_role, is_primary, dns_config, renewal_price, renewal_currency, renewal_period_months, renewal_price_checked_date)
                SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM websites WHERE id = last_insert_rowid()`)
                .bind(domainName, domain.registrar, domain.registrar_link || null, domain.registrar_date || '', domain.expiry_date || '', domain.service_type, domain.status || '在线', domain.memo || null, domain.domain_role || '主域名', 1, domain.dns_config ?? null, domain.renewal_price ?? null, domain.renewal_currency ?? null, domain.renewal_period_months ?? null, domain.renewal_price != null ? todayShanghaiDate() : null)
        ]
        const result = await db.batch(statements)
        const firstResult = result[0] as { results?: Array<{ id: number }> }
        const websiteId = Number(firstResult.results?.[0]?.id)
        if (!websiteId) return json(null, 500, '网站创建失败')
        const created = await db.prepare('SELECT * FROM websites WHERE id = ?').bind(websiteId).first()
        const domains = await db.prepare('SELECT * FROM domains WHERE website_id = ?').bind(websiteId).all()
        if (context.waitUntil) context.waitUntil(context.env.OPERATIONS_ENABLED==='true'?queueFavicon(context.env.DB,Number((domains.results?.[0] as {id:number})?.id)):cacheDomainFavicon(context.env.DB,Number((domains.results?.[0] as {id:number})?.id)))
        return json({ website: created, domains: domains.results || [] }, 201, '网站已创建')
    } catch (error) { return json(null, error instanceof WebsiteEditError ? error.status : 500, error instanceof Error ? error.message : '网站创建失败') }
}
