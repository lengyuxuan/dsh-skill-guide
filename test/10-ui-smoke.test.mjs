import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SkillGuideStore } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'
import { SkillGuideError } from '../src/domain.js'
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
import {
  button,
  buttons,
  click,
  dialog,
  mountPage,
  selectValue,
  setInput,
  settle,
  waitForUi,
  withAct,
} from './ui-helpers.mjs'

test('01/02 UI: sidebar entry and main panel mount, pending state is honest, and detail shows the full card with copy feedback', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('demo-skill')],
    projects: { 'ws-a': [] },
  })
  const { app, models } = await makeHarness(t, { catalog })
  const ui = await mountPage(app, t)
  assert.equal(ui.client.sidebar.options.id, 'skill-guide')
  assert.equal(ui.client.sidebar.options.order, 40)
  assert.equal(ui.client.sidebar.options.label(), '技能导读')
  assert.equal(ui.client.main.options.key, 'skill-guide')
  assert.equal(ui.client.main.options.name, 'main')

  await waitForUi(() => ui.container.querySelector('[data-block="global"]'))
  assert.match(ui.container.textContent, /技能导读/)
  assert.match(ui.container.textContent, /当前查看作用域：全局层/)
  assert.match(ui.container.textContent, /不包含 preset 专属 skill/)
  const beforeGenerate = ui.container.querySelector('[data-entry-name="demo-skill"]')
  assert.ok(beforeGenerate)
  assert.match(beforeGenerate.textContent, /待生成/)
  assert.match(beforeGenerate.textContent, /还没有中文导读/)
  assert.equal(beforeGenerate.querySelector('.sg-entry-summary').textContent.includes('帮助完成'), false)
  assert.equal(models.calls.length, 0)

  await click(beforeGenerate.querySelector('.sg-entry-title'))
  await waitForUi(() => dialog(ui.container))
  const pendingDialog = dialog(ui.container)
  assert.ok(button(pendingDialog, '生成本条中文导读'))
  assert.equal(button(pendingDialog, '重新生成本条'), null)
  await click(button(pendingDialog, '关闭'))
  await waitForUi(() => !dialog(ui.container))

  const globalBlock = ui.container.querySelector('[data-block="global"]')
  await click(button(globalBlock, '更新'))
  await waitForUi(() => ui.container.querySelector('[data-entry-name="demo-skill"][data-entry-status="fresh"]'))
  assert.equal(models.calls.length, 1)
  assert.match(ui.container.querySelector('[data-block="global"]').textContent, /最新 1/)

  await click(ui.container.querySelector('[data-entry-name="demo-skill"] .sg-entry-title'))
  await waitForUi(() => dialog(ui.container))
  const detail = dialog(ui.container)
  assert.match(detail.textContent, /demo-skill 中文导读/)
  assert.match(detail.textContent, /帮助完成与 demo-skill 相关的工作/)
  assert.match(detail.textContent, /任务辅助/)
  assert.match(detail.textContent, /需要处理 demo-skill 相关的任务时/)
  assert.match(detail.textContent, /请帮我使用 demo-skill 完成这项任务/)
  assert.match(detail.textContent, /先确认这个 skill 已在 DSH 中启用/)
  assert.match(detail.textContent, /得到一份可执行的步骤或结果/)
  assert.match(detail.textContent, /具体做法以原文为准/)
  assert.match(detail.textContent, /Original description for demo-skill/)
  assert.match(detail.textContent, /来源：内置 · fake-builtin/)
  assert.match(detail.textContent, /原文入口/)
  assert.equal([...detail.querySelectorAll('h3')].filter((heading) => heading.textContent === '适用场景').length, 1)

  const copied = []
  Object.defineProperty(ui.win.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => { copied.push(text) } },
  })
  const copyButton = buttons(detail, '复制这句话')[0]
  assert.ok(copyButton)
  await click(copyButton)
  assert.equal(copied.length, 1)
  assert.match(copied[0], /请帮我使用 demo-skill 完成这项任务/)
  assert.match(dialog(ui.container).textContent, /已复制/)
  assert.match(ui.container.textContent, /已复制中文请求示例/)

  Object.defineProperty(ui.win.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => { throw new Error('denied') } },
  })
  ui.win.document.execCommand = undefined
  await click(buttons(dialog(ui.container), '复制这句话')[0])
  assert.equal(copied.length, 1)
  assert.match(ui.container.textContent, /复制失败/)
  assert.match(dialog(ui.container).textContent, /复制失败/)
  assert.match(dialog(ui.container).querySelector('.sg-modal-notice').textContent, /复制失败/)
  await click(button(dialog(ui.container), '关闭'))
  assert.equal(dialog(ui.container), null)
})

