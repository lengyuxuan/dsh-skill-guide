import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { FakeCatalog, makeHarness } from './helpers.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

test('01: bundle manifest declares a localized DSH bundle with a client half and an icon', async () => {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const zh = JSON.parse(await readFile(join(root, 'locale/zh.json'), 'utf8'))
  const en = JSON.parse(await readFile(join(root, 'locale/en.json'), 'utf8'))
  const icon = await readFile(join(root, 'icon.svg'), 'utf8')
  assert.equal(manifest.name, '@fangjinlyx/dsh-skill-guide')
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.repository.url, 'git+https://github.com/lengyuxuan/dsh-skill-guide.git')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.3')
  assert.equal(zh.meta.title, '技能导读')
  assert.equal(en.meta.title, 'Skill guide')
  assert.match(zh.meta.description, /技能导读/)
  assert.match(icon, /<svg[^>]+viewBox="0 0 36 36"/)
  assert.match(await readFile(join(root, 'cordis.patch.yml'), 'utf8'), /id: skill-guide/)
  assert.match(await readFile(join(root, 'cordis.patch.yml'), 'utf8'), /name: '@fangjinlyx\/dsh-skill-guide'/)
  assert.match(await readFile(join(root, 'client.js'), 'utf8'), /id: '@fangjinlyx\/dsh-skill-guide'/)
})

test('01: global and workspace blocks partition, sort, count and mark overrides without model calls', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('zeta'),
      FakeCatalog.globalEntry('alpha'),
      FakeCatalog.globalEntry('shared'),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
      FakeCatalog.globalEntry('ov-skill', {
        source: { kind: 'openviking_skills', provider: 'openviking', ref: 'viking://resources/x' },
        original: { available: false, kind: 'none', locator: 'viking://resources/x', reason: '远程来源没有本地路径。' },
      }),
    ],
    projects: {
      'ws-a': [
        FakeCatalog.projectEntry('shared'),
        FakeCatalog.projectEntry('p-only'),
      ],
      'ws-b': [FakeCatalog.projectEntry('b-only')],
    },
    defaultWorkspaceId: 'ws-a',
    viewingInfo: {
      kind: 'preset',
      preset: 'designer',
      label: 'Agent preset · designer',
      description: '按最近会话的 Agent preset 作用域查看。',
    },
  })
  const { app, models, store } = await makeHarness(t, { catalog })
  const view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.workspace.id, 'ws-a')
  assert.deepEqual(view.workspaces.map((item) => item.id), ['ws-a', 'ws-b'])
  assert.equal(view.viewingContext.kind, 'preset')
  assert.equal(view.viewingContext.preset, 'designer')
  assert.match(view.viewingContext.label, /designer/)
  assert.equal(models.calls.length, 0)

  const globalNames = view.blocks.global.entries.map((entry) => entry.name)
  assert.deepEqual(globalNames, ['alpha', 'ov-skill', 'shared', 'zeta'])
  assert.equal(view.blocks.global.totalCount, 5)
  assert.equal(view.blocks.global.availableCount, 4)
  assert.equal(view.blocks.global.disabledCount, 1)
  assert.equal(view.blocks.global.availableCount + view.blocks.global.disabledCount, view.blocks.global.totalCount)
  const sharedGlobal = view.blocks.global.entries.find((entry) => entry.name === 'shared')
  assert.equal(sharedGlobal.overridden, true)
  assert.equal(sharedGlobal.source.kind, 'bundled')
  assert.equal(sharedGlobal.disabled, false)
  assert.equal(sharedGlobal.status, 'pending')
  assert.equal(sharedGlobal.hasCard, false)
  assert.equal(sharedGlobal.summary, null)
  assert.equal(sharedGlobal.titleZh, null)
  assert.deepEqual(sharedGlobal.tags, [])
  assert.match(sharedGlobal.sourceLabel, /内置/)
  const ov = view.blocks.global.entries.find((entry) => entry.name === 'ov-skill')
  assert.match(ov.sourceLabel, /OpenViking/)
  assert.equal(ov.original.available, false)
  assert.equal(ov.original.locator, 'viking://resources/x')
  assert.match(ov.original.reason, /远程来源/)

  const workspaceNames = view.blocks.workspace.entries.map((entry) => entry.name)
  assert.deepEqual(workspaceNames, ['p-only', 'shared'])
  assert.equal(view.blocks.workspace.totalCount, 2)
  assert.equal(view.blocks.workspace.availableCount, 2)
  const sharedProject = view.blocks.workspace.entries.find((entry) => entry.name === 'shared')
  assert.equal(sharedProject.source.kind, 'project-dsh')
  assert.equal(sharedProject.overridden, false)
  assert.equal(sharedProject.status, 'pending')
  assert.ok(!workspaceNames.includes('alpha'))
  assert.equal(view.blocks.global.entries.some((entry) => entry.name === 'p-only'), false)
  assert.ok(!globalNames.includes('off-skill'))

  const withDisabled = await app.getView({ showDisabled: true })
  assert.equal(withDisabled.ok, true)
  assert.ok(withDisabled.blocks.global.entries.some((entry) => entry.name === 'off-skill' && entry.disabled === true))
  assert.equal(withDisabled.blocks.global.availableCount, 4)
  assert.equal(withDisabled.blocks.global.disabledCount, 1)
  assert.equal(withDisabled.blocks.global.matchCount, 5)
  assert.equal(models.calls.length, 0)

  const before = store.snapshot()
  const switched = await app.getView({ workspaceId: 'ws-b' })
  assert.equal(switched.ok, true)
  assert.equal(switched.workspace.id, 'ws-b')
  assert.deepEqual(switched.blocks.workspace.entries.map((entry) => entry.name), ['b-only'])
  assert.equal(switched.blocks.workspace.totalCount, 1)
  const sharedOnB = switched.blocks.global.entries.find((entry) => entry.name === 'shared')
  assert.equal(sharedOnB.overridden, false)
  assert.deepEqual(store.snapshot(), before, 'switching workspaces must not mutate stored data')
  assert.equal(models.calls.length, 0)

  const back = await app.getView({ workspaceId: 'ws-a' })
  assert.equal(back.blocks.workspace.entries.find((entry) => entry.name === 'p-only').status, 'pending')
  assert.equal(back.blocks.global.entries.find((entry) => entry.name === 'shared').overridden, true)
  assert.equal(models.calls.length, 0)
})

