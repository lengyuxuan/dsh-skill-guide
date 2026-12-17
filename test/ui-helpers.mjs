import React from 'react'
import { JSDOM } from 'jsdom'
import { readFile } from 'node:fs/promises'

const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8')
let currentAct = null
const GLOBAL_KEYS = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Node',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'UIEvent',
  'CustomEvent',
  'Text',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'MutationObserver',
  'Blob',
  'FileReader',
  'HTMLAnchorElement',
  'HTMLInputElement',
  'HTMLSelectElement',
  'HTMLButtonElement',
  'HTMLTextAreaElement',
]

export function installDom(url = 'http://127.0.0.1:43974/') {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url,
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  })
  const win = dom.window
  const descriptors = new Map()
  for (const key of GLOBAL_KEYS) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    const value = key === 'window' ? win : key === 'document' ? win.document : key === 'navigator' ? win.navigator : win[key]
    try {
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
    } catch {
      // A non-configurable host global is left alone where the DOM is not needed.
    }
  }
  descriptors.set('IS_REACT_ACT_ENVIRONMENT', Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT'))
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  return {
    dom,
    win,
    document: win.document,
    restore() {
      for (const key of [...descriptors.keys()].reverse()) {
        const descriptor = descriptors.get(key)
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else {
          try { delete globalThis[key] } catch { /* leave host globals */ }
        }
      }
      dom.window.close()
    },
  }
}

export function attachFetch(app) {
  const calls = []
  async function fetchImpl(_url, init = {}) {
    let body
    try {
      body = JSON.parse(init.body)
    } catch {
      return { status: 400, ok: false, async json() { return { ok: false, error: { code: 'INVALID_REQUEST' } } } }
    }
    calls.push(body)
    let result
    const args = body.args || {}
    switch (body.op) {
      case 'get-view':
        result = await app.getView(args)
        break
      case 'start-update':
        result = await app.startUpdate(args.block, args.workspaceId ?? null, args.mode ?? 'incremental', args.skillName ?? null)
        break
      case 'cancel-job':
        result = await app.cancelJob(args.jobId)
        break
      case 'set-summary-model':
        result = await app.setSummaryModel(args.selection)
        break
      case 'get-raw-json':
        result = await app.getRawJson()
        break
      case 'export-json':
        result = await app.exportJson()
        break
      case 'rebuild-data':
        result = await app.rebuildData(args)
        break
      case 'open-original':
        result = await app.openOriginal(args.block, args.workspaceId ?? null, args.name)
        break
      default:
        result = { ok: false, error: { code: 'UNKNOWN_OPERATION', message: 'unknown operation' } }
    }
    return {
      status: 200,
      ok: true,
      async json() { return result },
      async text() { return JSON.stringify(result) },
    }
  }
  fetchImpl.calls = calls
  return fetchImpl
}

export function loadClient(win) {
  let definition = null
  win.__ModuleLoader__ = {
    load(def) { definition = def },
  }
  win.eval(clientSource)
  if (!definition) throw new Error('client module did not register itself')
  const registrations = []
  const ctx = {
    slots: {
      inject(_key, callback) {
        return callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  const plugin = definition.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected client require: ${name}`)
  })
  const disposer = plugin.apply(ctx)
  const sidebar = registrations.find((item) => item.options.name === 'sidebar.panellist')
  const main = registrations.find((item) => item.options.name === 'main')
  return { definition, plugin, registrations, sidebar, main, disposer }
}

export async function mountPage(app, t) {
  const environment = installDom()
  const { win, document } = environment
  const { createRoot } = await import('react-dom/client')
  const testUtils = await import('react-dom/test-utils')
  currentAct = React.act || testUtils.act
  const fetchImpl = attachFetch(app)
  win.fetch = fetchImpl
  const client = loadClient(win)
  const container = document.getElementById('root')
  const root = createRoot(container)
  await currentAct(async () => {
    root.render(React.createElement(client.main.component))
  })
  await settle(120)
  let cleaned = false
  const cleanup = async () => {
    if (cleaned) return
    cleaned = true
    try {
      await currentAct(async () => root.unmount())
    } catch {
      // already unmounted
    }
    environment.restore()
  }
  t.after(cleanup)
  return { ...environment, client, root, container, fetch: fetchImpl, cleanup }
}

export async function settle(ms = 60) {
  await currentAct(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

export async function withAct(fn) {
  return await currentAct(fn)
}

export async function click(el) {
  if (!el) throw new Error('click target not found')
  await currentAct(async () => {
    el.click()
  })
  await settle(50)
}

export async function setInput(win, el, value) {
  if (!el) throw new Error('input element not found')
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set
  await currentAct(async () => {
    setter.call(el, value)
    el.dispatchEvent(new win.Event('input', { bubbles: true }))
    el.dispatchEvent(new win.Event('change', { bubbles: true }))
  })
  await settle(120)
}

export async function selectValue(win, el, value) {
  if (!el) throw new Error('select element not found')
  const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value').set
  await currentAct(async () => {
    setter.call(el, value)
    el.dispatchEvent(new win.Event('change', { bubbles: true }))
  })
  await settle(120)
}

export async function waitForUi(predicate, { attempts = 120, delay = 20 } = {}) {
  for (let index = 0; index < attempts; index += 1) {
    let value = false
    try { value = Boolean(predicate()) } catch { value = false }
    if (value) return
    await settle(delay)
  }
  throw new Error('UI condition did not become true')
}

export function buttons(root, text) {
  return [...root.querySelectorAll('button')].filter((button) => button.textContent.trim() === text)
}

export function button(root, text) {
  return buttons(root, text)[0] || null
}

export function dialog(container) {
  return container.querySelector('[role="dialog"]')
}
