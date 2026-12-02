type Snapshot = { version: string; savedAt: number; value?: unknown }
type Entry = { value?: unknown; savedAt: number; version: string; request?: Promise<any>; failedAt?: number; error?: unknown }
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
type Options = {
    read: (url: string) => Promise<any>; scope: () => Promise<string | null>
    storage?: Storage; lock?: <T>(name: string, action: () => Promise<T>) => Promise<T>
    changed?: (url: string, value: unknown) => void; now?: () => number
}
export const readCachePrefix = 'domain-manager.read-cache.v1:'
// Only explicit non-secret read callers use this cache; credentials/exports bypass it.
export const createReadCache = (options: Options) => {
    const entries = new Map<string, Entry>(); const now = options.now || Date.now
    let owner: string | null = null; let epoch = 0
    const key = (url: string) => readCachePrefix + owner + ':' + encodeURIComponent(url)
    const load = (url: string): Snapshot | undefined => { try { return JSON.parse(options.storage?.getItem(key(url)) || 'null') || undefined } catch { return undefined } }
    const persist = (url: string, snapshot: Snapshot) => { try { options.storage?.setItem(key(url), JSON.stringify(snapshot)) } catch { /* memory cache remains available if browser storage is full */ } }
    const entry = (url: string) => { if (!entries.has(url)) entries.set(url, { savedAt: 0, version: '' }); return entries.get(url)! }
    const apply = (url: string, snapshot: Snapshot) => { const e = entry(url); e.value = snapshot.value; e.savedAt = snapshot.savedAt; e.version = snapshot.version; e.failedAt = undefined; e.error = undefined; options.changed?.(url, e.value) }
    const clearMemory = () => { epoch++; for (const url of entries.keys()) options.changed?.(url, undefined); entries.clear() }
    const identify = async () => { const scope = await options.scope(); if (scope !== owner) { clearMemory(); owner = scope } return scope }
    const get = async <T>(url: string, force = false, ttl = 300_000): Promise<T> => {
        const scope = await identify(); if (!scope) throw new Error('请先登录')
        const e = entry(url)
        const fresh = () => e.value !== undefined && now() - e.savedAt < ttl && e.savedAt > 0
        if (!force && fresh()) return e.value as T
        if (e.request) return e.request
        if (!force && e.failedAt && now() - e.failedAt < ttl) throw e.error
        const issued = now(), announced = load(url)?.version || ''
        const version = epoch
        const read = async () => {
            if (version !== epoch || scope !== await options.scope()) throw new Error('登录会话已切换')
            const shared = load(url)
            if (shared?.savedAt && now() - shared.savedAt < ttl && (!force || shared.version !== announced && shared.savedAt >= issued)) { apply(url, shared); return shared.value as T }
            const baseline = shared?.version || ''; const localVersion = e.version
            const value = await options.read(url)
            if (version !== epoch || scope !== await options.scope()) throw new Error('登录会话已切换')
            if ((load(url)?.version || '') !== baseline || e.version !== localVersion) { const latest = load(url); if (latest?.savedAt && now() - latest.savedAt < ttl) { apply(url,latest); return latest.value as T }; if (fresh()) return e.value as T; throw new Error('资料已变化，请重试读取') }
            const snapshot = { value, savedAt: now(), version: crypto.randomUUID() }
            persist(url, snapshot); apply(url, snapshot); return value as T
        }
        const request = options.lock ? options.lock(key(url), read) : read()
        e.request = request
        try { return await request } catch (error) { if (version === epoch && !(error instanceof DOMException && error.name === 'AbortError')) { e.failedAt = now(); e.error = error }; throw error } finally { if (e.request === request) e.request = undefined }
    }
    const matches = (url: string, prefixes: string[]) => prefixes.some(p => url === p || url.startsWith(p + '?') || url.startsWith(p + '/'))
    const invalidate = (...prefixes: string[]) => {
        const urls = new Set(entries.keys())
        try { for (let i = 0; i < (options.storage?.length || 0); i++) { const k = options.storage!.key(i)!; if (owner && k.startsWith(readCachePrefix + owner + ':')) urls.add(decodeURIComponent(k.slice((readCachePrefix + owner + ':').length))) } } catch { /* local entries still invalidate */ }
        for (const url of urls) if (matches(url, prefixes)) { const snapshot = { savedAt: 0, version: crypto.randomUUID() }; entry(url).savedAt = 0; entry(url).version = snapshot.version; persist(url, snapshot) }
    }
    const update = async <T>(url: string, change: (previous: T | undefined) => T) => {
        const scope = await identify(); if (!scope) throw new Error('请先登录')
        const write = async () => {
            if (scope !== await options.scope()) throw new Error('登录会话已切换')
            const shared = load(url), previous = shared?.savedAt ? shared.value : entry(url).value
            const value = change(previous as T | undefined)
            const snapshot = { value, savedAt: now(), version: crypto.randomUUID() }
            persist(url, snapshot); apply(url, snapshot)
        }
        // Saves coordinate with other saves, without waiting behind a slow GET.
        return options.lock ? options.lock(key(url) + ':write', write) : write()
    }
    const set = (url: string, value: unknown) => update(url, () => value)
    const receive = (storageKey: string | null, value: string | null) => {
        if (!owner || !storageKey?.startsWith(readCachePrefix + owner + ':')) return
        const url = decodeURIComponent(storageKey.slice((readCachePrefix + owner + ':').length))
        try { const snapshot: Snapshot = value ? JSON.parse(value) : { savedAt: 0, version: crypto.randomUUID() }; if (!entries.has(url)) return; if (snapshot.savedAt) apply(url, snapshot); else { entry(url).savedAt = 0; entry(url).version = snapshot.version } } catch { /* malformed local browser state is ignored */ }
    }
    const clear = () => {
        try { const keys: string[] = []; for (let i = 0; i < (options.storage?.length || 0); i++) { const k = options.storage!.key(i)!; if (owner && k.startsWith(readCachePrefix + owner + ':')) keys.push(k) } for (const k of keys) options.storage!.removeItem(k) } catch { /* session memory is always cleared */ }
        clearMemory(); owner = null
    }
    const expiresIn = (url: string, ttl = 300_000) => { const e = entries.get(url); const stamp = Math.max(e?.savedAt || 0, e?.failedAt || 0); return stamp ? Math.max(0, stamp + ttl - now()) : ttl }
    return { get, set, update, expiresIn, invalidate, receive, clear, reset: clearMemory }
}
