window.__ModuleLoader__.load({
  id: '@fangjinlyx/dsh-skill-guide',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const API_PATH = 'api/skill-guide.op'
    const PANEL_ID = 'skill-guide'

    const CSS = `
.sg-page{height:100%;min-height:0;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit}
.sg-page *{box-sizing:border-box}
.sg-container{width:100%;max-width:1120px;margin:0 auto;padding:24px 28px 48px}
.sg-page-header{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:18px}
.sg-title{margin:0;font-size:24px;line-height:1.25;letter-spacing:.01em}
.sg-subtitle{margin:7px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6;max-width:600px}
.sg-model-box{min-width:min(100%,300px);display:flex;flex-direction:column;gap:6px;align-items:stretch}
.sg-label{display:block;font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.sg-select,.sg-input,.sg-json-text{font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:8px}
.sg-select{max-width:100%;width:100%;padding:7px 9px;font-size:13px}
.sg-select:focus-visible,.sg-input:focus-visible,.sg-button:focus-visible,.sg-link:focus-visible,.sg-chip:focus-visible,.sg-tag:focus-visible,.sg-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.sg-model-current{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.sg-model-current strong{color:var(--dsw-alias-label-primary);font-weight:650}
.sg-panel{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:16px;margin-bottom:16px}
.sg-toolbar{display:flex;flex-direction:column;gap:12px}
.sg-toolbar-row{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
.sg-toolbar-row .sg-grow{flex:1 1 260px;min-width:200px}
.sg-toolbar-row .sg-workspace{flex:1 1 250px;min-width:200px;max-width:420px}
.sg-input{width:100%;padding:8px 10px;font-size:13px}
.sg-inline-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.sg-button{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:7px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;line-height:1.35;white-space:nowrap}
.sg-button:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1))}
.sg-button:disabled{opacity:.52;cursor:not-allowed}
.sg-button-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.sg-button-quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary);padding-left:8px;padding-right:8px}
.sg-button-small{padding:4px 8px;font-size:12px;border-radius:6px}
.sg-button-danger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.sg-switch{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:999px;padding:6px 11px;font:inherit;font-size:12px;cursor:pointer}
.sg-switch-dot{width:26px;height:15px;border-radius:999px;background:var(--dsw-alias-border-l2);position:relative;flex:none}
.sg-switch-dot::after{content:"";position:absolute;left:2px;top:2px;width:11px;height:11px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);transition:left .12s}
.sg-switch[aria-checked="true"]{border-color:var(--dsw-alias-brand-primary)}
.sg-switch[aria-checked="true"] .sg-switch-dot{background:var(--dsw-alias-brand-primary)}
.sg-switch[aria-checked="true"] .sg-switch-dot::after{left:13px}
.sg-filters{border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;display:flex;flex-direction:column;gap:10px}
.sg-filter-group{border:0;padding:0;margin:0;min-width:0}
.sg-filter-group legend{font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary);margin-bottom:6px}
.sg-chips{display:flex;gap:6px;flex-wrap:wrap}
.sg-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);border-radius:999px;padding:4px 9px;font:inherit;font-size:12px;cursor:pointer;max-width:100%}
.sg-chip:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.sg-chip[aria-pressed="true"],.sg-chip[aria-checked="true"]{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary)}
.sg-chip-count{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.sg-filter-summary{cursor:pointer;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:650;outline-offset:3px}
.sg-filter-summary span{font-weight:500;color:var(--dsw-alias-label-secondary);margin-left:6px}
.sg-scope-bar{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary);margin:0 0 12px;overflow-wrap:anywhere;min-width:0}
.sg-scope-bar strong{color:var(--dsw-alias-label-primary);font-weight:650}
.sg-alert{border:1px solid var(--dsw-alias-state-error-primary);border-radius:9px;padding:10px 12px;color:var(--dsw-alias-state-error-primary);font-size:13px;line-height:1.55;margin-bottom:12px;background:var(--dsw-alias-bg-layer-1)}
.sg-warning{border:1px solid var(--dsw-alias-state-warn-primary);border-radius:9px;padding:9px 11px;color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:1.55;margin:0 0 10px;background:var(--dsw-alias-bg-layer-1)}
.sg-notice{position:sticky;top:8px;z-index:20;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:9px 12px;background:var(--dsw-alias-bg-overlay);box-shadow:0 3px 12px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent);font-size:13px;line-height:1.5;margin-bottom:12px;display:flex;justify-content:space-between;gap:14px}
.sg-notice-success{border-color:var(--dsw-alias-state-success-primary)}
.sg-notice-error{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.sg-notice-info{border-color:var(--dsw-alias-border-l2)}
.sg-modal-notice{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.55;margin:0 0 12px}
.sg-modal-notice.sg-notice-success{border-color:var(--dsw-alias-state-success-primary)}
.sg-modal-notice.sg-notice-error{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.sg-block{padding:0;overflow:hidden}
.sg-block-head{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;flex-wrap:wrap;padding:16px 18px 13px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.sg-block-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sg-block-title{margin:0;font-size:17px;line-height:1.3}
.sg-block-sub{margin:5px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;overflow-wrap:anywhere;min-width:0}
.sg-block-head>div{min-width:0}
.sg-block-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sg-update-note{width:100%;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.sg-block-body{padding:13px 18px 16px;min-width:0}
.sg-counts{display:flex;gap:6px 12px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary);margin:0 0 10px;line-height:1.5}
.sg-counts strong{color:var(--dsw-alias-label-primary);font-weight:650}
.sg-status-summary{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 11px}
.sg-status-pill{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:2px 8px;font-size:11px;line-height:1.55;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base)}
.sg-status-pill[data-tone="fresh"]{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,var(--dsw-alias-border-l1))}
.sg-status-pill[data-tone="stale"]{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,var(--dsw-alias-border-l1))}
.sg-status-pill[data-tone="failed"]{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1))}
.sg-empty{border:1px dashed var(--dsw-alias-border-l2);border-radius:9px;padding:20px 16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.65}
.sg-empty strong{display:block;color:var(--dsw-alias-label-primary);font-size:14px;margin-bottom:3px}
.sg-entry{display:block;width:100%;text-align:left;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:inherit;border-radius:10px;padding:11px 12px;margin-top:8px;font:inherit}
.sg-entry.sg-disabled{opacity:.76;border-style:dashed}
.sg-entry-head{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap}
.sg-entry-title{border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:650;font-size:14px;line-height:1.45;padding:0;text-align:left;cursor:pointer;min-width:0;overflow-wrap:anywhere}
.sg-entry-title:hover{color:var(--dsw-alias-brand-primary);text-decoration:underline}
.sg-entry-name{font-size:12px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow-wrap:anywhere}
.sg-badge{display:inline-flex;align-items:center;border-radius:5px;padding:1px 6px;border:1px solid var(--dsw-alias-border-l2);font-size:11px;line-height:1.65;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.sg-badge[data-status="fresh"]{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 50%,var(--dsw-alias-border-l2))}
.sg-badge[data-status="stale"]{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-border-l2))}
.sg-badge[data-status="failed"]{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,var(--dsw-alias-border-l2))}
.sg-badge[data-status="pending"]{color:var(--dsw-alias-label-secondary)}
.sg-badge[data-status="disabled"]{border-style:dashed}
.sg-badge[data-status="override"]{color:var(--dsw-alias-state-warn-primary);border-style:dashed;white-space:normal}
.sg-entry-summary{margin:5px 0 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.sg-entry-summary.sg-muted{color:var(--dsw-alias-label-secondary)}
.sg-entry-error{margin:5px 0 0;font-size:12px;color:var(--dsw-alias-state-error-primary);line-height:1.55}
.sg-entry-desc{margin:5px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sg-entry-footer{display:flex;gap:6px 12px;flex-wrap:wrap;align-items:center;margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.sg-tags{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px}
.sg-tag{border:1px solid transparent;border-radius:5px;padding:2px 6px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:1.55;cursor:pointer}
.sg-tag:hover{border-color:var(--dsw-alias-brand-primary)}
.sg-tag[aria-pressed="true"]{border-color:var(--dsw-alias-brand-primary);font-weight:650}
.sg-tag-static{border:1px solid transparent;border-radius:5px;padding:2px 7px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,var(--dsw-alias-bg-layer-1));font-size:12px;line-height:1.55}
.sg-job{margin:0 0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:10px 12px;background:var(--dsw-alias-bg-base);font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.55}
.sg-job-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.sg-job-title{font-weight:650;color:var(--dsw-alias-label-primary)}
.sg-progress{height:6px;border-radius:99px;background:var(--dsw-alias-border-l1);overflow:hidden;margin:8px 0}
.sg-progress-fill{height:100%;background:var(--dsw-alias-brand-primary);border-radius:99px;transition:width .2s}
.sg-job code,.sg-locator{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;overflow-wrap:anywhere}
.sg-job details{margin-top:7px}
.sg-job summary{cursor:pointer;color:var(--dsw-alias-label-primary);outline-offset:3px}
.sg-job ul{margin:5px 0 0;padding-left:18px}
.sg-backdrop{position:fixed;inset:0;z-index:1000;background:color-mix(in srgb,var(--dsw-alias-label-primary) 26%,transparent);display:flex;align-items:center;justify-content:center;padding:24px}
.sg-modal{width:min(720px,100%);max-height:min(88vh,900px);overflow:auto;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:20px 22px;box-shadow:0 14px 44px color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent)}
.sg-modal.sg-modal-wide{width:min(860px,100%)}
.sg-modal:focus{outline:none}
.sg-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:10px}
.sg-modal-title{margin:0;font-size:19px;line-height:1.4;overflow-wrap:anywhere}
.sg-modal-sub{margin:4px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;overflow-wrap:anywhere}
.sg-section{margin-top:15px}
.sg-section h3{margin:0 0 6px;font-size:13px;color:var(--dsw-alias-label-secondary);font-weight:650}
.sg-section p{margin:0;font-size:13px;line-height:1.7}
.sg-list{margin:0;padding-left:20px;font-size:13px;line-height:1.7;overflow-wrap:anywhere}
.sg-list li+li{margin-top:3px}
.sg-example{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:10px 12px;margin-top:8px;background:var(--dsw-alias-bg-base)}
.sg-example p{margin:0 0 8px;font-size:13px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.sg-divider{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:16px 0 0}
.sg-original-text{margin:10px 0 0;padding:12px;border-radius:8px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);font:12px/1.65 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:50vh;overflow:auto}
.sg-json-text{margin:8px 0 0;padding:12px;border-radius:8px;font:12px/1.65 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:54vh;overflow:auto;background:var(--dsw-alias-bg-base)}
.sg-confirm-text{font-size:13px;line-height:1.7;margin:8px 0 16px;white-space:pre-wrap}
.sg-modal-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:16px}
.sg-inline-feedback{margin-left:6px;color:var(--dsw-alias-state-success-primary);font-size:11px}
.sg-inline-error{margin-left:6px;color:var(--dsw-alias-state-error-primary);font-size:11px}
.sg-loading{padding:40px 16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px}
.sg-muted{color:var(--dsw-alias-label-secondary)}
.sg-copy-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}
.sg-link{color:var(--dsw-alias-brand-primary);text-decoration:underline;background:transparent;border:0;padding:0;font:inherit;cursor:pointer}
@media (max-width:700px){.sg-container{padding:16px 14px 36px}.sg-page-header{gap:14px}.sg-block-head{padding:14px 13px 11px}.sg-block-body{padding:12px 13px 14px}.sg-modal{padding:16px}.sg-backdrop{padding:10px}}
`

    function cx(...items) {
      return items.filter(Boolean).join(' ')
    }

    function formatTime(iso) {
      if (!iso) return '尚未成功更新'
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return iso
      try {
        return date.toLocaleString('zh-CN', { hour12: false })
      } catch {
        return iso
      }
    }

    function selectionValue(selection) {
      return selection ? JSON.stringify({ provider: selection.provider, model: selection.model }) : ''
    }

    function parseSelection(value) {
      if (!value) return null
      try {
        const parsed = JSON.parse(value)
        if (parsed && typeof parsed.provider === 'string' && typeof parsed.model === 'string') {
          return { provider: parsed.provider, model: parsed.model }
        }
      } catch {
        // A malformed option value is treated as no override.
      }
      return ''
    }

    function statusTone(status) {
      return status === 'pending' ? 'pending' : status
    }

    function statusText(entry) {
      if (entry.status === 'fresh') return '最新'
      if (entry.status === 'stale') return '已过期'
      if (entry.status === 'failed') return entry.hasCard ? '更新失败' : '生成失败'
      return '待生成'
    }

    function jobStatusText(job) {
      if (job.status === 'running') return '正在运行'
      if (job.status === 'succeeded') return job.total === 0 ? '已是最新' : '更新完成'
      if (job.status === 'completed-with-errors') return '已完成，但有失败'
      if (job.status === 'cancelled') return '已取消'
      if (job.status === 'interrupted') return '已中断'
      return job.status
    }

    async function callApp(op, args = {}) {
      let response
      try {
        response = await fetch(API_PATH, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ op, args }),
        })
      } catch {
        return { ok: false, error: { code: 'NETWORK_ERROR', message: '无法连接 DSH，请稍后重试。' } }
      }
      let data
      try {
        data = await response.json()
      } catch {
        return { ok: false, error: { code: 'NETWORK_ERROR', message: 'DSH 返回了无法识别的响应，请稍后重试。' } }
      }
      if (data && typeof data === 'object' && typeof data.ok === 'boolean') return data
      return { ok: false, error: { code: 'NETWORK_ERROR', message: 'DSH 返回了无法识别的响应，请稍后重试。' } }
    }

    async function writeClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the selection-based copy path.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        area.style.pointerEvents = 'none'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' && document.execCommand('copy')
        area.remove()
        return ok === true
      } catch {
        return false
      }
    }

    function SidebarIcon({ size }) {
      const edge = size || 16
      return h('svg', {
        viewBox: '0 0 16 16',
        width: edge,
        height: edge,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.25,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        'data-dsh-panel-entry': PANEL_ID,
      },
      h('path', { d: 'M8 3.3C6.7 2.3 4.8 2.1 2.9 2.3v10.3c1.9-.2 3.8 0 5.1.9 1.3-.9 3.2-1.1 5.1-.9V2.3C11.2 2.1 9.3 2.3 8 3.3Z' }),
      h('path', { d: 'M8 3.4v10.1' }),
      h('path', { d: 'M10.8 7.2c.7.8 1.3 1.2 2.1 1.3-.8.1-1.4.5-2.1 1.3-.2-.8-.4-1.1-1-1.3.6-.2.8-.5 1-1.3ZM10.5 2.7l.4 1 .9.4-.9.4-.4 1-.4-1-.9-.4.9-.4.4-1Z', strokeWidth: 0.9 }))
    }

    const modalStack = []

    function syncModalLayer(fallbackPage) {
      const page = modalStack.length > 0 ? modalStack[modalStack.length - 1].page : fallbackPage
      const content = page
        ? [...page.children].find((child) => child.classList && child.classList.contains('sg-container')) || null
        : null
      if (content) {
        if (modalStack.length > 0) {
          content.setAttribute('inert', '')
          content.setAttribute('aria-hidden', 'true')
        } else {
          content.removeAttribute('inert')
          content.removeAttribute('aria-hidden')
        }
      }
      for (const entry of modalStack) {
        if (!entry.backdrop) continue
        const isTop = entry === modalStack[modalStack.length - 1]
        if (isTop) {
          entry.backdrop.removeAttribute('inert')
          entry.backdrop.removeAttribute('aria-hidden')
        } else {
          entry.backdrop.setAttribute('inert', '')
          entry.backdrop.setAttribute('aria-hidden', 'true')
        }
      }
    }

    function Modal({ title, subtitle, onClose, children, wide, labelId, notice }) {
      const dialogRef = useRef(null)
      const backdropRef = useRef(null)
      const tokenRef = useRef(null)
      if (!tokenRef.current) tokenRef.current = {}
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        const dialog = dialogRef.current
        const token = tokenRef.current
        const previous = document.activeElement
        if (dialog && typeof dialog.focus === 'function') dialog.focus()
        const entry = {
          token,
          dialog,
          backdrop: backdropRef.current,
          page: dialog ? dialog.closest('.sg-page') : null,
        }
        modalStack.push(entry)
        syncModalLayer()
        const onKey = (event) => {
          if (modalStack[modalStack.length - 1]?.token !== token) return
          if (event.key === 'Escape') {
            event.preventDefault()
            closeRef.current()
            return
          }
          if (event.key === 'Tab') {
            const focusable = [...dialog.querySelectorAll(
              'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )]
            if (focusable.length === 0) {
              event.preventDefault()
              dialog.focus()
              return
            }
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            const active = document.activeElement
            if (event.shiftKey && (active === first || !dialog.contains(active))) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
              event.preventDefault()
              first.focus()
            }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          const index = modalStack.findIndex((item) => item.token === token)
          if (index >= 0) modalStack.splice(index, 1)
          syncModalLayer(entry.page)
          if (previous && typeof previous.focus === 'function') {
            try { previous.focus() } catch { /* element may be gone */ }
          }
        }
      }, [])
      return h('div', {
        ref: backdropRef,
        className: 'sg-backdrop',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) closeRef.current()
        },
      }, h('section', {
        ref: dialogRef,
        className: cx('sg-modal', wide && 'sg-modal-wide'),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': labelId || undefined,
        'aria-label': labelId ? undefined : title,
        tabIndex: -1,
      },
      h('div', { className: 'sg-modal-head' },
        h('div', null,
          h('h2', { className: 'sg-modal-title', id: labelId }, title),
          subtitle ? h('p', { className: 'sg-modal-sub' }, subtitle) : null,
        ),
        h('button', { type: 'button', className: 'sg-button sg-button-small', onClick: onClose }, '关闭'),
      ),
      notice ? h('div', {
        className: `sg-modal-notice sg-notice-${notice.kind}`,
        role: notice.kind === 'error' ? 'alert' : 'status',
        'aria-live': 'polite',
      }, notice.message) : null,
      children))
    }

    function SkillGuidePage() {
      const emptyQuery = { search: '', tags: [], sources: [], showDisabled: false, workspaceId: null }
      const [query, setQuery] = useState(emptyQuery)
      const queryRef = useRef(query)
      const [data, setData] = useState(null)
      const dataRef = useRef(null)
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [detail, setDetail] = useState(null)
      const [jsonView, setJsonView] = useState(null)
      const [originalView, setOriginalView] = useState(null)
      const [confirmAction, setConfirmAction] = useState(null)
      const [busyAction, setBusyAction] = useState(null)
      const [copiedKey, setCopiedKey] = useState(null)
      const [copyErrorKey, setCopyErrorKey] = useState(null)
      const requestSeq = useRef(0)
      const noticeSeq = useRef(0)
      const copyTimer = useRef(null)
      const queryKey = JSON.stringify(query)

      useEffect(() => {
        queryRef.current = query
      }, [query])

      const notify = useCallback((message, kind = 'info') => {
        noticeSeq.current += 1
        setNotice({ id: noticeSeq.current, kind, message })
      }, [])

      const loadView = useCallback(async (q, options = {}) => {
        const own = ++requestSeq.current
        if (!options.quiet) setRefreshing(true)
        if (!dataRef.current) setLoading(true)
        const result = await callApp('get-view', {
          workspaceId: q.workspaceId ?? null,
          search: q.search || '',
          tags: q.tags || [],
          sources: q.sources || [],
          showDisabled: q.showDisabled === true,
        })
        if (own !== requestSeq.current) return result
        setRefreshing(false)
        setLoading(false)
        if (result && result.ok) {
          dataRef.current = result
          setData(result)
          setError(null)
        } else {
          const failure = result?.error || { code: 'INTERNAL_ERROR', message: '无法读取导读数据。' }
          if (failure.code === 'WORKSPACE_UNKNOWN' && q.workspaceId) {
            setQuery((previous) => ({ ...previous, workspaceId: null }))
            notify(failure.message, 'error')
          }
          if (failure.code === 'DATA_CORRUPT' || failure.code === 'UNSUPPORTED_SCHEMA' || failure.code === 'DATA_READ_FAILED' || failure.details?.canRebuild) {
            dataRef.current = null
            setData(null)
          }
          setError(failure)
        }
        return result
      }, [notify])

      useEffect(() => {
        const handle = setTimeout(() => { void loadView(query) }, 40)
        return () => clearTimeout(handle)
      }, [queryKey, loadView])

      useEffect(() => {
        if (!notice || notice.kind === 'error') return undefined
        const handle = setTimeout(() => {
          setNotice((current) => (current && current.id === notice.id ? null : current))
        }, 4600)
        return () => clearTimeout(handle)
      }, [notice])

      useEffect(() => {
        const onFocus = () => { void loadView(queryRef.current, { quiet: true }) }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [loadView])

      const activeJobKey = useMemo(() => {
        if (!data) return ''
        const ids = []
        if (data.blocks?.global?.job?.status === 'running') ids.push(data.blocks.global.job.id)
        if (data.blocks?.workspace?.job?.status === 'running') ids.push(data.blocks.workspace.job.id)
        return ids.join('|')
      }, [data])

      useEffect(() => {
        if (!activeJobKey) return undefined
        const handle = setInterval(() => { void loadView(queryRef.current, { quiet: true }) }, 420)
        return () => clearInterval(handle)
      }, [activeJobKey, loadView])

      useEffect(() => {
        if (!detail || !data) return
        if (detail.block === 'workspace' && detail.workspaceId && data.workspace?.id !== detail.workspaceId) {
          setDetail(null)
        }
      }, [data?.workspace?.id, detail])

      useEffect(() => () => {
        if (copyTimer.current) clearTimeout(copyTimer.current)
      }, [])

      function updateQuery(patch) {
        setQuery((previous) => {
          const next = { ...previous, ...patch }
          queryRef.current = next
          return next
        })
      }

      function clearFilters() {
        updateQuery({ search: '', tags: [], sources: [] })
      }

      function toggleTag(tag) {
        const present = query.tags.includes(tag)
        updateQuery({ tags: present ? query.tags.filter((item) => item !== tag) : [...query.tags, tag] })
      }

      function toggleSource(value) {
        const present = query.sources.includes(value)
        updateQuery({ sources: present ? query.sources.filter((item) => item !== value) : [...query.sources, value] })
      }

      async function copyText(text, key, successMessage) {
        const ok = await writeClipboard(text)
        if (!ok) {
          setCopiedKey(null)
          setCopyErrorKey(key)
          notify('复制失败，请手动选择文本后复制。', 'error')
          return false
        }
        setCopyErrorKey(null)
        notify(successMessage || '已复制。', 'success')
        setCopiedKey(key)
        if (copyTimer.current) clearTimeout(copyTimer.current)
        copyTimer.current = setTimeout(() => { setCopiedKey((current) => current === key ? null : current) }, 2600)
        return true
      }

      async function startUpdate(block, mode, skillName) {
        if (!data) return
        if (!data.model.effective.available) {
          notify(data.model.effective.error || '当前摘要模型不可用，无法开始更新。', 'error')
          return
        }
        const workspaceId = block === 'workspace' ? data.workspace?.id : null
        if (block === 'workspace' && !workspaceId) {
          notify('请先选择一个 DSH 已登记的工作区。', 'error')
          return
        }
        setBusyAction(mode === 'single' ? `single:${skillName}` : mode)
        const result = await callApp('start-update', { block, workspaceId, mode, skillName: skillName || null })
        setBusyAction(null)
        if (!result.ok) {
          notify(result.error?.message || '无法开始更新。', 'error')
          await loadView(queryRef.current, { quiet: true })
          return
        }
        setConfirmAction(null)
        if (result.job && result.job.total === 0) notify('没有需要更新的条目，已是最新。', 'info')
        else notify('已开始更新。', 'info')
        await loadView(queryRef.current, { quiet: true })
      }

      async function cancelJob(jobId) {
        setBusyAction('cancel')
        const result = await callApp('cancel-job', { jobId })
        setBusyAction(null)
        if (!result.ok) notify(result.error?.message || '取消任务失败。', 'error')
        else notify('已请求取消任务。', 'info')
        await loadView(queryRef.current, { quiet: true })
      }

      async function changeSummaryModel(event) {
        const raw = event.target.value
        const selection = parseSelection(raw)
        if (selection === '') {
          notify('摘要模型选择无效。', 'error')
          return
        }
        setBusyAction('model')
        const result = await callApp('set-summary-model', { selection })
        setBusyAction(null)
        if (!result.ok) notify(result.error?.message || '无法保存摘要模型选择。', 'error')
        else notify('摘要模型选择已保存；相关条目会在本地重验后标为过期，下一次更新才会调用新模型。', 'success')
        await loadView(queryRef.current, { quiet: true })
      }

      async function showJson() {
        setBusyAction('show-json')
        const result = await callApp('get-raw-json', {})
        setBusyAction(null)
        if (!result.ok) {
          notify(result.error?.message || '无法读取 JSON。', 'error')
          return
        }
        setJsonView({ text: result.text, path: result.path })
      }

      async function exportJson() {
        setBusyAction('export-json')
        const result = await callApp('export-json', {})
        setBusyAction(null)
        if (!result.ok) {
          notify(result.error?.message || '无法导出 JSON。', 'error')
          return
        }
        try {
          const blob = new Blob([result.text], { type: result.mimeType || 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = result.filename || 'skill-guide.json'
          link.style.display = 'none'
          document.body.appendChild(link)
          link.click()
          link.remove()
          setTimeout(() => {
            try { URL.revokeObjectURL(url) } catch { /* nothing to release */ }
          }, 0)
          notify(`已生成 ${result.filename || 'skill-guide.json'} 下载。`, 'success')
        } catch {
          notify('导出失败：浏览器无法创建可保存的文件。', 'error')
        }
      }

      async function openOriginal(entry) {
        if (!data) return
        setBusyAction(`original:${entry.name}`)
        const result = await callApp('open-original', {
          block: entry.block,
          workspaceId: entry.block === 'workspace' ? data.workspace?.id : null,
          name: entry.name,
        })
        setBusyAction(null)
        if (!result.ok) {
          notify(result.error?.message || '原文入口已失效。', 'error')
          return
        }
        if (result.kind === 'url') {
          setOriginalView({
            kind: 'url',
            url: result.url,
            name: result.name,
            locator: result.locator,
            description: result.description,
          })
          return
        }
        if (result.kind === 'text') {
          setOriginalView({
            kind: 'text',
            name: result.name,
            text: result.text,
            locator: result.locator,
            description: result.description,
          })
          return
        }
        setOriginalView({
          kind: 'unavailable',
          name: result.name,
          reason: result.reason,
          locator: result.locator,
          description: result.description,
        })
      }

      function openDetail(entry) {
        setCopiedKey(null)
        setCopyErrorKey(null)
        setNotice(null)
        setDetail({
          block: entry.block,
          workspaceId: entry.block === 'workspace' ? data?.workspace?.id : null,
          name: entry.name,
          entry,
        })
      }

      const detailEntry = detail
        ? ((data?.blocks?.[detail.block]?.entries || []).find((entry) => entry.name === detail.name) || detail.entry)
        : null

      const model = data?.model
      const modelBusy = busyAction === 'model' || Boolean(activeJobKey)
      const selectedWorkspaceId = data?.workspace?.id || ''
      const currentSelection = model?.selection || null
      const modelSelectValue = currentSelection ? selectionValue(currentSelection) : ''
      const selectionMissingFromOptions = currentSelection && model
        && !model.options.some((option) => option.provider === currentSelection.provider && option.model === currentSelection.model)
      const hasFilter = Boolean(query.search.trim() || query.tags.length || query.sources.length)
      const isCorrupt = error && (error.code === 'DATA_CORRUPT' || error.code === 'UNSUPPORTED_SCHEMA' || error.code === 'DATA_READ_FAILED' || error.details?.canRebuild)

      function renderJob(job) {
        if (!job) return null
        const running = job.status === 'running'
        const width = job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : (job.status === 'succeeded' ? 100 : 0)
        const failedEntries = job.entries.filter((entry) => entry.state === 'failed')
        return h('div', { className: 'sg-job', role: 'status', 'aria-live': 'polite' },
          h('div', { className: 'sg-job-head' },
            h('span', { className: 'sg-job-title' }, `${jobStatusText(job)} · 已完成 ${job.completed} / ${job.total}`),
            running ? h('button', {
              type: 'button',
              className: 'sg-button sg-button-small',
              disabled: busyAction === 'cancel',
              onClick: () => cancelJob(job.id),
            }, '取消任务') : null,
          ),
          h('div', {
            className: 'sg-progress',
            role: 'progressbar',
            'aria-label': '更新进度',
            'aria-valuemin': 0,
            'aria-valuemax': job.total,
            'aria-valuenow': job.completed,
          }, h('div', { className: 'sg-progress-fill', style: { width: `${width}%` } })),
          job.currentSkill ? h('div', null, '正在处理：', h('code', null, job.currentSkill)) : null,
          job.status === 'cancelled' ? h('div', null, `已保留成功提交的结果；跳过 ${job.skipped} 条未完成条目。`) : null,
          job.status === 'interrupted' ? h('div', null, '任务未完成，未成功的条目不会写成成功；下一次更新会继续处理仍待生成、过期或失败的条目。') : null,
          job.status === 'completed-with-errors' && job.error ? h('div', { role: 'alert' }, job.error) : null,
          failedEntries.length > 0 ? h('details', null,
            h('summary', null, `查看 ${failedEntries.length} 条失败详情`),
            h('ul', null, failedEntries.map((entry) => h('li', { key: entry.name },
              h('code', null, entry.name), '：', entry.error || '生成失败。'))),
          ) : null,
        )
      }

      function renderEntry(entry) {
        const title = entry.titleZh || entry.name
        const noCard = !entry.hasCard
        return h('article', {
          key: `${entry.block}:${entry.name}`,
          className: cx('sg-entry', entry.disabled && 'sg-disabled'),
          'data-entry-name': entry.name,
          'data-entry-status': entry.status,
        },
        h('div', { className: 'sg-entry-head' },
          h('button', { type: 'button', className: 'sg-entry-title', onClick: () => openDetail(entry) }, title),
          h('span', { className: 'sg-badge', 'data-status': statusTone(entry.status) }, statusText(entry)),
          entry.disabled ? h('span', { className: 'sg-badge', 'data-status': 'disabled' }, '已停用') : null,
          entry.overridden ? h('span', { className: 'sg-badge', 'data-status': 'override' }, '本工作区已被项目版覆盖') : null,
        ),
        entry.titleZh ? h('div', { className: 'sg-entry-name' }, entry.name) : null,
        entry.summary ? h('p', { className: 'sg-entry-summary' }, entry.summary)
          : h('p', { className: 'sg-entry-summary sg-muted' },
            entry.status === 'pending' ? '还没有中文导读，点击「更新」后生成。' : '生成尚未成功，尚未得到有效导读。'),
        entry.status === 'failed' && entry.error ? h('p', { className: 'sg-entry-error' }, entry.error) : null,
        entry.status === 'pending' && entry.originalDescription ? h('p', { className: 'sg-entry-desc' }, entry.originalDescription) : null,
        entry.tags.length > 0 ? h('div', { className: 'sg-tags' },
          entry.tags.map((tag) => h('button', {
            key: tag,
            type: 'button',
            className: 'sg-tag',
            'aria-pressed': query.tags.includes(tag),
            onClick: (event) => { event.stopPropagation(); toggleTag(tag) },
          }, tag))) : null,
        h('div', { className: 'sg-entry-footer' },
          h('span', null, `来源：${entry.sourceLabel}`),
          h('span', null, noCard ? statusText(entry) : `原名为 ${entry.name}`),
        ))
      }

      function renderBlock(block, index) {
        if (!block) return null
        const job = block.job
        const running = job?.status === 'running'
        const workspaceMissing = block.key === 'workspace' && !data.workspace
        const modelUnavailable = !model.effective.available
        const emptyBlock = block.totalCount === 0
        const nothingObserved = block.observedCount === 0 && block.warnings.length > 0
        const disabledReason = running
          ? '这一块已有任务正在运行，请等待完成或先取消。'
          : modelUnavailable
            ? (model.effective.error || '当前摘要模型不可用，已禁止生成。')
            : workspaceMissing
              ? '请先选择一个 DSH 已登记的工作区。'
              : nothingObserved
                ? '盘点不完整，当前没有可确认的 skill；请恢复来源后重试。'
                : emptyBlock
                  ? '这一块目前没有可更新的 skill。'
                  : null
        const actionDisabled = Boolean(disabledReason || busyAction)
        const matchLine = hasFilter
          ? `命中 ${block.matchCount} / 当前显示 ${block.visibleTotal} 条`
          : `当前显示 ${block.visibleTotal} 条`
        let emptyContent
        if (workspaceMissing) {
          emptyContent = h('div', { className: 'sg-empty' },
            h('strong', null, '没有已登记的 DSH 工作区'),
            '在 DSH 中登记或打开一个工作区后回来，这里会显示该工作区的项目级 skill。',
          )
        } else if (nothingObserved && block.totalCount === 0) {
          emptyContent = h('div', { className: 'sg-empty' },
            h('strong', null, '当前无法确认这一块的 skill'),
            '盘点不完整，已有记录不会被删除；请恢复来源后重试。',
          )
        } else if (block.totalCount === 0) {
          emptyContent = h('div', { className: 'sg-empty' },
            h('strong', null, '这一块还没有可用 skill'),
            block.key === 'workspace'
              ? '当前工作区还没有 DSH 可见的项目级 skill；也可以先在 DSH 中登记或切换工作区。'
              : 'DSH 的全局 skill 目录目前是空的；安装或启用 skill 后点击「更新」。',
          )
        } else if (block.visibleTotal === 0) {
          emptyContent = h('div', { className: 'sg-empty' },
            h('strong', null, `这里只有 ${block.disabledCount} 个已停用 skill`),
            '打开上方「显示已停用」可以查看它们；停用项默认不打扰。',
          )
        } else if (block.matchCount === 0) {
          emptyContent = h('div', { className: 'sg-empty' },
            h('strong', null, '没有匹配结果'),
            '两块都已应用同一套搜索与筛选。',
            h('div', { className: 'sg-copy-row' },
              h('button', { type: 'button', className: 'sg-button sg-button-small', onClick: clearFilters }, '清除筛选')),
          )
        } else {
          emptyContent = block.entries.map(renderEntry)
        }

        const counts = block.statusCounts || {}
        const pills = []
        if (counts.pending > 0) pills.push(h('span', { key: 'pending', className: 'sg-status-pill', 'data-tone': 'pending' }, `待生成 ${counts.pending}`))
        if (counts.fresh > 0) pills.push(h('span', { key: 'fresh', className: 'sg-status-pill', 'data-tone': 'fresh' }, `最新 ${counts.fresh}`))
        if (counts.stale > 0) pills.push(h('span', { key: 'stale', className: 'sg-status-pill', 'data-tone': 'stale' }, `已过期 ${counts.stale}`))
        if (counts.failed > 0) pills.push(h('span', { key: 'failed', className: 'sg-status-pill', 'data-tone': 'failed' }, `失败 ${counts.failed}`))
        if (block.disabledCount > 0) pills.push(h('span', { key: 'disabled', className: 'sg-status-pill' }, `已停用 ${block.disabledCount}`))

        return h('section', {
          key: block.key,
          className: 'sg-panel sg-block',
          'aria-labelledby': `sg-block-title-${block.key}`,
          'data-block': block.key,
        },
        h('div', { className: 'sg-block-head' },
          h('div', null,
            h('div', { className: 'sg-block-title-row' },
              h('h2', { id: `sg-block-title-${block.key}`, className: 'sg-block-title' }, block.title),
              h('span', { className: 'sg-badge' }, `可用 ${block.availableCount}`),
            ),
            h('p', { className: 'sg-block-sub' },
              block.key === 'workspace' && block.workspace
                ? `${block.workspace.title} · ${block.workspace.path}`
                : block.key === 'global'
                  ? '不依赖当前工作区的 skill（含当前查看作用域）'
                  : '仅当前工作区的项目级 skill',
              ' · 上次成功更新：', formatTime(block.updatedAt)),
          ),
          h('div', { className: 'sg-block-actions' },
            h('button', {
              type: 'button',
              className: 'sg-button sg-button-primary',
              disabled: actionDisabled,
              title: disabledReason || '只补新增、过期和失败的条目；更新范围是整个块，不受当前筛选影响。',
              onClick: () => startUpdate(block.key, 'incremental'),
            }, busyAction === 'incremental' ? '正在提交…' : '更新'),
            h('button', {
              type: 'button',
              className: 'sg-button',
              disabled: actionDisabled,
              title: disabledReason || '重新生成本块全部条目（包括已停用与当前筛掉的条目）。',
              onClick: () => setConfirmAction({ type: 'full', block: block.key }),
            }, '全部重新生成'),
          ),
          h('p', { className: 'sg-update-note' },
            '更新会处理整个所属块，不受搜索、标签、来源或「显示已停用」影响。',
            running ? ' 当前已有任务在运行，完成或取消后可再次更新。' : '',
          ),
        ),
        h('div', { className: 'sg-block-body' },
          block.warnings.map((warning) => h('div', { key: warning, className: 'sg-warning', role: 'status' }, warning)),
          renderJob(job),
          h('p', { className: 'sg-counts' },
            h('span', null, `共 `, h('strong', null, block.totalCount), ' 条'),
            h('span', null, `可用 `, h('strong', null, block.availableCount), ' 条'),
            h('span', null, matchLine),
            refreshing ? h('span', null, '正在刷新…') : null,
          ),
          pills.length > 0 ? h('div', { className: 'sg-status-summary' }, pills) : null,
          emptyContent,
        ))
      }

      function renderDetail(entry) {
        if (!entry) return null
        const noCard = !entry.hasCard
        const blockRunning = data?.blocks?.[entry.block]?.job?.status === 'running'
        const cannotRegenerate = blockRunning || !model.effective.available || Boolean(busyAction)
        const regenerateReason = blockRunning
          ? '这一块已有任务正在运行，请等待完成或先取消。'
          : !model.effective.available ? model.effective.error : null
        const sourceLocator = entry.original?.locator || entry.source?.ref || `${entry.source.kind}:${entry.source.provider}:${entry.name}`
        const sections = [
          ['使用前准备', entry.prepare],
          ['预期结果', entry.outcomes],
          ['注意事项', entry.cautions],
        ]
        return h(Modal, {
          title: entry.titleZh || entry.name,
          subtitle: entry.titleZh ? `原 skill：${entry.name}` : '还没有中文导读',
          onClose: () => setDetail(null),
          wide: true,
          labelId: 'sg-detail-title',
          notice,
        },
        h('div', { className: 'sg-entry-head', style: { marginBottom: 4 } },
          h('span', { className: 'sg-badge', 'data-status': statusTone(entry.status) }, statusText(entry)),
          entry.disabled ? h('span', { className: 'sg-badge', 'data-status': 'disabled' }, '已停用') : null,
          entry.overridden ? h('span', { className: 'sg-badge', 'data-status': 'override' }, '本工作区已被项目版覆盖') : null,
        ),
        entry.summary ? h('p', { className: 'sg-entry-summary', style: { fontSize: 15, marginTop: 8 } }, entry.summary) : null,
        entry.tags.length > 0 ? h('div', { className: 'sg-tags' },
          entry.tags.map((tag) => h('span', { key: tag, className: 'sg-tag-static' }, tag))) : null,

        entry.status === 'failed' && entry.error ? h('div', { className: 'sg-alert', style: { marginTop: 14 }, role: 'alert' },
          entry.hasCard ? '上一次更新失败，先前的导读仍然保留。' : '这次生成没有成功。',
          h('br'), entry.error) : null,

        noCard ? h('div', { className: 'sg-section' },
          h('p', { className: 'sg-muted' },
            entry.status === 'pending'
              ? '这个 skill 还没有中文导读。可以点击「生成本条中文导读」，或关闭详情后点击所属块的「更新」。'
              : '生成失败后没有可展示的导读字段。请稍后重试，或查看错误原因。'),
        ) : h(React.Fragment, null,
          entry.whenToUse.length > 0 ? h('div', { className: 'sg-section' },
            h('h3', null, '适用场景'),
            h('ul', { className: 'sg-list' }, entry.whenToUse.map((item, index) => h('li', { key: index }, item)))) : null,
          h('div', { className: 'sg-section' },
            h('h3', null, '可以这样开口'),
            entry.askExamples.map((example, index) => h('div', { key: index, className: 'sg-example' },
              h('p', null, example),
              h('div', { className: 'sg-copy-row' },
                h('button', {
                  type: 'button',
                  className: 'sg-button sg-button-small sg-button-primary',
                  'data-copy-example': index,
                  onClick: () => copyText(example, `example:${index}`, '已复制中文请求示例。'),
                }, '复制这句话'),
                copiedKey === `example:${index}` ? h('span', { className: 'sg-inline-feedback', role: 'status' }, '已复制') : null,
                copyErrorKey === `example:${index}` ? h('span', { className: 'sg-inline-error', role: 'alert' }, '复制失败，请手动复制') : null,
              ))),
          ),
          sections.map(([heading, items]) => h('div', { className: 'sg-section', key: heading },
            h('h3', null, heading),
            items.length > 0
              ? h('ul', { className: 'sg-list' }, items.map((item, index) => h('li', { key: index }, item)))
              : h('p', { className: 'sg-muted' }, '原文没有提到额外内容。'))),
        ),

        h('hr', { className: 'sg-divider' }),
        h('div', { className: 'sg-section' },
          h('h3', null, '原文与来源'),
          h('p', null, '原 skill 名：', h('code', null, entry.name)),
          h('p', { style: { marginTop: 4 } }, '原描述：', entry.originalDescription || '（原文没有描述）'),
          h('p', { style: { marginTop: 4 } }, '来源：', entry.sourceLabel),
          h('div', { className: 'sg-copy-row' },
            h('span', { className: 'sg-locator' }, sourceLocator || '（没有来源定位）'),
            entry.original?.available
              ? h('button', {
                  type: 'button',
                  className: 'sg-button sg-button-small',
                  disabled: busyAction === `original:${entry.name}`,
                  onClick: () => openOriginal(entry),
                }, busyAction === `original:${entry.name}` ? '正在打开…' : '原文入口')
              : h('button', {
                  type: 'button',
                  className: 'sg-button sg-button-small',
                  onClick: () => copyText(sourceLocator || `${entry.source.kind}:${entry.source.provider}:${entry.name}`, 'source', '已复制来源标识。'),
                }, '复制来源标识'),
            copiedKey === 'source' ? h('span', { className: 'sg-inline-feedback', role: 'status' }, '已复制') : null,
            copyErrorKey === 'source' ? h('span', { className: 'sg-inline-error', role: 'alert' }, '复制失败，请手动复制') : null,
          ),
          !entry.original?.available ? h('p', { className: 'sg-muted', style: { marginTop: 5 } },
            '这个来源目前没有可打开的原文入口：', entry.original?.reason || '来源没有提供可访问的原文位置。') : null,
        ),

        h('div', { className: 'sg-section' },
          h('button', {
            type: 'button',
            className: 'sg-button sg-button-primary',
            disabled: cannotRegenerate,
            title: regenerateReason || (entry.hasCard
              ? '重新生成这一条；会使用当前生效的摘要模型。'
              : '生成这一条的中文导读；会使用当前生效的摘要模型。'),
            onClick: () => startUpdate(entry.block, 'single', entry.name),
          }, busyAction === `single:${entry.name}` ? '正在提交…' : (entry.hasCard ? '重新生成本条' : '生成本条中文导读')),
          regenerateReason ? h('p', { className: 'sg-muted', style: { marginTop: 5 } }, regenerateReason) : null,
          h('p', { className: 'sg-muted', style: { marginTop: 5 } },
            entry.hasCard
              ? '重新生成本条会使用当前生效的摘要模型，即使这张卡还是最新的。'
              : '生成会使用当前生效的摘要模型。'),
        ))
      }

      function renderConfirm() {
        if (!confirmAction) return null
        if (confirmAction.type === 'full') {
          if (!data) return null
          const block = data.blocks[confirmAction.block]
          const count = block.observedCount ?? block.totalCount
          return h(Modal, {
            title: `确认全部重新生成「${block.title}」`,
            onClose: () => setConfirmAction(null),
            labelId: 'sg-confirm-title',
            notice,
          },
          h('p', { className: 'sg-confirm-text' },
            `将重新生成「${block.title}」当前可观察的全部 ${count} 条 skill（包括已停用和当前搜索／筛选筛掉的条目）。\n本次会使用当前生效的摘要模型：${model.effective.label || '未配置'}。\n\n已经最新的条目也会重做，可能产生额外费用。`),
          h('div', { className: 'sg-modal-actions' },
            h('button', { type: 'button', className: 'sg-button', onClick: () => setConfirmAction(null) }, '取消'),
            h('button', {
              type: 'button',
              className: 'sg-button sg-button-primary',
              disabled: Boolean(busyAction),
              onClick: () => startUpdate(confirmAction.block, 'full'),
            }, busyAction === 'full' ? '正在提交…' : '确认全部重新生成'),
          ))
        }
        return h(Modal, {
          title: '确认重建导读数据',
          onClose: () => setConfirmAction(null),
          labelId: 'sg-confirm-title',
          notice,
        },
        h('p', { className: 'sg-confirm-text' },
          '重建会用一份空的导读数据替换当前数据文件，并清除其中所有已生成的卡片与工作区缓存。此操作无法撤销。\n\n如果你的数据文件已损坏，原文件目前没有被修改；确认后才会替换。'),
        h('div', { className: 'sg-modal-actions' },
          h('button', { type: 'button', className: 'sg-button', onClick: () => setConfirmAction(null) }, '取消，保持原文件'),
          h('button', {
            type: 'button',
            className: 'sg-button sg-button-danger',
            disabled: busyAction === 'rebuild',
            onClick: async () => {
              setBusyAction('rebuild')
              const result = await callApp('rebuild-data', { confirm: true })
              setBusyAction(null)
              if (!result.ok) {
                notify(result.error?.message || '重建失败，原数据保持不变。', 'error')
                return
              }
              setConfirmAction(null)
              setError(null)
              dataRef.current = null
              setData(null)
              notify('已重建为空数据。', 'success')
              await loadView(queryRef.current)
            },
          }, busyAction === 'rebuild' ? '正在重建…' : '确认重建为空数据'),
        ))
      }

      if (loading && !data) {
        return h('div', { className: 'sg-page', 'data-dsh-plugin': 'skill-guide' },
          h('style', null, CSS),
          h('div', { className: 'sg-container' }, h('div', { className: 'sg-loading', role: 'status' }, '正在加载本地技能导读…')))
      }

      if (isCorrupt) {
        return h('div', { className: 'sg-page', 'data-dsh-plugin': 'skill-guide' },
          h('style', null, CSS),
          h('div', { className: 'sg-container' },
            h('header', { className: 'sg-page-header' },
              h('div', null,
                h('h1', { className: 'sg-title' }, '技能导读'),
                h('p', { className: 'sg-subtitle' }, '把已安装的 skill 变成直接可用的中文导读。'),
              ),
            ),
            h('div', { className: 'sg-panel', style: { padding: 20 } },
              h('div', { className: 'sg-alert', role: 'alert' },
                h('strong', null, '导读数据文件当前无法读取，原文件未被修改。'),
                h('br'), error.message),
              h('p', { className: 'sg-muted', style: { lineHeight: 1.7, fontSize: 13 } },
                '插件不会悄悄覆盖损坏的数据。你可以先点「重试」，或在确认后重建为空数据。',
                error.code === 'UNSUPPORTED_SCHEMA' ? ' 当前文件的结构版本高于或不同于本插件支持的版本。' : ''),
              h('div', { className: 'sg-inline-actions', style: { marginTop: 14 } },
                h('button', { type: 'button', className: 'sg-button', onClick: () => loadView(queryRef.current) }, '重试'),
                h('button', {
                  type: 'button',
                  className: 'sg-button sg-button-danger',
                  onClick: () => setConfirmAction({ type: 'rebuild' }),
                }, '重建为空数据…'),
              ),
              data?.dataFile || error?.dataFile ? h('p', { className: 'sg-muted', style: { marginTop: 12, fontSize: 12 } }, '数据文件：', data?.dataFile || error.dataFile) : null,
            ),
          ),
          renderConfirm(),
        )
      }

      if (!data) {
        return h('div', { className: 'sg-page', 'data-dsh-plugin': 'skill-guide' },
          h('style', null, CSS),
          h('div', { className: 'sg-container' },
            h('div', { className: 'sg-panel', style: { padding: 20 } },
              h('div', { className: 'sg-alert', role: 'alert' }, error?.message || '无法读取技能导读。'),
              h('button', { type: 'button', className: 'sg-button', onClick: () => loadView(queryRef.current) }, '重试'),
            ),
          ),
        )
      }

      const selectedIsUnavailableModel = model && !model.effective.available
      const options = model?.options || []

      return h('div', { className: 'sg-page', 'data-dsh-plugin': 'skill-guide' },
        h('style', null, CSS),
        h('div', { className: 'sg-container' },
          h('header', { className: 'sg-page-header' },
            h('div', null,
              h('h1', { className: 'sg-title' }, '技能导读'),
              h('p', { className: 'sg-subtitle' }, '把已安装的 skill 变成可以直接开口用的中文说明。只有你按下更新相关按钮，才会调用 DSH 已配置的摘要模型。'),
            ),
            h('div', { className: 'sg-model-box' },
              h('label', { className: 'sg-label', htmlFor: 'sg-model-select' }, '摘要模型'),
              h('select', {
                id: 'sg-model-select',
                className: 'sg-select',
                value: modelSelectValue,
                disabled: modelBusy,
                onChange: changeSummaryModel,
                title: activeJobKey ? '更新任务进行时不能切换摘要模型。' : '默认跟随 DSH 当前默认模型；也可以选择已配置的其他路由。',
              },
              h('option', { value: '' },
                model?.default ? `跟随 DSH 默认模型 · ${model.default.label}` : '跟随 DSH 默认模型（当前未配置）'),
              selectionMissingFromOptions ? h('option', { value: modelSelectValue },
                `已保存但不可用 · ${currentSelection.provider} / ${currentSelection.model}`) : null,
              options.map((option) => h('option', {
                key: option.key,
                value: selectionValue({ provider: option.provider, model: option.model }),
              }, `${option.label}${model.default && option.provider === model.default.provider && option.model === model.default.model ? '（当前默认）' : ''}`)),
              ),
              h('div', { className: 'sg-model-current' },
                '当前生效：', h('strong', null, model.effective.label || '未配置'),
                model.effective.source === 'override' ? '（已选覆盖）' : '（跟随默认）'),
              activeJobKey ? h('div', { className: 'sg-model-current' }, '更新任务进行时不能切换摘要模型。') : null,
              selectedIsUnavailableModel ? h('div', { className: 'sg-alert', role: 'alert', style: { margin: '4px 0 0', padding: '7px 9px', fontSize: 12 } }, model.effective.error || '当前摘要模型不可用。') : null,
            ),
          ),

          notice ? h('div', { className: `sg-notice sg-notice-${notice.kind}`, role: notice.kind === 'error' ? 'alert' : 'status', 'aria-live': 'polite' },
            h('span', null, notice.message),
            h('button', { type: 'button', className: 'sg-button sg-button-small sg-button-quiet', onClick: () => setNotice(null) }, '关闭'),
          ) : null,

          error && !isCorrupt ? h('div', { className: 'sg-alert', role: 'alert' }, error.message) : null,

          h('section', { className: 'sg-panel sg-toolbar', 'aria-label': '范围、搜索与筛选' },
            h('div', { className: 'sg-toolbar-row' },
              h('div', { className: 'sg-workspace' },
                h('label', { className: 'sg-label', htmlFor: 'sg-workspace-select' }, '查看工作区'),
                h('select', {
                  id: 'sg-workspace-select',
                  className: 'sg-select',
                  value: selectedWorkspaceId,
                  disabled: data.workspaces.length === 0,
                  onChange: (event) => updateQuery({ workspaceId: event.target.value || null }),
                },
                data.workspaces.length === 0 ? h('option', { value: '' }, '没有已登记的工作区') : data.workspaces.map((workspace) =>
                  h('option', { key: workspace.id, value: workspace.id }, `${workspace.title} — ${workspace.path}`)),
                ),
              ),
              h('div', { className: 'sg-grow' },
                h('label', { className: 'sg-label', htmlFor: 'sg-search' }, '搜索'),
                h('input', {
                  id: 'sg-search',
                  className: 'sg-input',
                  type: 'search',
                  value: query.search,
                  placeholder: '搜中文用途、场景、标签，或英文原名与描述',
                  onChange: (event) => updateQuery({ search: event.target.value }),
                }),
              ),
              h('div', { className: 'sg-inline-actions' },
                h('button', {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': query.showDisabled,
                  className: 'sg-switch',
                  onClick: () => updateQuery({ showDisabled: !query.showDisabled }),
                }, h('span', { className: 'sg-switch-dot', 'aria-hidden': 'true' }), '显示已停用'),
                h('button', {
                  type: 'button',
                  className: 'sg-button',
                  disabled: busyAction === 'show-json',
                  onClick: showJson,
                }, '查看 JSON'),
                h('button', {
                  type: 'button',
                  className: 'sg-button',
                  disabled: busyAction === 'export-json',
                  onClick: exportJson,
                }, '导出 JSON'),
              ),
            ),
            h('div', { className: 'sg-scope-bar' },
              h('span', null, '当前查看作用域：', h('strong', null, data.viewingContext.label)),
              h('span', null, data.viewingContext.description),
              h('span', null, ' · 工作区来自 DSH 登记表'),
            ),
            hasFilter ? h('div', { className: 'sg-inline-actions' },
              h('span', { className: 'sg-muted', style: { fontSize: 12 } }, '筛选只影响当前视图，不会缩小更新范围。'),
              h('button', { type: 'button', className: 'sg-button sg-button-small', onClick: clearFilters }, '清除筛选'),
            ) : null,
            (data.facets.tags.length > 0 || data.facets.sources.length > 0) ? h('details', { className: 'sg-filters' },
              h('summary', { className: 'sg-filter-summary' }, '用途标签与来源筛选',
                h('span', null, `已选 ${query.tags.length + query.sources.length} 项 · ${data.facets.tags.length} 个标签 · ${data.facets.sources.length} 个来源`)),
              data.facets.tags.length > 0 ? h('fieldset', { className: 'sg-filter-group' },
                h('legend', null, '用途标签（同一维度多选为「或」）'),
                h('div', { className: 'sg-chips' }, data.facets.tags.map((tag) =>
                  h('button', {
                    key: tag.value,
                    type: 'button',
                    className: 'sg-chip',
                    'aria-pressed': query.tags.includes(tag.value),
                    onClick: () => toggleTag(tag.value),
                  }, tag.label, h('span', { className: 'sg-chip-count' }, tag.count)))),
              ) : null,
              data.facets.sources.length > 0 ? h('fieldset', { className: 'sg-filter-group' },
                h('legend', null, '来源（与用途标签、搜索词之间为「且」）'),
                h('div', { className: 'sg-chips' }, data.facets.sources.map((source) =>
                  h('button', {
                    key: source.value,
                    type: 'button',
                    className: 'sg-chip',
                    'aria-pressed': query.sources.includes(source.value),
                    onClick: () => toggleSource(source.value),
                  }, source.label, h('span', { className: 'sg-chip-count' }, source.count)))),
              ) : null,
            ) : null,
            model.failures.length > 0 ? h('details', { className: 'sg-model-current' },
              h('summary', null, `有 ${model.failures.length} 个模型路由读取失败（不影响其他路由）`),
              h('ul', { className: 'sg-list' }, model.failures.map((failure, index) => h('li', { key: index }, `${failure.name}：${failure.message}`))),
            ) : null,
          ),

          renderBlock(data.blocks.global, 0),
          renderBlock(data.blocks.workspace, 1),

          h('p', { className: 'sg-muted', style: { fontSize: 12, lineHeight: 1.6 } },
            '数据文件：', h('code', { className: 'sg-locator' }, data.dataFile),
            ' · 「查看 JSON」只读显示插件维护的唯一数据文档；手工修改 JSON 不是受支持的输入方式。'),
        ),

        detailEntry ? renderDetail(detailEntry) : null,

        jsonView ? h(Modal, {
          title: '查看 JSON',
          subtitle: jsonView.path,
          onClose: () => setJsonView(null),
          wide: true,
          labelId: 'sg-json-title',
          notice,
        },
        h('div', { className: 'sg-copy-row' },
          h('button', {
            type: 'button',
            className: 'sg-button sg-button-small',
            onClick: () => copyText(jsonView.text, 'json', '已复制 JSON 文本。'),
          }, '复制 JSON'),
          h('span', { className: 'sg-muted', style: { fontSize: 12 } }, '只读视图；插件不提供在这里编辑 JSON。'),
          copiedKey === 'json' ? h('span', { className: 'sg-inline-feedback', role: 'status' }, '已复制') : null,
          copyErrorKey === 'json' ? h('span', { className: 'sg-inline-error', role: 'alert' }, '复制失败，请手动复制') : null,
        ),
        h('pre', { className: 'sg-json-text', tabIndex: 0 }, jsonView.text)) : null,

        originalView ? h(Modal, {
          title: originalView.kind === 'unavailable' ? `原文入口不可用 · ${originalView.name}` : `原文 · ${originalView.name}`,
          subtitle: originalView.locator,
          onClose: () => setOriginalView(null),
          wide: true,
          labelId: 'sg-original-title',
          notice,
        },
        originalView.kind === 'text'
          ? h('p', { className: 'sg-muted', style: { fontSize: 12, lineHeight: 1.6 } }, '以下为 Host 根据当前来源解析后读取的原文，按纯文本显示。')
          : originalView.kind === 'url'
            ? h('p', { className: 'sg-muted', style: { fontSize: 13, lineHeight: 1.7 } },
                '来源提供了可访问的远程地址。点击下面的链接会在新标签页打开原文；如果浏览器拦截了新标签页，也可以复制地址后手工打开。')
          : h('div', { className: 'sg-alert', role: 'alert' }, originalView.reason || '来源没有提供可访问的原文位置。'),
        originalView.kind === 'url' ? h('div', { className: 'sg-copy-row', style: { marginBottom: 4 } },
          h('a', {
            href: originalView.url,
            target: '_blank',
            rel: 'noopener noreferrer',
            className: 'sg-button sg-button-primary',
          }, '在新标签页打开原文'),
        ) : null,
        h('div', { className: 'sg-copy-row' },
          h('span', { className: 'sg-locator' }, originalView.locator || '（没有来源定位）'),
          h('button', {
            type: 'button',
            className: 'sg-button sg-button-small',
            onClick: () => copyText(originalView.locator || '', 'original-locator', '已复制来源标识。'),
          }, '复制来源标识'),
          copiedKey === 'original-locator' ? h('span', { className: 'sg-inline-feedback', role: 'status' }, '已复制') : null,
          copyErrorKey === 'original-locator' ? h('span', { className: 'sg-inline-error', role: 'alert' }, '复制失败，请手动复制') : null,
        ),
        originalView.kind === 'text'
          ? h('pre', { className: 'sg-original-text', tabIndex: 0 }, originalView.text)
          : null) : null,

        renderConfirm(),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const disposers = []
        disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 40,
          label: () => '技能导读',
        }, SidebarIcon)))
        disposers.push(ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, SkillGuidePage)))
        return () => {
          for (const dispose of disposers.splice(0)) {
            try { if (typeof dispose === 'function') dispose() } catch { /* shell may already have disposed it */ }
          }
        }
      },
    }
  },
})
