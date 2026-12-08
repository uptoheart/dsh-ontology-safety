import type { Context } from '@deepseek-ai/cordis'

/**
 * 安全根因面板：侧边栏入口 + 主区 iframe（默认端口 17350，占用时顺延）。
 * 与底座通过 /api/identity 校验，避免误连其它插件端口。
 */

const PLUGIN_ID = 'dsh-ontology-safety'
const PANEL_ID = 'dsh-ontology-safety'
const LABEL = '安全根因'
const ACTIVE_ATTR = 'data-dsh-safety-active'
const EVENT = 'dsh-panel-activate'
const BASE_PORT = 17350
const TRIES = 10

const CSS = `
[data-dsh-safety-entry] {
  display: flex !important; align-items: center !important; gap: 8px !important;
  width: calc(100% - 8px) !important; margin: 2px 4px !important; padding: 6px 10px !important;
  border: none !important; border-radius: 8px !important; background: transparent !important;
  color: var(--dsw-text-secondary, inherit) !important; font: inherit !important;
  font-size: 13px !important; text-align: left !important; cursor: pointer !important;
}
[data-dsh-safety-entry]:hover { background: var(--dsw-hover, rgba(128,128,128,.12)) !important; color: var(--dsw-text-primary, inherit) !important; }
[data-dsh-safety-entry][data-active="true"] { background: var(--dsw-active, rgba(128,128,128,.18)) !important; font-weight: 500 !important; }
[data-dsh-safety-entry] svg { flex: none !important; display: block !important; }
[data-sidebar-collapsed] [data-dsh-safety-entry], [class*="_collapsed"] [data-dsh-safety-entry] {
  width: 36px !important; height: 36px !important; justify-content: center !important; padding: 0 !important; margin: 0 0 12px !important;
}
[data-sidebar-collapsed] [data-dsh-safety-entry] .sf-label, [class*="_collapsed"] [data-dsh-safety-entry] .sf-label { display: none !important; }
[data-dsh-safety-view] { display: none; }
html[data-dsh-safety-active] [data-dsh-safety-view] { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
html[data-dsh-safety-active] [data-pane="conversation"] > *:not([data-dsh-safety-view]),
html[data-dsh-safety-active] [class*="centerCol"] > *:not([data-dsh-safety-view]),
html[data-dsh-safety-active] .dshDesktopConversationSurface > *:not([data-dsh-safety-view]) { display: none !important; }
`

const ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8l5 1.8v4.1c0 3-2.1 5-5 6.3-2.9-1.3-5-3.3-5-6.3V3.6z"/><path d="M5.7 8.1l1.6 1.6 3-3.1"/></svg>'

async function findService(): Promise<string> {
  for (let port = BASE_PORT; port < BASE_PORT + TRIES; port++) {
    const url = `http://127.0.0.1:${port}`
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 1200)
      const res = await fetch(`${url}/api/identity`, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) continue
      const body = await res.json() as { data?: { name?: string } }
      if (body?.data?.name === PLUGIN_ID) return url
    } catch { /* 下一个端口 */ }
  }
  return ''
}

let url = ''
let frameWrap: HTMLDivElement | undefined
let frame: HTMLIFrameElement | undefined
let opened = false

function hostColumn(): HTMLElement | undefined {
  return document.querySelector<HTMLElement>('[data-pane="conversation"], [class*="centerCol"], .dshDesktopConversationSurface') ?? undefined
}

function mountFrame(): void {
  if (frameWrap?.isConnected) return
  const host = hostColumn()
  if (!host) return
  frameWrap = document.createElement('div')
  frameWrap.setAttribute('data-dsh-safety-view', '')
  frameWrap.style.cssText = 'display:flex;flex-direction:column;height:100%;flex:1;overflow:hidden'
  frame = document.createElement('iframe')
  frame.style.cssText = 'width:100%;height:100%;border:0;flex:1;display:block'
  frame.title = LABEL
  if (url) frame.src = url
  frameWrap.appendChild(frame)
  host.appendChild(frameWrap)
}

function close(): void {
  document.documentElement.removeAttribute(ACTIVE_ATTR)
  opened = false
  document.dispatchEvent(new CustomEvent(EVENT, { detail: '' }))
}

function open(): void {
  mountFrame()
  document.documentElement.setAttribute(ACTIVE_ATTR, '')
  opened = true
  if (frame && url && frame.src !== url) frame.src = url
  document.dispatchEvent(new CustomEvent(EVENT, { detail: PLUGIN_ID }))
}

function entryButton(): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('data-dsh-safety-entry', '')
  btn.innerHTML = `<span>${ICON}</span><span class="sf-label">${LABEL}</span>`
  btn.title = LABEL
  btn.addEventListener('click', () => {
    if (opened) { close(); delete btn.dataset.active }
    else { open(); btn.dataset.active = 'true' }
  })
  return btn
}

