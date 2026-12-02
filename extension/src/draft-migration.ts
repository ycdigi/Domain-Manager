import { matchWebsite, siteOptions } from './model'
import { defaultToolBindings, validateToolBindings } from './tool-bindings'

type RecordValue = Record<string, any>
const object = (value: unknown): value is RecordValue => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const oldVersion = (value: RecordValue) => value.version === undefined || value.version === 1
const positive = (value: unknown) => /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value))
const emptyManual = () => ({ raw: '', daily: '', property: '', period_start: '', period_end: '', clicks: '', impressions: '', ctr: '', position: '', confirmed: false })
const emptyGsc = () => ({ gsc: null, dailyDraft: null, manual: emptyManual() })
const emptyIncome = () => ({ income_month: '', source: '', currency: 'USD', amount: '', raw: '', confirmed: false })

// Operates only on an exported copy; current runtime code does not import this module.
export function migrateDraftSnapshot(input: unknown) {
 if (!object(input)) throw new Error('invalid snapshot')
 const snapshot = structuredClone(input)
 const report = { changed: 0, pending: 0, entries: [] as { tool: string; status: string; reason: string }[] }
 const record = (tool: string, changed: boolean, reason: string) => {
  report[changed ? 'changed' : 'pending']++
  report.entries.push({ tool, status: changed ? 'converted' : 'pending', reason })
 }
 if (typeof input.draftOwner !== 'string' || !input.draftOwner || !input.connection?.origin || !input.draftOwner.startsWith(input.connection.origin + '|')) {
  record('workspace', false, 'owner-unconfirmed'); return { snapshot, report }
 }
 const tools = object(snapshot.toolDrafts) ? snapshot.toolDrafts : {}
 if (snapshot.toolDrafts !== undefined && !object(snapshot.toolDrafts)) {
  record('workspace', false, 'invalid-tool-drafts'); return { snapshot, report }
 }
 const draft = snapshot.draft
 if (object(draft) && oldVersion(draft)) {
  try {
   if (snapshot.sites?.origin !== snapshot.connection.origin) throw new Error('site-catalog-unconfirmed')
   const catalog = snapshot.sites.items
   if (!Array.isArray(catalog)) throw new Error('invalid-catalog')
   const sites = siteOptions(catalog.map(site => ({ ...site, domains: Array.isArray(site.domains) ? [...site.domains].sort((a, b) => Number(b?.is_primary === 1) - Number(a?.is_primary === 1)).map(domain => typeof domain === 'string' ? domain : domain?.domain) : site.domains }))), next = structuredClone(draft)
   next.gscDrafts ||= {}
   for (const [part, property, value] of [
    ['gsc', draft.gsc?.gsc?.property, draft.gsc],
    ['dailyDraft', draft.dailyDraft?.gsc?.property, draft.dailyDraft],
    ['manual', draft.manual?.property, object(draft.manual) && Object.values(draft.manual).some(v => v !== '' && v !== false) ? draft.manual : null]
   ] as [string, string, unknown][]) {
    if (value == null) continue
    const id = typeof property === 'string' ? matchWebsite(sites, property) : null
    if (!id) throw new Error('resource-owner-unconfirmed')
    const target = next.gscDrafts[id] || emptyGsc()
    const existing = target[part]
    const occupied = part === 'manual' ? object(existing) && Object.values(existing).some(v => v !== '' && v !== false) : existing != null
    if (occupied && JSON.stringify(existing) !== JSON.stringify(value)) throw new Error('target-conflict')
    next.gscDrafts[id] = { ...target, [part]: value }
   }
   Object.assign(next, next.gscDrafts[String(next.websiteId)] || emptyGsc(), { version: 2 })
   snapshot.draft = next
   record('gsc', true, 'unique-resource-mapping')
  } catch { record('gsc', false, 'catalog-owner-or-target-conflict') }
 } else if (object(draft) && draft.version !== 2) record('gsc', false, 'unknown-version')

 for (const tool of ['renewal', 'income']) {
  const globalKey = tool + ':global'
  // Never merge into an already current global draft without explicit conflict decisions.
  if (tools[globalKey] != null) {
   if (!object(tools[globalKey]) || tools[globalKey].version !== 2) record(tool, false, 'existing-global-unconfirmed')
   else if (Object.keys(tools[globalKey].legacy || {}).length || Object.keys(tools).some(key => key.startsWith(tool + ':') && key !== globalKey)) record(tool, false, 'existing-global-originals-await-verification')
   continue
  }
  const originals = Object.entries(tools).filter(([key]) => key.startsWith(tool + ':') && key !== globalKey)
  if (!originals.length) continue
  const targets = new Map<string, [string, RecordValue][]>()
  const legacy: RecordValue = {}
  for (const [key, value] of originals) {
   if (tool === 'renewal') {
    if (!object(value) || !oldVersion(value) || value.domains !== undefined && !object(value.domains)) { legacy[key] = value; continue }
    const forms = { ...value.domains }
    if (Object.entries(forms).some(([id, form]) => !positive(id) || !object(form) || typeof form.raw !== 'string' || typeof form.expiry_date !== 'string')) { legacy[key] = value; continue }
    if (positive(value.id) && typeof value.raw === 'string' && typeof value.expiry_date === 'string') {
     // The active fields are newer than their per-domain slot, just as when switching in Renewal.vue.
     forms[String(value.id)] = { raw: value.raw, expiry_date: value.expiry_date }
    } else if (value.raw || value.expiry_date || !Object.keys(forms).length) { legacy[key] = value; continue }
    for (const [id, form] of Object.entries(forms)) targets.set(id, [...(targets.get(id) || []), [key, form as RecordValue]])
    continue
   }
   const siteId = key.slice(tool.length + 1)
   const target = object(value) && oldVersion(value)
    ? value.scope === 'adsense' ? positive(value.account_id) ? 'adsense:' + value.account_id : ''
    : (value.scope === undefined || value.scope === 'website') && positive(siteId) ? 'website:' + siteId : ''
    : ''
   if (!target) { legacy[key] = value; continue }
   targets.set(target, [...(targets.get(target) || []), [key, value as RecordValue]])
  }
  const values: RecordValue = {}
  for (const [target, sources] of targets) {
   if (sources.length !== 1) { for (const [key] of sources) legacy[key] = tools[key]; continue }
   const value = sources[0]![1]
   if (tool === 'renewal') {
    if (typeof value.raw !== 'string' || typeof value.expiry_date !== 'string') { legacy[sources[0]![0]] = value; continue }
    values[target] = { raw: value.raw, expiry_date: value.expiry_date }
   } else values[target] = { ...emptyIncome(), ...value, confirmed: false }
  }
  const selectedRenewal = tool === 'renewal' && originals.length === 1 && !legacy[originals[0]![0]] ? originals[0]![1] as RecordValue : null
  const activeRenewal = selectedRenewal && positive(selectedRenewal.id) && values[String(selectedRenewal.id)]
   ? { id: String(selectedRenewal.id), ...values[String(selectedRenewal.id)] } : { id: '', raw: '', expiry_date: '' }
  tools[globalKey] = tool === 'renewal'
   ? { version: 2, ...activeRenewal, domains: values, legacy }
   : { version: 2, activeKey: 'website:none', draft: { scope: 'website', account_id: '', ...emptyIncome() }, forms: values, legacy }
  record(tool, true, 'new-global-originals-retained')
  if (Object.keys(legacy).length) record(tool, false, 'ambiguous-or-conflicting-originals-retained')
 }
 for (const [key, value] of Object.entries(tools)) {
  if (!/^maintenance:[1-9]\d*$/.test(key) || !object(value) || value.version === 2) continue
  if (!oldVersion(value) || !['github', 'wordpress', 'resource'].includes(value.kind)) { record('maintenance', false, 'unknown-format'); continue }
  tools[key] = { version: 2, active: value, kinds: {} }
  record('maintenance', true, 'active-kind-retained')
 }
 const bindings = tools['bindings:global']
 if (object(bindings) && bindings.version === 1) {
  try {
   const rules = validateToolBindings(bindings.rules)
   for (const rule of defaultToolBindings.filter(rule => rule.tool === 'site-search')) {
    if (rules.some(existing => existing.pattern === rule.pattern)) continue
    if (rules.length === 32) throw new Error('capacity')
    rules.push({ ...rule })
   }
   tools['bindings:global'] = { ...bindings, version: 2, rules }
   record('bindings', true, 'current-rules-validated')
  } catch { record('bindings', false, 'invalid-rules-or-capacity') }
 }
 if (snapshot.toolDrafts !== undefined || Object.keys(tools).length) snapshot.toolDrafts = tools
 return { snapshot, report }
}
