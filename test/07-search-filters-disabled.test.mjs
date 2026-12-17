import test from 'node:test'
import assert from 'node:assert/strict'
import { FakeCatalog, FakeModels, extractMetadata, makeHarness } from './helpers.mjs'
import { sourceKey } from '../src/domain.js'

const CARDS = {
  'alpha-skill': {
    titleZh: '文档翻译助手',
    summary: '把英文 Markdown 文稿翻译成顺口中文',
    tags: ['文档翻译', '中文润色'],
    whenToUse: ['需要把英文文档翻译成中文时'],
    askExamples: ['请把这份英文文档翻译成中文并保留 Markdown 格式'],
    prepare: ['准备一份 Markdown 文稿'],
    outcomes: ['得到一份中文译文'],
    cautions: ['专业术语需要人工复核'],
  },
  'beta-skill': {
    titleZh: '代码审查伙伴',
    summary: '检查代码改动中的风险和回归',
    tags: ['代码审查', '风险评估'],
    whenToUse: ['提交 pull request 前需要审查时'],
    askExamples: ['请审查这个 pull request 的风险'],
    prepare: ['准备好代码差异'],
    outcomes: ['得到清晰的风险清单'],
    cautions: ['审查意见不能替代测试'],
  },
  'gamma-skill': {
    titleZh: '研究笔记整理',
    summary: '把零散研究笔记整理成结构化摘要',
    tags: ['研究整理', '中文写作'],
    whenToUse: ['读完论文后需要整理研究笔记时'],
    askExamples: ['请帮我整理这些研究笔记'],
    prepare: ['收集零散笔记'],
    outcomes: ['得到结构化的研究摘要'],
    cautions: ['核对引用与出处'],
  },
  'delta-project': {
    titleZh: '项目发布检查',
    summary: '在发布前核对项目清单与变更记录',
    tags: ['发布检查', '中文写作'],
    whenToUse: ['准备发布项目版本前'],
    askExamples: ['请帮我检查发布前的项目清单'],
    prepare: ['准备变更记录'],
    outcomes: ['得到发布前检查清单'],
    cautions: ['发布仍需人工确认'],
  },
  'off-skill': {
    titleZh: '停用专属卡片',
    summary: '这是一个停用 skill 的中文导读。',
    tags: ['停用专属', '测试标签'],
    whenToUse: ['只在打开显示已停用时出现'],
    askExamples: ['请演示停用 skill 的筛选。'],
    prepare: [],
    outcomes: [],
    cautions: [],
  },
}

function names(view, block) {
  return view.blocks[block].entries.map((entry) => entry.name)
}

test('07: Chinese/English search covers every contract field, ANDs multiple terms, and preserves name order', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('gamma-skill', { description: 'Summarize research notes.', source: { kind: 'bundled', provider: 'builtin' } }),
      FakeCatalog.globalEntry('alpha-skill', { description: 'Translate Markdown documents for publication.', source: { kind: 'bundled', provider: 'builtin' } }),
      FakeCatalog.globalEntry('beta-skill', { description: 'Review a pull request for risky changes.', source: { kind: 'custom', provider: 'community' } }),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
    ],
    projects: {
      'ws-a': [FakeCatalog.projectEntry('delta-project', { description: 'Check release notes and project changes.' })],
    },
  })
  const models = new FakeModels()
  models.responder = (request) => {
    const meta = extractMetadata(request)
    return JSON.stringify(CARDS[meta.name])
  }
  const { app } = await makeHarness(t, { catalog, models })
  const startGlobal = await app.startUpdate('global', null, 'incremental')
  await app.waitForJob(startGlobal.job.id)
  const startWorkspace = await app.startUpdate('workspace', 'ws-a', 'incremental')
  await app.waitForJob(startWorkspace.job.id)
  assert.equal(models.calls.length, 5)

  const all = await app.getView({})
  assert.equal(all.ok, true)
  assert.deepEqual(names(all, 'global'), ['alpha-skill', 'beta-skill', 'gamma-skill'])
  assert.deepEqual(names(all, 'workspace'), ['delta-project'])
  assert.equal(all.blocks.global.entries.some((entry) => entry.name === 'off-skill'), false)
  const callsBefore = models.calls.length

  const expectations = [
    ['文档翻译', 'alpha-skill'],
    ['结构化摘要', 'gamma-skill'],
    ['风险评估', 'beta-skill'],
    ['读完论文', 'gamma-skill'],
    ['保留 Markdown 格式', 'alpha-skill'],
    ['GAMMA-SKILL', 'gamma-skill'],
    ['RESEARCH NOTES', 'gamma-skill'],
    ['pull request', 'beta-skill'],
    ['ＭＡＲＫＤＯＷＮ', 'alpha-skill'],
    ['  Pull   REQUEST  ', 'beta-skill'],
  ]
  for (const [search, expected] of expectations) {
    const view = await app.getView({ search })
    assert.equal(view.ok, true)
    assert.equal(view.blocks.global.entries.some((entry) => entry.name === expected), true, `search "${search}" should find ${expected}`)
    assert.equal(view.blocks.global.matchCount, view.blocks.global.entries.length)
    assert.equal(view.blocks.workspace.matchCount, view.blocks.workspace.entries.length)
    assert.equal(view.blocks.global.totalCount, 4)
    assert.equal(view.blocks.workspace.totalCount, 1)
  }
  assert.equal(models.calls.length, callsBefore)

  const twoTerms = await app.getView({ search: '英文 翻译' })
  assert.deepEqual(names(twoTerms, 'global'), ['alpha-skill'])
  const acrossFields = await app.getView({ search: 'markdown 中文' })
  assert.deepEqual(names(acrossFields, 'global'), ['alpha-skill'])
  const mixedAnd = await app.getView({ search: 'PULL request 审查' })
  assert.deepEqual(names(mixedAnd, 'global'), ['beta-skill'])
  const impossible = await app.getView({ search: '文档 风险' })
  assert.deepEqual(names(impossible, 'global'), [])
  assert.deepEqual(names(impossible, 'workspace'), [])
  assert.equal(impossible.blocks.global.matchCount, 0)
  assert.equal(impossible.blocks.global.totalCount, 4)
  assert.equal(impossible.blocks.workspace.matchCount, 0)
  assert.equal(impossible.blocks.workspace.totalCount, 1)
  const whitespace = await app.getView({ search: '   \t  ' })
  assert.deepEqual(names(whitespace, 'global'), ['alpha-skill', 'beta-skill', 'gamma-skill'])
  assert.equal(models.calls.length, callsBefore)
})

