import type { Env } from '../../types'
import { checkAuth } from '../../utils/auth'
import { readWorkQueue } from '../../domain/work-queue'

export const onRequestGet: PagesFunction<Env> = async context => {
    const authError = await checkAuth(context); if (authError) return authError
    try {
        const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
        return Response.json({ status: 200, message: '成功', data: await readWorkQueue(context.env.DB, date) })
    } catch (error) { return Response.json({ status: 500, message: error instanceof Error ? error.message : '获取待处理事项失败', data: null }, { status: 500 }) }
}
