export const quotaWindow = (day, now = new Date()) => {
  const date = day || now.toISOString().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + 'T00:00:00Z').toISOString().slice(0,10) !== date) throw Error('日期必须是 YYYY-MM-DD')
  const start = new Date(date + 'T00:00:00Z'), reset = new Date(+start + 86400000)
  if (+start > +now) throw Error('不能查询未来配额日')
  return { day: date, start: start.toISOString(), end: new Date(Math.min(+now, +reset - 1)).toISOString(), complete: +now >= +reset, reset: reset.toISOString(), reset_shanghai: new Intl.DateTimeFormat('zh-CN', { timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false }).format(reset) }
}
export const quotaLevel = (value, limit) => value == null ? 'unknown' : value >= limit * .8 ? 'high_risk' : value >= limit * .6 ? 'warning' : 'within_budget'
export const storageLevel = bytes => bytes == null || !Number.isFinite(bytes) ? 'unknown' : bytes >= 400000000 ? 'action_required' : bytes >= 350000000 ? 'warning' : 'within_budget'
export const sumMetrics = (rows, field) => rows.reduce((n,row) => n + Number(row.sum?.[field] || 0), 0)
