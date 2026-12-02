import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'

// No timers or requests while hidden or while a kept-alive page is deactivated.
export const useVisibleRefresh = (load: () => Promise<unknown>, interval = 300_000, next?: () => number | Promise<number>) => {
    let active = false, running = false, timer: ReturnType<typeof setTimeout> | undefined
    const visible = () => document.visibilityState !== 'hidden'
    const stop = () => { clearTimeout(timer); timer = undefined }
    const tick = async () => {
        stop()
        if (!active || !visible() || running) return
        running = true
        try { await load() } finally {
            running = false
            if (active && visible()) {
                let wait = interval
                try { if (next) wait = Math.max(1000, Math.min(interval, await next())) } catch { /* Keep the bounded refresh cadence when local metadata is unavailable. */ }
                if (active && visible()) timer = setTimeout(() => { void tick() }, wait)
            }
        }
    }
    const visibility = () => { if (!visible()) stop(); else void tick() }
    const start = () => { active = true; void tick() }
    onMounted(() => { document.addEventListener('visibilitychange', visibility); start() })
    onActivated(start)
    onDeactivated(() => { active = false; stop() })
    onUnmounted(() => { active = false; stop(); document.removeEventListener('visibilitychange', visibility) })
}