test('01: default workspace follows the catalog, scope is explicit, and unknown workspaces are rejected', async (t) => {
  const catalog = new FakeCatalog({
    workspaces: [
      { id: 'one', title: '目录一', path: 'E:/one' },
      { id: 'two', title: '目录二', path: 'E:/two' },
    ],
    defaultWorkspaceId: 'two',
    viewingInfo: {
      kind: 'global',
      preset: null,
      label: '全局层',
      description: '没有带作用域的最近会话，仅显示全局层（不包含 preset 专属 skill）。',
    },
    projects: { one: [], two: [] },
    global: [],
  })
  const { app, models } = await makeHarness(t, { catalog })
  const view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.workspace.id, 'two')
  assert.equal(view.viewingContext.kind, 'global')
  assert.equal(view.viewingContext.preset, null)
  assert.match(view.viewingContext.description, /不包含 preset 专属/)
  assert.equal(view.blocks.global.totalCount, 0)
  assert.equal(view.blocks.global.entries.length, 0)
  assert.equal(view.blocks.global.availableCount, 0)
  assert.equal(view.blocks.workspace.totalCount, 0)
  assert.equal(view.blocks.workspace.entries.length, 0)
  assert.deepEqual(view.blocks.global.statusCounts, { fresh: 0, stale: 0, failed: 0, pending: 0 })
  assert.equal(models.calls.length, 0)

  const bad = await app.getView({ workspaceId: 'not-registered' })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'WORKSPACE_UNKNOWN')
  assert.match(bad.error.message, /登记/)
  assert.equal(models.calls.length, 0)
})

test('01: no registered workspace is an honest empty state rather than the process directory', async (t) => {
  const catalog = new FakeCatalog({ workspaces: [], defaultWorkspaceId: null, global: [FakeCatalog.globalEntry('global-only')] })
  const { app } = await makeHarness(t, { catalog })
  const view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.workspace, null)
  assert.deepEqual(view.workspaces, [])
  assert.equal(view.blocks.global.entries[0].name, 'global-only')
  assert.equal(view.blocks.workspace.entries.length, 0)
  assert.equal(view.blocks.workspace.totalCount, 0)
  assert.equal(view.blocks.workspace.workspace, null)
})
