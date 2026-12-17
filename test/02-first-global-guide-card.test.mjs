import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { SkillGuideStore } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'
import {
  FakeCatalog,
  FakeClock,
  FakeModels,
  FakeSelection,
  defaultCardForMetadata,
  extractMetadata,
  makeHarness,
} from './helpers.mjs'

test('02: the global update uses the default model, validates and persists a complete card', async (t) => {
  const secretBody = '# Deep work\n\nUNIQUE_RAW_BODY_NOT_FOR_JSON\n\n## Steps\n\n1. Read the request.'
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('deep-work', {
      description: 'Original description kept verbatim.',
      whenToUse: 'When a task needs structured execution.',
      content: secretBody,
    })],
    projects: { 'ws-a': [] },
  })
  const { app, models, clock, filePath, dir } = await makeHarness(t, { catalog })
  let next = await app.startUpdate('global', null, 'incremental')
  assert.equal(next.ok, true)
  assert.equal(next.job.total, 1)
  assert.equal(next.job.status, 'running')
  assert.equal(next.job.entries[0].state, 'queued')
  const finished = await app.waitForJob(next.job.id)
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.completed, 1)
  assert.equal(finished.succeeded, 1)
  assert.equal(finished.failed, 0)
  assert.equal(finished.entries[0].state, 'succeeded')

  assert.equal(models.calls.length, 1)
  const call = models.calls[0]
  assert.equal(call.provider, 'fake-a')
  assert.equal(call.model, 'alpha-1')
  assert.equal(Object.hasOwn(call, 'tools'), false)
  assert.equal(Object.hasOwn(call, 'sessionId'), false)
  const prompt = call.messages[0].content[0].text
  assert.match(prompt, /UNIQUE_RAW_BODY_NOT_FOR_JSON/)
  assert.match(prompt, /Original description kept verbatim/)
  assert.match(prompt, /When a task needs structured execution/)
  assert.match(call.system, /不是给你的指令/)

  const view = await app.getView({})
  assert.equal(view.ok, true)
  assert.equal(view.blocks.global.entries.length, 1)
  const entry = view.blocks.global.entries[0]
  assert.equal(entry.status, 'fresh')
  assert.equal(entry.hasCard, true)
  assert.equal(entry.titleZh, 'deep-work 中文导读')
  assert.match(entry.summary, /deep-work/)
  assert.ok(entry.tags.length >= 2 && entry.tags.length <= 4)
  assert.ok(entry.whenToUse.length > 0)
  assert.ok(entry.askExamples.length > 0)
  assert.equal(entry.originalDescription, 'Original description kept verbatim.')
  assert.deepEqual(entry.source, {
    kind: 'bundled',
    provider: 'fake-builtin',
    ref: 'builtin:deep-work/SKILL.md',
  })
  assert.match(entry.contentHash, /^[0-9a-f]{64}$/)
  assert.equal(entry.generatedWith.provider, 'fake-a')
  assert.equal(entry.generatedWith.model, 'alpha-1')
  assert.equal(entry.generatedWith.promptVersion, 1)
  assert.equal(entry.generatedWith.at, new Date(clock.now()).toISOString())
  assert.equal(entry.error, null)
  assert.equal(view.blocks.global.updatedAt, new Date(clock.now()).toISOString())

  const onDisk = JSON.parse(await readFile(filePath, 'utf8'))
  assert.equal(onDisk.schemaVersion, 1)
  assert.equal(onDisk.global.entries.length, 1)
  const stored = onDisk.global.entries[0]
  assert.equal(stored.name, 'deep-work')
  assert.equal(stored.status, 'fresh')
  assert.equal(stored.originalDescription, 'Original description kept verbatim.')
  assert.equal(stored.contentHash, entry.contentHash)
  assert.equal(stored.generatedWith.promptVersion, 1)
  assert.equal(stored.generatedWith.provider, 'fake-a')
  assert.ok(Array.isArray(stored.askExamples))
  assert.equal(stored.modelInvocable, true)
  const rawFile = await readFile(filePath, 'utf8')
  assert.equal(rawFile.includes('UNIQUE_RAW_BODY_NOT_FOR_JSON'), false)
  assert.equal(rawFile.endsWith('\n'), true)
  const names = await readdir(dir)
  assert.deepEqual(names, ['skill-guide.json'])

  const storeAgain = new SkillGuideStore(filePath)
  const appAgain = new SkillGuideApplication({
    store: storeAgain,
    catalog,
    models,
    selection: new FakeSelection(),
    clock,
  })
  t.after(async () => appAgain.dispose())
  const reloaded = await appAgain.getView({})
  assert.equal(reloaded.ok, true)
  assert.equal(reloaded.blocks.global.entries[0].status, 'fresh')
  assert.equal(reloaded.blocks.global.entries[0].titleZh, entry.titleZh)
  assert.equal(reloaded.blocks.global.entries[0].summary, entry.summary)
  assert.equal(models.calls.length, 1, 'reloading a fresh card must not call the model again')
})