test('01/04 UI: workspace switching is a local cache read and the empty and overridden states stay understandable', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('shared'), FakeCatalog.globalEntry('global-only')],
    projects: {
      'ws-a': [FakeCatalog.projectEntry('shared')],
      'ws-b': [FakeCatalog.projectEntry('only-b')],
    },
    defaultWorkspaceId: 'ws-a',
  })
  const { app, models } = await makeHarness(t, { catalog })
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-block="workspace"]'))
  assert.match(ui.container.querySelector('[data-block="workspace"]').textContent, /项目甲/)
  assert.match(ui.container.querySelector('[data-block="global"]').textContent, /本工作区已被项目版覆盖/)

  const select = ui.container.querySelector('#sg-workspace-select')
  const setter = Object.getOwnPropertyDescriptor(ui.win.HTMLSelectElement.prototype, 'value').set
  await withAct(async () => {
    setter.call(select, 'ws-b')
    select.dispatchEvent(new ui.win.Event('change', { bubbles: true }))
  })
  await settle(120)
  assert.match(ui.container.querySelector('[data-block="workspace"]').textContent, /项目乙/)
  assert.match(ui.container.querySelector('[data-block="workspace"]').textContent, /only-b/)
  assert.equal(ui.container.querySelector('[data-block="global"]').textContent.includes('本工作区已被项目版覆盖'), false)
  assert.match(ui.container.querySelector('[data-block="global"]').textContent, /shared/)
  assert.equal(models.calls.length, 0)

  // A workspace with no project skills shows an honest empty state, not another block's data.
  catalog.projects['ws-b'].clear()
  const selectAgain = ui.container.querySelector('#sg-workspace-select')
  await withAct(async () => {
    setter.call(selectAgain, 'ws-a')
    selectAgain.dispatchEvent(new ui.win.Event('change', { bubbles: true }))
  })
  await settle(120)
  await withAct(async () => {
    setter.call(selectAgain, 'ws-b')
    selectAgain.dispatchEvent(new ui.win.Event('change', { bubbles: true }))
  })
  await settle(120)
  assert.match(ui.container.querySelector('[data-block="workspace"]').textContent, /这一块还没有可用 skill/)
  assert.equal(ui.container.querySelector('[data-block="workspace"] [data-entry-name]'), null)
})

