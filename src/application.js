import { randomUUID } from 'node:crypto'
import {
  BLOCK_GLOBAL,
  BLOCK_WORKSPACE,
  JOB_MODES,
  PROMPT_VERSION,
  SkillGuideError,
  cloneJson,
  contentHashFor,
  isAbortError,
  isPlainObject,
  isProjectSourceKind,
  normalizeProviderSummary,
  normalizeRouteList,
  normalizeViewQuery,
  normalizedDefaultRoute,
  nowIso,
  publicError,
  safeMessage,
  sameRoute,
  sourceKey,
  sourceKindLabel,
  sourceLabel,
  validateRouteSelection,
} from './domain.js'
import { generateGuideCard } from './generation.js'

const DEFAULT_CONTEXT_WINDOW = 8192

function compareNames(a, b) {
  if (a.name < b.name) return -1
  if (a.name > b.name) return 1
  const ak = sourceKey(a.source)
  const bk = sourceKey(b.source)
  return ak < bk ? -1 : ak > bk ? 1 : 0
}

function cleanSource(source) {
  const out = { kind: source.kind, provider: source.provider }
  if (typeof source.ref === 'string' && source.ref) out.ref = source.ref
  return out
}

function compactSource(source) {
  return { kind: source.kind, provider: source.provider, ref: source.ref || null }
}

function cardFields(card) {
  return {
    titleZh: card.titleZh,
    summary: card.summary,
    tags: [...card.tags],
    whenToUse: [...card.whenToUse],
    askExamples: [...card.askExamples],
    prepare: [...card.prepare],
    outcomes: [...card.outcomes],
    cautions: [...card.cautions],
  }
}

function emptyCardFields() {
  return {
    titleZh: null,
    summary: null,
    tags: [],
    whenToUse: [],
    askExamples: [],
    prepare: [],
    outcomes: [],
    cautions: [],
  }
}

function successRecord({ entry, definition, route, at, card }) {
  return {
    name: entry.name,
    ...cardFields(card),
    originalDescription: definition.description || entry.originalDescription || '',
    source: cleanSource(entry.source),
    contentHash: contentHashFor(definition),
    generatedWith: {
      provider: route.provider,
      model: route.model,
      promptVersion: PROMPT_VERSION,
      at,
    },
    status: 'fresh',
    error: null,
    modelInvocable: entry.modelInvocable !== false,
  }
}

function failureRecord({ existing, entry, error, at }) {
  if (existing && existing.generatedWith !== null) {
    return {
      ...cloneJson(existing),
      status: 'failed',
      error,
    }
  }
  const fallbackHash = contentHashFor({
    name: entry.name,
    description: entry.originalDescription || '',
    whenToUse: '',
    content: '',
  })
  return {
    name: entry.name,
    ...emptyCardFields(),
    originalDescription: entry.originalDescription || '',
    source: cleanSource(entry.source),
    contentHash: existing?.contentHash || fallbackHash,
    generatedWith: null,
    status: 'failed',
    error,
    modelInvocable: entry.modelInvocable !== false,
  }
}

function normalizeWorkspaceList(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    if (!isPlainObject(item)) continue
    const id = typeof item.id === 'string' ? item.id : String(item.id ?? '')
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      title: typeof item.title === 'string' && item.title ? item.title : id,
      path: typeof item.path === 'string' ? item.path : '',
    })
  }
  return out
}

function normalizeSummaryList(raw) {
  const list = Array.isArray(raw) ? raw : []
  const byName = new Map()
  for (const item of list) {
    const summary = normalizeProviderSummary(item)
    if (summary && !byName.has(summary.name)) byName.set(summary.name, summary)
  }
  return byName
}

function normalizeViewingInfo(raw) {
  if (!isPlainObject(raw)) {
    return {
      kind: 'global',
      preset: null,
      label: '全局层',
      description: '没有可用的带作用域会话，仅显示全局层（不包含 preset 专属 skill）。',
    }
  }
  if (raw.kind === 'preset') {
    return {
      kind: 'preset',
      preset: typeof raw.preset === 'string' ? raw.preset : null,
      label: typeof raw.label === 'string' && raw.label ? raw.label : `Agent preset · ${raw.preset || '未命名'}`,
      description: typeof raw.description === 'string' && raw.description
        ? raw.description
        : '按最近会话的 Agent preset 作用域查看；preset 专属 skill 计入全局块。',
    }
  }
  return {
    kind: 'global',
    preset: null,
    label: typeof raw.label === 'string' && raw.label ? raw.label : '全局层',
    description: typeof raw.description === 'string' && raw.description
      ? raw.description
      : '没有带作用域的最近会话，仅显示全局层（不包含 preset 专属 skill）。',
  }
}

function normalizeSearch(value) {
  return String(value || '').normalize('NFKC').toLowerCase()
}

function searchTerms(search) {
  return normalizeSearch(search).trim().split(/\s+/u).filter(Boolean)
}

function entryHaystack(entry) {
  return normalizeSearch([
    entry.titleZh || '',
    entry.summary || '',
    ...(entry.whenToUse || []),
    ...(entry.askExamples || []),
    ...(entry.tags || []),
    entry.name,
    entry.originalDescription || '',
  ].join('\n'))
}

function matchesQuery(entry, query) {
  if (!query.showDisabled && entry.disabled) return false
  if (query.tags.length > 0 && !query.tags.some((tag) => entry.tags.includes(tag))) return false
  if (query.sources.length > 0 && !query.sources.includes(sourceKey(entry.source))) return false
  const terms = searchTerms(query.search)
  if (terms.length > 0) {
    const hay = entryHaystack(entry)
    if (!terms.every((term) => hay.includes(term))) return false
  }
  return true
}

