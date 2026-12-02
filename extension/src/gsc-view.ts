import { gscCanUpdate } from '../../shared/gsc'
import { matchWebsite, type SiteOption } from './model'
export const gscShortDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(5) : date
export const gscUrlPath = (url: string) => { try { const parsed = new URL(url); return parsed.pathname + parsed.search + parsed.hash } catch { return url } }
export const pendingGscSites = (properties: string[], sites: SiteOption[], current: number, now: number) => {
    const found = new Map<number, { id: number; domain: string; property: string; known: boolean }>()
    for (const property of properties) {
        const id = matchWebsite(sites, property), site = sites.find(row => row.id === id)
        if (!site || site.id === current || !gscCanUpdate(site.gsc_saved_at, now)) continue
        const previous = found.get(site.id)
        if (!previous || property.length < previous.property.length) found.set(site.id, { id: site.id, domain: site.domains[0] || '', property, known: Object.prototype.hasOwnProperty.call(site, 'gsc_saved_at') })
    }
    return [...found.values()].sort((a,b) => a.domain.localeCompare(b.domain))
}