const UI_CARDS = {
  'alpha-skill': {
    titleZh: '文档翻译助手',
    summary: '把英文文档翻译成顺口中文',
    tags: ['文档翻译', '中文润色'],
    whenToUse: ['需要翻译英文文档时'],
    askExamples: ['请帮我翻译这份英文文档。'],
    prepare: ['准备原文'],
    outcomes: ['得到中文译文'],
    cautions: ['核对术语'],
  },
  'beta-skill': {
    titleZh: '代码审查伙伴',
    summary: '检查代码改动里的风险',
    tags: ['代码审查', '风险评估'],
    whenToUse: ['提交代码前需要审查时'],
    askExamples: ['请帮我审查这批代码改动。'],
    prepare: ['准备代码差异'],
    outcomes: ['得到风险清单'],
    cautions: ['测试仍需单独运行'],
  },
  'gamma-skill': {
    titleZh: '研究笔记整理',
    summary: '把零散笔记整理成研究摘要',
    tags: ['研究整理', '中文写作'],
    whenToUse: ['读完论文后整理笔记时'],
    askExamples: ['请帮我整理这些研究笔记。'],
    prepare: ['准备零散笔记'],
    outcomes: ['得到研究摘要'],
    cautions: ['核对引用'],
  },
  'delta-project': {
    titleZh: '项目发布检查',
    summary: '在发布前检查项目清单',
    tags: ['发布检查', '中文写作'],
    whenToUse: ['准备发布版本前'],
    askExamples: ['请帮我检查项目发布清单。'],
    prepare: ['准备变更记录'],
    outcomes: ['得到检查清单'],
    cautions: ['发布需人工确认'],
  },
  'off-skill': {
    titleZh: '停用专属卡片',
    summary: '这是停用 skill 的中文导读。',
    tags: ['停用专属', '测试标签'],
    whenToUse: ['打开显示已停用后可见'],
    askExamples: ['请演示停用项的展示。'],
    prepare: [],
    outcomes: [],
    cautions: [],
  },
}

