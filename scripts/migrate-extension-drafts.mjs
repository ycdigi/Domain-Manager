import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { build } from 'esbuild'

try {
 const { values } = parseArgs({ options: { input: { type: 'string' }, output: { type: 'string' } }, strict: true })
 if (!values.input) throw new Error('input required')
 const source = fs.readFileSync(values.input)
 const compiled = await build({ entryPoints: [fileURLToPath(new URL('../extension/src/draft-migration.ts', import.meta.url))], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' })
 const { migrateDraftSnapshot } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'))
 const result = migrateDraftSnapshot(JSON.parse(source))
 if (values.output) fs.writeFileSync(values.output, JSON.stringify(result.snapshot, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
 console.log(JSON.stringify({ mode: values.output ? 'new-copy' : 'preview', input_sha256: createHash('sha256').update(source).digest('hex'), ...result.report }, null, 2))
} catch {
 // Input, OS and JSON errors can embed draft text or credentials; never echo them.
 console.error('迁移未完成：请检查参数、JSON 格式、工作区归属和输出路径（必须是新文件）。原输入未修改。')
 process.exitCode = 1
}
