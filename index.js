import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { SkillGuideStore } from './src/store.js'
import { SkillGuideApplication } from './src/application.js'
import { extractAgentReply } from './src/session-turn.js'
import {
  SkillGuideError,
  isPlainObject,
  isProjectSourceKind,
  normalizedDefaultRoute,
  normalizeRouteList,
} from './src/domain.js'

export const name = 'skill-guide'
export const inject = [
  'skills',
  'llm',
  'modelController',
  'workspaceRegistry',
  'sessionQuery',
  'agentPresets',
  'agents',
  'connection',
]

const ROUTE_PATH = '/api/skill-guide.op'
const MAX_BODY_CHARS = 1_000_000

function dataFilePath() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const profileName = process.env.DSH_PROFILE || 'desktop'
  return join(home, 'skill-guide-data', profileName, 'skill-guide.json')
}

function configSelection(config) {
  const raw = config && config.summaryModel
  if (isPlainObject(raw)
    && typeof raw.provider === 'string' && raw.provider
    && typeof raw.model === 'string' && raw.model) {
    return { provider: raw.provider, model: raw.model }
  }
  return null
}

function validHttpUrl(value) {
  if (typeof value !== 'string' || !value) return null
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  return url.href
}

function summaryFromDshSkill(skill) {
  const kind = typeof skill.source === 'string' && skill.source ? skill.source : 'unknown'
  const provider = typeof skill.provider === 'string' && skill.provider ? skill.provider : 'unknown'
  const resourceBase = skill.resourceBase
  let ref
  let original

  if (resourceBase && resourceBase.kind === 'url') {
    const rawUrl = resourceBase.url
    const href = validHttpUrl(rawUrl)
    ref = typeof rawUrl === 'string' ? rawUrl : undefined
    original = href
      ? { available: true, kind: 'url', locator: href, reason: null }
      : { available: false, kind: 'none', locator: ref || null, reason: '来源 URL 无效，无法打开。' }
  } else if (typeof skill.path === 'string' && skill.path) {
    ref = skill.path
    original = { available: true, kind: 'local', locator: skill.path, reason: null }
  } else if (resourceBase && resourceBase.kind === 'directory' && typeof resourceBase.path === 'string' && resourceBase.path) {
    ref = resourceBase.path
    original = { available: true, kind: 'local', locator: resourceBase.path, reason: null }
  } else if (resourceBase && resourceBase.kind === 'opaque' && typeof resourceBase.description === 'string') {
    ref = resourceBase.description
    original = {
      available: false,
      kind: 'none',
      locator: resourceBase.description,
      reason: '这个来源没有提供可访问的本地定位或 URL。',
    }
  } else {
    original = {
      available: false,
      kind: 'none',
      locator: null,
      reason: '来源没有提供可访问的原文位置。',
    }
  }
  const source = { kind, provider }
  if (typeof ref === 'string' && ref) source.ref = ref
  return {
    name: skill.name,
    description: skill.description || '',
    whenToUse: skill.whenToUse,
    modelInvocable: skill.invocation?.modelInvocable !== false,
    source,
    original,
  }
}

function scopeCleanup(scope) {
  if (!scope) return async () => {}
  if (typeof scope[Symbol.asyncDispose] === 'function') return () => scope[Symbol.asyncDispose]()
  if (typeof scope.dispose === 'function') return () => scope.dispose()
  return async () => {}
}

