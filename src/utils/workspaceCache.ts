import { readWebsitePages } from '../../shared/website-pages'
import { hasSharedCache } from './localCache'
import { ref, type Ref } from 'vue'
import { api } from './request'

import { useAuth } from './auth'
import { createReadCache } from '../../shared/read-cache'
const values = new Map<string, Ref<any>>()
let generation = 0
let session = '', fingerprint: Promise<string | null> = Promise.resolve(null)
const scope = () => {
    const token = useAuth().getAuthToken()?.token || ''
    if (token !== session) {
        session = token
        fingerprint = token ? crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)).then(bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')) : Promise.resolve(null)
    }
    return fingerprint
}
const reads = new Set<AbortController>()
const cache = createReadCache({
    read: async url => { if (typeof document !== 'undefined' && document.visibilityState === 'hidden') throw new DOMException('读取已取消', 'AbortError'); const controller = new AbortController(); reads.add(controller); let timedOut = false; const timeout = setTimeout(() => { timedOut = true; controller.abort() }, 20_000); try { return await (url==='/api/websites'?readWebsitePages(path=>api.get<any>(path,{signal:controller.signal})):api.get(url, { signal: controller.signal })) } catch (error) { if (timedOut) throw new Error('读取超时，请重试'); if (controller.signal.aborted) throw new DOMException('读取已取消', 'AbortError'); throw error } finally { reads.delete(controller); clearTimeout(timeout) } }, scope,
    storage: typeof window === 'undefined' ? undefined : window.localStorage,
    lock: (name, action) => typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request(name, action) : action(),
    changed: (url, value) => { cachedValue(url).value = value }
})
export const cachedValue = <T>(url: string): Ref<T> => {
    if (!values.has(url)) values.set(url, ref())
    return values.get(url)! as Ref<T>
}
export const cachedGet = async <T>(url: string, force = false, ttl = 300_000):Promise<T> => {
    if(await hasSharedCache()) {
        if(typeof document!=='undefined'&&document.visibilityState==='hidden')throw new DOMException('读取已取消','AbortError')
        const version=generation
        const value=await (url==='/api/websites'?readWebsitePages(path=>api.get<any>(path,{cache:force?'reload':'default'})) as Promise<T>:api.get<T>(url,{cache:force?'reload':'default'}))
        if(version!==generation)throw new Error('资料已变化，请重试读取')
        cachedValue<T>(url).value=value;return value
    }
    return /(?:credentials|backups|\/income(?:[/?]|$)|^\/api\/finance(?:[/?]|$))/.test(url) ? api.get<T>(url) : cache.get<T>(url, force, ttl)
}
export const nextCachedRefresh = (urls: string[], ttl = 300_000) => Math.min(ttl, ...urls.map(url => cache.expiresIn(url,ttl)))
export const updateCachedValue = async <T>(url: string, update: (previous: T | undefined) => T) => { if(await hasSharedCache()){generation++;cachedValue<T>(url).value=update(cachedValue<T>(url).value);return}return cache.update(url, update) }
export const setCachedValue = (url: string, value: unknown) => updateCachedValue(url,()=>value)
export const invalidateData = (...prefixes: string[]) => {
    generation++
    cache.invalidate(...prefixes, ...(prefixes.some(p => ['/api/websites', '/api/work-queue', '/api/batches', '/api/monitor'].some(root => p === root || p.startsWith(root + '/'))) ? ['/api/workspace-summary'] : []))
}
export const clearWorkspaceCache = () => { generation++;cache.clear(); for (const data of values.values()) data.value = undefined }
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
    if (event.key === 'auth_token' || event.key === null) { cache.reset(); for (const data of values.values()) data.value = undefined; window.location.reload() }
    else cache.receive(event.key, event.newValue)
})
if (typeof window !== 'undefined') window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'domain-manager:site-search-saved' || !Number.isSafeInteger(event.data.websiteId) || event.data.websiteId < 1) return
    invalidateData('/api/websites')
})
export const localDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
export const localMonth = () => localDate().slice(0, 7)
export const queryText = (value: unknown) => typeof value === 'string' ? value : ''

if (typeof document !== 'undefined') {
    const abortReads = () => { for (const controller of reads) controller.abort() }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') abortReads() })
    window.addEventListener('pagehide', abortReads)
}
