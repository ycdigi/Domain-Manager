import { api, ApiError } from './request'
import { useAuth } from './auth'
let owner: string | undefined
const entries = new Map<string, { until: number; request: Promise<Blob> }>()
export const getDomainFavicon = (id: number, revision?: number) => {
    const token = useAuth().getAuthToken()?.token
    if (token !== owner) { entries.clear(); owner = token }
    const key = `${id}:${revision || 0}`, found = entries.get(key)
    if (found && found.until > Date.now()) return found.request
    const entry = { until: Date.now() + 86_400_000, request: Promise.resolve(new Blob()) }
    entry.request = api.blob(`/api/domains/${id}/favicon`, revision ? { cache: 'reload' } : {}).catch(error => {
        if (error instanceof ApiError && error.status === 404) entry.until = Date.now() + 300_000
        else if (entries.get(key) === entry) entries.delete(key)
        throw error
    })
    entries.set(key, entry)
    // Large portfolios should not retain unlimited image blobs during a long session.
    if (entries.size > 600) entries.delete(entries.keys().next().value!)
    return entry.request
}
