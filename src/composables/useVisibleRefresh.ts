import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'

// Read on entry or return to the foreground. Cache expiry alone never starts a request.
export const useVisibleRefresh = (load: () => Promise<unknown>, _interval = 300_000, _next?: () => number | Promise<number>) => {
    let active = false, running = false
    const tick = async () => {
        if (!active || document.visibilityState === 'hidden' || running) return
        running = true
        try { await load() } finally { running = false }
    }
    const visibility = () => { if (document.visibilityState !== 'hidden') void tick() }
    const start = () => { active = true; void tick() }
    onMounted(() => { document.addEventListener('visibilitychange', visibility); start() })
    onActivated(start)
    onDeactivated(() => { active = false })
    onUnmounted(() => { active = false; document.removeEventListener('visibilitychange', visibility) })
}
