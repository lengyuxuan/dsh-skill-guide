import { createHash } from 'node:crypto'

export const SCHEMA_VERSION = 1
export const PROMPT_VERSION = 1

export const BLOCK_GLOBAL = 'global'
export const BLOCK_WORKSPACE = 'workspace'

export const PERSISTED_STATUSES = Object.freeze(['fresh', 'stale', 'failed'])
export const JOB_MODES = Object.freeze(['incremental', 'single', 'full'])
export const JOB_STATUSES = Object.freeze([
  'running',
  'succeeded',
  'completed-with-errors',
  'cancelled',
  'interrupted',
])

export class SkillGuideError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'SkillGuideError'
    this.code = code
    this.details = details
  }
}

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function cloneJson(value) {
  return structuredClone(value)
}

export function nowIso(clock) {
  return new Date(clock.now()).toISOString()
}

export function sameRoute(a, b) {
  return Boolean(a && b && a.provider === b.provider && a.model === b.model)
}

export function routeKey(route) {
  return `${route.provider}\u0000${route.model}`
}

export function routeLabel(route) {
  if (!route) return '未配置'
  return `${route.providerName || route.provider} · ${route.modelName || route.model}`
}

export function safeMessage(error, fallback = '操作失败，请稍后重试。') {
  let text = ''
  if (typeof error === 'string') text = error
  else if (error && typeof error.message === 'string') text = error.message
  text = text.replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return [...text].slice(0, 260).join('')
}

export function publicError(error, fallback = '操作失败，请稍后重试。') {
  if (error instanceof SkillGuideError) {
    const out = { code: error.code, message: error.message }
    if (error.details !== undefined) out.details = error.details
    return out
  }
  return { code: 'INTERNAL_ERROR', message: fallback }
}

export function isAbortError(error) {
  return Boolean(error && (error.name === 'AbortError' || error.code === 'ABORT_ERR' || error.code === 'CANCELLED'))
}

export function sourceKey(source) {
  return JSON.stringify([source?.kind || '', source?.provider || ''])
}

const SOURCE_KIND_LABELS = Object.freeze({
  bundled: '内置',
  'user-dsh': '用户',
  'user-agents': '用户',
  'project-dsh': '项目',
  'project-agents': '项目',
  custom: '自定义目录',
  runtime: '运行时',
  openviking: 'OpenViking',
  openviking_skills: 'OpenViking',
})

export function isProjectSourceKind(kind) {
  return typeof kind === 'string' && (kind === 'project-dsh' || kind === 'project-agents' || kind.startsWith('project-'))
}

export function sourceKindLabel(kind, provider = '') {
  if (SOURCE_KIND_LABELS[kind]) return SOURCE_KIND_LABELS[kind]
  const haystack = `${kind || ''} ${provider || ''}`.toLowerCase()
  if (haystack.includes('openviking')) return 'OpenViking'
  if (haystack.includes('project')) return '项目'
  if (haystack.includes('user')) return '用户'
  if (haystack.includes('custom')) return '自定义目录'
  if (haystack.includes('runtime')) return '运行时'
  if (haystack.includes('bundled') || haystack.includes('builtin')) return '内置'
  return kind || '其他'
}

export function sourceLabel(source) {
  const kind = sourceKindLabel(source?.kind, source?.provider)
  const provider = source?.provider ? ` · ${source.provider}` : ''
  return `${kind}${provider}`
}

export function normalizeProviderSummary(summary) {
  if (!isPlainObject(summary) || typeof summary.name !== 'string' || !summary.name.trim()) return null
  const name = summary.name.trim()
  const kind = typeof summary.source?.kind === 'string' ? summary.source.kind : String(summary.source || 'unknown')
  const provider = typeof summary.source?.provider === 'string'
    ? summary.source.provider
    : typeof summary.provider === 'string' ? summary.provider : 'unknown'
  const source = { kind, provider }
  if (typeof summary.source?.ref === 'string' && summary.source.ref) source.ref = summary.source.ref
  const original = isPlainObject(summary.original)
    ? {
        available: summary.original.available === true,
        kind: ['local', 'url', 'none'].includes(summary.original.kind) ? summary.original.kind : 'none',
        locator: typeof summary.original.locator === 'string' && summary.original.locator ? summary.original.locator : (source.ref || null),
        reason: typeof summary.original.reason === 'string' && summary.original.reason ? summary.original.reason : null,
      }
    : {
        available: false,
        kind: 'none',
        locator: source.ref || null,
        reason: '来源没有提供可打开的原文位置。',
      }
  return {
    name,
    description: typeof summary.description === 'string' ? summary.description : '',
    whenToUse: typeof summary.whenToUse === 'string' && summary.whenToUse.trim() ? summary.whenToUse : undefined,
    modelInvocable: summary.modelInvocable !== false,
    source,
    original,
  }
}

