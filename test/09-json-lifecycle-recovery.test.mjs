import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SkillGuideStore, emptyDocument, serializeDocument } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'
import { FakeCatalog, FakeClock, FakeModels, FakeSelection, makeHarness } from './helpers.mjs'

test('09: JSON view/export is a stable read-only snapshot, complete removal is scoped, and incomplete discovery never deletes', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('A'),
      FakeCatalog.globalEntry('B'),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
    ],
    projects: {
      'ws-a': [FakeCatalog.projectEntry('P'), FakeCatalog.projectEntry('Q')],
    },
  })
  const { app, models, store, clock } = await makeHarness(t, { catalog })
  await app.waitForJob((await app.startUpdate('global', null, 'full')).job.id)
  await app.waitForJob((await app.startUpdate('workspace', 'ws-a', 'full')).job.id)
  assert.equal(models.calls.length, 5)
  const callsBefore = models.calls.length
  const beforeDoc = store.snapshot()
  const workspaceUpdatedAt = beforeDoc.workspaces['ws-a'].updatedAt
  const globalUpdatedAt = beforeDoc.global.updatedAt

  const raw = await app.getRawJson()
  assert.equal(raw.ok, true)
  assert.equal(raw.path, store.filePath)
  assert.equal(raw.text, serializeDocument(beforeDoc))
  const parsed = JSON.parse(raw.text)
  assert.equal(parsed.schemaVersion, 1)
  assert.equal(parsed.global.entries.length, 3)
  assert.equal(parsed.global.entries.some((entry) => entry.name === 'off-skill'), true)
  assert.equal(parsed.workspaces['ws-a'].entries.length, 2)
  assert.deepEqual(parsed.workspaces['ws-a'].entries.map((entry) => entry.name), ['P', 'Q'])
  const exportOne = await app.exportJson()
  const exportTwo = await app.exportJson()
  assert.equal(exportOne.ok, true)
  assert.equal(exportOne.filename, 'skill-guide.json')
  assert.equal(exportOne.mimeType, 'application/json')
  assert.equal(exportOne.text, raw.text)
  assert.equal(exportTwo.text, exportOne.text)
  assert.equal(exportOne.text, await readFile(store.filePath, 'utf8'))

  // A filtered view must not narrow what can be viewed or exported as raw data.
  await app.getView({ search: 'A', showDisabled: false })
  const exportedAfterFilter = await app.exportJson()
  assert.equal(exportedAfterFilter.text, exportOne.text)

  // Complete discovery proves A is gone: remove it only from the global block.
  catalog.removeGlobal('A')
  const afterRemoveA = await app.getView({ showDisabled: true })
  assert.equal(afterRemoveA.ok, true)
  assert.deepEqual(afterRemoveA.blocks.global.entries.map((entry) => entry.name), ['B', 'off-skill'])
  assert.deepEqual(afterRemoveA.blocks.workspace.entries.map((entry) => entry.name), ['P', 'Q'])
  let afterDoc = store.snapshot()
  assert.equal(afterDoc.global.entries.some((entry) => entry.name === 'A'), false)
  assert.equal(afterDoc.workspaces['ws-a'].updatedAt, workspaceUpdatedAt)
  assert.equal(afterDoc.global.updatedAt, globalUpdatedAt)
  assert.equal(afterDoc.workspaces['ws-a'].entries.length, 2)
  const exportAfterA = await app.exportJson()
  assert.equal(exportAfterA.text.includes('"name": "A"'), false)
  assert.equal(exportAfterA.text.includes('"name": "off-skill"'), true)
  assert.equal(models.calls.length, callsBefore)

  // An incomplete snapshot that cannot see B must not prove B absent.
  catalog.complete.global = false
  catalog.omit.global.add('B')
  const incomplete = await app.getView({ showDisabled: true })
  assert.equal(incomplete.ok, true)
  assert.ok(incomplete.blocks.global.warnings.length > 0)
  assert.match(incomplete.blocks.global.warnings.join(' '), /盘点不完整/)
  const retainedB = incomplete.blocks.global.entries.find((entry) => entry.name === 'B')
  assert.ok(retainedB)
  assert.equal(retainedB.observed, false)
  assert.equal(retainedB.status, 'fresh')
  assert.equal(retainedB.titleZh, 'B 中文导读')
  assert.equal(retainedB.summary.includes('B'), true)
  assert.equal(retainedB.error, null)
  assert.equal(retainedB.original.available, false)
  assert.match(retainedB.original.reason, /当前不可观察/)
  afterDoc = store.snapshot()
  assert.equal(afterDoc.global.entries.some((entry) => entry.name === 'B'), true)
  const exportWhileIncomplete = await app.exportJson()
  assert.equal(exportWhileIncomplete.text.includes('"name": "B"'), true)
  assert.equal(exportWhileIncomplete.text.includes('"name": "A"'), false)
  catalog.complete.global = true
  catalog.omit.global.delete('B')
  const restored = await app.getView({ showDisabled: true })
  assert.equal(restored.blocks.global.warnings.length, 0)
  assert.equal(restored.blocks.global.entries.find((entry) => entry.name === 'B').observed, true)

  // Removing a project skill must not touch the global block or its timestamp.
  const globalBeforeProjectRemoval = store.snapshot().global
  catalog.removeProject('ws-a', 'P')
  const afterRemoveP = await app.getView({ workspaceId: 'ws-a' })
  assert.equal(afterRemoveP.ok, true)
  assert.deepEqual(afterRemoveP.blocks.workspace.entries.map((entry) => entry.name), ['Q'])
  assert.deepEqual(store.snapshot().global, globalBeforeProjectRemoval)
  assert.equal(store.snapshot().workspaces['ws-a'].updatedAt, workspaceUpdatedAt)
  const exportAfterP = await app.exportJson()
  assert.equal(exportAfterP.text.includes('"name": "P"'), false)
  assert.equal(exportAfterP.text.includes('"name": "Q"'), true)
  assert.equal(exportAfterP.text.includes('"name": "B"'), true)
  assert.equal(models.calls.length, callsBefore)
})

