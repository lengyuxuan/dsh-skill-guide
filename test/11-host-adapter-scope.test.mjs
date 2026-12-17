import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

test('host adapter passes the preset scope key, not the disposer lease, so preset-contained filesystem skills enter the view', async (t) => {
  const scopeKey = { scope: 'standard-preset-layer' }
  let disposed = 0
  const lease = {
    key: scopeKey,
    async [Symbol.asyncDispose]() {
      disposed += 1
    },
  }
  const snapshots = []
  let route = null
  const effects = []
  const presetSkill = {
    name: 'example-preset-skill',
    description: 'Demonstrate a skill supplied by an agent preset.',
    whenToUse: 'When a test needs a preset-scoped skill.',
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'custom',
    provider: 'skill-filesystem',
    path: 'X:/fixtures/skills/example-preset-skill/SKILL.md',
    resourceBase: { kind: 'directory', path: 'X:/fixtures/skills/example-preset-skill' },
  }
  const ctx = {
    workspaceRegistry: {
      list() {
        return [{ id: 'workspace-1', title: 'demo', path: 'E:/demo', sessionIds: ['session-1'] }]
      },
    },
    sessionQuery: {
      async listSessions() {
        return [{ header: { id: 'session-1', cwd: 'E:/demo', agentPreset: 'standard' } }]
      },
    },
    agentPresets: {
      async acquireScope(id) {
        assert.equal(id, 'standard')
        return lease
      },
    },
    skills: {
      async snapshot(options) {
        snapshots.push(options)
        if (options.scope === scopeKey && options.cwd === undefined) {
          return { complete: true, skills: [presetSkill] }
        }
        return { complete: true, skills: options.cwd === undefined ? [] : [presetSkill] }
      },
      async get(name, options) {
        if (name !== presetSkill.name || options.scope !== scopeKey) return undefined
        return { ...presetSkill, content: '# Example preset skill\n\nDemonstrate a preset-scoped skill.' }
      },
    },
    modelController: {
      async catalog() {
        return {
          default: { provider: 'fake-provider', model: 'fake-model' },
          groups: [{ id: 'fake-provider', name: 'Fake provider', models: [{ id: 'fake-model', name: 'Fake model' }] }],
          failures: [],
        }
      },
    },
    llm: {
      async resolveModelInfo() { return { context: { contextWindow: 8192 } } },
    },
    connection: {
      fetch: {
        async register(definition) {
          route = definition
          return async () => {}
        },
      },
    },
    get() { return undefined },
    fiber: { entry: {} },
    effect(fn) {
      const result = fn()
      effects.push(result)
      return () => {}
    },
  }
  t.after(async () => {
    for (const effect of effects.reverse()) {
      try {
        if (typeof effect === 'function') await effect()
        else if (effect && typeof effect.then === 'function') {
          const disposer = await effect
          if (typeof disposer === 'function') await disposer()
        }
      } catch {
        // best-effort test cleanup
      }
    }
  })

  apply(ctx, {})
  assert.equal(route.path, '/api/skill-guide.op')
  const response = await route.fetch(new Request('http://127.0.0.1/api/skill-guide.op', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'get-view', args: {} }),
  }))
  const view = await response.json()
  assert.equal(view.ok, true)
  assert.equal(view.viewingContext.kind, 'preset')
  assert.equal(view.viewingContext.preset, 'standard')
  assert.deepEqual(view.blocks.global.entries.map((entry) => entry.name), ['example-preset-skill'])
  assert.equal(view.blocks.global.totalCount, 1)
  assert.equal(snapshots.length >= 2, true)
  const globalSnapshot = snapshots.find((options) => options.cwd === undefined)
  assert.equal(globalSnapshot.scope, scopeKey)
  assert.notEqual(globalSnapshot.scope, lease)
  assert.equal(snapshots.find((options) => options.cwd !== undefined).scope, scopeKey)
  assert.equal(disposed, 1, 'the scope lease itself must still be released exactly once')
})
