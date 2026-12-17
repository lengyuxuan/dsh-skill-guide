import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SkillGuideStore } from '../src/store.js'
import { SkillGuideApplication } from '../src/application.js'

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export function abortError() {
  const error = new Error('已取消。')
  error.name = 'AbortError'
  return error
}

export function extractMetadata(request) {
  const text = request.messages?.[0]?.content?.[0]?.text || ''
  const match = text.match(/<skill_metadata>\s*([\s\S]*?)\s*<\/skill_metadata>/)
  if (!match) return null
  try {
    return JSON.parse(match[1])
  } catch {
    return null
  }
}

export function defaultCardForMetadata(meta) {
  const name = meta?.name || 'skill'
  return {
    titleZh: `${name} 中文导读`,
    summary: `帮助完成与 ${name} 相关的工作。`,
    tags: ['任务辅助', '中文导读'],
    whenToUse: [`需要处理 ${name} 相关的任务时`],
    askExamples: [`请帮我使用 ${name} 完成这项任务。`],
    prepare: ['先确认这个 skill 已在 DSH 中启用'],
    outcomes: ['得到一份可执行的步骤或结果'],
    cautions: ['具体做法以原文为准，不要补造原文没有的步骤'],
  }
}

export class FakeCatalog {
  static globalEntry(name, options = {}) {
    const content = options.content ?? `# ${name}\n\n这是 ${name} 的原文说明。\n\n## 用法\n\n按步骤使用。`
    return {
      name,
      description: options.description ?? `Original description for ${name}.`,
      whenToUse: options.whenToUse,
      content,
      modelInvocable: options.modelInvocable !== false,
      source: options.source ?? {
        kind: 'bundled',
        provider: 'fake-builtin',
        ref: `builtin:${name}/SKILL.md`,
      },
      original: options.original ?? {
        available: true,
        kind: 'local',
        locator: `builtin:${name}/SKILL.md`,
        reason: null,
      },
      ...options.extra,
    }
  }

  static projectEntry(name, options = {}) {
    return FakeCatalog.globalEntry(name, {
      ...options,
      source: options.source ?? {
        kind: 'project-dsh',
        provider: 'workspace-files',
        ref: `.dsh/skills/${name}/SKILL.md`,
      },
      original: options.original ?? {
        available: true,
        kind: 'local',
        locator: `.dsh/skills/${name}/SKILL.md`,
        reason: null,
      },
    })
  }

  constructor(options = {}) {
    this.workspaces = options.workspaces ?? [
      { id: 'ws-a', title: '项目甲', path: 'E:/projects/alpha' },
      { id: 'ws-b', title: '项目乙', path: 'E:/projects/beta' },
    ]
    this.defaultWorkspaceId = options.defaultWorkspaceId ?? this.workspaces[0]?.id ?? null
    this.viewingInfo = options.viewingInfo ?? {
      kind: 'global',
      preset: null,
      label: '全局层',
      description: '没有带作用域的最近会话，仅显示全局层（不包含 preset 专属 skill）。',
    }
    this.global = new Map((options.global ?? []).map((entry) => [entry.name, entry]))
    this.projects = {}
    for (const workspace of this.workspaces) {
      const list = options.projects?.[workspace.id] ?? []
      this.projects[workspace.id] = new Map(list.map((entry) => [entry.name, entry]))
    }
    this.complete = { global: true, workspaces: {} }
    this.omit = { global: new Set(), workspaces: {} }
    this.failedLoads = new Set()
    this.calls = { listWorkspaces: 0, openViewing: 0, closeViewing: 0, listGlobal: 0, listWorkspace: 0, load: [] }
  }

  setGlobal(name, options) {
    this.global.set(name, FakeCatalog.globalEntry(name, options))
  }

  removeGlobal(name) {
    this.global.delete(name)
  }

  setProject(workspaceId, name, options) {
    this.projects[workspaceId].set(name, FakeCatalog.projectEntry(name, options))
  }

  removeProject(workspaceId, name) {
    this.projects[workspaceId].delete(name)
  }

  summarize(entry) {
    return {
      name: entry.name,
      description: entry.description,
      whenToUse: entry.whenToUse,
      modelInvocable: entry.modelInvocable,
      source: { ...entry.source },
      original: { ...entry.original },
    }
  }

  async listWorkspaces() {
    this.calls.listWorkspaces += 1
    return this.workspaces.map((item) => ({ ...item }))
  }

  async openViewing() {
    this.calls.openViewing += 1
    return { info: { ...this.viewingInfo }, defaultWorkspaceId: this.defaultWorkspaceId }
  }

  async closeViewing() {
    this.calls.closeViewing += 1
  }

  async listGlobal() {
    this.calls.listGlobal += 1
    const skills = [...this.global.values()]
      .filter((entry) => !this.omit.global.has(entry.name))
      .map((entry) => this.summarize(entry))
    return { complete: this.complete.global, skills }
  }