function pauseUiModels(models) {
  const pending = []
  models.responder = (request) => new Promise((resolve, reject) => {
    const meta = extractMetadata(request)
    const gate = deferred()
    let settled = false
    const item = { name: meta?.name, meta, request, gate }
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

function resolveUiDefault(item) {
  item.gate.resolve(JSON.stringify(defaultCardForMetadata(item.meta)))
}

test('07 UI: search, purpose tag filter, clear action and the disabled switch update both blocks without hiding the update controls', async (t) => {
  const catalog = new FakeCatalog({
    global: [
      FakeCatalog.globalEntry('gamma-skill'),
      FakeCatalog.globalEntry('alpha-skill'),
      FakeCatalog.globalEntry('beta-skill'),
      FakeCatalog.globalEntry('off-skill', { modelInvocable: false }),
    ],
    projects: { 'ws-a': [FakeCatalog.projectEntry('delta-project')] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(UI_CARDS[extractMetadata(request).name])
  const { app } = await makeHarness(t, { catalog, models })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  await app.waitForJob((await app.startUpdate('workspace', 'ws-a', 'incremental')).job.id)
  assert.equal(models.calls.length, 5)
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-block="global"] [data-entry-name="alpha-skill"]'))
  assert.match(ui.container.textContent, /更新会处理整个所属块，不受搜索、标签、来源或「显示已停用」影响/)
  assert.equal(ui.container.querySelector('[data-entry-name="off-skill"]'), null)

  const search = ui.container.querySelector('#sg-search')
  await setInput(ui.win, search, '英文文档')
  await waitForUi(() => [...ui.container.querySelectorAll('[data-block="global"] [data-entry-name]')].map((el) => el.getAttribute('data-entry-name')).join(',') === 'alpha-skill')
  assert.deepEqual(
    [...ui.container.querySelectorAll('[data-block="workspace"] [data-entry-name]')].map((el) => el.getAttribute('data-entry-name')),
    [],
  )
  const globalBlock = ui.container.querySelector('[data-block="global"]')
  const workspaceBlock = ui.container.querySelector('[data-block="workspace"]')
  assert.match(globalBlock.textContent, /命中 1 \/ 当前显示 3 条/)
  assert.match(workspaceBlock.textContent, /没有匹配结果/)
  assert.ok(button(workspaceBlock, '更新'), 'the empty filtered block still keeps its independent update button')
  assert.ok(button(globalBlock, '更新'))

  await click(buttons(ui.container, '清除筛选')[0])
  await waitForUi(() => ui.container.querySelector('#sg-search').value === '')
  assert.equal(
    [...ui.container.querySelectorAll('[data-block="global"] [data-entry-name]')].map((el) => el.getAttribute('data-entry-name')).join(','),
    'alpha-skill,beta-skill,gamma-skill',
  )
  assert.ok(ui.container.querySelector('[data-entry-name="delta-project"]'))

  const alphaTag = [...ui.container.querySelector('[data-entry-name="alpha-skill"]').querySelectorAll('.sg-tag')]
    .find((node) => node.textContent === '文档翻译')
  await click(alphaTag)
  await waitForUi(() => [...ui.container.querySelectorAll('[data-block="global"] [data-entry-name]')].map((el) => el.getAttribute('data-entry-name')).join(',') === 'alpha-skill')
  assert.equal(alphaTag.getAttribute('aria-pressed'), 'true')
  assert.ok(ui.container.querySelector('[data-block="workspace"]').textContent.includes('没有匹配结果'))
  await click(buttons(ui.container, '清除筛选')[0])
  await settle(120)

  const disabledSwitch = button(ui.container, '显示已停用')
  assert.equal(disabledSwitch.getAttribute('aria-checked'), 'false')
  await click(disabledSwitch)
  await waitForUi(() => ui.container.querySelector('[data-entry-name="off-skill"]'))
  assert.equal(ui.container.querySelector('[role="switch"]').getAttribute('aria-checked'), 'true')
  const offEntry = ui.container.querySelector('[data-entry-name="off-skill"]')
  assert.match(offEntry.textContent, /已停用/)
  assert.match(offEntry.textContent, /停用专属卡片/)
  assert.equal(offEntry.getAttribute('data-entry-status'), 'fresh')
})

test('06/05 UI: model selector saves an override, full regeneration confirms count and effective model', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('alpha-skill'), FakeCatalog.globalEntry('beta-skill')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(UI_CARDS[extractMetadata(request).name] || defaultCardForMetadata(extractMetadata(request)))
  const { app, selection } = await makeHarness(t, { catalog, models })
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('#sg-model-select'))
  const modelSelect = ui.container.querySelector('#sg-model-select')
  const optionLabels = [...modelSelect.options].map((option) => option.textContent)
  assert.equal(optionLabels[0], '跟随 DSH 默认模型 · 假模型甲 · 阿尔法一号')
  assert.ok(optionLabels.some((label) => label.includes('假模型乙 · 贝塔一号')))
  assert.match(ui.container.textContent, /当前生效：假模型甲 · 阿尔法一号（跟随默认）/)

  const betaOption = [...modelSelect.options].find((option) => option.textContent.includes('假模型乙'))
  await selectValue(ui.win, modelSelect, betaOption.value)
  await waitForUi(() => ui.container.textContent.includes('当前生效：假模型乙 · 贝塔一号（已选覆盖）'))
  assert.deepEqual(selection.value, { provider: 'fake-b', model: 'beta-1' })
  assert.deepEqual(selection.saved, [{ provider: 'fake-b', model: 'beta-1' }])
  assert.equal(models.calls.length, 0, 'choosing a summary model must not generate until an update is pressed')

  let block = ui.container.querySelector('[data-block="global"]')
  await click(button(block, '全部重新生成'))
  await waitForUi(() => dialog(ui.container))
  let confirm = dialog(ui.container)
  assert.match(confirm.textContent, /将重新生成「全局」当前可观察的全部 2 条 skill/)
  assert.match(confirm.textContent, /当前生效的摘要模型：假模型乙 · 贝塔一号/)
  assert.match(confirm.textContent, /包括已停用和当前搜索／筛选筛掉的条目/)
  await click(button(confirm, '取消'))
  assert.equal(dialog(ui.container), null)
  assert.equal(models.calls.length, 0)

  block = ui.container.querySelector('[data-block="global"]')
  await click(button(block, '全部重新生成'))
  await waitForUi(() => dialog(ui.container))
  confirm = dialog(ui.container)
  await click(button(confirm, '确认全部重新生成'))
  await waitForUi(() => ui.container.querySelector('[data-block="global"] [data-entry-status="fresh"]'))
  assert.equal(models.calls.length, 2)
  assert.ok(models.calls.every((request) => request.provider === 'fake-b' && request.model === 'beta-1'))
  assert.equal(dialog(ui.container), null)
})

test('08 UI: progress survives unmount/remount, shows the current skill, disables conflicts and cancels in flight', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('a-first'), FakeCatalog.globalEntry('b-second')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  const pending = pauseUiModels(models)
  const { app, store } = await makeHarness(t, { catalog, models })
  let ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-block="global"]'))
  await click(button(ui.container.querySelector('[data-block="global"]'), '更新'))
  await waitForUi(() => pending.length === 1 && ui.container.textContent.includes('正在处理：a-first'))
  const runningView = await app.getView({})
  const jobId = runningView.blocks.global.job.id
  const firstBlock = ui.container.querySelector('[data-block="global"]')
  assert.match(firstBlock.textContent, /正在运行 · 已完成 0 \/ 2/)
  assert.match(firstBlock.textContent, /正在处理：a-first/)
  assert.equal(button(firstBlock, '更新').disabled, true)
  assert.match(firstBlock.textContent, /当前已有任务在运行/)
  assert.match(firstBlock.textContent, /取消任务/)
  assert.equal(ui.container.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '0')

  // Leaving the panel unmounts React state but must not own or cancel the Host job.
  await ui.cleanup()
  resolveUiDefault(pending[0])
  await waitFor(() => pending.length === 2)
  assert.equal(models.calls.length, 2)
  assert.equal((await app.getView({})).blocks.global.job.id, jobId)
  ui = await mountPage(app, t)
  await waitForUi(() => ui.container.textContent.includes('已完成 1 / 2') && ui.container.textContent.includes('正在处理：b-second'))
  assert.match(ui.container.querySelector('[data-block="global"] .sg-job').textContent, /正在运行/)
  assert.equal(ui.container.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '1')
  await click(button(ui.container.querySelector('[data-block="global"] .sg-job'), '取消任务'))
  await waitForUi(() => ui.container.querySelector('[data-block="global"] .sg-job')?.textContent.includes('已取消'), { attempts: 300 })
  const cancelled = ui.container.querySelector('[data-block="global"] .sg-job').textContent
  assert.match(cancelled, /跳过 1 条未完成条目/)
  assert.equal(models.calls.length, 2, 'the queued second item was never sent to the model')
  assert.equal(button(ui.container.querySelector('[data-block="global"]'), '更新').disabled, false)
  assert.equal(ui.container.querySelector('[data-entry-name="a-first"]').getAttribute('data-entry-status'), 'fresh')
  assert.equal(ui.container.querySelector('[data-entry-name="b-second"]').getAttribute('data-entry-status'), 'pending')
  assert.equal(store.snapshot().global.entries.length, 1)
})

test('09 UI: JSON is a read-only viewer, export creates a download, and an incomplete inventory warning is visible', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('alpha-skill'), FakeCatalog.globalEntry('beta-skill')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(UI_CARDS[extractMetadata(request).name] || defaultCardForMetadata(extractMetadata(request)))
  const { app } = await makeHarness(t, { catalog, models })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  catalog.complete.global = false
  catalog.omit.global.add('beta-skill')
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-block="global"] [data-entry-name="alpha-skill"]'))
  const warning = ui.container.querySelector('[data-block="global"] .sg-warning')
  assert.ok(warning)
  assert.match(warning.textContent, /盘点不完整/)
  assert.match(warning.textContent, /已保留上次的导读记录/)
  assert.ok(ui.container.querySelector('[data-entry-name="beta-skill"]'), 'unobserved record stays visible when inventory is incomplete')
  assert.match(ui.container.querySelector('[data-entry-name="beta-skill"]').textContent, /代码审查伙伴/)

  await click(button(ui.container, '查看 JSON'))
  await waitForUi(() => dialog(ui.container))
  let jsonDialog = dialog(ui.container)
  assert.match(jsonDialog.textContent, /查看 JSON/)
  const pre = jsonDialog.querySelector('pre')
  assert.ok(pre)
  const shown = JSON.parse(pre.textContent)
  assert.equal(shown.schemaVersion, 1)
  assert.equal(shown.global.entries.some((entry) => entry.name === 'beta-skill'), true)
  assert.equal(shown.global.entries.some((entry) => entry.name === 'alpha-skill'), true)
  assert.equal(jsonDialog.querySelectorAll('input,textarea,[contenteditable="true"]').length, 0)
  assert.match(jsonDialog.textContent, /只读视图；插件不提供在这里编辑 JSON/)
  await click(button(jsonDialog, '关闭'))
  assert.equal(dialog(ui.container), null)

  const downloads = []
  let lastBlob = null
  ui.win.URL.createObjectURL = (blob) => { lastBlob = blob; return 'blob:ui-export' }
  ui.win.URL.revokeObjectURL = () => {}
  ui.win.HTMLAnchorElement.prototype.click = function clickDownloadStub() {
    downloads.push({ download: this.download, href: this.href })
  }
  await click(button(ui.container, '导出 JSON'))
  await waitForUi(() => downloads.length === 1)
  assert.equal(downloads[0].download, 'skill-guide.json')
  assert.ok(lastBlob)
  assert.match(ui.container.textContent, /已生成 skill-guide.json 下载/)
  assert.equal(models.calls.length, 2)
})

