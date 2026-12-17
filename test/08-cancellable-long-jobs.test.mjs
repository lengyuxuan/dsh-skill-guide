import test from 'node:test'
import assert from 'node:assert/strict'
import { SkillGuideStore } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'
import {
  FakeCatalog,
  FakeClock,
  FakeModels,
  FakeSelection,
  abortError,
  defaultCardForMetadata,
  deferred,
  extractMetadata,
  makeHarness,
  waitFor,
} from './helpers.mjs'

function pauseModelCalls(models) {
  const pending = []
  models.responder = (request) => new Promise((resolve, reject) => {
    const meta = extractMetadata(request)
    const gate = deferred()
    const item = { name: meta?.name, meta, request, gate }
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      reject(abortError())
    }
    request.signal?.addEventListener('abort', onAbort, { once: true })
    gate.promise.then((value) => {
      if (settled) return
      settled = true
      request.signal?.removeEventListener('abort', onAbort)
      resolve(value)
    }, (error) => {
      if (settled) return
      settled = true
      request.signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    pending.push(item)
  })
  return pending
}

function resolveWithDefault(item) {
  item.gate.resolve(JSON.stringify(defaultCardForMetadata(item.meta)))
}

test('08: Host-owned progress counts skills, shows the current item, and continues without page polling', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('first'), FakeCatalog.globalEntry('second'), FakeCatalog.globalEntry('third')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  const pending = pauseModelCalls(models)
  const { app } = await makeHarness(t, { catalog, models })
  const started = await app.startUpdate('global', null, 'incremental')
  assert.equal(started.ok, true)
  assert.equal(started.job.total, 3)
  assert.equal(started.job.status, 'running')
  assert.deepEqual(started.job.entries.map((entry) => entry.state), ['queued', 'queued', 'queued'])
  await waitFor(() => pending.length === 1)

  let view = await app.getView({})
  let job = view.blocks.global.job
  assert.equal(job.id, started.job.id)
  assert.equal(job.status, 'running')
  assert.equal(job.total, 3)
  assert.equal(job.completed, 0)
  assert.equal(job.currentSkill, 'first')
  assert.deepEqual(job.entries.map((entry) => entry.state), ['running', 'queued', 'queued'])

  resolveWithDefault(pending[0])
  await waitFor(() => pending.length === 2)
  view = await app.getView({})
  job = view.blocks.global.job
  assert.equal(job.completed, 1)
  assert.equal(job.succeeded, 1)
  assert.equal(job.failed, 0)
  assert.equal(job.currentSkill, 'second')
  assert.deepEqual(job.entries.map((entry) => entry.state), ['succeeded', 'running', 'queued'])
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'first').status, 'fresh')

  resolveWithDefault(pending[1])
  await waitFor(() => pending.length === 3)
  view = await app.getView({})
  job = view.blocks.global.job
  assert.equal(job.completed, 2)
  assert.equal(job.currentSkill, 'third')
  assert.deepEqual(job.entries.map((entry) => entry.state), ['succeeded', 'succeeded', 'running'])
  resolveWithDefault(pending[2])
  const finished = await app.waitForJob(started.job.id)
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.total, 3)
  assert.equal(finished.completed, 3)
  assert.equal(finished.succeeded, 3)
  assert.equal(finished.currentSkill, null)
  assert.deepEqual(finished.entries.map((entry) => entry.state), ['succeeded', 'succeeded', 'succeeded'])
  view = await app.getView({})
  assert.equal(view.blocks.global.job.status, 'succeeded')
  assert.equal(view.blocks.global.entries.every((entry) => entry.status === 'fresh'), true)
  assert.equal(models.calls.length, 3, 'internal chunk calls would not add items; here one call per item')
})

test('08: cancellation aborts the in-flight call, keeps committed successes, and does not fake pending entries', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('first'), FakeCatalog.globalEntry('second'), FakeCatalog.globalEntry('third')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  const pending = pauseModelCalls(models)
  const { app, store } = await makeHarness(t, { catalog, models })
  const started = await app.startUpdate('global', null, 'incremental')
  await waitFor(() => pending.length === 1)
  resolveWithDefault(pending[0])
  await waitFor(() => pending.length === 2)
  const cancel = await app.cancelJob(started.job.id)
  assert.equal(cancel.ok, true)
  assert.equal(cancel.job.cancelRequested, true)
  const finished = await app.waitForJob(started.job.id)
  assert.equal(finished.status, 'cancelled')
  assert.equal(finished.total, 3)
  assert.equal(finished.completed, 1)
  assert.equal(finished.succeeded, 1)
  assert.equal(finished.failed, 0)
  assert.equal(finished.skipped, 2)
  assert.equal(finished.currentSkill, null)
  assert.deepEqual(finished.entries.map((entry) => entry.state), ['succeeded', 'skipped', 'skipped'])
  assert.equal(models.calls.length, 2, 'the third queued item must never receive a model call')

  const doc = store.snapshot()
  assert.deepEqual(doc.global.entries.map((entry) => entry.name), ['first'])
  assert.equal(doc.global.entries[0].status, 'fresh')
  const view = await app.getView({})
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'first').status, 'fresh')
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'second').status, 'pending')
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'third').status, 'pending')
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'second').summary, null)
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'third').generatedWith, null)
  assert.equal(view.blocks.global.entries.find((entry) => entry.name === 'first').summary !== null, true)
  const again = await app.cancelJob(started.job.id)
  assert.equal(again.ok, false)
  assert.equal(again.error.code, 'JOB_NOT_ACTIVE')
})