  async listWorkspace(_viewing, workspace) {
    this.calls.listWorkspace += 1
    const omitted = this.omit.workspaces[workspace.id] || new Set()
    const project = this.projects[workspace.id] || new Map()
    const winning = []
    for (const entry of this.global.values()) {
      if (project.has(entry.name) || omitted.has(entry.name)) continue
      winning.push(this.summarize(entry))
    }
    for (const entry of project.values()) {
      if (omitted.has(entry.name)) continue
      winning.push(this.summarize(entry))
    }
    return { complete: this.complete.workspaces[workspace.id] !== false, skills: winning }
  }

  async load(_viewing, block, workspace, name) {
    const scope = block === 'global' ? 'global' : workspace.id
    this.calls.load.push({ block, workspaceId: workspace?.id ?? null, name })
    if (this.failedLoads.has(`${scope}:${name}`)) throw new Error('fake source read failed')
    const entry = block === 'global'
      ? this.global.get(name)
      : this.projects[workspace.id]?.get(name)
    if (!entry) return null
    return {
      name: entry.name,
      description: entry.description,
      whenToUse: entry.whenToUse,
      content: entry.content,
    }
  }
}

export class FakeModels {
  constructor(options = {}) {
    const defaultRoute = options.default ?? {
      provider: 'fake-a',
      providerName: '假模型甲',
      model: 'alpha-1',
      modelName: '阿尔法一号',
    }
    this.routes = options.routes ?? [
      defaultRoute,
      {
        provider: 'fake-b',
        providerName: '假模型乙',
        model: 'beta-1',
        modelName: '贝塔一号',
      },
    ]
    this.default = defaultRoute
    this.contexts = new Map()
    for (const item of options.contexts || []) {
      if (Array.isArray(item)) {
        const [provider, model, window] = item
        this.contexts.set(`${provider}\0${model}`, window)
      } else if (item && typeof item === 'object') {
        this.contexts.set(`${item.provider}\0${item.model}`, item.window)
      }
    }
    this.calls = []
    this.queue = []
    this.responder = null
    this.catalogFailures = options.catalogFailures ?? []
  }

  setDefault(route) {
    this.default = route
    if (!this.routes.some((item) => item.provider === route.provider && item.model === route.model)) {
      this.routes.push(route)
    }
  }

  dropRoute(provider, model) {
    this.routes = this.routes.filter((item) => !(item.provider === provider && item.model === model))
  }

  async catalog() {
    return {
      default: { ...this.default },
      routes: this.routes.map((route) => ({ ...route })),
      failures: this.catalogFailures,
    }
  }

  async contextWindow(route) {
    return this.contexts.get(`${route.provider}\0${route.model}`) ?? null
  }

  async complete(request) {
    this.calls.push(request)
    if (this.responder) return await this.responder(request, this.calls.length, this)
    if (this.queue.length > 0) {
      const item = this.queue.shift()
      return await (typeof item === 'function' ? item(request, this.calls.length, this) : item)
    }
    const meta = extractMetadata(request)
    const isNotes = request.system.includes('资料整理员')
    if (isNotes) return `笔记：${meta?.name || 'skill'} 的关键事实、限制与用法。`
    return JSON.stringify(defaultCardForMetadata(meta))
  }
}

export class FakeSelection {
  constructor(initial = null) {
    this.value = initial ? { ...initial } : null
    this.saved = []
  }

  get() {
    return this.value
  }

  async save(next) {
    this.value = next ? { ...next } : null
    this.saved.push(next ? { ...next } : null)
  }
}

export class FakeClock {
  constructor(start = '2026-12-18T00:00:00.000Z') {
    this.value = Date.parse(start)
  }

  now() {
    return this.value
  }

  advance(ms) {
    this.value += ms
    return this.now()
  }
}

export async function makeHarness(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'skill-guide-test-'))
  t.after(async () => {
    await rm(dir, { recursive: true, force: true })
  })
  const filePath = join(dir, 'skill-guide.json')
  const catalog = options.catalog ?? new FakeCatalog(options.catalogOptions ?? {})
  const models = options.models ?? new FakeModels(options.modelOptions ?? {})
  const selection = options.selection ?? new FakeSelection(options.initialSelection ?? null)
  const clock = options.clock ?? new FakeClock(options.startTime)
  const store = new SkillGuideStore(filePath, options.storeOptions)
  const app = new SkillGuideApplication({ store, catalog, models, selection, clock })
  t.after(async () => {
    await app.dispose()
  })
  return { dir, filePath, catalog, models, selection, clock, store, app }
}

export function jsonRequestBody(request) {
  return request.messages?.[0]?.content?.[0]?.text || ''
}

export async function waitFor(predicate, { attempts = 100, delay = 5 } = {}) {
  for (let i = 0; i < attempts; i += 1) {
    if (await predicate()) return
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  throw new Error('waitFor timed out')
}