function makePendingEntry(block, summary, projectNames) {
  return {
    block,
    name: summary.name,
    ...emptyCardFields(),
    originalDescription: summary.description,
    source: cleanSource(summary.source),
    contentHash: null,
    generatedWith: null,
    status: 'pending',
    error: null,
    modelInvocable: summary.modelInvocable,
    disabled: !summary.modelInvocable,
    observed: true,
    sourceLabel: sourceLabel(summary.source),
    overridden: block === BLOCK_GLOBAL && projectNames.has(summary.name),
    original: cloneJson(summary.original),
    hasCard: false,
  }
}

function makeEntryFromRecord(block, record, summary, projectNames) {
  const hasCard = record.generatedWith !== null
  const original = summary
    ? cloneJson(summary.original)
    : {
        available: false,
        kind: 'none',
        locator: record.source.ref || null,
        reason: '来源当前不可观察，无法确认原文入口。',
      }
  return {
    block,
    name: record.name,
    titleZh: record.titleZh,
    summary: record.summary,
    tags: [...record.tags],
    whenToUse: [...record.whenToUse],
    askExamples: [...record.askExamples],
    prepare: [...record.prepare],
    outcomes: [...record.outcomes],
    cautions: [...record.cautions],
    originalDescription: record.originalDescription,
    source: cleanSource(record.source),
    contentHash: record.contentHash,
    generatedWith: record.generatedWith ? cloneJson(record.generatedWith) : null,
    status: record.status,
    error: record.error,
    modelInvocable: record.modelInvocable,
    disabled: !record.modelInvocable,
    observed: Boolean(summary),
    sourceLabel: sourceLabel(record.source),
    overridden: block === BLOCK_GLOBAL && projectNames.has(record.name),
    original,
    hasCard,
  }
}

function statusCounts(entries) {
  const counts = { fresh: 0, stale: 0, failed: 0, pending: 0 }
  for (const entry of entries) {
    if (Object.hasOwn(counts, entry.status)) counts[entry.status] += 1
  }
  return counts
}

function normalizeModelFailures(raw) {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 12).map((failure) => ({
    name: typeof failure?.name === 'string' ? failure.name : '模型路由',
    message: typeof failure?.message === 'string' ? safeMessage(failure.message) : '读取模型列表时出了问题。',
  }))
}

function buildModelView(rawCatalog, rawSelection) {
  let catalog = rawCatalog
  let catalogError = null
  if (!isPlainObject(catalog)) {
    catalog = {}
    catalogError = '无法读取 DSH 已配置的模型路由。'
  }
  const defaultRoute = normalizedDefaultRoute(catalog.default)
  let routes = normalizeRouteList(catalog.routes)
  if (defaultRoute) routes = normalizeRouteList([...routes, defaultRoute])
  const failures = normalizeModelFailures(catalog.failures)

  let selection = null
  let selectionError = null
  try {
    selection = validateRouteSelection(rawSelection === undefined ? null : rawSelection)
  } catch (error) {
    selectionError = error instanceof SkillGuideError ? error.message : '已保存的摘要模型选择无效。'
  }
  const chosen = selection || defaultRoute
  let available = true
  let error = catalogError || selectionError
  if (!error) {
    if (!chosen) {
      available = false
      error = 'DSH 当前没有可用的默认模型，请先在模型设置中配置。'
    } else if (!routes.some((route) => sameRoute(route, chosen))) {
      available = false
      error = selection
        ? `已保存的摘要模型 ${selection.provider} / ${selection.model} 已不可用，请改回默认或选择另一个已配置路由。`
        : `DSH 当前默认模型 ${chosen.provider} / ${chosen.model} 不在可用路由中，请检查模型配置。`
    }
  }
  if (error && !available) {
    // Keep the catalog's default failure readable without exposing credentials.
  }
  const effectiveProvider = chosen?.provider ?? null
  const effectiveModel = chosen?.model ?? null
  const chosenOption = chosen ? routes.find((route) => sameRoute(route, chosen)) : null
  const effectiveLabel = chosenOption
    ? `${chosenOption.providerName || chosenOption.provider} · ${chosenOption.modelName || chosenOption.model}`
    : '未配置'
  return {
    selection,
    default: defaultRoute
      ? {
          ...defaultRoute,
          key: `${defaultRoute.provider}\u0000${defaultRoute.model}`,
          label: `${defaultRoute.providerName || defaultRoute.provider} · ${defaultRoute.modelName || defaultRoute.model}`,
        }
      : null,
    options: routes.map((route) => ({
      ...route,
      key: `${route.provider}\u0000${route.model}`,
      label: `${route.providerName || route.provider} · ${route.modelName || route.model}`,
    })),
    effective: {
      provider: effectiveProvider,
      model: effectiveModel,
      label: effectiveLabel,
      available: Boolean(available),
      source: selection ? 'override' : 'default',
      error: available ? null : error,
    },
    failures,
  }
}

function shapeJob(job) {
  return {
    id: job.id,
    block: job.block,
    workspaceId: job.workspaceId,
    mode: job.mode,
    status: job.status,
    total: job.total,
    completed: job.completed,
    succeeded: job.succeeded,
    failed: job.failed,
    skipped: job.skipped,
    currentSkill: job.currentSkill,
    error: job.error,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    cancelRequested: job.cancelRequested,
    route: job.route ? { provider: job.route.provider, model: job.route.model } : null,
    entries: job.entries.map((entry) => ({
      name: entry.name,
      state: entry.state,
      error: entry.error ?? null,
    })),
  }
}