test('08: one block has a single active job while global and workspace blocks may commit concurrently', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('g1'), FakeCatalog.globalEntry('g2')],
    projects: { 'ws-a': [FakeCatalog.projectEntry('p1'), FakeCatalog.projectEntry('p2')] },
  })
  const models = new FakeModels()
  const pending = pauseModelCalls(models)
  const { app, store } = await makeHarness(t, { catalog, models })

  const globalStart = await app.startUpdate('global', null, 'incremental')
  assert.equal(globalStart.ok, true)
  await waitFor(() => pending.length === 1)
  const callsAtGlobalStart = models.calls.length
  for (const attempt of [
    await app.startUpdate('global', null, 'incremental'),
    await app.startUpdate('global', null, 'full'),
    await app.startUpdate('global', null, 'single', 'g1'),
  ]) {
    assert.equal(attempt.ok, false)
    assert.equal(attempt.error.code, 'BUSY')
    assert.equal(attempt.error.details.jobId, globalStart.job.id)
  }
  assert.equal(models.calls.length, callsAtGlobalStart, 'busy requests must not spawn duplicate work')

  const workspaceStart = await app.startUpdate('workspace', 'ws-a', 'incremental')
  assert.equal(workspaceStart.ok, true)
  assert.notEqual(workspaceStart.job.id, globalStart.job.id)
  assert.equal(workspaceStart.job.block, 'workspace')
  await waitFor(() => pending.length === 2)
  const workspaceBusy = await app.startUpdate('workspace', 'ws-a', 'full')
  assert.equal(workspaceBusy.ok, false)
  assert.equal(workspaceBusy.error.code, 'BUSY')

  const firstGlobal = pending.find((item) => item.name === 'g1')
  const firstWorkspace = pending.find((item) => item.name === 'p1')
  resolveWithDefault(firstGlobal)
  resolveWithDefault(firstWorkspace)
  await waitFor(() => pending.length === 4)
  // Resolve the workspace's second entry first, then the global's second entry.
  resolveWithDefault(pending.find((item) => item.name === 'p2'))
  resolveWithDefault(pending.find((item) => item.name === 'g2'))
  const [globalFinished, workspaceFinished] = await Promise.all([
    app.waitForJob(globalStart.job.id),
    app.waitForJob(workspaceStart.job.id),
  ])
  assert.equal(globalFinished.status, 'succeeded')
  assert.equal(workspaceFinished.status, 'succeeded')
  assert.equal(globalFinished.succeeded, 2)
  assert.equal(workspaceFinished.succeeded, 2)
  assert.equal(models.calls.length, 4)
  assert.deepEqual(new Set(pending.map((item) => item.name)), new Set(['g1', 'g2', 'p1', 'p2']))
  const doc = store.snapshot()
  assert.deepEqual(doc.global.entries.map((entry) => entry.name), ['g1', 'g2'])
  assert.deepEqual(doc.workspaces['ws-a'].entries.map((entry) => entry.name), ['p1', 'p2'])
  assert.equal(doc.global.entries.every((entry) => entry.status === 'fresh'), true)
  assert.equal(doc.workspaces['ws-a'].entries.every((entry) => entry.status === 'fresh'), true)
  assert.equal(app._activeByBlock.size, 0)
  const view = await app.getView({})
  assert.equal(view.blocks.global.job.status, 'succeeded')
  assert.equal(view.blocks.workspace.job.status, 'succeeded')
})

test('08: a simulated DSH exit leaves no running job or fake success; the next update finishes the work', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('r1'), FakeCatalog.globalEntry('r2')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  const pending = pauseModelCalls(models)
  const { app, store, filePath, clock } = await makeHarness(t, { catalog, models })
  const started = await app.startUpdate('global', null, 'incremental')
  await waitFor(() => pending.length === 1)
  resolveWithDefault(pending[0])
  await waitFor(() => pending.length === 2)
  assert.equal(store.snapshot().global.entries.length, 1)
  await app.dispose()
  const interrupted = await app.waitForJob(started.job.id)
  assert.equal(interrupted.status, 'interrupted')
  assert.equal(interrupted.succeeded, 1)
  assert.equal(interrupted.skipped, 1)
  assert.deepEqual(interrupted.entries.map((entry) => entry.state), ['succeeded', 'skipped'])
  assert.equal(store.snapshot().global.entries.find((entry) => entry.name === 'r1').status, 'fresh')
  assert.equal(store.snapshot().global.entries.length, 1)

  models.responder = null
  const newStore = new SkillGuideStore(filePath)
  const selection = new FakeSelection()
  const restarted = new SkillGuideApplication({ store: newStore, catalog, models, selection, clock })
  t.after(async () => restarted.dispose())
  const callsBeforeReopen = models.calls.length
  const reopened = await restarted.getView({})
  assert.equal(reopened.ok, true)
  assert.equal(reopened.blocks.global.job, null, 'no in-memory job may survive an application restart')
  assert.equal(reopened.blocks.global.entries.find((entry) => entry.name === 'r1').status, 'fresh')
  assert.equal(reopened.blocks.global.entries.find((entry) => entry.name === 'r2').status, 'pending')
  assert.equal(models.calls.length, callsBeforeReopen)
  const raw = await restarted.exportJson()
  assert.equal(raw.text.includes('"status": "running"'), false)
  const resumed = await restarted.startUpdate('global', null, 'incremental')
  assert.equal(resumed.ok, true)
  assert.equal(resumed.job.total, 1, 'the next normal update automatically retries unfinished entries only')
  const finalJob = await restarted.waitForJob(resumed.job.id)
  assert.equal(finalJob.status, 'succeeded')
  assert.equal(finalJob.entries[0].name, 'r2')
  assert.equal(models.calls.length, callsBeforeReopen + 1)
  const finalView = await restarted.getView({})
  assert.equal(finalView.blocks.global.entries.every((entry) => entry.status === 'fresh'), true)
})
