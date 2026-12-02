import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
after(() => server.close())

test('malformed messages are rejected before storage, tab, permission or network operations', async () => {
  const { createBridge } = await server.ssrLoadModule('/extension/src/bridge.ts')
  let effects = 0
  const boundary = async () => { effects++; throw new Error('boundary reached') }
  const bridge = createBridge({ storage: { local: { get: boundary, set: boundary, remove: boundary } }, tabs: { query: boundary }, permissions: { contains: boundary } }, boundary)
  for (const message of [
    null, [], {}, { type: 'UNKNOWN' }, { type: 'STATE', windowId: -1 }, { type: 'LOGIN', origin: 1, username: 'name', password: 'pass' },
    { type: 'SITES', force: 'false' }, { type: 'CONTEXT', id: 1, force: 0 }, { type: 'API', path: {}, method: 'GET' },
    { type: 'AHREFS_SAVE', items: {} }, { type: 'CATALOG', kind: 'tokens' }, { type: 'CACHE_DEADLINE', keys: [42] }, { type: 'PROMPTS', page: '1' },
    { type: 'DRAFT' }, { type: 'DRAFT', draft: {}, owner: 42 }, { type: 'TOOL_DRAFT', key: 'income:global', value: {}, owner: false },
    { type: 'PENDING_CAPTURE', capture: { id: 'id', text: 1 } }, { type: 'CAPTURE_TEXT', expectedPage: { tabId: '1', url: 'https://example.test' } }
  ]) await assert.rejects(bridge(message), error => error.message !== 'boundary reached')
  assert.equal(effects, 0)
})

test('current tool-specific versions cross the boundary intact and still enforce owner isolation', async () => {
  const { createBridge } = await server.ssrLoadModule('/extension/src/bridge.ts')
  const state = { draftOwner: 'workspace' }
  const bridge = createBridge({ storage: { local: { get: async () => structuredClone(state), set: async value => Object.assign(state, value) } } })
  for (const key of ['markdown:global', 'prompts:global', 'income:global']) {
    const value = { version: key === 'income:global' ? 2 : 1, raw: 'unchanged' }
    await bridge({ type: 'TOOL_DRAFT', key, value, owner: 'workspace' })
    assert.deepEqual(await bridge({ type: 'TOOL_DRAFT', key }), value)
  }
  await assert.rejects(bridge({ type: 'TOOL_DRAFT', key: 'income:global', value: {}, owner: 'other' }), /工作区已切换/)
  assert.equal(state.toolDrafts['income:global'].raw, 'unchanged')
})