test('07: purpose tags and sources are two facets with OR inside and AND across, and both blocks filter together', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('gamma-skill', { source: { kind: 'bundled', provider: 'builtin' } }),
      FakeCatalog.globalEntry('alpha-skill', { source: { kind: 'bundled', provider: 'builtin' } }),
      FakeCatalog.globalEntry('beta-skill', { source: { kind: 'custom', provider: 'community' } }),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
    ],
    projects: { 'ws-a': [FakeCatalog.projectEntry('delta-project')] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(CARDS[extractMetadata(request).name])
  const { app } = await makeHarness(t, { catalog, models })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  await app.waitForJob((await app.startUpdate('workspace', 'ws-a', 'incremental')).job.id)
  const view0 = await app.getView({})
  const bundled = sourceKey({ kind: 'bundled', provider: 'builtin' })
  const community = sourceKey({ kind: 'custom', provider: 'community' })
  const project = sourceKey({ kind: 'project-dsh', provider: 'workspace-files' })
  assert.ok(view0.facets.tags.some((tag) => tag.value === '中文写作' && tag.count === 2))
  assert.equal(view0.facets.sources.find((item) => item.value === bundled).count, 2)
  assert.equal(view0.facets.sources.find((item) => item.value === community).count, 1)
  assert.equal(view0.facets.sources.find((item) => item.value === project).count, 1)
  assert.equal(view0.facets.sources.some((item) => item.kind === 'project-dsh' && item.provider === 'workspace-files'), true)

  const sharedTag = await app.getView({ tags: ['中文写作'] })
  assert.deepEqual(names(sharedTag, 'global'), ['gamma-skill'])
  assert.deepEqual(names(sharedTag, 'workspace'), ['delta-project'])
  assert.equal(sharedTag.blocks.global.matchCount, 1)
  assert.equal(sharedTag.blocks.workspace.matchCount, 1)
  assert.equal(sharedTag.blocks.global.totalCount, 4)
  assert.equal(sharedTag.blocks.workspace.totalCount, 1)

  const tagOr = await app.getView({ tags: ['文档翻译', '代码审查'] })
  assert.deepEqual(names(tagOr, 'global'), ['alpha-skill', 'beta-skill'])
  assert.deepEqual(names(tagOr, 'workspace'), [])
  assert.equal(tagOr.blocks.global.matchCount, 2)
  const tagsAcrossBlocks = await app.getView({ tags: ['文档翻译', '发布检查'] })
  assert.deepEqual(names(tagsAcrossBlocks, 'global'), ['alpha-skill'])
  assert.deepEqual(names(tagsAcrossBlocks, 'workspace'), ['delta-project'])
  const duplicateSkillNotGrouped = await app.getView({ tags: ['文档翻译', '中文润色'] })
  assert.deepEqual(names(duplicateSkillNotGrouped, 'global'), ['alpha-skill'])

  const communityOnly = await app.getView({ sources: [community] })
  assert.deepEqual(names(communityOnly, 'global'), ['beta-skill'])
  assert.deepEqual(names(communityOnly, 'workspace'), [])
  const sourceOr = await app.getView({ sources: [bundled, community] })
  assert.deepEqual(names(sourceOr, 'global'), ['alpha-skill', 'beta-skill', 'gamma-skill'])
  assert.deepEqual(names(sourceOr, 'workspace'), [])
  const sourceProject = await app.getView({ sources: [project] })
  assert.deepEqual(names(sourceProject, 'global'), [])
  assert.deepEqual(names(sourceProject, 'workspace'), ['delta-project'])

  const cross = await app.getView({ tags: ['中文写作'], sources: [project] })
  assert.deepEqual(names(cross, 'workspace'), ['delta-project'])
  assert.deepEqual(names(cross, 'global'), [], 'source AND must also apply to the global block')
  const threeWay = await app.getView({ search: '发布 前', tags: ['中文写作'], sources: [project] })
  assert.deepEqual(names(threeWay, 'workspace'), ['delta-project'])
  assert.deepEqual(names(threeWay, 'global'), [])
  const mismatch = await app.getView({ search: '文档', tags: ['研究整理'] })
  assert.equal(mismatch.blocks.global.matchCount, 0)
  assert.equal(mismatch.blocks.workspace.matchCount, 0)
  assert.equal(mismatch.blocks.workspace.totalCount, 1)
  assert.equal(mismatch.blocks.workspace.entries.length, 0)
  assert.equal(models.calls.length, 5, 'search and facets are local reads, never model calls')
})

