import { snapshotMatches } from './batches'

// Summary and list share predicates, including legacy monitor states and review changes.
const monitorFrom = `FROM website_monitors m JOIN websites w ON w.id=m.website_id WHERE w.lifecycle='active' AND m.status IN ('failure','review','incomplete')`
const actionFrom = `FROM websites WHERE lifecycle='active' AND next_action_status<>'已完成' AND next_action_due_date IS NOT NULL AND next_action_due_date<?`
const taskFrom = `FROM website_tasks t JOIN websites w ON w.id=t.website_id WHERE t.status='待跟进' OR (t.task_type='SEO复查' AND t.status<>'已完成' AND t.due_at IS NOT NULL AND t.due_at<=?)`

export const readWorkQueue = async (db: D1Database, date: string, summaryOnly = false) => {
    const [monitors, actions, tasks, batches, members] = await db.batch<Record<string, any>>([
        db.prepare(summaryOnly ? `SELECT COUNT(*) AS n ${monitorFrom}` : `SELECT m.website_id,w.name AS website_name,m.status,m.reason ${monitorFrom} ORDER BY m.website_id`),
        db.prepare(summaryOnly ? `SELECT COUNT(*) AS n ${actionFrom}` : `SELECT id,name,next_action,next_action_due_date ${actionFrom} ORDER BY next_action_due_date,id`).bind(date),
        db.prepare(summaryOnly ? `SELECT COUNT(*) AS n ${taskFrom}` : `SELECT t.id,t.website_id,w.name AS website_name,t.title,t.status,t.due_at ${taskFrom} ORDER BY COALESCE(t.due_at,'9999-12-31'),t.id`).bind(date),
        db.prepare(`SELECT b.id,b.name,b.status,r.id AS review_id,r.member_count,r.stage_counts,r.content_totals FROM website_batches b LEFT JOIN website_batch_reviews r ON r.id=(SELECT id FROM website_batch_reviews WHERE batch_id=b.id ORDER BY reviewed_at DESC,id DESC LIMIT 1) WHERE b.status IN ('待复盘','已复盘') ORDER BY b.id`),
        db.prepare(`SELECT m.batch_id,w.stage,w.page_count,w.article_count,w.calculator_count FROM website_batch_members m JOIN website_batches b ON b.id=m.batch_id JOIN websites w ON w.id=m.website_id WHERE b.status='已复盘' AND m.membership_status='active'`)
    ])
    const grouped = new Map<number, Record<string, any>[]>()
    for (const row of members.results || []) { const list = grouped.get(row.batch_id) || []; list.push(row); grouped.set(row.batch_id, list) }
    const pending = (batches.results || []).filter(row => row.status === '待复盘' || row.review_id != null && !snapshotMatches(row, grouped.get(row.id) || []))
    const count = (result: D1Result<Record<string, any>>) => summaryOnly ? Number(result.results?.[0]?.n || 0) : (result.results || []).length
    const counts = { monitor: count(monitors), next_action: count(actions), task: count(tasks), batch: pending.length, total: 0 }
    counts.total = counts.monitor + counts.next_action + counts.task + counts.batch
    if (summaryOnly) return { counts, items: [] }
    return { counts, items: [
        ...(monitors.results || []).map(row => ({ type: 'monitor', website_id: row.website_id, title: row.website_name, detail: row.reason || row.status })),
        ...(actions.results || []).map(row => ({ type: 'next_action', website_id: row.id, title: row.name, detail: row.next_action, due_date: row.next_action_due_date })),
        ...(tasks.results || []).map(row => ({ type: 'task', website_id: row.website_id, task_id: row.id, title: row.website_name, detail: row.title, due_date: row.due_at })),
        ...pending.map(row => ({ type: 'batch', batch_id: row.id, title: row.name, detail: row.status === '待复盘' ? '等待复盘' : '复盘数据已变化' }))
    ] }
}