function emptyBlockView(key, title, workspace, updatedAt, warnings) {
  return {
    key,
    title,
    workspace: workspace ? { id: workspace.id, title: workspace.title, path: workspace.path } : null,
    updatedAt: updatedAt ?? null,
    entries: [],
    totalCount: 0,
    availableCount: 0,
    disabledCount: 0,
    visibleTotal: 0,
    matchCount: 0,
    observedCount: 0,
    statusCounts: { fresh: 0, stale: 0, failed: 0, pending: 0 },
    warnings: warnings || [],
    job: null,
  }
}

export class SkillGuideApplication {
  constructor({ store, catalog, models, selection, clock = { now: () => Date.now() } }) {
    if (!store || !catalog || !models || !selection) {
      throw new TypeError('SkillGuideApplication requires store, catalog, models and selection ports')
    }
    this.store = store
    this.catalog = catalog
    this.models = models
    this.selection = selection
    this.clock = clock
    this._jobs = new Map()
    this._latestJobByBlock = new Map()
    this._activeByBlock = new Map()
    this._disposed = false
  }

  _now() {
    return nowIso(this.clock)
  }

  _isActive(job) {
    return job && job.status === 'running'
  }

  _hasAnyActiveJob() {
    for (const job of this._jobs.values()) if (this._isActive(job)) return true
    return false
  }

  _blockKey(block, workspaceId) {
    return block === BLOCK_GLOBAL ? 'global' : `workspace:${workspaceId}`
  }

  async _readModelState() {
    let rawCatalog
    try {
      rawCatalog = await this.models.catalog()
    } catch {
      rawCatalog = {}
    }
    let rawSelection
    try {
      rawSelection = this.selection.get()
    } catch {
      rawSelection = { invalid: true }
    }
    return buildModelView(rawCatalog, rawSelection)
  }

  async _observe(requestedWorkspaceId) {
    const workspaces = normalizeWorkspaceList(await this.catalog.listWorkspaces())
    const viewing = await this.catalog.openViewing()
    try {
      const viewingInfo = normalizeViewingInfo(viewing?.info)
      const requested = requestedWorkspaceId ?? null
      let selected = null
      if (requested !== null) {
        selected = workspaces.find((item) => item.id === requested) || null
        if (!selected) {
          throw new SkillGuideError('WORKSPACE_UNKNOWN', '所选工作区不在 DSH 已登记的工作区列表中。')
        }
      } else {
        const preferred = typeof viewing?.defaultWorkspaceId === 'string' ? viewing.defaultWorkspaceId : null
        selected = (preferred && workspaces.find((item) => item.id === preferred)) || workspaces[0] || null
      }

      let globalRaw
      let workspaceRaw
      try {
        globalRaw = await this.catalog.listGlobal(viewing)
      } catch {
        globalRaw = { complete: false, skills: [] }
      }
      if (selected) {
        try {
          workspaceRaw = await this.catalog.listWorkspace(viewing, selected)
        } catch {
          workspaceRaw = { complete: false, skills: [] }
        }
      } else {
        workspaceRaw = { complete: true, skills: [] }
      }

      const globalAll = normalizeSummaryList(globalRaw?.skills)
      const workspaceAll = normalizeSummaryList(workspaceRaw?.skills)
      const globalSummaries = new Map(
        [...globalAll].filter(([name, summary]) => !isProjectSourceKind(summary.source.kind)),
      )
      const workspaceSummaries = new Map(
        [...workspaceAll].filter(([name, summary]) => isProjectSourceKind(summary.source.kind)),
      )
      let globalComplete = globalRaw?.complete !== false
      let workspaceComplete = workspaceRaw?.complete !== false
      const modelState = await this._readModelState()
      const before = this.store.snapshot()
      // A fresh preset scope can briefly report only part of its catalog.
      // Removal is destructive, so confirm a missing record with a second
      // complete listing before treating its absence as authoritative.
      const missingGlobal = new Set(before.global.entries
        .filter((entry) => !globalSummaries.has(entry.name))
        .map((entry) => entry.name))
      const beforeWorkspace = selected ? before.workspaces[selected.id] : null
      const missingWorkspace = new Set((beforeWorkspace?.entries || [])
        .filter((entry) => !workspaceSummaries.has(entry.name))
        .map((entry) => entry.name))
      if (globalComplete && missingGlobal.size > 0) {
        try {
          const confirmation = await this.catalog.listGlobal(viewing)
          const confirmed = normalizeSummaryList(confirmation?.skills)
          for (const [name, summary] of confirmed) {
            if (!isProjectSourceKind(summary.source.kind)) globalSummaries.set(name, summary)
          }
          if (confirmation?.complete === false) globalComplete = false
        } catch {
          globalComplete = false
        }
      }
      if (selected && workspaceComplete && missingWorkspace.size > 0) {
        try {
          const confirmation = await this.catalog.listWorkspace(viewing, selected)
          const confirmed = normalizeSummaryList(confirmation?.skills)
          for (const [name, summary] of confirmed) {
            if (isProjectSourceKind(summary.source.kind)) workspaceSummaries.set(name, summary)
          }
          if (confirmation?.complete === false) workspaceComplete = false
        } catch {
          workspaceComplete = false
        }
      }
      const globalExisting = new Map(before.global.entries.map((entry) => [entry.name, entry]))
      const workspaceExisting = new Map(
        (selected ? before.workspaces[selected.id]?.entries || [] : []).map((entry) => [entry.name, entry]),
      )

      const loadFailures = { global: new Set(), workspace: new Set() }
      const hashes = { global: new Map(), workspace: new Map() }
      const jobs = []
      for (const [name, record] of globalExisting) {
        if (!globalSummaries.has(name)) continue
        jobs.push((async () => {
          try {
            const definition = await this.catalog.load(viewing, BLOCK_GLOBAL, null, name)
            if (!definition || typeof definition.content !== 'string') throw new Error('empty')
            hashes.global.set(name, contentHashFor(definition))
          } catch {
            loadFailures.global.add(name)
          }
        })())
      }
      for (const [name, record] of workspaceExisting) {
        if (!workspaceSummaries.has(name)) continue
        jobs.push((async () => {
          try {
            const definition = await this.catalog.load(viewing, BLOCK_WORKSPACE, selected, name)
            if (!definition || typeof definition.content !== 'string') throw new Error('empty')
            hashes.workspace.set(name, contentHashFor(definition))
          } catch {
            loadFailures.workspace.add(name)
          }
        })())
      }
      await Promise.all(jobs)

      await this.store.mutate((document) => {
        this._revalidateBlock(document.global, globalSummaries, hashes.global, globalComplete, loadFailures.global, modelState)
        if (selected) {
          const block = document.workspaces[selected.id]
          if (block) {
            this._revalidateBlock(
              block,
              workspaceSummaries,
              hashes.workspace,
              workspaceComplete,
              loadFailures.workspace,
              modelState,
            )
          }
        }
      })

      return {
        workspaces,
        selected,
        viewing: viewingInfo,
        global: {
          summaries: globalSummaries,
          complete: globalComplete,
          loadFailures: loadFailures.global,
        },
        workspace: {
          summaries: workspaceSummaries,
          complete: workspaceComplete,
          loadFailures: loadFailures.workspace,
        },
        modelState,
      }
    } finally {
      if (typeof this.catalog.closeViewing === 'function') {
        try {
          await this.catalog.closeViewing(viewing)
        } catch {
          // The viewing scope is request-local; a failed release must not mask the view.
        }
      }
    }
  }