async function createRawApp(t, text, models = new FakeModels()) {
  const dir = await mkdtemp(join(tmpdir(), 'skill-guide-corrupt-'))
  t.after(async () => { await rm(dir, { recursive: true, force: true }) })
  const file = join(dir, 'skill-guide.json')
  if (text !== null) await writeFile(file, text, 'utf8')
  const store = new SkillGuideStore(file)
  const app = new SkillGuideApplication({
    store,
    catalog: new FakeCatalog({ global: [FakeCatalog.globalEntry('A')], projects: { 'ws-a': [] } }),
    models,
    selection: new FakeSelection(),
    clock: new FakeClock(),
  })
  t.after(async () => { await app.dispose() })
  return { dir, file, store, app, models }
}

test('09: a missing file is a valid first-run empty state and creates nothing until data is written', async (t) => {
  const { app, store, models } = await makeHarness(t, {
    catalog: new FakeCatalog({ global: [], projects: { 'ws-a': [] } }),
  })
  assert.equal(store.status.kind, 'missing')
  const view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.blocks.global.totalCount, 0)
  assert.equal(view.blocks.workspace.totalCount, 0)
  const raw = await app.getRawJson()
  assert.equal(raw.ok, true)
  const parsed = JSON.parse(raw.text)
  assert.equal(parsed.schemaVersion, 1)
  assert.deepEqual(parsed.global, { updatedAt: null, entries: [] })
  assert.deepEqual(parsed.workspaces, {})
  assert.equal((await app.exportJson()).text, raw.text)
  await assert.rejects(() => readFile(store.filePath, 'utf8'), { code: 'ENOENT' })
  assert.equal(models.calls.length, 0)
})

test('09: corrupt JSON, invalid shape and unsupported schema are reported without overwriting; rebuild needs explicit confirmation', async (t) => {
  for (const item of [
    { case: '{ definitely not json', code: 'DATA_CORRUPT', text: '数据文件不是有效的 JSON。原文件未被修改。' },
    {
      case: JSON.stringify({ schemaVersion: 1, global: { updatedAt: null, entries: 'not-an-array' }, workspaces: {} }),
      code: 'DATA_CORRUPT',
      text: '不是数组',
    },
    { case: JSON.stringify({ ...emptyDocument(), schemaVersion: 2 }), code: 'UNSUPPORTED_SCHEMA', text: '结构版本 2 无法读取' },
    { case: JSON.stringify({ global: { updatedAt: null, entries: [] }, workspaces: {} }), code: 'DATA_CORRUPT', text: '结构版本' },
  ]) {
    const models = new FakeModels()
    const { app, file, store } = await createRawApp(t, item.case, models)
    const original = await readFile(file, 'utf8')
    assert.equal(store.status.kind, 'corrupt')
    const view = await app.getView({})
    assert.equal(view.ok, false)
    assert.equal(view.error.code, item.code)
    assert.match(view.error.message, new RegExp(item.text))
    assert.equal(view.error.details.canRebuild, true)
    const raw = await app.getRawJson()
    assert.equal(raw.ok, false)
    assert.equal(raw.error.code, item.code)
    const exported = await app.exportJson()
    assert.equal(exported.ok, false)
    const refusedStart = await app.startUpdate('global', null, 'incremental')
    assert.equal(refusedStart.ok, false)
    assert.equal(refusedStart.error.code, item.code)
    assert.equal(models.calls.length, 0)
    assert.equal(await readFile(file, 'utf8'), original, 'corrupt bytes must remain untouched')
    const cancelled = await app.rebuildData({ confirm: false })
    assert.equal(cancelled.ok, false)
    assert.equal(cancelled.error.code, 'CONFIRM_REQUIRED')
    assert.equal(await readFile(file, 'utf8'), original, 'cancelling rebuild leaves the original file untouched')
    const noArgs = await app.rebuildData({})
    assert.equal(noArgs.ok, false)
    assert.equal(noArgs.error.code, 'CONFIRM_REQUIRED')
    const confirmed = await app.rebuildData({ confirm: true })
    assert.equal(confirmed.ok, true)
    const rebuilt = JSON.parse(await readFile(file, 'utf8'))
    assert.deepEqual(rebuilt, emptyDocument())
    const viewAgain = await app.getView({})
    assert.equal(viewAgain.ok, true)
    assert.equal(viewAgain.blocks.global.totalCount, 1)
    assert.equal(viewAgain.blocks.global.entries[0].status, 'pending')
    assert.equal(models.calls.length, 0)
  }
})