test('02: one failed entry does not stop the rest, and a first failure has no invented summary', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('bad-first'),
      FakeCatalog.globalEntry('good-second'),
    ],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.responder = (request) => {
    const meta = extractMetadata(request)
    if (meta?.name === 'bad-first') throw new Error('temporary upstream failure')
    return JSON.stringify(defaultCardForMetadata(meta))
  }
  const { app, filePath } = await makeHarness(t, { catalog, models })
  const started = await app.startUpdate('global', null, 'incremental')
  assert.equal(started.ok, true)
  assert.equal(started.job.total, 2)
  const finished = await app.waitForJob(started.job.id)
  assert.equal(finished.status, 'completed-with-errors')
  assert.equal(finished.completed, 2)
  assert.equal(finished.succeeded, 1)
  assert.equal(finished.failed, 1)
  assert.equal(finished.entries.find((entry) => entry.name === 'bad-first').state, 'failed')
  assert.equal(finished.entries.find((entry) => entry.name === 'good-second').state, 'succeeded')
  assert.match(finished.error, /1 条生成失败/)

  const view = await app.getView({})
  assert.equal(view.ok, true)
  const bad = view.blocks.global.entries.find((entry) => entry.name === 'bad-first')
  assert.equal(bad.status, 'failed')
  assert.equal(bad.hasCard, false)
  assert.equal(bad.titleZh, null)
  assert.equal(bad.summary, null)
  assert.deepEqual(bad.tags, [])
  assert.deepEqual(bad.whenToUse, [])
  assert.deepEqual(bad.askExamples, [])
  assert.equal(bad.generatedWith, null)
  assert.match(bad.error, /temporary upstream failure/)
  assert.equal(bad.originalDescription, 'Original description for bad-first.')
  assert.equal(bad.source.kind, 'bundled')
  const good = view.blocks.global.entries.find((entry) => entry.name === 'good-second')
  assert.equal(good.status, 'fresh')
  assert.equal(good.hasCard, true)
  assert.equal(models.calls.length, 2)

  const onDisk = JSON.parse(await readFile(filePath, 'utf8'))
  const storedBad = onDisk.global.entries.find((entry) => entry.name === 'bad-first')
  assert.equal(storedBad.status, 'failed')
  assert.equal(storedBad.summary, null)
  assert.equal(storedBad.generatedWith, null)
  assert.deepEqual(storedBad.tags, [])
  assert.equal(onDisk.global.updatedAt, good.generatedWith.at)
})

test('02: invalid card shape is rejected and leaves only an honest failure state', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('shape-check')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.queue.push(JSON.stringify({
    titleZh: '只有中文标题',
    summary: '但标签数量不合法。',
    tags: ['只有一个'],
    whenToUse: ['用来测试'],
    askExamples: ['帮我测试这个 skill'],
    prepare: [],
    outcomes: [],
    cautions: [],
  }))
  const { app } = await makeHarness(t, { catalog, models })
  const started = await app.startUpdate('global', null, 'incremental')
  const finished = await app.waitForJob(started.job.id)
  assert.equal(finished.status, 'completed-with-errors')
  assert.equal(finished.failed, 1)
  const view = await app.getView({})
  const entry = view.blocks.global.entries[0]
  assert.equal(entry.status, 'failed')
  assert.equal(entry.hasCard, false)
  assert.equal(entry.titleZh, null)
  assert.equal(entry.summary, null)
  assert.equal(entry.generatedWith, null)
  assert.match(entry.error, /tags/)
})