test('09 UI: a corrupt data file is reported, protectively kept, and only replaced after an explicit rebuild confirmation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'skill-guide-ui-corrupt-'))
  t.after(async () => { await rm(dir, { recursive: true, force: true }) })
  const file = join(dir, 'skill-guide.json')
  const corruptText = '{ this is not valid json'
  await writeFile(file, corruptText, 'utf8')
  const store = new SkillGuideStore(file)
  const models = new FakeModels()
  const app = new SkillGuideApplication({
    store,
    catalog: new FakeCatalog({ global: [FakeCatalog.globalEntry('alpha-skill')], projects: { 'ws-a': [] } }),
    models,
    selection: new FakeSelection(),
    clock: new FakeClock(),
  })
  t.after(async () => app.dispose())
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.textContent.includes('导读数据文件当前无法读取'))
  assert.match(ui.container.textContent, /原文件未被修改/)
  assert.match(ui.container.textContent, /数据文件不是有效的 JSON/)
  assert.equal(await readFile(file, 'utf8'), corruptText)

  await click(button(ui.container, '重建为空数据…'))
  await waitForUi(() => dialog(ui.container))
  let confirm = dialog(ui.container)
  assert.match(confirm.textContent, /确认重建导读数据/)
  assert.match(confirm.textContent, /无法撤销/)
  assert.equal(await readFile(file, 'utf8'), corruptText)
  await click(button(confirm, '取消，保持原文件'))
  assert.equal(dialog(ui.container), null)
  assert.equal(await readFile(file, 'utf8'), corruptText)
  assert.match(ui.container.textContent, /导读数据文件当前无法读取/)

  await click(button(ui.container, '重建为空数据…'))
  await waitForUi(() => dialog(ui.container))
  confirm = dialog(ui.container)
  const realRebuild = store.rebuild.bind(store)
  let failOnce = true
  store.rebuild = async () => {
    if (failOnce) {
      failOnce = false
      throw new SkillGuideError('WRITE_FAILED', '无法重建导读数据；原文件保持不变。')
    }
    return realRebuild()
  }
  await click(button(confirm, '确认重建为空数据'))
  await waitForUi(() => dialog(ui.container) && dialog(ui.container).textContent.includes('无法重建导读数据'))
  assert.match(dialog(ui.container).querySelector('.sg-modal-notice').textContent, /原文件保持不变/)
  assert.equal(await readFile(file, 'utf8'), corruptText)
  assert.equal(models.calls.length, 0)
  await click(button(dialog(ui.container), '确认重建为空数据'))
  await waitForUi(() => ui.container.querySelector('[data-block="global"]') && !dialog(ui.container))
  const rebuilt = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(rebuilt.schemaVersion, 1)
  assert.deepEqual(rebuilt.global.entries, [])
  assert.deepEqual(rebuilt.workspaces, {})
  assert.ok(ui.container.querySelector('[data-entry-name="alpha-skill"]'))
  assert.equal(ui.container.querySelector('[data-entry-name="alpha-skill"]').getAttribute('data-entry-status'), 'pending')
  assert.equal(models.calls.length, 0)
})