test('09: a failed atomic replacement keeps the last valid document and removes its temporary file', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('A')],
    projects: { 'ws-a': [] },
  })
  const { app, filePath, store, clock } = await makeHarness(t, { catalog })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  const beforeText = await readFile(filePath, 'utf8')
  const beforeDoc = store.snapshot()
  const failingStore = new SkillGuideStore(filePath, {
    ops: {
      rename: async () => { throw new Error('injected rename failure') },
    },
  })
  assert.deepEqual(failingStore.snapshot(), beforeDoc)
  await assert.rejects(
    () => failingStore.mutate((doc) => { doc.global.entries[0].titleZh = 'SHOULD NOT LAND' }),
    (error) => error.code === 'WRITE_FAILED' && /上一次有效/.test(error.message),
  )
  assert.equal(await readFile(filePath, 'utf8'), beforeText)
  assert.deepEqual(failingStore.snapshot(), beforeDoc)
  assert.deepEqual(await readdir(join(filePath, '..')), ['skill-guide.json'], 'no temporary file is left behind')

  // A host job whose success commit cannot be saved must report failure and keep the old card.
  const models = new FakeModels()
  const failingApp = new SkillGuideApplication({
    store: failingStore,
    catalog,
    models,
    selection: new FakeSelection(),
    clock,
  })
  t.after(async () => failingApp.dispose())
  clock.advance(5000)
  const retry = await failingApp.startUpdate('global', null, 'single', 'A')
  assert.equal(retry.ok, true, 'planning can start before a save is attempted')
  const failedJob = await failingApp.waitForJob(retry.job.id)
  assert.equal(failedJob.status, 'completed-with-errors')
  assert.match(failedJob.entries[0].error, /上一次有效/)
  assert.equal(await readFile(filePath, 'utf8'), beforeText)
  assert.deepEqual(failingStore.snapshot(), beforeDoc)
  assert.equal(failingStore.snapshot().global.entries[0].status, 'fresh')
})

test('09: persisted schema version and JSON shape round-trip and a higher version is never misread as empty', async (t) => {
  const catalog = new FakeCatalog({ global: [], projects: { 'ws-a': [] } })
  const { app, store } = await makeHarness(t, { catalog })
  const empty = store.snapshot()
  assert.equal(empty.schemaVersion, 1)
  assert.deepEqual(JSON.parse(serializeDocument(empty)), emptyDocument())
  const text = serializeDocument(empty)
  const { store: second, app: secondApp } = await (async () => {
    const dir = await mkdtemp(join(tmpdir(), 'skill-guide-roundtrip-'))
    t.after(async () => { await rm(dir, { recursive: true, force: true }) })
    const file = join(dir, 'skill-guide.json')
    await writeFile(file, text, 'utf8')
    const s = new SkillGuideStore(file)
    const a = new SkillGuideApplication({ store: s, catalog, models: new FakeModels(), selection: new FakeSelection() })
    t.after(async () => a.dispose())
    return { store: s, app: a }
  })()
  assert.equal(second.status.kind, 'ok')
  assert.equal((await secondApp.getView({})).ok, true)
})

test('09: a transient partial preset inventory must not delete saved cards; absence needs a confirming listing', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('A'), FakeCatalog.globalEntry('B')],
    projects: { 'ws-a': [] },
  })
  const { app, store } = await makeHarness(t, { catalog })
  await app.waitForJob((await app.startUpdate('global', null, 'full')).job.id)
  assert.equal(store.snapshot().global.entries.length, 2)
  const originalListGlobal = catalog.listGlobal.bind(catalog)
  let transient = true
  catalog.listGlobal = async (...args) => {
    const result = await originalListGlobal(...args)
    if (!transient) return result
    transient = false
    return { complete: true, skills: result.skills.filter((skill) => skill.name !== 'B') }
  }
  const guarded = await app.getView({})
  assert.equal(guarded.ok, true)
  assert.deepEqual(guarded.blocks.global.entries.map((entry) => entry.name), ['A', 'B'])
  assert.equal(store.snapshot().global.entries.some((entry) => entry.name === 'B'), true)
  assert.equal(store.snapshot().global.entries.find((entry) => entry.name === 'B').status, 'fresh')

  // With two consistent complete listings that omit B, it is a real removal.
  catalog.removeGlobal('B')
  const removed = await app.getView({})
  assert.equal(removed.ok, true)
  assert.deepEqual(removed.blocks.global.entries.map((entry) => entry.name), ['A'])
  assert.equal(store.snapshot().global.entries.some((entry) => entry.name === 'B'), false)
})
