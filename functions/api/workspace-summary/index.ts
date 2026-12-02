import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
import { readWorkQueue } from '../../domain/work-queue'

export const onRequestGet: PagesFunction<Env> = async context => {
    const authError = await checkAuth(context); if (authError) return authError
    try {
        const generated_at = new Date().toISOString()
        const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(generated_at))
        const [queue, unread] = await Promise.all([
            readWorkQueue(context.env.DB, date, true),
            context.env.DB.prepare('SELECT COUNT(*) AS total FROM website_monitor_incidents WHERE read_at IS NULL').first<{ total: number }>()
        ])
        return Response.json({ status: 200, message: '成功', data: { counts: queue.counts, unread_count: unread?.total || 0, generated_at } }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) { return Response.json({ status: 500, message: error instanceof Error ? error.message : '获取工作区摘要失败', data: null }, { status: 500 }) }
}