function makeCatalogAdapter(ctx) {
  const samePath = (a, b) => {
    if (!a || !b) return false
    const left = String(a).replace(/[\\/]+$/, '')
    const right = String(b).replace(/[\\/]+$/, '')
    return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
  }

  return {
    async listWorkspaces() {
      return ctx.workspaceRegistry.list().map((workspace) => ({
        id: String(workspace.id),
        title: workspace.title || String(workspace.id),
        path: workspace.path,
      }))
    },

    async openViewing() {
      const workspaces = ctx.workspaceRegistry.list()
      let latestHeader = null
      try {
        const sessions = await ctx.sessionQuery.listSessions()
        latestHeader = sessions
          .map((record) => record.header)
          .find((header) => header && header.origin !== 'subagent' && header.origin !== 'side') || null
      } catch {
        latestHeader = null
      }

      let scope = null
      let info
      if (latestHeader && typeof latestHeader.agentPreset === 'string' && latestHeader.agentPreset) {
        try {
          scope = await ctx.agentPresets.acquireScope(latestHeader.agentPreset)
          info = {
            kind: 'preset',
            preset: latestHeader.agentPreset,
            label: `Agent preset · ${latestHeader.agentPreset}`,
            description: '按最近会话的 Agent preset 作用域查看；preset 专属 skill 计入全局块。',
          }
        } catch {
          scope = null
          info = {
            kind: 'global',
            preset: null,
            label: '全局层',
            description: '最近会话的 preset 作用域不可用，仅显示全局层（不包含 preset 专属 skill）。',
          }
        }
      } else {
        info = {
          kind: 'global',
          preset: null,
          label: '全局层',
          description: '没有带作用域的最近会话，仅显示全局层（不包含 preset 专属 skill）。',
        }
      }

      let defaultWorkspaceId = null
      if (latestHeader) {
        for (const workspace of workspaces) {
          let contains = false
          try {
            contains = Array.from(workspace.sessionIds || []).includes(latestHeader.id)
          } catch {
            contains = false
          }
          if (contains || samePath(workspace.path, latestHeader.cwd)) {
            defaultWorkspaceId = String(workspace.id)
            break
          }
        }
      }
      if (!defaultWorkspaceId && workspaces.length > 0) defaultWorkspaceId = String(workspaces[0].id)
      return { info, defaultWorkspaceId, scope }
    },

    async closeViewing(viewing) {
      await scopeCleanup(viewing?.scope)()
    },

    async listGlobal(viewing) {
      const options = {}
      if (viewing?.scope?.key) options.scope = viewing.scope.key
      const snapshot = await ctx.skills.snapshot(options)
      return {
        complete: snapshot.complete !== false,
        skills: (snapshot.skills || []).map(summaryFromDshSkill),
      }
    },

    async listWorkspace(viewing, workspace) {
      const options = { cwd: workspace.path }
      if (viewing?.scope?.key) options.scope = viewing.scope.key
      const snapshot = await ctx.skills.snapshot(options)
      return {
        complete: snapshot.complete !== false,
        skills: (snapshot.skills || []).map(summaryFromDshSkill),
      }
    },

    async load(viewing, block, workspace, name) {
      const options = {}
      if (viewing?.scope?.key) options.scope = viewing.scope.key
      if (block === 'workspace') {
        if (!workspace || typeof workspace.path !== 'string') return null
        options.cwd = workspace.path
      }
      const definition = await ctx.skills.get(name, options)
      if (!definition) return null
      return {
        name: definition.name,
        description: definition.description || '',
        whenToUse: definition.whenToUse,
        content: definition.content,
      }
    },
  }
}

