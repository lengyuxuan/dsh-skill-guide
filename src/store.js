import { readFileSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  SCHEMA_VERSION,
  PERSISTED_STATUSES,
  SkillGuideError,
  cloneJson,
  isPlainObject,
} from './domain.js'

const DEFAULT_FILE_OPS = { mkdir, rename, unlink, writeFile }

export function emptyDocument() {
  return {
    schemaVersion: SCHEMA_VERSION,
    global: { updatedAt: null, entries: [] },
    workspaces: {},
  }
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function isTimestampOrNull(value) {
  return value === null || (typeof value === 'string' && !Number.isNaN(Date.parse(value)))
}

function stringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function validSource(value) {
  if (!isPlainObject(value) || !nonEmptyString(value.kind) || !nonEmptyString(value.provider)) return false
  return value.ref === undefined || typeof value.ref === 'string'
}

function validGeneratedWith(value) {
  if (value === null) return true
  if (!isPlainObject(value)) return false
  return nonEmptyString(value.provider)
    && nonEmptyString(value.model)
    && Number.isInteger(value.promptVersion) && value.promptVersion > 0
    && nonEmptyString(value.at)
}

function validateEntry(entry, where) {
  const fail = (message) => {
    throw new SkillGuideError('DATA_INVALID', `${where}：${message}`)
  }
  if (!isPlainObject(entry)) fail('条目不是对象')
  if (!nonEmptyString(entry.name)) fail('缺少原 skill 名称')
  if (!PERSISTED_STATUSES.includes(entry.status)) fail('状态不属于 fresh／stale／failed')
  if (!validSource(entry.source)) fail('来源记录无效')
  if (typeof entry.originalDescription !== 'string') fail('缺少 originalDescription')
  if (!/^[0-9a-f]{64}$/i.test(entry.contentHash || '')) fail('contentHash 无效')
  if (!validGeneratedWith(entry.generatedWith)) fail('generatedWith 无效')
  if (!(entry.error === null || typeof entry.error === 'string')) fail('error 无效')
  if (typeof entry.modelInvocable !== 'boolean') fail('modelInvocable 无效')

  const hasTitle = typeof entry.titleZh === 'string'
  const hasSummary = typeof entry.summary === 'string'
  if (entry.titleZh !== null && !hasTitle) fail('titleZh 无效')
  if (entry.summary !== null && !hasSummary) fail('summary 无效')
  if (hasTitle !== hasSummary) fail('导读卡字段不完整')
  const hasCard = hasTitle && hasSummary
  if (hasCard && (!entry.titleZh.trim() || !entry.summary.trim())) fail('导读卡为空')
  if (hasCard && !entry.generatedWith) fail('有导读卡但没有生成信息')
  if (!hasCard && entry.generatedWith !== null) fail('没有导读卡却带有生成信息')
  const arrays = ['tags', 'whenToUse', 'askExamples', 'prepare', 'outcomes', 'cautions']
  for (const key of arrays) {
    if (!stringArray(entry[key])) fail(`${key} 不是文本列表`)
  }
  if (!hasCard) {
    for (const key of arrays) if (entry[key].length !== 0) fail('失败占位条目包含半成品字段')
  }
  if ((entry.status === 'fresh' || entry.status === 'stale') && !hasCard) {
    fail('未成功的条目不能是 fresh 或 stale')
  }
  if (entry.status === 'fresh' || entry.status === 'stale') {
    if (entry.error !== null) fail('成功状态的 error 应为空')
  }
}

function validateBlock(block, where) {
  if (!isPlainObject(block)) throw new SkillGuideError('DATA_INVALID', `${where} 不是对象`)
  if (!isTimestampOrNull(block.updatedAt)) {
    throw new SkillGuideError('DATA_INVALID', `${where}.updatedAt 无效`)
  }
  if (!Array.isArray(block.entries)) {
    throw new SkillGuideError('DATA_INVALID', `${where}.entries 不是数组`)
  }
  const names = new Set()
  for (let i = 0; i < block.entries.length; i += 1) {
    const entry = block.entries[i]
    validateEntry(entry, `${where}.entries[${i}]`)
    if (names.has(entry.name)) {
      throw new SkillGuideError('DATA_INVALID', `${where} 中有重复的 skill：${entry.name}`)
    }
    names.add(entry.name)
  }
}

export function validateDocument(document) {
  if (!isPlainObject(document)) {
    throw new SkillGuideError('DATA_INVALID', '数据文件顶层不是对象')
  }
  if (document.schemaVersion !== SCHEMA_VERSION) {
    if (typeof document.schemaVersion !== 'number') {
      throw new SkillGuideError('DATA_INVALID', '数据文件缺少可识别的结构版本')
    }
    throw new SkillGuideError('UNSUPPORTED_SCHEMA', `数据文件的结构版本 ${document.schemaVersion} 无法读取`)
  }
  validateBlock(document.global, 'global')
  if (!isPlainObject(document.workspaces)) {
    throw new SkillGuideError('DATA_INVALID', 'workspaces 不是对象')
  }
  for (const [id, block] of Object.entries(document.workspaces)) {
    if (!nonEmptyString(id)) throw new SkillGuideError('DATA_INVALID', '工作区 id 为空')
    validateBlock(block, `workspaces[${id}]`)
    if (typeof block.path !== 'string') {
      throw new SkillGuideError('DATA_INVALID', `workspaces[${id}].path 无效`)
    }
  }
  return document
}

function orderedSource(source) {
  const out = { kind: source.kind, provider: source.provider }
  if (typeof source.ref === 'string' && source.ref.length > 0) out.ref = source.ref
  return out
}

function orderedGeneratedWith(value) {
  if (value === null) return null
  return {
    provider: value.provider,
    model: value.model,
    promptVersion: value.promptVersion,
    at: value.at,
  }
}

export function orderedRecord(record) {
  return {
    name: record.name,
    titleZh: record.titleZh ?? null,
    summary: record.summary ?? null,
    tags: [...record.tags],
    whenToUse: [...record.whenToUse],
    askExamples: [...record.askExamples],
    prepare: [...record.prepare],
    outcomes: [...record.outcomes],
    cautions: [...record.cautions],
    originalDescription: record.originalDescription,
    source: orderedSource(record.source),
    contentHash: record.contentHash,
    generatedWith: orderedGeneratedWith(record.generatedWith),
    status: record.status,
    error: record.error,
    modelInvocable: record.modelInvocable,
  }
}

function compareRecordNames(a, b) {
  if (a.name < b.name) return -1
  if (a.name > b.name) return 1
  const ak = `${a.source.kind}\u0000${a.source.provider}`
  const bk = `${b.source.kind}\u0000${b.source.provider}`
  return ak < bk ? -1 : ak > bk ? 1 : 0
}

function orderedBlock(block, workspacePath) {
  const entries = [...block.entries].sort(compareRecordNames).map(orderedRecord)
  if (workspacePath === undefined) return { updatedAt: block.updatedAt ?? null, entries }
  return { path: workspacePath, updatedAt: block.updatedAt ?? null, entries }
}

export function canonicalDocument(document) {
  const workspaces = {}
  for (const id of Object.keys(document.workspaces).sort()) {
    workspaces[id] = orderedBlock(document.workspaces[id], document.workspaces[id].path ?? '')
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    global: orderedBlock(document.global),
    workspaces,
  }
}

export function serializeDocument(document) {
  return `${JSON.stringify(canonicalDocument(document), null, 2)}\n`
}

function parseLoadedDocument(text) {
  let document
  try {
    document = JSON.parse(text)
  } catch {
    throw new SkillGuideError('DATA_CORRUPT', '数据文件不是有效的 JSON。原文件未被修改。')
  }
  try {
    return validateDocument(document)
  } catch (error) {
    if (error instanceof SkillGuideError) {
      if (error.code === 'UNSUPPORTED_SCHEMA') {
        throw new SkillGuideError('UNSUPPORTED_SCHEMA', `${error.message}。原文件未被修改。`)
      }
      throw new SkillGuideError('DATA_INVALID', `${error.message}。原文件未被修改。`)
    }
    throw error
  }
}

export class SkillGuideStore {
  constructor(filePath, options = {}) {
    if (typeof filePath !== 'string' || !filePath) throw new Error('SkillGuideStore requires a file path')
    this.filePath = filePath
    this._ops = { ...DEFAULT_FILE_OPS, ...(options.ops || {}) }
    this._readFileSync = options.readFileSync || readFileSync
    this._tail = Promise.resolve()
    this._state = this._loadSync()
  }

  _loadSync() {
    let text
    try {
      text = this._readFileSync(this.filePath, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return { kind: 'missing', doc: emptyDocument() }
      }
      return {
        kind: 'corrupt',
        code: 'DATA_READ_FAILED',
        message: '无法读取数据文件。原文件未被修改。',
      }
    }
    try {
      const doc = parseLoadedDocument(text)
      return { kind: 'ok', doc }
    } catch (error) {
      if (error instanceof SkillGuideError) {
        const code = error.code === 'UNSUPPORTED_SCHEMA' ? 'UNSUPPORTED_SCHEMA' : 'DATA_CORRUPT'
        return { kind: 'corrupt', code, message: error.message }
      }
      return { kind: 'corrupt', code: 'DATA_CORRUPT', message: '数据文件无法读取。原文件未被修改。' }
    }
  }

  get status() {
    if (this._state.kind === 'ok' || this._state.kind === 'missing') {
      return { kind: this._state.kind }
    }
    return {
      kind: 'corrupt',
      code: this._state.code,
      message: this._state.message,
      canRebuild: true,
    }
  }

  assertUsable() {
    if (this._state.kind === 'corrupt') {
      throw new SkillGuideError(this._state.code, this._state.message, { canRebuild: true })
    }
  }

  snapshot() {
    this.assertUsable()
    return cloneJson(this._state.doc)
  }

  rawText() {
    this.assertUsable()
    return serializeDocument(this._state.doc)
  }

  async _exclusive(fn) {
    const previous = this._tail
    let release
    this._tail = new Promise((resolve) => {
      release = resolve
    })
    await previous.catch(() => {})
    try {
      return await fn()
    } finally {
      release()
    }
  }

  async _atomicWrite(document) {
    const directory = dirname(this.filePath)
    await this._ops.mkdir(directory, { recursive: true })
    const temporary = join(
      directory,
      `.${basename(this.filePath)}.${process.pid}.${randomUUID()}.tmp`,
    )
    const text = serializeDocument(document)
    try {
      await this._ops.writeFile(temporary, text, 'utf8')
      await this._ops.rename(temporary, this.filePath)
    } catch (error) {
      try {
        await this._ops.unlink(temporary)
      } catch {
        // A failed write may not have created the temporary file.
      }
      throw error
    }
  }

  async mutate(mutator) {
    return this._exclusive(async () => {
      this.assertUsable()
      const before = this._state.doc
      const next = cloneJson(before)
      const result = await mutator(next)
      const beforeText = serializeDocument(before)
      const nextText = serializeDocument(next)
      if (nextText !== beforeText) {
        try {
          await this._atomicWrite(next)
        } catch {
          throw new SkillGuideError('WRITE_FAILED', '无法保存导读数据；上一次有效的完整数据保持不变。')
        }
        this._state = { kind: 'ok', doc: next }
      }
      return result
    })
  }

  async rebuild() {
    return this._exclusive(async () => {
      const next = emptyDocument()
      try {
        await this._atomicWrite(next)
      } catch {
        throw new SkillGuideError('WRITE_FAILED', '无法重建导读数据；原文件保持不变。')
      }
      this._state = { kind: 'ok', doc: next }
    })
  }
}
