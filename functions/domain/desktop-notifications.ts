export async function notificationFeed(db:D1Database,today:string){
 const since=new Date(Date.parse(today)-7*86400000).toISOString().slice(0,10)
 const incidents=(await db.prepare(`SELECT id,dedupe_key,opened_at,resolved_at FROM ops_incidents WHERE COALESCE(resolved_at,opened_at)>=? ORDER BY COALESCE(resolved_at,opened_at) DESC LIMIT 51`).bind(since).all<{id:string;dedupe_key:string;opened_at:string;resolved_at:string|null}>()).results||[]
 const tasks=(await db.prepare(`SELECT t.id,t.title,t.due_at,w.name FROM website_tasks t JOIN websites w ON w.id=t.website_id WHERE t.task_type='SEO复查' AND t.status<>'已完成' AND t.due_at<=? AND w.lifecycle='active' AND w.stage<>'暂停' ORDER BY t.due_at,t.id LIMIT 51`).bind(today).all<{id:number;title:string;due_at:string;name:string}>()).results||[]
 const items=[...incidents.slice(0,50).map(r=>({key:`incident:${r.id}:${r.resolved_at||r.opened_at}`,title:r.resolved_at?'异常已恢复':r.dedupe_key.startsWith('website:')?'网站监控异常':r.dedupe_key.startsWith('job:')?'后台任务最终失败':'后台服务异常',detail:'打开监控页查看详情',path:'/monitor',at:r.resolved_at||r.opened_at})),...tasks.slice(0,50).map(r=>({key:`review:${r.id}:${r.due_at}`,title:'SEO 复查到期',detail:`${r.name} · ${r.title}`,path:'/work',at:r.due_at}))]
 return {items,truncated:incidents.length>50||tasks.length>50}
}