test('03 UI: model card text and raw SKILL.md are rendered as text, never interpreted as HTML', async (t) => {
  const raw = '# Raw document\n\n<script id="raw-xss">alert("raw")</script>\n\n<img id="raw-evil" src=x onerror=alert(1)>\n\n普通中文说明。'
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('xss-skill', { content: raw })],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.queue.push(JSON.stringify({
    titleZh: '<script>alert(1)</script>安全标题',
    summary: '<img src=x onerror=alert(1)>帮助处理中文任务',
    tags: ['安全测试', '纯文本'],
    whenToUse: ['需要验证纯文本展示时'],
    askExamples: ['请帮我处理 <b>中文标记</b> 文本'],
    prepare: [],
    outcomes: [],
    cautions: ['不要把模型输出当成 HTML 执行'],
  }))
  const { app } = await makeHarness(t, { catalog, models })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-entry-name="xss-skill"]'))
  assert.equal(ui.container.querySelectorAll('script,img,#raw-xss,#raw-evil').length, 0)
  assert.match(ui.container.querySelector('[data-entry-name="xss-skill"] .sg-entry-title').textContent, /<script>alert\(1\)<\/script>安全标题/)

  await click(ui.container.querySelector('[data-entry-name="xss-skill"] .sg-entry-title'))
  await waitForUi(() => dialog(ui.container))
  const detail = dialog(ui.container)
  assert.equal(detail.querySelectorAll('script,img,#raw-xss,#raw-evil').length, 0)
  assert.match(detail.textContent, /<script>alert\(1\)<\/script>安全标题/)
  assert.match(detail.textContent, /<img src=x onerror=alert\(1\)>帮助处理中文任务/)
  assert.match(detail.textContent, /请帮我处理 <b>中文标记<\/b> 文本/)
  await click(button(detail, '原文入口'))
  await waitForUi(() => ui.container.querySelectorAll('[role="dialog"]').length >= 2)
  const originalDialog = [...ui.container.querySelectorAll('[role="dialog"]')].find((node) => node.textContent.includes('以下为 Host 根据当前来源解析后读取的原文'))
  assert.ok(originalDialog)
  assert.equal(ui.container.querySelector('#raw-xss'), null)
  assert.equal(ui.container.querySelector('#raw-evil'), null)
  assert.equal(ui.container.querySelectorAll('script').length, 0)
  assert.match(originalDialog.querySelector('.sg-original-text').textContent, /<script id="raw-xss">alert\("raw"\)<\/script>/)
  assert.match(originalDialog.querySelector('.sg-original-text').textContent, /<img id="raw-evil" src=x onerror=alert\(1\)>/)
  assert.equal(ui.container.querySelectorAll('img').length, 0)

  const focusables = [...originalDialog.querySelectorAll(
    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )]
  focusables.at(-1).focus()
  await withAct(async () => {
    ui.win.document.dispatchEvent(new ui.win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
  })
  assert.equal(ui.win.document.activeElement, focusables[0], 'Tab from the last focusable wraps inside the top dialog')
  await withAct(async () => {
    ui.win.document.dispatchEvent(new ui.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
  await settle(60)
  let openDialogs = [...ui.container.querySelectorAll('[role="dialog"]')]
  assert.equal(openDialogs.length, 1, 'Escape closes only the topmost dialog')
  assert.match(openDialogs[0].textContent, /安全标题/)
  await withAct(async () => {
    ui.win.document.dispatchEvent(new ui.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
  await settle(60)
  assert.equal(dialog(ui.container), null)
})

test('09 UI: an incomplete inventory with no observable entry disables generation instead of claiming it is up to date', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('alpha-skill'), FakeCatalog.globalEntry('beta-skill')],
    projects: { 'ws-a': [] },
  })
  const models = new FakeModels()
  models.responder = (request) => JSON.stringify(UI_CARDS[extractMetadata(request).name] || defaultCardForMetadata(extractMetadata(request)))
  const { app } = await makeHarness(t, { catalog, models })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  assert.equal(models.calls.length, 2)
  catalog.complete.global = false
  catalog.omit.global.add('alpha-skill')
  catalog.omit.global.add('beta-skill')
  const incompleteView = await app.getView({})
  assert.equal(incompleteView.blocks.global.observedCount, 0)
  assert.equal(incompleteView.blocks.global.totalCount, 2)
  assert.ok(incompleteView.blocks.global.warnings.length > 0)
  const refused = await app.startUpdate('global', null, 'incremental')
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'INVENTORY_INCOMPLETE')
  assert.equal(models.calls.length, 2)

  const ui = await mountPage(app, t)
  await waitForUi(() => ui.container.querySelector('[data-block="global"] .sg-warning'))
  const globalBlock = ui.container.querySelector('[data-block="global"]')
  assert.match(globalBlock.querySelector('.sg-warning').textContent, /盘点不完整/)
  assert.equal(button(globalBlock, '更新').disabled, true)
  assert.match(button(globalBlock, '更新').getAttribute('title'), /盘点不完整/)
  assert.equal(button(globalBlock, '全部重新生成').disabled, true)
  assert.ok(globalBlock.querySelector('[data-entry-name="alpha-skill"]'), 'retained records stay visible')
  assert.equal(globalBlock.textContent.includes('没有需要更新的条目，已是最新'), false)
})