function makeModelsAdapter(ctx) {
  return {
    async catalog() {
      const catalog = await ctx.modelController.catalog()
      const groups = Array.isArray(catalog?.groups) ? catalog.groups : []
      const routes = []
      let defaultProviderName = catalog?.default?.provider || ''
      let defaultModelName = catalog?.default?.model || ''
      for (const group of groups) {
        for (const model of Array.isArray(group.models) ? group.models : []) {
          const route = {
            provider: group.id,
            providerName: group.name || group.id,
            model: model.id,
            modelName: model.name || model.id,
          }
          routes.push(route)
          if (catalog?.default && catalog.default.provider === route.provider && catalog.default.model === route.model) {
            defaultProviderName = route.providerName
            defaultModelName = route.modelName
          }
        }
      }
      let defaultRoute = null
      if (catalog?.default && typeof catalog.default.provider === 'string' && typeof catalog.default.model === 'string') {
        defaultRoute = normalizedDefaultRoute({
          provider: catalog.default.provider,
          model: catalog.default.model,
          providerName: defaultProviderName || catalog.default.provider,
          modelName: defaultModelName || catalog.default.model,
        })
      }
      return {
        default: defaultRoute,
        routes: normalizeRouteList(routes),
        failures: Array.isArray(catalog?.failures)
          ? catalog.failures.map((failure) => ({
              name: failure?.name || failure?.id || '模型路由',
              message: failure?.message || '读取模型列表时出了问题。',
            }))
          : [],
      }
    },

    async contextWindow(route) {
      try {
        const info = await ctx.llm.resolveModelInfo(route.provider, route.model)
        const value = info?.context?.contextWindow ?? info?.contextWindow
        return Number.isFinite(value) && value > 0 ? value : null
      } catch {
        return null
      }
    },

    async completeDirect(request) {
      let finish = null
      const textDeltas = []
      const blockTexts = new Map()
      const options = {
        provider: request.provider,
        model: request.model,
        system: request.system,
        messages: request.messages,
        maxTokens: request.maxTokens,
      }
      if (request.signal) options.signal = request.signal
      for await (const chunk of ctx.llm.stream(options)) {
        if (chunk?.type === 'text-delta') textDeltas.push(chunk.text)
        else if (chunk?.type === 'block-end' && chunk.block?.type === 'text') {
          blockTexts.set(chunk.index, chunk.block.text)
        } else if (chunk?.type === 'finish') {
          finish = chunk.reason
        }
      }
      if (!finish) throw new SkillGuideError('MODEL_FAILED', '模型流意外结束，没有返回完成信号。')
      if (finish.kind === 'error' || finish.kind === 'aborted') {
        if (request.signal?.aborted) {
          const error = new Error('任务已取消。')
          error.name = 'AbortError'
          throw error
        }
        const message = finish.failure?.message || '模型调用失败。'
        throw new SkillGuideError('MODEL_FAILED', `模型调用失败：${message}`)
      }
      if (finish.kind === 'max-tokens') {
        throw new SkillGuideError('MODEL_FAILED', '模型输出达到长度上限，内容被截断，已拒绝。')
      }
      if (finish.kind !== 'stop') {
        throw new SkillGuideError('MODEL_FAILED', '模型没有正常结束，已拒绝这次输出。')
      }
      if (textDeltas.length > 0) return textDeltas.join('')
      return [...blockTexts.entries()].sort((a, b) => a[0] - b[0]).map((entry) => entry[1]).join('\n')
    },

    async complete(request) {
      if (typeof ctx.agents?.create !== 'function') return this.completeDirect(request)
      const signal = request.signal
      if (signal?.aborted) {
        const reason = signal.reason
        if (reason instanceof Error) throw reason
        const error = new Error('任务已取消。')
        error.name = 'AbortError'
        throw error
      }
      const promptText = [
        typeof request.system === 'string' ? request.system : '',
        ...(Array.isArray(request.messages) ? request.messages : []).map((message) =>
          (Array.isArray(message?.content) ? message.content : [])
            .filter((block) => block?.type === 'text' && typeof block.text === 'string')
            .map((block) => block.text)
            .join('\n')),
      ].filter((part) => part.trim()).join('\n\n---\n\n')
      const workspaceId = request.context?.workspaceId
      const registered = typeof workspaceId === 'string' ? ctx.workspaceRegistry.get(workspaceId) : undefined
      const cwd = request.context?.workspacePath || registered?.path
      let handle
      try {
        handle = await ctx.agents.create({
          sessionId: `session-${randomUUID()}`,
          meta: { ...(cwd ? { cwd } : {}), origin: 'side' },
          agentOptions: { provider: request.provider, model: request.model },
          ...(signal ? { signal } : {}),
        })
      } catch (error) {
        if (signal?.aborted) {
          if (signal.reason instanceof Error) throw signal.reason
          const abort = new Error('任务已取消。')
          abort.name = 'AbortError'
          throw abort
        }
        throw new SkillGuideError('MODEL_FAILED', `无法启动 DSH 摘要会话：${safeMessageForHost(error)}`)
      }
      const agent = handle.agent
      // Hidden side sessions otherwise trigger automatic title generation,
      // which would spend an extra model call on every guide card.
      try {
        const titles = ctx.get('sessionTitle')
        if (titles && typeof titles.rename === 'function') {
          const skillName = typeof request.context?.skillName === 'string' ? request.context.skillName : ''
          titles.rename(agent.session, skillName ? `技能导读摘要 · ${skillName}`.slice(0, 80) : '技能导读摘要')
        }
      } catch {
        // Title generation is cosmetic; it must not block the summary.
      }
      let result = null
      let failure = null
      const onAbort = () => {
        try { agent.cancel({ kind: 'user' }) } catch { /* the turn may already be idle */ }
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true })
      try {
        if (signal?.aborted) {
          const error = new Error('任务已取消。')
          error.name = 'AbortError'
          throw error
        }
        const startSeq = agent.session.seq
        agent.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: promptText }],
          source: { kind: 'user' },
        })
        await agent.whenIdle()
        if (signal?.aborted) {
          const error = new Error('任务已取消。')
          error.name = 'AbortError'
          throw error
        }
        result = extractAgentReply(agent.session.snapshotEvents(startSeq))
      } catch (error) {
        failure = error
      } finally {
        if (signal) signal.removeEventListener('abort', onAbort)
        try { await handle.dispose() } catch { /* the reply, if any, remains usable */ }
      }
      if (failure) throw failure
      return result
    },
  }
}

function safeMessageForHost(error) {
  if (error instanceof Error && typeof error.message === 'string') return error.message.slice(0, 300)
  return '未知错误'
}

function jsonResponse(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

function invalidRequest(message) {
  return jsonResponse({ ok: false, error: { code: 'INVALID_REQUEST', message } }, 400)
}

function ensureArgs(value) {
  if (value === undefined) return {}
  if (!isPlainObject(value)) throw new SkillGuideError('INVALID_REQUEST', '请求参数不是普通数据对象。')
  return value
}

function ensureAllowed(args, allowed) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) {
      throw new SkillGuideError('INVALID_REQUEST', `请求包含未许可的字段：${key}`)
    }
  }
}