export function canonicalSkillInput(definition) {
  return JSON.stringify({
    name: String(definition?.name || ''),
    description: String(definition?.description || ''),
    whenToUse: typeof definition?.whenToUse === 'string' ? definition.whenToUse : '',
    content: String(definition?.content || ''),
  })
}

export function contentHashFor(definition) {
  return createHash('sha256').update(canonicalSkillInput(definition), 'utf8').digest('hex')
}

export function normalizeViewQuery(input) {
  const raw = input === undefined || input === null ? {} : input
  if (!isPlainObject(raw)) throw new SkillGuideError('INVALID_QUERY', '查询参数不是有效的数据对象。')
  const search = raw.search === undefined ? '' : raw.search
  if (typeof search !== 'string') throw new SkillGuideError('INVALID_QUERY', '搜索词必须是文本。')
  const tags = raw.tags === undefined ? [] : raw.tags
  const sources = raw.sources === undefined ? [] : raw.sources
  if (!Array.isArray(tags) || tags.some((v) => typeof v !== 'string')) {
    throw new SkillGuideError('INVALID_QUERY', '用途标签筛选必须是文本列表。')
  }
  if (!Array.isArray(sources) || sources.some((v) => typeof v !== 'string')) {
    throw new SkillGuideError('INVALID_QUERY', '来源筛选必须是文本列表。')
  }
  if (raw.showDisabled !== undefined && typeof raw.showDisabled !== 'boolean') {
    throw new SkillGuideError('INVALID_QUERY', '「显示已停用」必须是开关值。')
  }
  let workspaceId = raw.workspaceId
  if (workspaceId === undefined || workspaceId === null || workspaceId === '') workspaceId = null
  if (workspaceId !== null && typeof workspaceId !== 'string') {
    throw new SkillGuideError('INVALID_QUERY', '工作区标识必须是文本。')
  }
  return {
    search,
    tags: [...new Set(tags)],
    sources: [...new Set(sources)],
    showDisabled: raw.showDisabled === true,
    workspaceId,
  }
}

export function validateRouteSelection(selection) {
  if (selection === null) return null
  if (!isPlainObject(selection)) throw new SkillGuideError('INVALID_SELECTION', '摘要模型选择无效。')
  const extra = Object.keys(selection).filter((k) => k !== 'provider' && k !== 'model')
  if (extra.length > 0) throw new SkillGuideError('INVALID_SELECTION', '摘要模型选择只接受 provider 与 model。')
  if (typeof selection.provider !== 'string' || !selection.provider.trim()
    || typeof selection.model !== 'string' || !selection.model.trim()) {
    throw new SkillGuideError('INVALID_SELECTION', '摘要模型选择缺少 provider 或 model。')
  }
  return { provider: selection.provider.trim(), model: selection.model.trim() }
}

export function normalizedDefaultRoute(value) {
  if (!isPlainObject(value)) return null
  if (typeof value.provider !== 'string' || !value.provider || typeof value.model !== 'string' || !value.model) return null
  return {
    provider: value.provider,
    model: value.model,
    providerName: typeof value.providerName === 'string' ? value.providerName : value.provider,
    modelName: typeof value.modelName === 'string' ? value.modelName : value.model,
  }
}

export function normalizeRouteList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const item of value) {
    const route = normalizedDefaultRoute(item)
    if (!route) continue
    const key = routeKey(route)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(route)
  }
  return out
}

export function statusLabel(status) {
  if (status === 'pending') return '待生成'
  if (status === 'fresh') return '最新'
  if (status === 'stale') return '已过期'
  if (status === 'failed') return '失败'
  return status
}