test('07: disabled entries are hidden by default, visible with a status marker, and still participate in update and JSON', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('alpha-skill'),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
    ],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(CARDS[extractMetadata(request).name])
  const { app, store } = await makeHarness(t, { catalog, models })
  const view0 = await app.getView({})
  assert.deepEqual(names(view0, 'global'), ['alpha-skill'])
  assert.equal(view0.blocks.global.totalCount, 2)
  assert.equal(view0.blocks.global.availableCount, 1)
  assert.equal(view0.blocks.global.disabledCount, 1)
  assert.equal(view0.facets.tags.some((tag) => tag.value === '停用专属'), false)

  const started = await app.startUpdate('global', null, 'incremental')
  assert.equal(started.job.total, 2)
  await app.waitForJob(started.job.id)
  const stillHidden = await app.getView({ search: '停用专属' })
  assert.equal(stillHidden.blocks.global.matchCount, 0)
  assert.equal(stillHidden.blocks.global.totalCount, 2)
  assert.equal(stillHidden.blocks.global.disabledCount, 1)
  const shown = await app.getView({ showDisabled: true, search: '停用专属' })
  assert.deepEqual(names(shown, 'global'), ['off-skill'])
  const disabled = shown.blocks.global.entries[0]
  assert.equal(disabled.disabled, true)
  assert.equal(disabled.modelInvocable, false)
  assert.equal(disabled.status, 'fresh')
  assert.equal(disabled.titleZh, '停用专属卡片')
  assert.match(disabled.sourceLabel, /内置/)
  assert.equal(shown.facets.tags.some((tag) => tag.value === '停用专属'), true)
  const allShown = await app.getView({ showDisabled: true })
  assert.deepEqual(names(allShown, 'global'), ['alpha-skill', 'off-skill'])

  assert.equal(store.snapshot().global.entries.some((entry) => entry.name === 'off-skill' && entry.status === 'fresh'), true)
  const raw = await app.exportJson()
  assert.equal(raw.ok, true)
  const exported = JSON.parse(raw.text)
  assert.equal(exported.global.entries.some((entry) => entry.name === 'off-skill'), true)
  const hiddenExport = await app.exportJson()
  assert.deepEqual(JSON.parse(hiddenExport.text), exported, 'view filters and the disabled switch never alter export scope')

  // Toggling the visibility switch and changing facets must not change the next worklist.
  catalog.setGlobal('alpha-skill', { content: '# Alpha changed\n\nNew body for the update worklist.' })
  await app.getView({ showDisabled: true, search: 'alpha' })
  const before = models.calls.length
  const staleUpdate = await app.startUpdate('global', null, 'incremental')
  assert.equal(staleUpdate.job.total, 1)
  await app.waitForJob(staleUpdate.job.id)
  assert.equal(models.calls.length, before + 1)
  assert.deepEqual(names(await app.getView({ showDisabled: true }), 'global'), ['alpha-skill', 'off-skill'])
})