  _revalidateBlock(block, summaries, hashes, snapshotComplete, loadFailures, modelState) {
    const complete = snapshotComplete && loadFailures.size === 0
    for (const record of block.entries) {
      const summary = summaries.get(record.name)
      if (!summary) continue
      record.modelInvocable = summary.modelInvocable
      if (record.status === 'failed') {
        if (record.generatedWith === null) {
          record.originalDescription = summary.description
          record.source = cleanSource(summary.source)
          const hash = hashes.get(record.name)
          if (hash) record.contentHash = hash
        }
        continue
      }
      const hash = hashes.get(record.name)
      if (hash && record.generatedWith) {
        const promptChanged = record.generatedWith.promptVersion !== PROMPT_VERSION
        const hashChanged = record.contentHash !== hash
        const chosen = modelState.effective
        const modelChanged = Boolean(chosen?.provider && chosen?.model)
          && (record.generatedWith.provider !== chosen.provider || record.generatedWith.model !== chosen.model)
        record.status = hashChanged || promptChanged || modelChanged ? 'stale' : 'fresh'
      }
    }
    if (complete) block.entries = block.entries.filter((record) => summaries.has(record.name))
  }

  async getView(input) {
    try {
      const query = normalizeViewQuery(input)
      const observation = await this._observe(query.workspaceId)
      const document = this.store.snapshot()
      const selected = observation.selected
      const globalSummaries = observation.global.summaries
      const workspaceSummaries = observation.workspace.summaries
      const projectNames = new Set(workspaceSummaries.keys())
      const allGlobal = []
      const allWorkspace = []
      const globalRecords = new Map(document.global.entries.map((record) => [record.name, record]))
      const workspaceRecords = new Map(
        (selected ? document.workspaces[selected.id]?.entries || [] : []).map((record) => [record.name, record]),
      )

      for (const name of new Set([...globalRecords.keys(), ...globalSummaries.keys()])) {
        const record = globalRecords.get(name)
        const summary = globalSummaries.get(name)
        if (record) allGlobal.push(makeEntryFromRecord(BLOCK_GLOBAL, record, summary, projectNames))
        else if (summary) allGlobal.push(makePendingEntry(BLOCK_GLOBAL, summary, projectNames))
      }
      for (const name of new Set([...workspaceRecords.keys(), ...workspaceSummaries.keys()])) {
        const record = workspaceRecords.get(name)
        const summary = workspaceSummaries.get(name)
        if (record) allWorkspace.push(makeEntryFromRecord(BLOCK_WORKSPACE, record, summary, projectNames))
        else if (summary) allWorkspace.push(makePendingEntry(BLOCK_WORKSPACE, summary, projectNames))
      }
      allGlobal.sort(compareNames)
      allWorkspace.sort(compareNames)

      const warningsGlobal = []
      if (!observation.global.complete) {
        warningsGlobal.push('全局 skill 盘点不完整；已保留上次的导读记录，不会删除未观察到的条目。')
      }
      if (observation.global.loadFailures.size > 0) {
        warningsGlobal.push('部分全局 skill 的定义读取失败，本轮没有删除任何全局记录。')
      }
      const warningsWorkspace = []
      if (selected && !observation.workspace.complete) {
        warningsWorkspace.push('当前工作区的 skill 盘点不完整；已保留上次的导读记录，不会删除未观察到的条目。')
      }
      if (selected && observation.workspace.loadFailures.size > 0) {
        warningsWorkspace.push('部分项目 skill 的定义读取失败，本轮没有删除任何项目记录。')
      }

      const visibleGlobal = allGlobal.filter((entry) => query.showDisabled || !entry.disabled)
      const visibleWorkspace = allWorkspace.filter((entry) => query.showDisabled || !entry.disabled)

      const tagMap = new Map()
      const sourceMap = new Map()
      for (const entry of [...visibleGlobal, ...visibleWorkspace]) {
        for (const tag of entry.tags) {
          if (!tagMap.has(tag)) tagMap.set(tag, { value: tag, label: tag, count: 0 })
          tagMap.get(tag).count += 1
        }
        const key = sourceKey(entry.source)
        if (!sourceMap.has(key)) {
          sourceMap.set(key, {
            value: key,
            label: sourceLabel(entry.source),
            kind: entry.source.kind,
            provider: entry.source.provider,
            count: 0,
          })
        }
        sourceMap.get(key).count += 1
      }
      const facets = {
        tags: [...tagMap.values()].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0)),
        sources: [...sourceMap.values()].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0)),
      }

      const blockView = (key, title, all, visible, records, product) => {
        const filtered = visible.filter((entry) => matchesQuery(entry, query))
        const counts = statusCounts(all)
        return {
          key,
          title,
          workspace: product
            ? { id: product.id, title: product.title, path: product.path }
            : null,
          updatedAt: records?.updatedAt ?? null,
          entries: filtered,
          totalCount: all.length,
          availableCount: all.filter((entry) => !entry.disabled).length,
          disabledCount: all.filter((entry) => entry.disabled).length,
          visibleTotal: visible.length,
          matchCount: filtered.length,
          observedCount: all.filter((entry) => entry.observed !== false).length,
          statusCounts: counts,
          warnings: key === BLOCK_GLOBAL ? warningsGlobal : warningsWorkspace,
          job: (() => {
            const jobKey = key === BLOCK_GLOBAL ? 'global' : `workspace:${selected?.id ?? ''}`
            const found = this._latestJobByBlock.get(jobKey)
            return found ? shapeJob(found) : null
          })(),
        }
      }

      const globalBlock = blockView(
        BLOCK_GLOBAL,
        '全局',
        allGlobal,
        visibleGlobal,
        document.global,
        null,
      )
      const workspaceBlock = selected
        ? blockView(
            BLOCK_WORKSPACE,
            '当前工作区',
            allWorkspace,
            visibleWorkspace,
            document.workspaces[selected.id] || null,
            selected,
          )
        : emptyBlockView(BLOCK_WORKSPACE, '当前工作区', null, null, [])

      const view = {
        workspaces: observation.workspaces.map((item) => ({
          id: item.id,
          title: item.title,
          path: item.path,
        })),
        workspace: selected ? { id: selected.id, title: selected.title, path: selected.path } : null,
        viewingContext: observation.viewing,
        model: observation.modelState,
        blocks: { global: globalBlock, workspace: workspaceBlock },
        facets,
        dataFile: this.store.filePath,
        query: {
          search: query.search,
          tags: query.tags,
          sources: query.sources,
          showDisabled: query.showDisabled,
        },
      }
      return { ok: true, ...view }
    } catch (error) {
      const publicFailure = publicError(error)
      if (publicFailure.code === 'DATA_READ_FAILED') publicFailure.code = 'DATA_CORRUPT'
      return { ok: false, error: publicFailure, dataFile: this.store.filePath }
    }
  }

  _clearActive(job) {
    const key = this._blockKey(job.block, job.workspaceId)
    if (this._activeByBlock.get(key) === job.id) this._activeByBlock.delete(key)
  }

  _abandonPlanning(job) {
    this._jobs.delete(job.id)
    this._clearActive(job)
  }

  _newJob(block, workspaceId, mode, workspace) {
    return {
      id: `sg-${randomUUID()}`,
      block,
      workspaceId,
      mode,
      status: 'running',
      total: 0,
      completed: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      currentSkill: null,
      error: null,
      startedAt: this._now(),
      finishedAt: null,
      cancelRequested: false,
      route: null,
      entries: [],
      _controller: new AbortController(),
      _cancelRequested: false,
      _promise: null,
      _workspace: workspace ? { id: workspace.id, title: workspace.title, path: workspace.path } : null,
      _contextWindow: DEFAULT_CONTEXT_WINDOW,
    }
  }

  async startUpdate(block, workspaceId = null, mode = 'incremental', skillName = null) {
    try {
      if (this._disposed) {
        return { ok: false, error: { code: 'DISPOSED', message: '插件正在重新加载，暂时不能开始新的任务。' } }
      }
      if (block !== BLOCK_GLOBAL && block !== BLOCK_WORKSPACE) {
        return { ok: false, error: { code: 'INVALID_BLOCK', message: '未知的更新区块。' } }
      }
      if (!JOB_MODES.includes(mode)) {
        return { ok: false, error: { code: 'INVALID_MODE', message: '未知的更新方式。' } }
      }
      if (block === BLOCK_WORKSPACE && (typeof workspaceId !== 'string' || !workspaceId)) {
        return { ok: false, error: { code: 'WORKSPACE_REQUIRED', message: '更新当前工作区前必须选择一个已登记的工作区。' } }
      }
      if (mode === 'single' && (typeof skillName !== 'string' || !skillName)) {
        return { ok: false, error: { code: 'SKILL_REQUIRED', message: '重新生成本条需要指定 skill 名称。' } }
      }
      const normalizedWsId = block === BLOCK_GLOBAL ? null : workspaceId
      const key = this._blockKey(block, normalizedWsId)
      if (this._activeByBlock.has(key)) {
        const activeId = this._activeByBlock.get(key)
        return {
          ok: false,
          error: {
            code: 'BUSY',
            message: `该块已有任务正在运行（${activeId}），请等待完成或取消后再试。`,
            details: { jobId: activeId, block, workspaceId: normalizedWsId },
          },
        }
      }

      const job = this._newJob(block, normalizedWsId, mode, null)
      this._jobs.set(job.id, job)
      this._activeByBlock.set(key, job.id)

      let prep
      try {
        prep = await this.getView({
          workspaceId: block === BLOCK_WORKSPACE ? normalizedWsId : null,
          showDisabled: true,
          search: '',
          tags: [],
          sources: [],
        })
      } catch {
        prep = null
      }
      if (!prep || !prep.ok) {
        this._abandonPlanning(job)
        if (prep && !prep.ok) return { ok: false, error: prep.error }
        return { ok: false, error: { code: 'PREPARATION_FAILED', message: '无法读取当前 skill 清单，未开始更新。' } }
      }

      const blockView = prep.blocks[block]
      const candidates = blockView.entries.filter((entry) => entry.observed !== false)
      let worklist
      if (mode === 'single') {
        const found = blockView.entries.find((entry) => entry.name === skillName)
        if (!found) {
          this._abandonPlanning(job)
          return { ok: false, error: { code: 'SKILL_NOT_FOUND', message: `当前块中找不到名为 ${skillName} 的 skill。` } }
        }
        worklist = [found]
      } else if (mode === 'full') {
        worklist = candidates
      } else {
        worklist = candidates.filter((entry) => ['pending', 'stale', 'failed'].includes(entry.status))
      }

      if (worklist.length === 0) {
        if (blockView.observedCount === 0 && blockView.warnings.length > 0) {
          this._abandonPlanning(job)
          return {
            ok: false,
            error: {
              code: 'INVENTORY_INCOMPLETE',
              message: '盘点不完整，当前没有可确认的 skill；请恢复来源后重试。',
            },
          }
        }
        if (mode === 'incremental') {
          job.status = 'succeeded'
          job.finishedAt = this._now()
          this._latestJobByBlock.set(key, job)
          this._clearActive(job)
          return { ok: true, job: shapeJob(job) }
        }
        this._abandonPlanning(job)
        return {
          ok: false,
          error: { code: 'NOTHING_TO_UPDATE', message: mode === 'full' ? '这一块当前没有可重新生成的 skill。' : '找不到可更新的 skill。' },
        }
      }

      if (!prep.model.effective.available) {
        this._abandonPlanning(job)
        return {
          ok: false,
          error: {
            code: 'MODEL_UNAVAILABLE',
            message: prep.model.effective.error || '当前摘要模型不可用，已拒绝生成。',
          },
        }
      }

      job._workspace = prep.workspace ? cloneJson(prep.workspace) : null
      job.route = {
        provider: prep.model.effective.provider,
        model: prep.model.effective.model,
      }
      job.entries = worklist.map((entry) => ({ name: entry.name, state: 'queued', error: null }))
      job.total = worklist.length
      job.worklist = worklist
      this._latestJobByBlock.set(key, job)
      try {
        const cw = await this.models.contextWindow({ ...job.route })
        if (Number.isFinite(cw) && cw > 0) job._contextWindow = cw
      } catch {
        job._contextWindow = DEFAULT_CONTEXT_WINDOW
      }
      job._promise = this._runJob(job).catch((error) => {
        if (job.status === 'running') {
          job.status = 'completed-with-errors'
          job.error = safeMessage(error, '更新任务意外结束。')
          job.finishedAt = this._now()
          job.currentSkill = null
          this._clearActive(job)
        }
      })
      return { ok: true, job: shapeJob(job) }
    } catch (error) {
      return { ok: false, error: publicError(error) }
    }
  }

  async _loadForJob(viewing, job, name) {
    const definition = await this.catalog.load(
      viewing,
      job.block,
      job.block === BLOCK_WORKSPACE ? job._workspace : null,
      name,
    )
    if (!definition || typeof definition.content !== 'string' || typeof definition.name !== 'string') {
      throw new SkillGuideError('SKILL_UNAVAILABLE', '这个 skill 在当前来源中已无法读取。')
    }
    return definition
  }

  async _commitSuccess(job, planned, definition, route, at, card) {
    const record = successRecord({ entry: planned, definition, route, at, card })
    await this.store.mutate((document) => {
      const block = job.block === BLOCK_GLOBAL
        ? document.global
        : (document.workspaces[job.workspaceId] ||= {
            path: job._workspace?.path || '',
            updatedAt: null,
            entries: [],
          })
      const index = block.entries.findIndex((entry) => entry.name === planned.name)
      if (index >= 0) block.entries[index] = record
      else block.entries.push(record)
      block.updatedAt = at
    })
  }

  async _commitFailure(job, planned, message, fallbackHash) {
    await this.store.mutate((document) => {
      const block = job.block === BLOCK_GLOBAL
        ? document.global
        : (document.workspaces[job.workspaceId] ||= {
            path: job._workspace?.path || '',
            updatedAt: null,
            entries: [],
          })
      const index = block.entries.findIndex((entry) => entry.name === planned.name)
      const existing = index >= 0 ? block.entries[index] : null
      const record = failureRecord({ existing, entry: planned, error: message, at: this._now() })
      if (!existing && !fallbackHash) record.contentHash = contentHashFor({
        name: planned.name,
        description: planned.originalDescription || '',
        whenToUse: '',
        content: '',
      })
      if (index >= 0) block.entries[index] = record
      else block.entries.push(record)
      // A failed attempt never changes the block's last successful update time.
    })
  }

  _markRestSkipped(job) {
    for (const entry of job.entries) {
      if (entry.state === 'queued' || entry.state === 'running') {
        entry.state = 'skipped'
        entry.error = null
        job.skipped += 1
      }
    }
    job.currentSkill = null
  }

  async _runJob(job) {
    const signal = job._controller.signal
    let viewing = null
    try {
      try {
        viewing = await this.catalog.openViewing()
      } catch {
        viewing = null
      }
      for (let index = 0; index < job.entries.length; index += 1) {
        if (job.status !== 'running') break
        if (job._cancelRequested || signal.aborted) {
          this._markRestSkipped(job)
          break
        }
        const work = job.entries[index]
        const planned = job.worklist[index]
        job.currentSkill = work.name
        work.state = 'running'
        work.error = null

        if (!viewing) {
          const message = '无法读取当前 skill 目录，生成未开始。'
          try {
            await this._commitFailure(job, planned, message)
          } catch {
            message
          }
          work.state = 'failed'
          work.error = message
          job.failed += 1
          job.completed += 1
          job.currentSkill = null
          continue
        }

        let definition = null
        let definitionError = null
        try {
          definition = await this._loadForJob(viewing, job, work.name)
        } catch (error) {
          definitionError = error instanceof SkillGuideError
            ? error
            : new SkillGuideError('SKILL_UNAVAILABLE', '这个 skill 在当前来源中已无法读取。')
        }

        if (definitionError) {
          if (job.status !== 'running') break
          const message = definitionError.message
          try {
            await this._commitFailure(job, planned, message)
          } catch {
            // The previous valid document stays intact.
          }
          work.state = 'failed'
          work.error = message
          job.failed += 1
          job.completed += 1
          job.currentSkill = null
          continue
        }

        try {
          const card = await generateGuideCard({
            definition,
            route: job.route,
            complete: (request) => this.models.complete({
              ...request,
              context: {
                jobId: job.id,
                workspaceId: job._workspace?.id ?? null,
                workspacePath: job._workspace?.path ?? null,
                skillName: work.name,
              },
            }),
            contextWindow: job._contextWindow,
            signal,
          })
          if (job.status !== 'running' || job._cancelRequested || signal.aborted) {
            this._markRestSkipped(job)
            break
          }
          const at = this._now()
          await this._commitSuccess(job, planned, definition, job.route, at, card)
          work.state = 'succeeded'
          work.error = null
          job.succeeded += 1
          job.completed += 1
          job.currentSkill = null
        } catch (error) {
          if (job.status !== 'running') break
          if (job._cancelRequested || signal.aborted || isAbortError(error)) {
            this._markRestSkipped(job)
            break
          }
          const message = error instanceof SkillGuideError
            ? error.message
            : safeMessage(error, '生成失败，请稍后重试。')
          try {
            await this._commitFailure(job, planned, message)
          } catch {
            // Keep the old document when a failure-status write cannot be saved.
          }
          work.state = 'failed'
          work.error = message
          job.failed += 1
          job.completed += 1
          job.currentSkill = null
        }
      }
    } finally {
      if (viewing && typeof this.catalog.closeViewing === 'function') {
        try {
          await this.catalog.closeViewing(viewing)
        } catch {
          // Best effort.
        }
      }
      if (job.status === 'running') {
        this._markRestSkipped(job)
        job.completed = job.succeeded + job.failed
        job.currentSkill = null
        job.finishedAt = this._now()
        if (job._cancelRequested) {
          job.status = 'cancelled'
        } else if (job.failed > 0) {
          job.status = 'completed-with-errors'
          job.error = `${job.failed} 条生成失败，其余已完成。`
        } else {
          job.status = 'succeeded'
        }
      }
      this._clearActive(job)
    }
  }

  async waitForJob(jobId) {
    const job = this._jobs.get(jobId)
    if (!job) return null
    if (job._promise) {
      try {
        await job._promise
      } catch {
        // The job records its own terminal state.
      }
    }
    return shapeJob(job)
  }

  async cancelJob(jobId) {
    try {
      if (typeof jobId !== 'string' || !jobId) {
        return { ok: false, error: { code: 'INVALID_JOB', message: '任务标识无效。' } }
      }
      const job = this._jobs.get(jobId)
      if (!job) return { ok: false, error: { code: 'JOB_NOT_FOUND', message: '找不到这个更新任务。' } }
      if (job.status !== 'running') {
        return { ok: false, error: { code: 'JOB_NOT_ACTIVE', message: '这个任务已经结束。' }, job: shapeJob(job) }
      }
      job._cancelRequested = true
      job.cancelRequested = true
      job._controller.abort()
      return { ok: true, job: shapeJob(job) }
    } catch (error) {
      return { ok: false, error: publicError(error) }
    }
  }

  async setSummaryModel(selectionInput) {
    try {
      if (this._disposed) {
        return { ok: false, error: { code: 'DISPOSED', message: '插件正在重新加载，暂时不能修改摘要模型。' } }
      }
      if (this._hasAnyActiveJob()) {
        return { ok: false, error: { code: 'BUSY', message: '有更新任务正在运行，请等待完成或取消后再切换摘要模型。' } }
      }
      const selection = validateRouteSelection(selectionInput === undefined ? null : selectionInput)
      const before = await this._readModelState()
      if (selection !== null) {
        if (!before.effective.available && before.options.length === 0) {
          return { ok: false, error: { code: 'MODEL_UNAVAILABLE', message: before.effective.error || '无法读取已配置的模型路由。' } }
        }
        if (!before.options.some((option) => sameRoute(option, selection))) {
          return {
            ok: false,
            error: { code: 'MODEL_UNAVAILABLE', message: `${selection.provider} / ${selection.model} 不在当前 DSH 已配置的路由中。` },
          }
        }
      }
      await this.selection.save(selection)
      try {
        await this.getView({})
      } catch {
        // Revalidation is best-effort when the host is reloading the plugin after a config write.
      }
      return { ok: true, selection }
    } catch (error) {
      if (error instanceof SkillGuideError) return { ok: false, error: publicError(error) }
      return { ok: false, error: { code: 'CONFIG_SAVE_FAILED', message: '无法保存摘要模型选择。' } }
    }
  }

  async getRawJson() {
    try {
      return { ok: true, text: this.store.rawText(), path: this.store.filePath }
    } catch (error) {
      const publicFailure = publicError(error)
      return { ok: false, error: publicFailure, path: this.store.filePath }
    }
  }

  async exportJson() {
    const raw = await this.getRawJson()
    if (!raw.ok) return raw
    return {
      ok: true,
      text: raw.text,
      path: raw.path,
      filename: 'skill-guide.json',
      mimeType: 'application/json',
    }
  }

  async rebuildData(input) {
    try {
      const confirmed = input === true || (isPlainObject(input) && input.confirm === true)
      if (!confirmed) {
        return {
          ok: false,
          error: {
            code: 'CONFIRM_REQUIRED',
            message: '重建会用空数据替换当前数据文件，且无法撤销。请明确确认后再继续。',
          },
        }
      }
      await this.store.rebuild()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: publicError(error) }
    }
  }

  async openOriginal(block, workspaceId = null, name = null) {
    let viewing = null
    try {
      if (block !== BLOCK_GLOBAL && block !== BLOCK_WORKSPACE) {
        return { ok: false, error: { code: 'INVALID_BLOCK', message: '未知的区块，无法定位原文。' } }
      }
      if (typeof name !== 'string' || !name) {
        return { ok: false, error: { code: 'SKILL_REQUIRED', message: '缺少要打开原文的 skill 名称。' } }
      }
      const workspaces = normalizeWorkspaceList(await this.catalog.listWorkspaces())
      if (block === BLOCK_WORKSPACE) {
        const found = workspaces.find((item) => item.id === workspaceId)
        if (!found) {
          return { ok: false, error: { code: 'WORKSPACE_UNKNOWN', message: '所选工作区不在 DSH 已登记的工作区列表中。' } }
        }
      }
      viewing = await this.catalog.openViewing()
      const workspace = block === BLOCK_WORKSPACE
        ? workspaces.find((item) => item.id === workspaceId)
        : null
      const listing = block === BLOCK_GLOBAL
        ? await this.catalog.listGlobal(viewing)
        : await this.catalog.listWorkspace(viewing, workspace)
      const summaries = normalizeSummaryList(listing?.skills)
      const summary = [...summaries.values()].find((item) => item.name === name
        && (block === BLOCK_GLOBAL ? !isProjectSourceKind(item.source.kind) : isProjectSourceKind(item.source.kind)))
      if (!summary) {
        return {
          ok: false,
          error: { code: 'ORIGINAL_NOT_FOUND', message: '当前盘点中找不到这个 skill，原文入口已失效。' },
        }
      }
      const base = {
        name: summary.name,
        description: summary.description,
        source: cleanSource(summary.source),
      }
      const locator = summary.original.locator || summary.source.ref || `${summary.source.kind}:${summary.source.provider}:${summary.name}`
      if (!summary.original.available) {
        return {
          ok: true,
          kind: 'unavailable',
          locator,
          reason: summary.original.reason || '来源没有提供可访问的原文位置。',
          ...base,
        }
      }
      if (summary.original.kind === 'url') {
        let url
        try {
          url = new URL(locator)
        } catch {
          url = null
        }
        if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
          return { ok: true, kind: 'unavailable', locator, reason: '来源 URL 无效，无法打开。', ...base }
        }
        return { ok: true, kind: 'url', url: url.href, locator, ...base }
      }
      if (summary.original.kind === 'local') {
        const definition = await this.catalog.load(
          viewing,
          block,
          block === BLOCK_WORKSPACE ? workspace : null,
          summary.name,
        )
        if (!definition || typeof definition.content !== 'string') {
          return {
            ok: false,
            error: { code: 'ORIGINAL_UNAVAILABLE', message: '当前无法读取该 skill 的原文，可能来源已变化，请重新盘点后再试。' },
          }
        }
        return { ok: true, kind: 'text', text: definition.content, locator, ...base }
      }
      return {
        ok: true,
        kind: 'unavailable',
        locator,
        reason: summary.original.reason || '来源没有提供可访问的原文位置。',
        ...base,
      }
    } catch (error) {
      return { ok: false, error: publicError(error) }
    } finally {
      if (viewing && typeof this.catalog.closeViewing === 'function') {
        try {
          await this.catalog.closeViewing(viewing)
        } catch {
          // Best effort.
        }
      }
    }
  }

  async dispose() {
    this._disposed = true
    const jobs = []
    for (const job of this._jobs.values()) {
      if (job.status === 'running') {
        job.status = 'interrupted'
        job.finishedAt = this._now()
        job.currentSkill = null
        job._cancelRequested = false
        this._markRestSkipped(job)
        job.completed = job.succeeded + job.failed
        job._controller.abort()
      }
      if (job._promise) jobs.push(job._promise)
    }
    this._activeByBlock.clear()
    await Promise.allSettled(jobs)
  }
}

export {
  matchesQuery,
  normalizeSearch,
  searchTerms,
  emptyBlockView,
  compactSource,
  normalizeWorkspaceList,
}
