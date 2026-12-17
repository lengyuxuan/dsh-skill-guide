import test from 'node:test'
import assert from 'node:assert/strict'
import { SkillGuideStore } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'
import { FakeCatalog, FakeModels, FakeSelection, makeHarness } from './helpers.mjs'

test('06: the selector exposes the DSH default and configured routes, and an override saves without calling a model', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('A')],
    projects: { 'ws-a': [] },
  })
  const { app, models, selection, clock, store } = await makeHarness(t, { catalog })
  let view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.model.selection, null)
  assert.equal(view.model.effective.provider, 'fake-a')
  assert.equal(view.model.effective.model, 'alpha-1')
  assert.equal(view.model.effective.source, 'default')
  assert.equal(view.model.effective.available, true)
  assert.equal(view.model.default.label, '假模型甲 · 阿尔法一号')
  assert.deepEqual(view.model.options.map((option) => [option.provider, option.model]), [
    ['fake-a', 'alpha-1'],
    ['fake-b', 'beta-1'],
  ])
  assert.equal(models.calls.length, 0)

  const initial = await app.startUpdate('global', null, 'incremental')
  await app.waitForJob(initial.job.id)
  assert.equal(models.calls.length, 1)
  assert.equal(models.calls[0].provider, 'fake-a')
  assert.equal(store.snapshot().global.entries[0].status, 'fresh')

  clock.advance(10_000)
  const changed = await app.setSummaryModel({ provider: 'fake-b', model: 'beta-1' })
  assert.equal(changed.ok, true)
  assert.deepEqual(changed.selection, { provider: 'fake-b', model: 'beta-1' })
  assert.deepEqual(selection.saved, [{ provider: 'fake-b', model: 'beta-1' }])
  assert.equal(models.calls.length, 1, 'saving an override must not generate anything')
  assert.equal(store.snapshot().global.entries[0].status, 'stale', 'setSummaryModel locally revalidates')
  view = await app.getView({})
  assert.equal(view.model.selection.provider, 'fake-b')
  assert.equal(view.model.effective.source, 'override')
  assert.equal(view.model.effective.provider, 'fake-b')
  assert.equal(view.model.effective.label, '假模型乙 · 贝塔一号')
  assert.equal(view.blocks.global.entries[0].status, 'stale')
  assert.equal(models.calls.length, 1)

  const next = await app.startUpdate('global', null, 'incremental')
  assert.equal(next.ok, true)
  assert.equal(next.job.route.provider, 'fake-b')
  assert.equal(next.job.route.model, 'beta-1')
  await app.waitForJob(next.job.id)
  assert.equal(models.calls.length, 2)
  assert.equal(models.calls[1].provider, 'fake-b')
  assert.equal(models.calls[1].model, 'beta-1')
  assert.equal(store.snapshot().global.entries[0].generatedWith.provider, 'fake-b')
  assert.equal(store.snapshot().global.entries[0].generatedWith.model, 'beta-1')
})

test('06: the saved override survives an application reload and clearing it returns to the DSH default', async (t) => {
  const catalog = new FakeCatalog({ global: [FakeCatalog.globalEntry('A')], projects: { 'ws-a': [] } })
  const { app, models, selection, clock, filePath, store } = await makeHarness(t, { catalog })
  const first = await app.startUpdate('global', null, 'incremental')
  await app.waitForJob(first.job.id)
  await app.setSummaryModel({ provider: 'fake-b', model: 'beta-1' })
  const saved = selection.value
  assert.deepEqual(saved, { provider: 'fake-b', model: 'beta-1' })

  const storeAgain = new SkillGuideStore(filePath)
  const selectionAgain = new FakeSelection(saved)
  const appAgain = new SkillGuideApplication({ store: storeAgain, catalog, models, selection: selectionAgain, clock })
  t.after(async () => appAgain.dispose())
  const before = models.calls.length
  const reloaded = await appAgain.getView({})
  assert.equal(reloaded.model.selection.provider, 'fake-b')
  assert.equal(reloaded.model.effective.source, 'override')
  assert.equal(reloaded.blocks.global.entries[0].status, 'stale')
  assert.equal(models.calls.length, before)

  const cleared = await appAgain.setSummaryModel(null)
  assert.equal(cleared.ok, true)
  assert.equal(selectionAgain.value, null)
  const afterClear = await appAgain.getView({})
  assert.equal(afterClear.model.selection, null)
  assert.equal(afterClear.model.effective.source, 'default')
  assert.equal(afterClear.model.effective.provider, 'fake-a')
  assert.equal(afterClear.blocks.global.entries[0].status, 'fresh', 'the alpha-generated card matches the default again')
  assert.equal(models.calls.length, before)
  const noop = await appAgain.startUpdate('global', null, 'incremental')
  assert.equal(noop.job.total, 0)
  assert.equal(models.calls.length, before)
  const regen = await appAgain.startUpdate('global', null, 'single', 'A')
  await appAgain.waitForJob(regen.job.id)
  assert.equal(models.calls.at(-1).provider, 'fake-a')
  assert.equal(storeAgain.snapshot().global.entries[0].generatedWith.provider, 'fake-a')
  assert.ok(store.snapshot().global.entries.length === 1)
})

