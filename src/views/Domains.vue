<template>
  <div class="workspace-page">
    <WorkspaceHeading title="域名资产" subtitle="注册信息、在线状态与网站归属">
      <UiIconButton icon="refresh" label="刷新域名" :loading="loading" @click="load(true)" />
      <el-button type="primary" :icon="Plus" @click="openCreate">新增域名</el-button>
    </WorkspaceHeading>
    <div v-if="error" class="page-error" role="alert">{{ error }}<UiIconButton icon="refresh" label="重试" @click="load(true)" /></div>
    <section class="page-panel" v-loading="loading">
      <div class="panel-heading"><h2>全部域名</h2><span class="page-muted">{{ domains.length }} 个</span></div>
      <p v-if="domains.length" class="page-muted" aria-label="年化续费预算">年化续费报价：<template v-for="total in costs.totals" :key="total.currency">{{ total.currency }} {{ total.amount.toFixed(2) }}（{{ total.count }} 个） </template><span v-if="!costs.totals.length">暂无完整报价</span><span v-if="costs.unknown"> · {{ costs.unknown }} 个未计入（缺少报价、币种或期限）</span>。仅预算，不是已支付费用；不跨币种合计。</p>
      <el-table v-if="domains.length" :data="domains" empty-text="暂无域名">
        <el-table-column prop="domain" label="域名" min-width="190" />
        <el-table-column label="所属网站" min-width="180"><template #default="{row}"><el-select :model-value="row.website_id || undefined" clearable placeholder="未分配" :aria-label="`${row.domain} 所属网站`" @change="value=>assignWebsite(row,value)"><el-option v-for="site in websites" :key="site.id" :value="site.id" :label="site.name" /></el-select></template></el-table-column>
        <el-table-column prop="domain_role" label="用途" /><el-table-column prop="registrar" label="注册商" /><el-table-column prop="registrar_date" label="注册日期" min-width="110" /><el-table-column prop="expiry_date" label="到期日期" min-width="110" /><el-table-column prop="status" label="状态" />
        <el-table-column prop="dns_config" label="DNS 设置" min-width="160" show-overflow-tooltip><template #default="{row}">{{ row.dns_config || '未记录' }}</template></el-table-column>
        <el-table-column label="续费报价" min-width="190"><template #default="{row}"><span :title="row.renewal_price_checked_date ? `核对：${row.renewal_price_checked_date}；报价不是实际支出` : '报价不是实际支出'">{{ row.renewal_price == null ? '未记录' : `${row.renewal_currency} ${row.renewal_price.toFixed(2)} / ${row.renewal_period_months ? row.renewal_period_months+' 个月' : '期限未注明'}` }}</span></template></el-table-column>
        <el-table-column label="Ahrefs" min-width="155"><template #default="{row}"><el-button text :title="row.seo_saved_at ? `保存：${row.seo_saved_at}` : '查看指标历史'" @click="seoDomain=row">{{ row.seo_saved_at ? `DR ${row.seo_dr} · ${row.seo_keywords} 词` : '查看' }}</el-button></template></el-table-column>
        <el-table-column label="操作" width="200"><template #default="{row}"><UiIconButton icon="search" label="检查" text :loading="checkingId===row.id" @click="checkDomain(row)" /><UiIconButton icon="edit" label="编辑" text @click="openEdit(row)" /><UiIconButton icon="delete" label="删除" text type="danger" @click="removeDomain(row)" /></template></el-table-column>
      </el-table>
      <p v-else-if="!loading" class="page-empty">还没有域名资产。</p>
    </section>

    <el-drawer :model-value="!!seoDomain" :title="`${seoDomain?.domain || ''} · Ahrefs`" size="min(900px, 96vw)" destroy-on-close @close="seoDomain=null"><DomainSeoHistory v-if="seoDomain" :domain-id="seoDomain.id" /></el-drawer>
    <el-dialog v-model="dialogVisible" :title="editingId ? '编辑域名' : '新增域名'" width="min(680px, 94vw)" destroy-on-close>
      <el-form label-position="top" class="page-form page-form-grid" @submit.prevent="saveDomain">
        <el-form-item label="域名" required><el-input v-model="form.domain" maxlength="255" /></el-form-item>
        <el-form-item label="所属网站"><el-select v-model="form.website_id" clearable :placeholder="editingId ? '未分配' : '自动新建对应网站'"><el-option v-for="site in websites" :key="site.id" :label="site.name" :value="site.id" /></el-select></el-form-item>
        <el-form-item label="注册商" required><el-input v-model="form.registrar" /></el-form-item>
        <el-form-item label="注册商链接"><el-input v-model="form.registrar_link" /></el-form-item>
        <el-form-item label="注册日期" :required="!optionalDates"><el-date-picker v-model="form.registrar_date" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="到期日期" :required="!optionalDates"><el-date-picker v-model="form.expiry_date" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="DNS 设置"><el-input v-model="form.dns_config" aria-label="DNS 设置" type="textarea" :rows="2" maxlength="2000" placeholder="注册商显示的 DNS 模式或名称服务器；不是实时解析记录" /></el-form-item>
        <el-form-item label="续费报价"><el-input v-model="form.renewal_price" aria-label="续费报价" inputmode="decimal" placeholder="未识别则留空，0 表示免费" /></el-form-item>
        <el-form-item label="报价币种"><el-input v-model="form.renewal_currency" aria-label="报价币种" maxlength="3" placeholder="USD / CNY / EUR" /></el-form-item>
        <el-form-item label="报价期限（月）"><el-input v-model="form.renewal_period_months" aria-label="报价期限（月）" inputmode="numeric" placeholder="未知留空；12 表示一年" /></el-form-item>
        <el-form-item label="服务类型" required><el-input v-model="form.service_type" /></el-form-item>
        <el-form-item label="域名用途"><el-select v-model="form.domain_role"><el-option v-for="role in domainRoles" :key="role" :label="role" :value="role" /></el-select></el-form-item>
        <el-form-item label="状态"><el-select v-model="form.status"><el-option label="在线" value="在线" /><el-option label="离线" value="离线" /></el-select></el-form-item>
        <el-form-item label="备注"><el-input v-model="form.memo" type="textarea" :rows="2" maxlength="2000" /></el-form-item>
      </el-form>
      <template #footer><div class="dialog-footer"><el-button :disabled="saving" @click="dialogVisible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveDomain">保存</el-button></div></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { nextCachedRefresh } from '../utils/workspaceCache'
