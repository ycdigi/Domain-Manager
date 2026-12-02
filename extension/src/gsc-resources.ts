// Serialized into the authorized GSC page. Read the visible resource picker only.
export async function readGscResources(force = false) {
    const url = new URL(location.href)
    if (url.origin !== 'https://search.google.com' || url.pathname !== '/search-console/performance/search-analytics') throw new Error('请打开 GSC 效果报告')
    const property = url.searchParams.get('resource_id') || ''
    const visible = (el: Element) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]')
    const picker = [...document.querySelectorAll<HTMLInputElement>('[role="combobox"][aria-controls]')].find(el => visible(el) && el.getAttribute('aria-label') === property)
    if (!picker) return { properties: [], complete: false, error: 'GSC 资源选择器尚未加载，请稍后刷新' }
    const account = [...document.querySelectorAll('[aria-label]')].find(el => /^(Google 账号|Google Account):?[：\s]/i.test(el.getAttribute('aria-label') || ''))?.getAttribute('aria-label') || url.searchParams.get('authuser') || 'default'
    const host = globalThis as typeof globalThis & { __dmGscResources?: { account: string; at: number; properties: string[]; complete: boolean } }
    if (!force && host.__dmGscResources?.account === account && Date.now() - host.__dmGscResources.at < 300000) return { properties: host.__dmGscResources.properties, complete: host.__dmGscResources.complete }
    const root = () => document.getElementById(picker.getAttribute('aria-controls') || '')
    const options = () => [...(root()?.querySelectorAll<HTMLElement>('[role="option"]') || [])].filter(visible)
    const opened = picker.getAttribute('aria-expanded') === 'true', focused = document.activeElement
    try {
        if (!opened) (picker.closest<HTMLElement>('[role="button"][aria-haspopup="menu"]') || picker).click()
        await new Promise<void>((resolve,reject) => {
            let timer: ReturnType<typeof setTimeout>
            const observer = new MutationObserver(check)
            function done(error?: Error) { clearTimeout(timer); observer.disconnect(); error ? reject(error) : resolve() }
            function check() {
                if (location.href !== url.href || document.hidden) { done(new Error('当前 GSC 页面已切换')); return }
                const rows=options(),expected=Number(rows[0]?.getAttribute('aria-setsize')||0)
                if (rows.length && (!expected || rows.length>=expected)) done()
            }
            observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true})
            timer = setTimeout(() => done(options().length?undefined:new Error('GSC 资源列表未加载，请稍后重试')),1500)
            check()
        })
        const rows = options()
        const properties = [...new Set(rows.map(el => el.getAttribute('data-resourceid') || '').filter(value => {
            if (value.startsWith('sc-domain:')) return /^sc-domain:[a-z0-9.-]+$/i.test(value)
            try { const parsed = new URL(value); return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password } catch { return false }
        }))]
        const expected = Number(rows[0]?.getAttribute('aria-setsize') || 0)
        const complete = properties.length > 0 && (!expected || rows.length >= expected)
        if (complete) host.__dmGscResources = { account, at: Date.now(), properties, complete }
        return { properties, complete }
    } catch (cause) {
        return { properties: [], complete: false, error: (cause as Error).message }
    } finally {
        if (!opened && location.href === url.href) {
            picker.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,which:27,bubbles:true}))
            if (focused instanceof HTMLElement && document.contains(focused)) focused.focus({preventScroll:true})
        }
    }
}
