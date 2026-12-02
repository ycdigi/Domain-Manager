import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const failures = []
const markdown = []
const walk = directory => {
  // Private ignored visual artifacts are historical local data, outside maintained Markdown.
  if (path.resolve(directory) === path.resolve('remove/.hallmark') || !fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (file.endsWith('.md')) markdown.push(file)
  }
}
walk('docs'); walk('remove')
markdown.push('extension/README.md')
for (const name of fs.readdirSync(root)) if (name.endsWith('.md')) markdown.push(name)
for (const file of markdown) {
  const body = fs.readFileSync(file, 'utf8')
  if ((body.match(/^```/gm) || []).length % 2) failures.push(`${file}: unclosed code fence`)
  for (const match of body.matchAll(/!?\[[^\n]*?\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0]
    if (!target || /^\w+:/.test(target)) continue
    const resolved = path.resolve(path.dirname(file), decodeURIComponent(target))
    if (!fs.existsSync(resolved)) failures.push(`${file}: missing link ${target}`)
  }
}
const ledger = JSON.parse(fs.readFileSync('docs/audit/moves.json', 'utf8'))
const { createHash } = await import('node:crypto')
for (const move of ledger) {
  if (fs.existsSync(move.source)) failures.push(`retired source exists: ${move.source}`)
  if (!fs.existsSync(move.destination)) { failures.push(`archive missing: ${move.destination}`); continue }
  const hash = createHash('sha256').update(fs.readFileSync(move.destination)).digest('hex')
  if (hash !== move.sha256_after) failures.push(`archive content changed: ${move.destination}`)
}
// Archive material must never be imported into current code or included by TS configuration.
for (const directory of ['src', 'extension/src', 'functions', 'shared', 'workers', 'tests', 'scripts']) {
  const inspect = location => {
    for (const entry of fs.readdirSync(location, { withFileTypes: true })) {
      const file = path.join(location, entry.name)
      if (entry.isDirectory()) inspect(file)
      else if (/\.(ts|vue|mjs|py|css)$/.test(file)) {
        const source = fs.readFileSync(file, 'utf8')
        if (/(?:from\s*|import\s*\(|@import\s*|new URL\s*\()["'`][^"'`]*\bremove\//.test(source)) failures.push(`${file}: imports retired archive`)
      }
    }
  }
  inspect(directory)
}
for (const file of ['tsconfig.json', 'tsconfig.node.json', 'tsconfig.monitor.json', 'functions/tsconfig.json', 'extension/tsconfig.json', 'vite.config.ts']) {
  if (/(?:^|["'\s./])remove(?:\/|["'])/.test(fs.readFileSync(file, 'utf8'))) failures.push(`${file}: references retired archive`)
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log(`maintenance check passed: ${markdown.length} Markdown files, ${ledger.length} archived files`)