async function readRequest(request) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (Number.isFinite(declared) && declared > MAX_BODY_CHARS) {
    throw new SkillGuideError('REQUEST_TOO_LARGE', '请求内容过大。')
  }
  let text
  try {
    text = await request.text()
  } catch {
    throw new SkillGuideError('INVALID_REQUEST', '无法读取请求内容。')
  }
  if (text.length > MAX_BODY_CHARS) throw new SkillGuideError('REQUEST_TOO_LARGE', '请求内容过大。')
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new SkillGuideError('INVALID_REQUEST', '请求不是有效的 JSON。')
  }
  if (!isPlainObject(body) || typeof body.op !== 'string' || !body.op) {
    throw new SkillGuideError('INVALID_REQUEST', '请求缺少操作名。')
  }
  return body
}

function makeOperationHandler(app) {
  return async (request) => {
    try {
      const body = await readRequest(request)
      const args = ensureArgs(body.args)
      switch (body.op) {
        case 'get-view': {
          ensureAllowed(args, ['workspaceId', 'search', 'tags', 'sources', 'showDisabled'])
          return jsonResponse(await app.getView(args))
        }
        case 'start-update': {
          ensureAllowed(args, ['block', 'workspaceId', 'mode', 'skillName'])
          return jsonResponse(await app.startUpdate(
            args.block,
            args.workspaceId === undefined ? null : args.workspaceId,
            args.mode === undefined ? 'incremental' : args.mode,
            args.skillName === undefined ? null : args.skillName,
          ))
        }
        case 'cancel-job': {
          ensureAllowed(args, ['jobId'])
          return jsonResponse(await app.cancelJob(args.jobId))
        }
        case 'set-summary-model': {
          ensureAllowed(args, ['selection'])
          if (!Object.hasOwn(args, 'selection')) {
            throw new SkillGuideError('INVALID_REQUEST', '缺少摘要模型选择。')
          }
          return jsonResponse(await app.setSummaryModel(args.selection))
        }
        case 'get-raw-json': {
          ensureAllowed(args, [])
          return jsonResponse(await app.getRawJson())
        }
        case 'export-json': {
          ensureAllowed(args, [])
          return jsonResponse(await app.exportJson())
        }
        case 'rebuild-data': {
          ensureAllowed(args, ['confirm'])
          return jsonResponse(await app.rebuildData(args))
        }
        case 'open-original': {
          ensureAllowed(args, ['block', 'workspaceId', 'name'])
          return jsonResponse(await app.openOriginal(
            args.block,
            args.workspaceId === undefined ? null : args.workspaceId,
            args.name,
          ))
        }
        default:
          throw new SkillGuideError('UNKNOWN_OPERATION', '未知的操作名。')
      }
    } catch (error) {
      if (error instanceof SkillGuideError) {
        const status = error.code === 'INVALID_REQUEST' || error.code === 'UNKNOWN_OPERATION'
          ? 400
          : error.code === 'REQUEST_TOO_LARGE' ? 413 : 200
        return jsonResponse({ ok: false, error: { code: error.code, message: error.message } }, status)
      }
      return jsonResponse({ ok: false, error: { code: 'INTERNAL_ERROR', message: '操作失败，请稍后重试。' } }, 200)
    }
  }
}

export function apply(ctx, config = {}) {
  const store = new SkillGuideStore(dataFilePath())
  const catalog = makeCatalogAdapter(ctx)
  const models = makeModelsAdapter(ctx)
  let savedSelection = configSelection(config)
  const selection = {
    get: () => savedSelection,
    save: async (next) => {
      const entry = ctx.fiber?.entry
      const editor = ctx.get('configEditor')
      if (!entry || !editor) {
        throw new SkillGuideError('CONFIG_UNAVAILABLE', '当前 profile 无法保存插件配置，因此不能记住摘要模型选择。')
      }
      try {
        await editor.edit(entry, (current) => {
          const nextConfig = { ...(current || {}) }
          if (next) nextConfig.summaryModel = { provider: next.provider, model: next.model }
          else delete nextConfig.summaryModel
          return nextConfig
        })
      } catch (error) {
        throw new SkillGuideError('CONFIG_SAVE_FAILED', '无法把摘要模型选择保存到 DSH 配置，请检查配置是否被更高层覆盖。')
      }
      savedSelection = next
    },
  }
  const app = new SkillGuideApplication({ store, catalog, models, selection })

  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: makeOperationHandler(app),
  }), 'skill-guide: authenticated operation route')

  ctx.effect(() => () => app.dispose(), 'skill-guide: release host jobs')
}
