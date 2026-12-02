import { legacyGithubToken } from '../../shared/github-token'
import { githubPushUrl } from '../../shared/website-maintenance'
import { encryptCredential, decryptCredential } from '../../functions/utils/credentials'

type Row = Record<string, any>
type Snapshot = { accounts: Row[]; credentials: Row[]; sites: Row[]; resources: Row[]; links: Row[]; direct: Row[] }
export async function planGithubMigration(rows: Snapshot, key: string, today: string) {
 const writes: { sql: string; values: unknown[] }[] = []
 const report = { tokens: 0, websites: 0, pending: [] as { kind: string; id: number; reason: string }[] }
 const pending = (kind: string, id: number, reason: string) => report.pending.push({ kind, id, reason })
 const usable = new Set<number>()
 for (const account of rows.accounts.filter(row => row.provider === 'github')) {
  const legacy = legacyGithubToken(account.memo)
  const defaults = rows.credentials.filter(row => row.account_id === account.id && row.is_default === 1)
  if (defaults.length > 1) { pending('account', account.id, 'multiple-default-tokens'); continue }
  const existing = defaults[0]
  if (existing) {
   let plaintext: string
   try { plaintext = await decryptCredential(existing.ciphertext, key) }
   catch { pending('account', account.id, 'credential-decrypt-failed'); continue }
   if (legacy && legacy !== plaintext) { pending('account', account.id, 'token-conflict'); continue }
  }
  if (legacy) {
   if (!existing) writes.push({ sql: "INSERT INTO provider_credentials(account_id,label,ciphertext,token_last4,is_default,status) VALUES(?,'默认 Token',?,?,1,'有效')", values: [account.id, await encryptCredential(legacy, key), legacy.slice(-4)] })
   writes.push({ sql: "UPDATE provider_accounts SET memo='',updated_at=CURRENT_TIMESTAMP WHERE id=? AND memo=?", values: [account.id, account.memo] })
   report.tokens++
  }
  if (!legacy && !existing) { pending('account', account.id, 'default-token-missing'); continue }
  if (existing && (existing.status !== '有效' || existing.expires_at && existing.expires_at < today)) { pending('account', account.id, 'default-token-inactive-or-expired'); continue }
  if (account.status !== '正常' || !account.login_email?.trim()) { pending('account', account.id, 'account-inactive-or-email-missing'); continue }
  usable.add(account.id)
 }
 for (const site of rows.sites) {
  const repositories = rows.links.filter(link => link.website_id === site.id && link.role === '代码仓库' && link.is_primary === 1)
   .map(link => rows.resources.find(resource => resource.id === link.resource_id && resource.provider === 'github')).filter(Boolean) as Row[]
  const direct = rows.direct.filter(link => link.website_id === site.id && rows.accounts.some(account => account.id === link.account_id && account.provider === 'github'))
  if (!site.github_push_url && !repositories.length && !direct.length) continue
  if (direct.length > 1 || repositories.length > 1) { pending('website', site.id, 'multiple-candidates'); continue }
  const repository = repositories[0], explicit = site.github_push_url ? githubPushUrl(site.github_push_url) : null
  if (site.github_push_url && !explicit) { pending('website', site.id, 'invalid-explicit-url'); continue }
  const needsRepository = !explicit || !direct.length
  if (needsRepository && (!repository || repository.status !== '正常')) { pending('website', site.id, 'repository-missing-or-inactive'); continue }
  const address = explicit || githubPushUrl(repository!.resource_url || '')
  const accountId = direct[0]?.account_id || repository?.account_id
  if (needsRepository && direct.length && repository?.account_id && repository.account_id !== accountId) { pending('website', site.id, 'account-candidates-conflict'); continue }
  if (!address || !usable.has(accountId)) { pending('website', site.id, 'address-or-credential-unconfirmed'); continue }
  if (!explicit) writes.push({ sql: "UPDATE websites SET github_push_url=? WHERE id=? AND (github_push_url IS NULL OR github_push_url='')", values: [address, site.id] })
  if (!direct.length) writes.push({ sql: 'INSERT INTO website_accounts(website_id,account_id) VALUES(?,?)', values: [site.id, accountId] })
  if (!explicit || !direct.length) report.websites++
 }
 return { writes, report }
}
