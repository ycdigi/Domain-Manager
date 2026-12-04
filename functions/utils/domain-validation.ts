import { normalizeRenewalDomain, validateDomainMetadata, type DomainMetadata } from '../../shared/domain-renewal'
export const dailyClicksRanges = ['under10', '10to29', '30to49', '50to99', 'over100'] as const

export const isValidDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export const normalizeDomain = normalizeRenewalDomain
export const isIpAddress = (value: string) => {
    const parts = value.split('.')
    if (parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return true
    try { return new URL(`http://[${value}]/`).hostname.length > 0 } catch { return false }
}

export interface DomainInput extends DomainMetadata {
    domain?: string
    registrar?: string
    registrar_link?: string | null
    registrar_date?: string
    expiry_date?: string
    service_type?: string
    status?: string
}

export const validateDomain = (data: DomainInput, optionalDates = false) => {
    if (typeof data.domain !== 'string' || !/^(?=.{3,255}$)[a-zA-Z0-9][-a-zA-Z0-9]{0,62}(\.[a-zA-Z0-9][-a-zA-Z0-9]{0,62})+$/.test(normalizeDomain(data.domain))) return '域名格式无效'
    for (const field of ['registrar', 'service_type', 'status'] as const) {
        if (typeof data[field] !== 'string' || !data[field].trim()) return `${field} 是必填字段`
    }
    if (data.registrar_link) {
        try { if (!['http:', 'https:'].includes(new URL(data.registrar_link).protocol)) return '域名商链接必须使用 HTTP 或 HTTPS' }
        catch { return '域名商链接格式无效' }
    }
    if (['registrar_date','expiry_date'].some(field => { const value=data[field as 'registrar_date'|'expiry_date']; return !(optionalDates&&(value==null||value===''))&&!isValidDate(value) })) return '注册日期和到期日期必须是有效的 YYYY-MM-DD 日期'
    if (data.status !== '在线' && data.status !== '离线') return '网站状态无效'
    if (data.renewal_price_checked_date != null && !isValidDate(data.renewal_price_checked_date)) return '报价核对日期无效'
    return validateDomainMetadata(data)
}

export const todayShanghaiDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