test('06: changing the DSH default marks cards stale without a call, and the next update uses the new default', async (t) => {
  const catalog = new FakeCatalog({ global: [FakeCatalog.globalEntry('A')], projects: { 'ws-a': [] } })
  const { app, models, clock, store } = await makeHarness(t, { catalog })
  const initial = await app.startUpdate('global', null, 'incremental')
  await app.waitForJob(initial.job.id)
  assert.equal(models.calls[0].provider, 'fake-a')
  models.setDefault(models.routes.find((route) => route.provider === 'fake-b'))
  const beforeCalls = models.calls.length
  const view = await app.getView({})
  assert.equal(view.model.selection, null)
  assert.equal(view.model.effective.source, 'default')
  assert.equal(view.model.effective.provider, 'fake-b')
  assert.equal(view.blocks.global.entries[0].status, 'stale')
  assert.equal(models.calls.length, beforeCalls)
  assert.equal(store.snapshot().global.entries[0].status, 'stale')
  clock.advance(1000)
  const update = await app.startUpdate('global', null, 'incremental')
  await app.waitForJob(update.job.id)
  assert.equal(models.calls.at(-1).provider, 'fake-b')
  assert.equal(store.snapshot().global.entries[0].generatedWith.provider, 'fake-b')
})

test('06: an unavailable saved route is an explicit error, refuses generation, and can be cleared', async (t) => {
  const catalog = new FakeCatalog({ global: [FakeCatalog.globalEntry('A')], projects: { 'ws-a': [] } })
  const models = new FakeModels()
  const { app, selection, store } = await makeHarness(t, { catalog, models, initialSelection: { provider: 'fake-b', model: 'beta-1' } })
  models.dropRoute('fake-b', 'beta-1')
  const view = await app.getView({})
  assert.equal(view.model.effective.available, false)
  assert.equal(view.model.effective.source, 'override')
  assert.equal(view.model.selection.provider, 'fake-b')
  assert.match(view.model.effective.error, /fake-b/)
  assert.match(view.model.effective.error, /不可用/)
  const callsBefore = models.calls.length
  const refused = await app.startUpdate('global', null, 'incremental')
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'MODEL_UNAVAILABLE')
  assert.match(refused.error.message, /不可用/)
  assert.equal(models.calls.length, callsBefore)
  assert.equal(store.snapshot().global.entries.length, 0)
  assert.equal(app._activeByBlock.size, 0)

  const badChoice = await app.setSummaryModel({ provider: 'not-configured', model: 'nope' })
  assert.equal(badChoice.ok, false)
  assert.equal(badChoice.error.code, 'MODEL_UNAVAILABLE')
  assert.deepEqual(selection.value, { provider: 'fake-b', model: 'beta-1' }, 'invalid choice must not overwrite the saved value')

  const credentialAttempt = await app.setSummaryModel({
    provider: 'fake-a',
    model: 'alpha-1',
    apiKey: 'do-not-store-this',
    baseURL: 'http://example.invalid',
  })
  assert.equal(credentialAttempt.ok, false)
  assert.equal(credentialAttempt.error.code, 'INVALID_SELECTION')
  assert.equal(selection.saved.includes('do-not-store-this'), false)

  const cleared = await app.setSummaryModel(null)
  assert.equal(cleared.ok, true)
  const afterClear = await app.getView({})
  assert.equal(afterClear.model.effective.available, true)
  assert.equal(afterClear.model.effective.provider, 'fake-a')
  const update = await app.startUpdate('global', null, 'incremental')
  assert.equal(update.ok, true)
  await app.waitForJob(update.job.id)
  assert.equal(models.calls.at(-1).provider, 'fake-a')
})
