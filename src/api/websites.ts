import { api } from '../utils/request'
import { cachedGet, cachedValue, updateCachedValue, invalidateData } from '../utils/workspaceCache'

import { isWebsiteNew } from '../../shared/website-newness'
import type { WebsiteStage } from '../../shared/website-classification'
import type { DomainMetadata } from '../../shared/domain-renewal'
export type { WebsiteStage } from '../../shared/website-classification'
export type WebsiteTaskType = 'SEO' | '内容' | '技术' | '其他' | 'SEO复查'
export type WebsiteTaskStatus = '待做' | '处理中' | '已完成' | '待跟进'

export interface WebsiteDomain extends DomainMetadata {
  id: number
  website_id: number
  domain: string
  domain_role: '主域名' | '跳转域名' | '备用域名'
  is_primary: number
  registrar: string
  registrar_link?: string | null
  registrar_date: string
  expiry_date: string
  service_type: string
  status: '在线' | '离线'
  memo?: string | null
  seo_dr?: number | null
  seo_referring_domains?: number | null
  seo_keywords?: number | null
  seo_saved_at?: string | null
  last_status_check_at?: string | null
}

export interface Website {
  site_search?: { estimated_count:number; previous_count:number|null; domain:string; query:string; captured_at:string; source_url:string } | null
  calculator_count?: number | null
  article_count?: number | null
  computer_name?: string | null
  hosting?: { id:number; account_id?:number|null; provider:string; provider_name:string; name:string; ip_address?:string|null; resource_url?:string|null; status:string } | null
  repository?: { id:number; name:string; resource_url?:string|null; account_id?:number|null; status:string } | null

  id: number
  name: string
  batch_ids?: number[]
  stage: WebsiteStage
  lifecycle: 'active' | 'stopped'
  ownership: '未分类' | '自营网站' | '企业客户网站'
  industry: '计算器' | '资讯站' | '其他' | null
  platform: 'WordPress' | 'Astro' | 'Next.js' | '其他'
  github_push_url?: string | null
  wp_login_url?: string | null
  platform_other?: string | null
  page_count?: number | null
  adsense_account_id?: number | null
  adsense_account_name?: string | null
  adsense_connected: '未知' | '已开通' | '未开通'
  adsense_opened_date?: string | null
  gsc_connected: '未知' | '已开通' | '未开通'
  daily_clicks?: number | null
  daily_clicks_range?: string | null
  clicks_updated_date?: string | null
  content_stats_updated_date?: string | null
  potential?: string | null
  priority_order: number
  new_site_override?: number | null
  is_new_site?: boolean
  next_action?: string | null
  next_action_due_date?: string | null
  next_action_status: '待做' | '处理中' | '已完成'
  domains: WebsiteDomain[]
  open_task_count?: number
  review_count?: number
  resource_names?: string | null
  resource_ids?: number[]
  direct_account_ids?: number[]
  provider_account_ids?: number[]
  provider_accounts?: Array<{ id: number; provider: string; provider_name: string | null; name: string }>
  current_income?: Array<{ id?: number | null; source: string; currency: string; amount: number; origin: 'website' | 'adsense_account' }>
  latest_income?: { month: string; items: Array<{ id?: number | null; source: string; currency: string; amount: number; origin: 'website' | 'adsense_account' }> } | null
  income_totals?: Array<{ currency: string; amount: number }>
  latest_effort?: { week_start: string; hours: number } | null
}

export interface WebsiteTask {
  id: number
  website_id: number
  article_request_id?: string | null
  seo_evidence_json?: string | null
  target_url?: string | null
  task_type: WebsiteTaskType
  title: string
  description?: string | null
  status: WebsiteTaskStatus
  completion_summary?: string | null
  result_url?: string | null
  due_at?: string | null
  completed_at?: string | null
  review_of_task_id?: number | null
  review_delay_days: number
  review_window_days: number
  review_conclusion?: '提升' | '持平' | '下降' | '数据不足' | null
  review_basis?: string | null
  baseline_missing: number
  snapshots?: Array<{ period_kind: 'before' | 'after'; period_start: string; period_end: string; clicks: number }>
}

export const getWebsites = (force = false) => cachedGet<Website[]>('/api/websites', force)
export const createWebsite = async (body: Record<string, unknown>) => { const result = await api.post<{ website: Website; domains: WebsiteDomain[] }>('/api/websites', body); invalidateData('/api/websites', '/api/website-management', '/api/work-queue', '/api/monitor', ...(body.adsense_account_id == null ? [] : ['/api/adsense/accounts'])); return result }
export const updateWebsite = async (id: number, fields: Record<string, unknown>) => { const result = await api.patch<Website>(`/api/websites/${id}`, fields); const previous = cachedValue<Website[]>('/api/websites').value
  invalidateData('/api/website-management', '/api/batches', '/api/work-queue', ...(Object.keys(fields).some(key => ['stage','lifecycle','name'].includes(key)) ? ['/api/monitor'] : []), ...(!Object.prototype.hasOwnProperty.call(fields, 'adsense_account_id') ? [] : ['/api/adsense/accounts']))
  if (previous && !('adsense_account_id' in fields)) await updateCachedValue<Website[]>('/api/websites', current => (current || previous).map(site => site.id === id ? { ...site, ...result, is_new_site: isWebsiteNew(result.new_site_override, site.domains.find(domain => domain.is_primary)?.registrar_date || site.domains[0]?.registrar_date, new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())) } : site))
  else invalidateData('/api/websites')
  return result }
export interface WebsiteBulkRelations { account_ids?: number[]; remove_account_ids?: number[]; gsc_account_id?: number | null; resource_assignments?: Array<{role:string;resource_id:number|null}>; batch_ids?:number[] }
export const bulkUpdateWebsites = async (websiteIds: number[], fields: Record<string, unknown>, relations: WebsiteBulkRelations = {}) => { const result = await api.patch<{ accepted: number; website_ids: number[] }>('/api/websites/batch', { website_ids: websiteIds, fields, ...relations }); invalidateData('/api/websites', '/api/website-management', '/api/gsc/accounts', '/api/resources', '/api/batches', '/api/work-queue', '/api/adsense/accounts', '/api/monitor'); return result }
export const deleteWebsite = async (id: number) => { const result = await api.delete(`/api/websites/${id}`); invalidateData('/api/websites', '/api/website-management', '/api/gsc/accounts', '/api/adsense/accounts', '/api/resources', '/api/batches', '/api/work-queue', '/api/monitor'); return result }

export const setWebsiteAccount = async (websiteId: number, kind: 'service' | 'github', accountId: number | null) => {
  await api.put('/api/resources/account-links', { website_id: websiteId, kind, account_id: accountId })
  invalidateData('/api/websites', '/api/resources', '/api/website-management', '/api/batches')
}
