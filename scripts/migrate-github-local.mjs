import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'

let temporary
try {
 const { values } = parseArgs({ options: { input: { type: 'string' }, output: { type: 'string' } }, strict: true })
 if (!values.input || !process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.CREDENTIAL_ENCRYPTION_KEY.length < 32) throw new Error('parameters')
 temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-github-local-'))
 const database = path.join(temporary, 'copy.sqlite')
 const transport = payload => JSON.parse(execFileSync('python3', [fileURLToPath(new URL('./lib/local-github-db.py', import.meta.url))], { input: JSON.stringify({ database, ...payload }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 128 * 1024 * 1024 }))
 const { rows } = transport({ action: 'read', input: values.input })
 const compiled = await build({ entryPoints: [fileURLToPath(new URL('./lib/github-migration.ts', import.meta.url))], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' })
 const { planGithubMigration } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'))
 const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
 const plan = await planGithubMigration(rows, process.env.CREDENTIAL_ENCRYPTION_KEY, today)
 if (plan.report.pending.some(item => item.reason === 'credential-decrypt-failed')) throw new Error('decrypt')
 const checks = transport({ action: 'apply', writes: plan.writes, output: values.output })
 console.log(JSON.stringify({ mode: values.output ? 'new-copy' : 'preview', input_sha256: createHash('sha256').update(fs.readFileSync(values.input)).digest('hex'), ...plan.report, checks }, null, 2))
} catch {
 console.error('本地 GitHub 迁移未完成：请核对完整 SQL 副本、现有加密配置、结构与新输出路径。原输入未修改；错误详情未输出以保护凭据。')
 process.exitCode = 1
} finally {
 if (temporary) fs.rmSync(temporary, { recursive: true, force: true })
}