test('03 UI: a remote original is offered as a user-clickable link instead of an attempted async popup', async (t) => {
  const catalog = new FakeCatalog({
    global: [FakeCatalog.globalEntry('url-skill', {
      source: { kind: 'custom', provider: 'remote-skills', ref: 'https://example.invalid/skills/url-skill/SKILL.md' },
      original: {
        available: true,
        kind: 'url',
        locator: 'https://example.invalid/skills/url-skill/SKILL.md',
        reason: null,
      },
    })],
    projects: { 'ws-a': [] },
  })
  const { app } = await makeHarness(t, { catalog })
  await app.waitForJob((await app.startUpdate('global', null, 'incremental')).job.id)
  const ui = await mountPage(app, t)
  ui.win.open = () => { throw new Error('the page must not auto-open a popup after an async request') }
  await waitForUi(() => ui.container.querySelector('[data-entry-name="url-skill"]'))
  await click(ui.container.querySelector('[data-entry-name="url-skill"] .sg-entry-title'))
  await waitForUi(() => dialog(ui.container))
  await click(button(dialog(ui.container), '原文入口'))
  await waitForUi(() => ui.container.querySelectorAll('[role="dialog"]').length >= 2)
  const topDialog = [...ui.container.querySelectorAll('[role="dialog"]')].at(-1)
  assert.match(topDialog.textContent, /来源提供了可访问的远程地址/)
  const link = topDialog.querySelector('a[href="https://example.invalid/skills/url-skill/SKILL.md"]')
  assert.ok(link)
  assert.equal(link.textContent, '在新标签页打开原文')
  assert.equal(link.getAttribute('target'), '_blank')
  assert.match(link.getAttribute('rel'), /noopener/)
  assert.match(link.getAttribute('rel'), /noreferrer/)
  assert.equal(ui.container.textContent.includes('已在新标签页打开原文'), false)
})
