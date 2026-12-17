import test from 'node:test'
import assert from 'node:assert/strict'
import { FakeCatalog, makeHarness } from './helpers.mjs'

test('04: workspace blocks generate and cache independently, and switching only re-reads local cache', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('shared'),
      FakeCatalog.globalEntry('global-only'),
    ],
    projects: {
      'ws-a': [
        FakeCatalog.projectEntry('shared', { content: '# Project A shared\n\nProject A wins here.' }),
        FakeCatalog.projectEntry('project-a'),
      ],
      'ws-b': [FakeCatalog.projectEntry('project-b')],
    },
    defaultWorkspaceId: 'ws-a',
  })
  const { app, models, clock, store } = await makeHarness(t, { catalog })

  const startA = await app.startUpdate('workspace', 'ws-a', 'incremental')
  assert.equal(startA.ok, true)
  assert.equal(startA.job.block, 'workspace')
  assert.equal(startA.job.workspaceId, 'ws-a')
  assert.equal(startA.job.total, 2)
  const jobA = await app.waitForJob(startA.job.id)
  assert.equal(jobA.status, 'succeeded')
  assert.equal(jobA.succeeded, 2)
  const timeA = new Date(clock.now()).toISOString()
  let doc = store.snapshot()
  assert.equal(doc.global.entries.length, 0, 'the project update must not create global records')
  assert.equal(doc.workspaces['ws-a'].updatedAt, timeA)
  assert.equal(doc.workspaces['ws-a'].path, 'E:/projects/alpha')
  assert.deepEqual(doc.workspaces['ws-a'].entries.map((entry) => entry.name), ['project-a', 'shared'])
  assert.equal(doc.workspaces['ws-b'], undefined)
  assert.equal(models.calls.length, 2)
  assert.ok(models.calls.every((request) => request.provider === 'fake-a'))

  let viewA = await app.getView({ workspaceId: 'ws-a' })
  assert.equal(viewA.blocks.workspace.updatedAt, timeA)
  assert.equal(viewA.blocks.workspace.entries.every((entry) => entry.status === 'fresh'), true)
  assert.equal(viewA.blocks.workspace.entries.find((entry) => entry.name === 'shared').source.kind, 'project-dsh')
  assert.equal(viewA.blocks.global.entries.find((entry) => entry.name === 'shared').status, 'pending')
  assert.equal(viewA.blocks.global.updatedAt, null)
  assert.equal(viewA.blocks.global.entries.find((entry) => entry.name === 'shared').overridden, true)

  clock.advance(10_000)
  const startGlobal = await app.startUpdate('global', null, 'incremental')
  assert.equal(startGlobal.ok, true)
  assert.equal(startGlobal.job.total, 2)
  const jobGlobal = await app.waitForJob(startGlobal.job.id)
  assert.equal(jobGlobal.status, 'succeeded')
  const timeGlobal = new Date(clock.now()).toISOString()
  doc = store.snapshot()
  assert.equal(doc.global.updatedAt, timeGlobal)
  assert.deepEqual(doc.global.entries.map((entry) => entry.name), ['global-only', 'shared'])
  assert.equal(doc.workspaces['ws-a'].updatedAt, timeA, 'global update must not touch the workspace timestamp')
  assert.deepEqual(doc.workspaces['ws-a'].entries.map((entry) => entry.name), ['project-a', 'shared'])
  assert.equal(models.calls.length, 4)

  clock.advance(10_000)
  const startB = await app.startUpdate('workspace', 'ws-b', 'incremental')
  assert.equal(startB.ok, true)
  assert.equal(startB.job.total, 1)
  const jobB = await app.waitForJob(startB.job.id)
  assert.equal(jobB.status, 'succeeded')
  const timeB = new Date(clock.now()).toISOString()
  doc = store.snapshot()
  assert.equal(doc.workspaces['ws-b'].updatedAt, timeB)
  assert.equal(doc.workspaces['ws-b'].path, 'E:/projects/beta')
  assert.deepEqual(doc.workspaces['ws-b'].entries.map((entry) => entry.name), ['project-b'])
  assert.equal(doc.workspaces['ws-a'].updatedAt, timeA)
  assert.equal(doc.global.updatedAt, timeGlobal)
  assert.equal(models.calls.length, 5)

  const beforeSwitch = models.calls.length
  const viewB = await app.getView({ workspaceId: 'ws-b' })
  assert.equal(viewB.ok, true)
  assert.equal(viewB.workspace.id, 'ws-b')
  assert.deepEqual(viewB.blocks.workspace.entries.map((entry) => entry.name), ['project-b'])
  assert.equal(viewB.blocks.workspace.entries[0].status, 'fresh')
  assert.equal(viewB.blocks.workspace.updatedAt, timeB)
  assert.equal(viewB.blocks.global.entries.find((entry) => entry.name === 'shared').overridden, false)
  assert.equal(viewB.blocks.global.updatedAt, timeGlobal)
  assert.equal(models.calls.length, beforeSwitch, 'switching workspaces must not call a model')

  const backA = await app.getView({ workspaceId: 'ws-a' })
  assert.equal(backA.ok, true)
  assert.equal(backA.blocks.workspace.entries.find((entry) => entry.name === 'shared').status, 'fresh')
  assert.equal(backA.blocks.workspace.entries.find((entry) => entry.name === 'project-a').status, 'fresh')
  assert.equal(backA.blocks.workspace.updatedAt, timeA)
  assert.equal(backA.blocks.global.entries.find((entry) => entry.name === 'shared').overridden, true)
  assert.equal(models.calls.length, beforeSwitch)
  assert.deepEqual(store.snapshot(), doc)

  const invalid = await app.startUpdate('workspace', 'ws-never-registered', 'incremental')
  assert.equal(invalid.ok, false)
  assert.equal(invalid.error.code, 'WORKSPACE_UNKNOWN')
  assert.equal(models.calls.length, beforeSwitch)
  assert.equal(app._activeByBlock.size, 0)
})

test('04: updating a fresh workspace separately leaves a still-pending other workspace untouched', async (t) => {
  const catalog = new FakeCatalog({
    global: [],
    projects: {
      'ws-a': [FakeCatalog.projectEntry('only-a')],
      'ws-b': [FakeCatalog.projectEntry('only-b')],
    },
    defaultWorkspaceId: 'ws-b',
  })
  const { app, models } = await makeHarness(t, { catalog })
  const start = await app.startUpdate('workspace', 'ws-a', 'incremental')
  await app.waitForJob(start.job.id)
  const viewB = await app.getView({ workspaceId: 'ws-b' })
  assert.equal(viewB.workspace.id, 'ws-b')
  assert.equal(viewB.blocks.workspace.totalCount, 1)
  assert.equal(viewB.blocks.workspace.updatedAt, null)
  const entryB = viewB.blocks.workspace.entries[0]
  assert.equal(entryB.name, 'only-b')
  assert.equal(entryB.status, 'pending')
  assert.equal(entryB.titleZh, null)
  assert.equal(entryB.summary, null)
  const viewA = await app.getView({ workspaceId: 'ws-a' })
  assert.equal(viewA.blocks.workspace.entries[0].name, 'only-a')
  assert.equal(viewA.blocks.workspace.entries[0].status, 'fresh')
  assert.equal(models.calls.length, 1)
  assert.equal(catalog.calls.listWorkspace > 0, true)
})