import { useVisibleRefresh } from '../composables/useVisibleRefresh'
import UiIconButton from '../components/UiIconButton.vue'
import { computed, reactive, ref } from 'vue'
import { renewalCostSummary, validateDomainMetadata, type DomainMetadata } from '../../shared/domain-renewal'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import DomainSeoHistory from '../components/DomainSeoHistory.vue'
import WorkspaceHeading from '../components/WorkspaceHeading.vue'
import type { Website } from '../api/websites'
import { api } from '../utils/request'
import { cachedGet, invalidateData } from '../utils/workspaceCache'
import { confirmAction, isDismissed } from '../utils/feedback'
import { getWriteQueue } from '../utils/writeQueue'

interface DomainRecord extends DomainMetadata { id: number; website_id: number | null; domain: string; registrar: string; registrar_link?: string | null; registrar_date: string; expiry_date: string; service_type: string; domain_role: '主域名' | '跳转域名' | '备用域名'; is_primary: number; status: '在线' | '离线'; memo?: string | null; last_status_check_at?: string | null; seo_dr?:number|null;seo_keywords?:number|null;seo_saved_at?:string|null }
const domainRoles = ['主域名', '跳转域名', '备用域名'] as const
const queue = getWriteQueue()
const seoDomain=ref<DomainRecord|null>(null)
const domains = ref<DomainRecord[]>([])
const costs=computed(()=>renewalCostSummary(domains.value))
const websites = ref<Website[]>([])
const loading = ref(false); const saving = ref(false); const error = ref(''); const dialogVisible = ref(false); const editingId = ref<number>(); const checkingId = ref<number | null>(null)
const emptyForm = () => ({ website_id: undefined as number | undefined, domain: '', registrar: '', registrar_link: '', registrar_date: '', expiry_date: '', service_type: '网站', domain_role: '备用域名', status: '离线', memo: '', dns_config:'', renewal_price:'', renewal_currency:'', renewal_period_months:'' })
const form = reactive(emptyForm())
const optionalDates=computed(()=>websites.value.find(site=>site.id===form.website_id)?.ownership==='企业客户网站')
const load = async (force = false) => {
  loading.value = true; error.value = ''
  try {
    const [domainRows, websiteRows] = await Promise.all([cachedGet<DomainRecord[]>('/api/domains', force), cachedGet<Website[]>('/api/websites', force)])
    domains.value = queue.applyPendingDomains(domainRows); websites.value = websiteRows
  } catch (e) { error.value = e instanceof Error ? e.message : '域名资产读取失败' }
  finally { loading.value = false }
}
const resetForm = () => { Object.assign(form, emptyForm()); editingId.value = undefined }
const openCreate = () => { resetForm(); dialogVisible.value = true }
const openEdit = (item: DomainRecord) => { resetForm(); editingId.value = item.id; Object.assign(form, { website_id: item.website_id || undefined, domain: item.domain, registrar: item.registrar, registrar_link: item.registrar_link || '', registrar_date: item.registrar_date, expiry_date: item.expiry_date, service_type: item.service_type, domain_role: item.domain_role, status: item.status, memo: item.memo || '', dns_config:item.dns_config||'', renewal_price:item.renewal_price==null?'':String(item.renewal_price), renewal_currency:item.renewal_currency||'', renewal_period_months:item.renewal_period_months==null?'':String(item.renewal_period_months) }); dialogVisible.value = true }
const saveDomain = async () => {
  if (saving.value) return
  saving.value = true
  try {
    const body = { ...form, website_id: form.website_id ?? null, registrar_link: form.registrar_link || null, memo: form.memo || null, dns_config:form.dns_config.trim()||null, renewal_price:form.renewal_price.trim()===''?null:Number(form.renewal_price), renewal_currency:form.renewal_currency.trim().toUpperCase()||null, renewal_period_months:form.renewal_period_months.trim()===''?null:Number(form.renewal_period_months) }
    const validation=validateDomainMetadata(body);if(validation)throw new Error(validation)
    if (editingId.value) await api.patch(`/api/domains/${editingId.value}`, body)
    else await api.post('/api/domains', body)
    dialogVisible.value = false; invalidateData('/api/domains', '/api/websites'); await load(true); ElMessage.success('域名已保存')
  } catch (e) { ElMessage.error(e instanceof Error ? e.message : '域名保存失败') }
  finally { saving.value = false }
}
const assignWebsite = async (item: DomainRecord, value: number | undefined) => {
  try { const updated = await api.patch<DomainRecord>(`/api/domains/${item.id}`, { website_id: value ?? null }); Object.assign(item, updated); invalidateData('/api/domains', '/api/websites'); ElMessage.success(value ? '网站归属已更新' : '域名已设为未分配') }
  catch (e) { ElMessage.error(e instanceof Error ? e.message : '网站归属更新失败'); await load(true) }
}
const checkDomain = async (item: DomainRecord) => {
  if (checkingId.value != null) return
  checkingId.value = item.id
  try {
    const result = await api.post<{ status: '在线' | '离线' }>('/api/domains/check', { domain: item.domain })
    const checkedAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    queue.enqueue({ type: 'domain_patch', id: item.id, fields: { status: result.status, last_status_check_at: checkedAt } })
    Object.assign(item, { status: result.status, last_status_check_at: checkedAt })
    const synced = await queue.flush()
    ElMessage[synced.pending ? 'warning' : 'success'](synced.pending ? '检查完成，状态已保存在本机待同步' : `检查完成：${result.status}`)
  } catch (e) { ElMessage.error(e instanceof Error ? e.message : '域名检查失败') }
  finally { checkingId.value = null }
}
const removeDomain = async (item: DomainRecord) => {
  try { await confirmAction(`删除域名“${item.domain}”？`, '删除域名', { confirmButtonText: '删除' }); await api.delete(`/api/domains/${item.id}`); invalidateData('/api/domains', '/api/websites'); await load(true); ElMessage.success('域名已删除') }
  catch (e) { if (!isDismissed(e)) ElMessage.error(e instanceof Error ? e.message : '域名删除失败') }
}
void load()

useVisibleRefresh(async()=>{if(!dialogVisible.value&&!saving.value)await load()}, 300000, () => nextCachedRefresh(['/api/domains', '/api/websites'], 300000))
</script>