function mountEntry(): () => void {
  const btn = entryButton()
  let ok = false

  const findColumn = (): HTMLElement | undefined => {
    const selectors = [
      '[data-pane="sidebar"] [class*="sidebarCol"] .dshDesktopUpstreamSidebar .dshDesktopSidebarSurface',
      '[data-pane="sidebar"]', '[class*="sidebarCol"]', '[class*="SidebarCol"]',
      '[class*="sideBar"]', '[class*="SideBar"]', '[class*="leftCol"]',
    ]
    for (const sel of selectors) {
      const el = document.querySelector<HTMLElement>(sel)
      if (el) return el
    }
    return undefined
  }

  const place = (): void => {
    if (document.body.contains(btn)) { ok = true; return }
    const column = findColumn()
    if (!column) return
    const row = column.querySelector('[class*="logoRow"], [class*="headerRow"], [class*="topRow"], [class*="actionBar"]')
    const root = row?.parentElement ?? column.firstElementChild ?? column
    if (!root) return
    const firstBtn = root.querySelector('button, [data-dsh-plugin]')
    if (firstBtn?.nextElementSibling) root.insertBefore(btn, firstBtn.nextElementSibling)
    else root.appendChild(btn)
    ok = true
  }

  place()
  const observer = new MutationObserver(() => { if (!ok || !document.body.contains(btn)) place() })
  observer.observe(document.body, { childList: true, subtree: true })
  const retry = setInterval(() => { if (!ok || !document.body.contains(btn)) place() }, 2000)
  return () => { clearInterval(retry); observer.disconnect(); btn.remove() }
}

function mountOfficial(ctx: Record<string, unknown>): (() => void) | undefined {
  const slots = (ctx['slots'] ?? (typeof ctx.get === 'function' ? (ctx.get as (n: string) => unknown)('slots') : undefined)) as
    | { inject: (k: string, cb: () => unknown) => () => void; register: (o: Record<string, unknown>, c: unknown) => () => void; spec: (k: string) => unknown }
    | undefined
  if (!slots || typeof slots.register !== 'function') return undefined
  const w = window as unknown as Record<string, unknown>
  const React = (w.__dshReact ?? w.React) as { createElement?: (...a: unknown[]) => unknown } | undefined
  const createElement = React?.createElement
  if (!createElement) return undefined
  try {
    if (slots.spec('main') === undefined || slots.spec('sidebar.panellist') === undefined) return undefined
  } catch { return undefined }

  const disposers: Array<() => void> = []
  try {
    disposers.push(slots.inject('main', () => slots.register(
      { name: 'main', key: PANEL_ID },
      () => createElement('div', { 'data-dsh-safety-view': '', style: { display: 'flex', flexDirection: 'column', height: '100%' } },
        createElement('iframe', { src: url, style: { width: '100%', height: '100%', border: 0, flex: 1 }, title: LABEL })),
    )))
    disposers.push(slots.inject('sidebar.panellist', () => slots.register(
      { name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: () => LABEL },
      () => createElement('span', { dangerouslySetInnerHTML: { __html: ICON } }),
    )))
  } catch {
    for (const d of disposers.splice(0)) d()
    return undefined
  }
  return () => { for (const d of disposers.splice(0)) d() }
}

let mounted = false

const PROBE_ROUNDS = 3
const PROBE_INTERVAL_MS = 350

export function apply(ctx: Context): void {
  if (typeof document === 'undefined' || mounted) return
  mounted = true

  void (async () => {
    url = await findService()
    if (!url) console.warn('[dsh-ontology-safety] 未发现插件服务')

    const style = document.createElement('style')
    style.id = 'dsh-ontology-safety-styles'
    style.textContent = CSS
    document.head.appendChild(style)

    const ctxRec = ctx as unknown as Record<string, unknown>

    // 先挂载 legacy 条目作为兜底
    let legacyDisposer: (() => void) | undefined = mountEntry()

    // 官方路径注册 + 升级探测
    let officialDisposer: (() => void) | undefined
    let officialActive = false

    const tryOfficial = (): boolean => {
      const d = mountOfficial(ctxRec)
      if (!d) return false
      officialDisposer = d
      officialActive = true
      if (legacyDisposer) { legacyDisposer(); legacyDisposer = undefined }
      console.info('[dsh-ontology-safety] → legacy removed (official path active)')
      return true
    }

    if (tryOfficial()) console.info('[dsh-ontology-safety] → using OFFICIAL path')
    else console.info('[dsh-ontology-safety] → using LEGACY path (probing official...)')

    let round = 0
    const probe = setInterval(() => {
      if (officialActive) { clearInterval(probe); return }
      round++
      if (tryOfficial()) { clearInterval(probe); return }
      if (round >= PROBE_ROUNDS) clearInterval(probe)
    }, PROBE_INTERVAL_MS)

    const onOther = (event: Event): void => {
      const detail = (event as CustomEvent).detail
      if (detail === PLUGIN_ID || detail === '') return
      if (opened) close()
    }
    document.addEventListener(EVENT, onOther)

    const cleanup = (): void => {
      clearInterval(probe)
      officialDisposer?.()
      legacyDisposer?.()
      document.removeEventListener(EVENT, onOther)
      document.documentElement.removeAttribute(ACTIVE_ATTR)
      mounted = false
    }
    const on = (ctx as unknown as { on?: (e: string, fn: () => void) => void }).on
    if (typeof on === 'function') on('dispose', cleanup)
  })().catch(err => {
    console.error('[dsh-ontology-safety] init failed:', err)
    mounted = false
  })
}
