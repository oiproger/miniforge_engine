import { containerStyle, gridItemStyle } from '../../project-schema/src/hud-layout'
import type { Project, UIElement } from '../../project-schema/src'
import { anchorStyle } from '../../project-schema/src/screens'
import type { GameAPI } from './types'
import type { Input } from './input'
import type { LobbyRoomInfo, LobbyState, MultiplayerMode, NetManager } from './net'

export type Phase = 'menu' | 'playing' | 'paused' | 'results'
export const HTML_WIDGET_GAME_ACTIONS = ['open', 'close', 'back', 'play', 'pause', 'retry'] as const
interface Actions {
  play(): void
  pause(): void
  retry(): void
  reward(): void
  language(): void
  emit(name: string, source?: unknown): void
  setVariable?(key: string, value: unknown): void
  log?(line: string): void
}
export const words: Record<string, Record<string, string>> = {
  en: {
    'menu.play': 'Play',
    'menu.resume': 'Resume',
    'menu.retry': 'Play again',
    'menu.pause': 'Paused',
    'menu.results': 'Results',
    'hud.score': 'Score',
    'hud.time': 'Time',
    'hud.best': 'Best',
    'menu.reward': 'Watch ad · +15 seconds',
    'menu.controls': 'WASD or arrow keys to move. Collect every coin.',
  },
  ru: {
    'menu.play': 'Играть',
    'menu.resume': 'Продолжить',
    'menu.retry': 'Играть снова',
    'menu.pause': 'Пауза',
    'menu.results': 'Результаты',
    'hud.score': 'Счёт',
    'hud.time': 'Время',
    'hud.best': 'Рекорд',
    'menu.reward': 'Реклама · +15 секунд',
    'menu.controls': 'Соберите все монеты. Управление — WASD или стрелки.',
  },
}
export function translate(
  project: Project,
  language: string,
  key: string,
  params: Record<string, unknown> = {},
) {
  const fallback = project.settings.language || 'en'
  const value =
    project.locales[language]?.[key] ??
    words[language]?.[key] ??
    project.locales[fallback]?.[key] ??
    project.locales.en?.[key] ??
    words.en[key] ??
    key
  return value.replace(/\{(\w+)\}/g, (s: string, k: string) => String(params[k] ?? s))
}

export function buildHtmlWidgetSrcdoc(
  frameId: string,
  html: string,
  css = '',
  js = '',
): string {
  const safeId = JSON.stringify(frameId)
  const bridge = `<script>(function(){
  var FRAME_ID=${safeId};
  var listeners=Object.create(null);
  function post(kind,payload){try{window.parent.postMessage({__mfHtml:true,frameId:FRAME_ID,kind:kind,payload:payload},'*');}catch(e){}}
  window.miniforge={
    emit:function(name,data){post('emit',{name:String(name),data:data});},
    action:function(name,data){post('action',{name:String(name),data:data});},
    setVar:function(key,value){post('setVar',{key:String(key),value:value});},
    on:function(name,cb){if(!listeners[name])listeners[name]=[];listeners[name].push(cb);return function(){listeners[name]=(listeners[name]||[]).filter(function(f){return f!==cb;});};}
  };
  ['log','warn','error'].forEach(function(lvl){
    var orig=console[lvl];
    console[lvl]=function(){
      var args=[].slice.call(arguments).map(function(a){try{return typeof a==='object'?JSON.stringify(a):String(a);}catch(e){return String(a);}});
      post('console',{level:lvl,text:args.join(' ')});
      if(orig)orig.apply(console,arguments);
    };
  });
  window.addEventListener('error',function(ev){post('console',{level:'error',text:ev.message||'Script error'});});
  window.addEventListener('unhandledrejection',function(ev){post('console',{level:'error',text:String(ev.reason)});});
  window.addEventListener('message',function(ev){
    if(ev.source!==window.parent)return;
    var d=ev.data;
    if(!d||!d.__mfToHtml)return;
    (listeners[d.name]||[]).forEach(function(fn){try{fn(d.data);}catch(err){post('console',{level:'error',text:String(err)});}});
  });
  document.addEventListener('click',function(ev){
    var t=ev.target&&ev.target.closest?ev.target.closest('[data-event],[data-action]'):null;
    if(!t)return;
    var act=t.getAttribute('data-action');
    if(act){post('action',{name:act,data:t.getAttribute('data-target')||undefined});}
    var evName=t.getAttribute('data-event');
    if(evName){
      var raw=t.getAttribute('data-payload');
      var parsed=raw;
      if(raw){try{parsed=JSON.parse(raw);}catch(e){}}
      post('emit',{name:evName,data:parsed});
    }
  });
})();<\/script>`
  return `<!DOCTYPE html><html style="background:transparent;color-scheme:dark"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;color-scheme:dark;overflow:hidden}${css || ''}</style>${bridge}</head><body style="background:transparent">${html || ''}<script>try{\n${js || ''}\n}catch(e){console.error(e);}<\/script></body></html>`
}

const liveWidgetFields = new Set(['x', 'y', 'width', 'height', 'opacity', 'value', 'max', 'color', 'background', 'text', 'variable', 'visible'])

function widgetLayout(item: UIElement) {
  return {
    ...anchorStyle(item.anchor, item.x, item.y),
    width: Number.isFinite(item.width) ? item.width + '%' : 'auto',
    height: Number.isFinite(item.height) ? item.height + '%' : 'auto',
    opacity: Number.isFinite(item.opacity) ? String(item.opacity) : '',
    ...(item.parentId ? gridItemStyle : {}),
  }
}

export class Overlay {
  host = document.createElement('div')
  private shadow = this.host.attachShadow({ mode: 'open' })
  private panel = document.createElement('section')
  private hud = document.createElement('header')
  private custom = document.createElement('div')
  private mountedLayer = document.createElement('div')
  private mounted = new Map<string, { root: HTMLElement; style?: HTMLStyleElement }>()
  private stats = document.createElement('small')
  private pad = document.createElement('div')
  private stick = document.createElement('i')
  /** v3.2 Lobby QoL: built-in server browser / Create-Join-Ready-Start widget. */
  lobby: LobbyWidget | null = null
  private windows: string[] = []
  private phase?: Phase
  private snapshot?: { score: number; time: number; best: number; lang: string; mode: boolean }
  private variables: Record<string, unknown> = {}
  private labels = new Map<string, HTMLElement>()
  private htmlFrames = new Map<string, HTMLIFrameElement>()
  private onHtmlMessage = (ev: MessageEvent) => {
    const d = ev.data
    if (!d || !d.__mfHtml) return
    const frame = this.htmlFrames.get(String(d.frameId))
    if (!frame || ev.source !== frame.contentWindow) return
    if (d.kind === 'emit' && d.payload?.name) {
      const name = String(d.payload.name)
      this.actions.emit(name, d.payload.data)
      this.actions.emit('ui.widgetEvent', { widgetId: String(d.frameId), name, payload: d.payload.data })
    } else if (d.kind === 'action' && d.payload?.name) {
      const act = String(d.payload.name)
      if (act === 'play') this.actions.play()
      else if (act === 'pause') this.actions.pause()
      else if (act === 'retry') this.actions.retry()
      else if (act === 'close') this.close()
      else if (act === 'back') this.back()
      else if (act === 'open') {
        if (d.payload.data) this.open(String(d.payload.data))
      }
      else this.actions.emit(act, d.payload.data)
    } else if (d.kind === 'console' && typeof d.payload?.text === 'string') {
      const level = d.payload.level === 'warn' || d.payload.level === 'error' ? ' ' + d.payload.level : ''
      this.actions.log?.('[HUD ' + String(d.frameId) + level + '] ' + d.payload.text)
    } else if (d.kind === 'setVar' && d.payload?.key) {
      const key = String(d.payload.key)
      if (['__proto__', 'prototype', 'constructor'].includes(key)) return
      this.variables[key] = d.payload.value
      this.actions.setVariable?.(key, d.payload.value)
      this.actions.emit('ui.var.set', { key, value: d.payload.value, widgetId: String(d.frameId) })
    }
  }
  constructor(
    private project: Project,
    private actions: Actions,
    private input: Input,
    private t: (key: string) => string,
  ) {
    this.host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2'
    const style = document.createElement('style')
    style.textContent = `
[data-ui-id][hidden]{display:none!important}
:host{color:#fff;font:600 15px system-ui,sans-serif}*{box-sizing:border-box}section{pointer-events:auto;position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:12px;text-align:center;background:linear-gradient(180deg,#12272242,#071d218c);padding:20px}section[hidden],header[hidden],.pad[hidden]{display:none}h1{font-size:clamp(28px,6vw,64px);letter-spacing:-.055em;text-shadow:0 2px 24px #182114;margin:0}p{margin:0 0 6px;text-shadow:0 1px 4px #122}button{border:0;cursor:pointer;pointer-events:auto;font:inherit;border-radius:9px;padding:10px 18px;color:#15291b;background:#c3f48a}button:focus-visible{outline:3px solid white}section button+button,header button{background:#22332fe8;color:white}header{position:absolute;top:14px;left:14px;right:14px;display:flex;align-items:center;gap:10px}output{background:#182922d9;color:#ebffbd;border-radius:7px;padding:8px 12px;font-variant-numeric:tabular-nums}header button{margin-left:auto}.pad{display:none;position:absolute;bottom:22px;left:22px;border:1px solid #ffffff80;background:#253b3277;width:100px;height:100px;border-radius:50%;touch-action:none;pointer-events:auto;place-items:center}.pad i{width:40px;height:40px;border-radius:50%;background:#eaffdacc}@media(pointer:coarse){.pad{display:grid}}small{position:absolute;bottom:8px;right:8px;padding:3px 6px;color:white;background:#101c22ad;font:11px monospace}small:empty{display:none}.inventory-entry{padding:6px 8px;border-radius:6px;background:#101b22cc;pointer-events:auto;cursor:pointer}.inventory-entry:hover{background:#1d303ce6}
`
    this.custom.className = 'custom'
    this.custom.style.cssText = 'position:absolute;inset:0'
    this.mountedLayer.className = 'mounted'
    this.mountedLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:4'
    this.pad.className = 'pad'
    this.pad.append(this.stick)
    const move = (e: PointerEvent) => {
      const r = this.pad.getBoundingClientRect()
      const x = (e.clientX - r.left - r.width / 2) / 38,
        y = (e.clientY - r.top - r.height / 2) / 38,
        n = Math.max(1, Math.hypot(x, y))
      input.joystick(x / n, y / n)
      this.stick.style.transform = `translate(${(x / n) * 25}px,${(y / n) * 25}px)`
    }
    this.pad.onpointerdown = (e) => {
      this.pad.setPointerCapture(e.pointerId)
      move(e)
    }
    this.pad.onpointermove = (e) => {
      if (this.pad.hasPointerCapture(e.pointerId)) move(e)
    }
    this.pad.onlostpointercapture = () => {
      input.joystick(0, 0)
      this.stick.style.transform = ''
    }
    this.shadow.append(style, this.hud, this.pad, this.panel, this.custom, this.mountedLayer, this.stats)
    window.addEventListener('message', this.onHtmlMessage)
  }
  private button(text: string, fn: () => void) {
    const el = document.createElement('button')
    el.textContent = text
    el.onclick = fn
    return el
  }
  private phaseScreen() {
    return this.project.screens?.find((s) => s.phase === this.phase)
  }
  current(): string | undefined {
    return this.windows.at(-1) ?? this.phaseScreen()?.id
  }
  open(id: string): boolean {
    if (!this.project.screens?.some((s) => s.id === id && s.phase === 'window')) return false
    if (this.windows.at(-1) === id) return true
    const index = this.windows.indexOf(id)
    if (index >= 0) this.windows.length = index + 1
    else this.windows.push(id)
    this.redraw()
    return true
  }
  back(): boolean {
    if (!this.windows.length) return false
    this.windows.pop()
    this.redraw()
    return true
  }
  close(): boolean {
    if (!this.windows.length) return false
    this.windows = []
    this.redraw()
    return true
  }
  mount(id: string, content: string | HTMLElement, css?: string): HTMLElement {
    this.unmount(id)
    const root = document.createElement('div')
    root.dataset.mountedId = id
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none'
    if (typeof content === 'string') root.innerHTML = content
    else root.append(content)
    let styleEl: HTMLStyleElement | undefined
    if (css) {
      styleEl = document.createElement('style')
      styleEl.textContent = css
      this.shadow.append(styleEl)
    }
    this.mountedLayer.append(root)
    this.mounted.set(id, { root, style: styleEl })
    return root
  }
  unmount(id: string) {
    const entry = this.mounted.get(id)
    if (!entry) return
    entry.root.remove()
    entry.style?.remove()
    this.mounted.delete(id)
  }
  createScreen(
    id: string,
    opts?: {
      name?: string
      phase?: 'menu' | 'playing' | 'paused' | 'results' | 'window'
      background?: string
      modal?: boolean
      backdropBlur?: number
      open?: boolean
    },
  ): string {
    const screenId = id || `screen_${Math.random().toString(36).slice(2, 8)}`
    if (!this.project.screens) this.project.screens = []
    const existing = this.project.screens.find((sc) => sc.id === screenId)
    const phase = opts?.phase ?? 'window'
    if (existing) {
      if (opts?.name !== undefined) existing.name = opts.name
      if (opts?.phase !== undefined) existing.phase = opts.phase
      if (opts?.background !== undefined) existing.background = opts.background
      if (opts?.modal !== undefined) existing.modal = opts.modal
      if (opts?.backdropBlur !== undefined) (existing as any).backdropBlur = opts.backdropBlur
    } else {
      const nextScreen: any = {
        id: screenId,
        name: opts?.name || screenId,
        phase,
        safeArea: true,
        background: opts?.background,
        modal: opts?.modal ?? (phase === 'window' ? false : undefined),
      }
      if (opts?.backdropBlur !== undefined) nextScreen.backdropBlur = opts.backdropBlur
      this.project.screens.push(nextScreen)
    }
    if (opts?.open && phase === 'window') this.open(screenId)
    else this.redraw()
    return screenId
  }
  removeScreen(id: string): boolean {
    if (!this.project.screens) return false
    const idx = this.project.screens.findIndex((sc) => sc.id === id)
    if (idx < 0) return false
    this.project.screens.splice(idx, 1)
    this.project.ui = this.project.ui.filter((u) => u.screen !== id)
    const wi = this.windows.indexOf(id)
    if (wi >= 0) this.windows.splice(wi, 1)
    this.redraw()
    return true
  }
  listScreens() {
    return (this.project.screens || []).map((sc) => ({
      id: sc.id,
      name: sc.name,
      phase: sc.phase,
      modal: sc.modal,
    }))
  }
  createWidget(spec: {
    id?: string
    type: string
    text?: string
    x?: number
    y?: number
    screen?: string
    anchor?: any
    action?: any
    target?: string
    color?: string
    background?: string
    width?: number
    height?: number
    value?: number
    max?: number
    html?: string
    visible?: boolean
    [key: string]: any
  }): string {
    const widgetId = spec.id || `ui_${Math.random().toString(36).slice(2, 8)}`
    const idx = this.project.ui.findIndex((u) => u.id === widgetId)
    const normalizedType = spec.type === 'bar' ? 'progress' : (spec.type || 'label')
    const defaults: Record<string, any> =
      normalizedType === 'button'
        ? { action: 'event', event: 'button.clicked' }
        : normalizedType === 'counter'
          ? { variable: 'score' }
          : normalizedType === 'progress'
            ? { variable: 'health', max: 100, width: 26 }
            : normalizedType === 'panel'
              ? { width: 32, height: 25, background: '#29383c' }
              : normalizedType === 'blur'
                ? { width: 36, height: 28, background: 'rgba(18, 26, 32, 0.35)', backdropBlur: 12, borderRadius: 12, borderColor: 'rgba(255,255,255,0.18)' }
                : normalizedType === 'container'
                  ? { width: 65, height: 50, layout: 'grid', scroll: true, background: '#29383c' }
                  : normalizedType === 'image'
                    ? { width: 16 }
                    : normalizedType === 'html'
                      ? { width: 34, height: 40, interactive: true }
                      : {}
    const widget: UIElement = {
      ...defaults,
      ...spec,
      id: widgetId,
      type: normalizedType,
      text: spec.text ?? '',
      x: Number(spec.x ?? 20),
      y: Number(spec.y ?? 20),
      anchor: spec.anchor ?? 'top-left',
      visible: spec.visible !== false,
    }
    if (idx >= 0) this.project.ui[idx] = { ...this.project.ui[idx], ...widget }
    else this.project.ui.push(widget)
    this.redraw()
    return widgetId
  }
  scriptAPI(readVariable: (name: string) => unknown): GameAPI['ui'] {
    return {
      get: (id) => this.get(id),
      open: (id) => this.open(id),
      close: () => this.close(),
      back: () => this.back(),
      current: () => this.current(),
      isWidgetVisible: (id) => {
        const el = this.get(id)
        return !!el && el.style.display !== 'none'
      },
      setBlur: (id, blurPx) => this.setBlur(id, blurPx),
      setStyle: (id, styles) => this.setStyle(id, styles),
      mount: (id, content, css) => this.mount(id, content, css),
      unmount: (id) => this.unmount(id),
      createScreen: (id, opts) => this.createScreen(id, opts),
      removeScreen: (id) => this.removeScreen(id),
      listScreens: () => this.listScreens(),
      createWidget: (spec) => this.createWidget(spec),
      setPosition: (id, x, y) => this.updateWidget(id, { x, y }),
      setSize: (id, width, height) => this.updateWidget(id, { width, height }),
      setValue: (id, value) => this.updateWidget(id, { value }),
      setProgressMax: (id, max) => this.updateWidget(id, { max }),
      setOpacity: (id, opacity) => this.updateWidget(id, { opacity }),
      setColors: (id, color, background) => this.updateWidget(id, { color, background }),
      bindValue: (id, variable) => this.updateWidget(id, { variable, value: undefined }),
      getValue: (id) => {
        const item = this.project.ui.find((widget) => widget.id === id)
        if (!item) return undefined
        const value = Number.isFinite(item.value) ? item.value : readVariable(item.variable)
        return typeof value === 'number' && Number.isFinite(value) ? value : undefined
      },
      sendEvent: (id, name, data) => this.sendWidgetEvent(id, name, data),
      hasWidget: (id) => this.project.ui.some((item) => item.id === id),
      updateWidget: (id, patch) => this.updateWidget(id, patch),
      removeWidget: (id) => this.removeWidget(id),
      getWidgets: (screenId) => this.getWidgets(screenId),
      setText: (id, text) => this.setText(id, text),
      setHtml: (id, html) => this.setHtml(id, html),
      setVisible: (id, visible) => this.setVisible(id, visible),
    }
  }
  updateWidget(id: string, patch: Record<string, any>): boolean {
    const item = this.project.ui.find((u) => u.id === id)
    if (!item) return false
    const fields = Object.keys(patch).filter((field) =>
      field === 'visible' ? typeof patch.visible === 'boolean' && (item.visible !== false) !== patch.visible
        : !Object.is(item[field], patch[field]),
    )
    if (!fields.length) return true
    if (fields.every((field) => liveWidgetFields.has(field))) {
      for (const field of fields) {
        const value = patch[field]
        if (field === 'color' || field === 'background' || field === 'text' || field === 'variable') {
          if (typeof value === 'string') item[field] = value
          continue
        }
        if (field === 'visible') {
          item.visible = value
          continue
        }
        if (field === 'value' && value === undefined) {
          delete item.value
          continue
        }
        if (!Number.isFinite(value)) continue
        if (field === 'opacity') item.opacity = Math.min(1, Math.max(0, value))
        else if (field === 'max') item.max = value > 0 ? value : 100
        else if (field === 'width' || field === 'height') item[field] = Math.max(0, value)
        else item[field] = value
      }
      const el = this.labels.get(id)
      if (el) {
        if (fields.includes('color')) el.style.color = item.color || 'white'
        if (fields.includes('background')) el.style.background = item.background || (item.type === 'blur' ? 'rgba(18, 26, 32, 0.35)' : '')
        if (fields.some((field) => ['x', 'y', 'width', 'height', 'opacity'].includes(field)))
          Object.assign(el.style, widgetLayout(item))
        if (fields.includes('visible')) {
          el.hidden = item.visible === false
          this.refreshHudVisibility(this.activeWidgets())
        }
        if (fields.includes('text') || fields.includes('variable')) {
          if (el instanceof HTMLImageElement) el.alt = this.t(item.text || '')
          else if (!['container', 'html', 'progress'].includes(item.type)) {
            const text = this.t(item.text || '')
            if (el.textContent !== text && !item.variable) el.textContent = text
          }
        }
        this.updateWidgetValue(item, el, this.variables)
      }
    } else {
      for (const field of fields) item[field] = patch[field]
      if (this.labels.has(id) || fields.includes('screen') || fields.includes('parentId'))
        this.redraw()
    }
    return true
  }
  removeWidget(id: string): boolean {
    const idx = this.project.ui.findIndex((u) => u.id === id)
    if (idx < 0) return false
    this.project.ui.splice(idx, 1)
    this.redraw()
    return true
  }
  getWidgets(screenId?: string): UIElement[] {
    if (!screenId) return [...this.project.ui]
    return this.project.ui.filter((u) => u.screen === screenId)
  }
  setText(id: string, text: string): boolean {
    if (this.updateWidget(id, { text })) return true
    const el = this.get(id)
    if (el) {
      el.textContent = text
      return true
    }
    return false
  }
  setHtml(id: string, html: string): boolean {
    const mounted = this.mounted.get(id)
    if (mounted) {
      if (mounted.root.innerHTML !== html) mounted.root.innerHTML = html
      return true
    }
    const item = this.project.ui.find((u) => u.id === id)
    if (item) {
      if (item.html === html) return true
      item.html = html
      if (item.type === 'html') {
        const frame = this.htmlFrames.get(id)
        if (frame) frame.srcdoc = this.htmlContent(item)
      } else this.updateWidget(id, { text: html })
      return true
    }
    return false
  }
  setVisible(id: string, visible: boolean): boolean {
    if (this.updateWidget(id, { visible })) return true
    const el = this.get(id)
    if (el) {
      el.style.display = visible ? '' : 'none'
      return true
    }
    return false
  }
  private redraw() {
    const state = this.snapshot
    if (state && this.phase)
      this.render(this.phase, state.score, state.time, state.best, state.lang, state.mode)
  }
  private activate(item: UIElement) {
    switch (item.action) {
      case 'open':
        if (item.target) this.open(item.target)
        return
      case 'back':
        this.back()
        return
      case 'close':
        this.close()
        return
      case 'play':
        this.actions.play()
        return
      case 'pause':
        this.actions.pause()
        return
      case 'retry':
        this.actions.retry()
        return
      case 'reward':
        this.actions.reward()
        return
      case 'language':
        this.actions.language()
        return
      case 'input':
        return
      default:
        this.actions.emit(String(item.event || item.id), item.id)
    }
  }
  private bindInput(el: HTMLElement, action: string) {
    const source = (pointer: number) => 'pointer-' + pointer
    el.style.touchAction = 'none'
    el.onpointerdown = (e) => {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      this.input.setVirtual(action, source(e.pointerId), true)
    }
    el.onlostpointercapture =
      el.onpointercancel =
      el.onpointerup =
        (e) => this.input.setVirtual(action, source(e.pointerId), false)
    const key = 'hud-keyboard'
    el.onkeydown = (e) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        this.input.setVirtual(action, key, true)
      }
    }
    el.onkeyup = (e) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        this.input.setVirtual(action, key, false)
      }
    }
    el.onblur = () => this.input.setVirtual(action, key, false)
  }
  render(phase: Phase, score: number, time: number, best: number, lang: string, mode: boolean) {
    if (this.phase !== phase) this.windows = []
    this.phase = phase
    this.snapshot = { score, time, best, lang, mode }
    const active = this.project.screens?.find((s) => s.id === this.current())
    const windowOpen = !!this.windows.length
    const isModalWindow = windowOpen && active?.modal !== false
    this.input.setModal(isModalWindow)
    if (isModalWindow) this.input.releaseVirtual()
    this.host.style.pointerEvents = isModalWindow || phase !== 'playing' ? 'auto' : 'none'
    if (isModalWindow && document.pointerLockElement) document.exitPointerLock()
    this.hud.replaceChildren()
    this.panel.replaceChildren()
    this.custom.replaceChildren()
    this.labels.clear()
    this.htmlFrames.clear()
    const items = this.activeWidgets()
    this.refreshHudVisibility(items)
    this.custom.style.background = active?.background || (isModalWindow ? '#152024dc' : 'transparent')
    const screenBlur = Number((active as any)?.backdropBlur ?? 0)
    this.custom.style.backdropFilter = screenBlur > 0 ? `blur(${screenBlur}px)` : ''
    ;(this.custom.style as any).webkitBackdropFilter = screenBlur > 0 ? `blur(${screenBlur}px)` : ''
    this.custom.style.pointerEvents = phase === 'playing' && !isModalWindow ? 'none' : 'auto'
    const safe = active?.safeArea !== false
    this.custom.style.inset = safe
      ? 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)'
      : '0'
    this.pad.hidden = isModalWindow || phase !== 'playing'
    const label = document.createElement('output')
    label.dataset.role = 'score'
    if (mode) this.hud.append(label)
    this.hud.append(this.button('Ⅱ', this.actions.pause))
    this.hud.lastElementChild?.setAttribute('aria-label', this.t('menu.pause'))
    if (phase !== 'playing') {
      const h = document.createElement('h1')
      h.textContent =
        phase === 'menu' ? this.project.name : this.t(phase === 'paused' ? 'menu.pause' : 'menu.results')
      const p = document.createElement('p')
      p.textContent =
        phase === 'menu' && mode
          ? this.t('menu.controls')
          : phase === 'results'
            ? `${this.t('hud.score')} ${score}   ·   ${this.t('hud.best')} ${best}`
            : ''
      this.panel.append(
        h,
        p,
        this.button(
          this.t(phase === 'results' ? 'menu.retry' : phase === 'paused' ? 'menu.resume' : 'menu.play'),
          phase === 'results' ? this.actions.retry : this.actions.play,
        ),
      )
      if (phase === 'results' && mode && time === 0)
        this.panel.append(this.button(this.t('menu.reward'), this.actions.reward))
      this.panel.append(this.button(lang.toUpperCase(), this.actions.language))
    }
    const ordered = [...items.filter((i) => !i.parentId), ...items.filter((i) => i.parentId)]
    for (const item of ordered) {
      const parent = item.parentId ? this.labels.get(item.parentId) : this.custom
      if (!parent) continue
      const el =
        item.type === 'button'
          ? this.button(this.t(item.text), () => this.activate(item))
          : document.createElement(
              item.type === 'image' ? 'img' : item.type === 'progress' ? 'progress' : 'div',
            )
      if (item.type === 'html') {
        el.textContent = ''
        const iframe = document.createElement('iframe')
        iframe.setAttribute('sandbox', 'allow-scripts')
        iframe.style.cssText = 'width:100%;height:100%;border:0;background:transparent;color-scheme:dark;display:block;'
        iframe.setAttribute('allowtransparency', 'true')
        iframe.srcdoc = this.htmlContent(item)
        el.append(iframe)
        this.htmlFrames.set(item.id, iframe)
      } else if (el instanceof HTMLImageElement) {
        el.src = this.project.assets.find((a) => a.id === item.asset)?.data || ''
        el.alt = this.t(item.text || '')
      } else if (item.type !== 'progress') el.textContent = this.t(item.text || '')
      el.dataset.uiId = item.id
      el.hidden = item.visible === false
      Object.assign(el.style, {
        position: 'absolute',
        ...widgetLayout(item),
        color: item.color || 'white',
        fontSize: (item.fontSize || 16) + 'px',
        textAlign: item.align || 'left',
        zIndex: String(item.zIndex || 0),
        background: item.background || (item.type === 'blur' ? 'rgba(18, 26, 32, 0.35)' : ''),
        borderRadius: Number.isFinite(item.borderRadius) ? item.borderRadius + 'px' : (item.type === 'blur' ? '12px' : ''),
        border: item.borderColor ? `1px solid ${item.borderColor}` : '',
        backdropFilter: Number(item.backdropBlur ?? (item.type === 'blur' ? 12 : 0)) > 0 ? `blur(${Number(item.backdropBlur ?? 12)}px)` : '',
        webkitBackdropFilter: Number(item.backdropBlur ?? (item.type === 'blur' ? 12 : 0)) > 0 ? `blur(${Number(item.backdropBlur ?? 12)}px)` : '',
        pointerEvents: item.type === 'button' || (item.type === 'html' && item.interactive !== false) ? 'auto' : 'none',
      })
      if (item.type === 'button' && item.action === 'input' && item.target) this.bindInput(el, item.target)
      this.labels.set(item.id, el)
      if (item.type === 'container') {
        el.textContent = ''
        Object.assign(el.style, containerStyle(item))
      }
      if (item.parentId) Object.assign(el.style, gridItemStyle)
      parent.append(el)
    }
    this.update(score, time, { ...this.variables, score, time, best })
  }
  update(score: number, time: number, vars: Record<string, unknown>) {
    this.variables = vars
    if (this.snapshot) {
      this.snapshot.score = score
      this.snapshot.time = time
    }
    const scoreEl = this.hud.querySelector('output')
    if (scoreEl)
      scoreEl.textContent = `${this.t('hud.score')}  ${score}    ·    ${this.t('hud.time')}  ${Math.ceil(time)}`
    for (const item of this.project.ui) {
      const el = this.labels.get(item.id)
      if (el && item.type === 'container' && item.itemsVariable) {
        const value = vars[item.itemsVariable]
        const entries = Array.isArray(value) ? value : []
        const cells = el.getElementsByClassName('inventory-entry')
        while (cells.length > entries.length) cells[cells.length - 1].remove()
        for (let i = 0; i < entries.length; i++) {
          let cell = cells[i] as HTMLElement | undefined
          if (!cell) {
            cell = document.createElement('div')
            cell.className = 'inventory-entry'
            el.append(cell)
          }
          const raw = entries[i]
          const isObj = raw && typeof raw === 'object'
          const label = this.t(String(isObj ? (raw as any).label ?? (raw as any).id ?? '' : (raw ?? '')))
          if (cell.textContent !== label) cell.textContent = label
          cell.onclick = () =>
            this.actions.emit('ui.item.click', {
              container: item.id,
              index: i,
              item: raw,
              id: isObj ? (raw as any).id : String(raw),
            })
        }
      }
      if (el) this.updateWidgetValue(item, el, vars)
    }
  }
  private activeWidgets() {
    const screen = this.current()
    return this.project.ui.filter((item) =>
      item.screen ? item.screen === screen : !this.windows.length && this.phase === 'playing',
    )
  }
  private refreshHudVisibility(items: UIElement[]) {
    const screen = this.current()
    const windowOpen = this.windows.length > 0
    const authored = windowOpen || items.some((item) => item.screen && item.screen === screen && item.visible !== false)
    this.panel.hidden = authored || this.phase === 'playing'
    this.hud.hidden = authored || this.phase !== 'playing'
    this.custom.hidden = !windowOpen && !items.some((item) => item.visible !== false)
  }
  private htmlContent(item: UIElement) {
    const asset = this.project.assets.find((a) => a.id === item.asset && (a.type === 'html' || a.type === 'text'))
    return buildHtmlWidgetSrcdoc(item.id, item.html ?? asset?.data ?? '',
      String(asset?.properties?.css || ''), String(asset?.properties?.js || ''))
  }
  private updateWidgetValue(item: UIElement, el: HTMLElement, vars: Record<string, unknown>) {
    if (['container', 'html', 'image'].includes(item.type)) return
    const explicit = Number.isFinite(item.value) ? item.value : undefined
    const value = explicit ?? (item.variable ? vars[item.variable] ?? 0 : undefined)
    if (el instanceof HTMLProgressElement) {
      el.max = Number.isFinite(item.max) && item.max > 0 ? item.max : 100
      el.value = Number(value) || 0
    } else if (item.variable || (item.type === 'counter' && explicit !== undefined)) {
      const text = [this.t(item.text || ''), String(value ?? 0)].filter(Boolean).join(' ')
      if (el.textContent !== text) el.textContent = text
    }
  }
  get(id: string) {
    const widget = this.labels.get(id)
    return widget && !widget.closest('[hidden]') ? widget : this.mounted.get(id)?.root
  }
  setBlur(id: string, blurPx: number) {
    const el = this.get(id)
    if (!el) return
    const v = blurPx > 0 ? `blur(${blurPx}px)` : ''
    el.style.backdropFilter = v
    ;(el.style as any).webkitBackdropFilter = v
  }
  setStyle(id: string, styles: Partial<CSSStyleDeclaration>) {
    const el = this.get(id)
    if (el) Object.assign(el.style, styles)
  }
  performance(text: string) {
    this.stats.textContent = text
  }
  /** Wire the built-in lobby widget to a NetManager (idempotent; re-attach updates hooks). */
  attachLobby(net: NetManager, hooks: LobbyWidgetHooks = {}) {
    if (!this.lobby) this.lobby = new LobbyWidget(this.shadow)
    this.lobby.attach(net, hooks)
  }
  private sendWidgetEvent(id: string, name: string, data?: unknown): boolean {
    const frame = this.htmlFrames.get(id)?.contentWindow
    if (!frame || !name) return false
    try {
      frame.postMessage({ __mfToHtml: true, name, data }, '*')
      return true
    } catch {
      return false
    }
  }
  dispatchEvent(name: string, data?: unknown) {
    for (const id of this.htmlFrames.keys()) this.sendWidgetEvent(id, name, data)
  }
  dispose() {
    window.removeEventListener('message', this.onHtmlMessage)
    for (const id of [...this.mounted.keys()]) this.unmount(id)
    this.input.releaseVirtual()
    this.lobby?.dispose()
    this.host.remove()
  }
}

export interface LobbyWidgetHooks {
  /** Extra room source rendered above relay rooms (e.g. Steam lobby discovery). */
  listSteamRooms?: () => Promise<LobbyRoomInfo[]>
}

interface LobbyOpenConfig {
  mode: MultiplayerMode
  url: string
  room: string
  maxPlayers: number
  isPublic: boolean
  game: string
  roomName: string
}

const LOBBY_CSS = `
.mf-lobby{position:absolute;inset:0;pointer-events:auto;z-index:6;overflow:auto;background:linear-gradient(180deg,#0b1a20ee,#071d21f2);display:grid;place-content:start center;gap:10px;padding:26px 18px;text-align:left;font:500 14px system-ui,sans-serif}
.mf-lobby[data-hidden=true]{display:none}
.mf-lobby h2{margin:0;font-size:20px;letter-spacing:-.02em}
.mf-lobby .mf-lobby-sub{color:#9fc7bd;font-size:12px;margin:-6px 0 2px}
.mf-lobby-card{background:#122a2ecc;border:1px solid #ffffff1f;border-radius:12px;padding:12px;display:grid;gap:8px;min-width:min(480px,92vw)}
.mf-lobby-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mf-lobby-row label{font-size:11px;color:#9fc7bd;min-width:86px}
.mf-lobby input[type=text],.mf-lobby input[type=password],.mf-lobby input[type=number]{flex:1;min-width:90px;background:#0a191f;color:#eafff5;border:1px solid #ffffff2b;border-radius:7px;padding:7px 9px;font:inherit}
.mf-lobby input[type=checkbox]{width:16px;height:16px;accent-color:#c3f48a}
.mf-lobby-room{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:#0a191fcc;border:1px solid #ffffff14}
.mf-lobby-room strong{color:#eafff5}
.mf-lobby-room .mf-lobby-meta{color:#8fb8ad;font-size:11px;margin-left:auto;text-align:right}
.mf-lobby-players{display:grid;gap:4px}
.mf-lobby-player{display:flex;gap:8px;align-items:center;padding:6px 9px;border-radius:7px;background:#0a191fcc;border:1px solid #ffffff12}
.mf-lobby-status{color:#9fc7bd;font-size:12px;min-height:16px}
.mf-lobby-status[data-error=true]{color:#ff9d8f}
.mf-lobby-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.mf-lobby button{pointer-events:auto;font:inherit;cursor:pointer;border:0;border-radius:8px;padding:8px 14px;background:#c3f48a;color:#15291b;font-weight:600}
.mf-lobby button.ghost{background:#22332fe8;color:#eafff5}
.mf-lobby button.danger{background:#4a2222e8;color:#ffd7cf}
.mf-lobby button[data-lock]{opacity:.55;cursor:default}
.mf-lobby .mf-lobby-empty{color:#8fb8ad;font-size:12px;font-style:italic}
`

/**
 * Built-in Lobby / Server Browser (v3.2 Multiplayer Lobby QoL).
 * Server browser with Create / Join / Ready / Start, room passwords and
 * maxPlayers slot limits. Works over WebSocket relays (server-side enforcement),
 * Steam P2P and BroadcastChannel preview (host-enforced via lobby RPCs).
 */
export class LobbyWidget {
  private root = document.createElement('section')
  private net: NetManager | null = null
  private hooks: LobbyWidgetHooks = {}
  private cfg: LobbyOpenConfig | null = null
  private view: 'browse' | 'room' = 'browse'
  private rooms: LobbyRoomInfo[] = []
  private status = ''
  private statusError = false
  private loading = false
  private unsubs: Array<() => void> = []
  private draft = { name: '', maxPlayers: 4, password: '', isPublic: true }

  constructor(shadow: ShadowRoot) {
    this.root.className = 'mf-lobby'
    this.root.dataset.hidden = 'true'
    const style = document.createElement('style')
    style.textContent = LOBBY_CSS
    shadow.append(style, this.root)
  }

  attach(net: NetManager, hooks: LobbyWidgetHooks = {}) {
    this.net = net
    this.hooks = hooks
  }

  get isOpen() {
    return this.root.dataset.hidden !== 'true'
  }

  open(cfg: LobbyOpenConfig) {
    if (!this.net) return
    this.cfg = {
      ...cfg,
      room: String(cfg.room || 'lobby-1').trim() || 'lobby-1',
      url: String(cfg.url || '').trim(),
      maxPlayers: Math.max(2, Math.min(32, Number(cfg.maxPlayers) || 4)),
      roomName: String(cfg.roomName || cfg.room || 'Room').trim() || 'Room',
    }
    this.draft = {
      name: this.cfg.roomName,
      maxPlayers: this.cfg.maxPlayers,
      password: '',
      isPublic: this.cfg.isPublic,
    }
    this.unwire()
    this.unsubs.push(
      this.net.onLobbyState(() => this.render()),
      this.net.onLobbyStart(() => {
        this.close()
        this.status = ''
        this.statusError = false
      }),
      this.net.onLobbyDenied((reason) => {
        this.view = 'browse'
        this.status = reason === 'full' ? 'Room is full' : 'Wrong room password'
        this.statusError = true
        this.render()
      }),
    )
    this.root.dataset.hidden = 'false'
    this.view = this.net.getLobbyState() ? 'room' : 'browse'
    this.status = ''
    this.statusError = false
    this.render()
    void this.refreshRooms()
  }

  close() {
    this.root.dataset.hidden = 'true'
    this.unwire()
    this.render()
  }

  dispose() {
    this.unwire()
    try { this.root.remove() } catch {}
  }

  private unwire() {
    for (const off of this.unsubs) off()
    this.unsubs = []
  }

  private connectLobby(room: string, password?: string) {
    if (!this.net || !this.cfg) return
    const mode: MultiplayerMode = this.cfg.mode === 'singleplayer' || this.cfg.mode === 'local-splitscreen' ? 'client-server-ws' : this.cfg.mode
    this.status = 'Connecting…'
    this.statusError = false
    this.render()
    void this.net.connect({
      mode,
      room,
      url: this.cfg.url || 'local',
      lobby: {
        name: this.draft.name || room,
        maxPlayers: this.draft.maxPlayers,
        password: password || undefined,
        public: this.draft.isPublic,
        game: this.cfg.game,
      },
    }).then((ok) => {
      if (ok) {
        this.view = 'room'
        this.status = ''
        this.statusError = false
      } else {
        this.view = 'browse'
        this.status = this.net!.lastError || 'Connection failed'
        this.statusError = true
      }
      this.render()
    })
  }

  private async refreshRooms() {
    if (!this.net || !this.cfg || this.loading) return
    this.loading = true
    this.status = 'Searching rooms…'
    this.statusError = false
    this.render()
    try {
      if (this.cfg.mode === 'steam-p2p' && this.hooks.listSteamRooms) {
        this.rooms = await this.hooks.listSteamRooms()
      } else if (this.cfg.url) {
        this.rooms = await this.net.listRooms(this.cfg.url)
      } else {
        const lan = await this.net.discoverLan(1400)
        this.rooms = lan.map((g) => ({
          room: g.room,
          name: g.gameName || g.room,
          game: g.gameName,
          players: g.players,
          maxPlayers: this.cfg!.maxPlayers,
          hasPassword: false,
        }))
      }
      this.status = this.rooms.length ? '' : 'No rooms found — create one!'
      this.statusError = false
    } catch {
      this.rooms = []
      this.status = 'Room discovery failed'
      this.statusError = true
    } finally {
      this.loading = false
      this.render()
    }
  }

  private render() {
    const root = this.root
    root.textContent = ''
    if (root.dataset.hidden === 'true' || !this.net || !this.cfg) return
    const h2 = document.createElement('h2')
    h2.textContent = this.view === 'room' ? 'Lobby' : 'Multiplayer'
    root.append(h2)
    const sub = document.createElement('div')
    sub.className = 'mf-lobby-sub'
    sub.textContent = this.view === 'room'
      ? 'Ready up and let the host launch the match.'
      : 'Browse public rooms or create your own.'
    root.append(sub)
    const status = document.createElement('div')
    status.className = 'mf-lobby-status'
    status.textContent = this.status
    status.dataset.error = String(this.statusError)
    root.append(status)
    if (this.view === 'browse') this.renderBrowse(root)
    else this.renderRoom(root)
  }

  private renderBrowse(root: HTMLElement) {
    const card = document.createElement('div')
    card.className = 'mf-lobby-card'
    const list = document.createElement('div')
    list.style.cssText = 'display:grid;gap:6px;max-height:220px;overflow:auto'
    if (!this.rooms.length && !this.loading) {
      const empty = document.createElement('div')
      empty.className = 'mf-lobby-empty'
      empty.textContent = this.status || 'No public rooms yet.'
      list.append(empty)
    }
    for (const room of this.rooms.slice(0, 64)) {
      const row = document.createElement('div')
      row.className = 'mf-lobby-room'
      const name = document.createElement('strong')
      name.textContent = room.name
      row.append(name)
      if (room.hasPassword) {
        const lock = document.createElement('span')
        lock.textContent = '\u{1F512}'
        lock.title = 'Password required'
        row.append(lock)
      }
      const meta = document.createElement('span')
      meta.className = 'mf-lobby-meta'
      meta.textContent = `${room.players}/${room.maxPlayers} players`
      row.append(meta)
      const join = document.createElement('button')
      join.textContent = 'Join'
      join.disabled = room.players >= room.maxPlayers
      if (join.disabled) join.dataset.lock = '1'
      join.onclick = () => this.joinRoom(room)
      row.append(join)
      list.append(row)
    }
    card.append(list)
    const refresh = document.createElement('button')
    refresh.className = 'ghost'
    refresh.textContent = this.loading ? 'Searching…' : 'Refresh'
    refresh.onclick = () => void this.refreshRooms()
    card.append(refresh)

    const form = document.createElement('div')
    form.style.cssText = 'display:grid;gap:8px;border-top:1px solid #ffffff1f;padding-top:10px'
    const title = document.createElement('div')
    title.textContent = 'Create room'
    title.style.cssText = 'font-size:12px;color:#9fc7bd;text-transform:uppercase;letter-spacing:.06em'
    form.append(title)
    form.append(this.field('Room name', this.input(this.draft.name, 'text', (v) => { this.draft.name = v })))
    form.append(this.field('Max players', this.input(String(this.draft.maxPlayers), 'number', (v) => {
      this.draft.maxPlayers = Math.max(2, Math.min(32, Math.round(Number(v) || 4)))
    })))
    form.append(this.field('Password (optional)', this.input(this.draft.password, 'password', (v) => { this.draft.password = v })))
    const publicRow = document.createElement('div')
    publicRow.className = 'mf-lobby-row'
    const publicCheck = document.createElement('input')
    publicCheck.type = 'checkbox'
    publicCheck.checked = this.draft.isPublic
    publicCheck.onchange = () => { this.draft.isPublic = publicCheck.checked }
    publicRow.append(publicCheck, this.label(`Public (listed in server browser)`))
    form.append(publicRow)
    const create = document.createElement('button')
    create.textContent = 'Create & Host'
    create.onclick = () => {
      const room = (this.cfg!.room || this.draft.name || 'lobby-1')
        .toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'lobby-1'
      this.connectLobby(room, this.draft.password)
    }
    form.append(create)
    card.append(form)

    const actions = document.createElement('div')
    actions.className = 'mf-lobby-actions'
    const closeBtn = document.createElement('button')
    closeBtn.className = 'ghost'
    closeBtn.textContent = 'Close'
    closeBtn.onclick = () => this.close()
    actions.append(closeBtn)
    card.append(actions)
    root.append(card)
  }

  private renderRoom(root: HTMLElement) {
    const state: LobbyState | null = this.net!.getLobbyState()
    const card = document.createElement('div')
    card.className = 'mf-lobby-card'
    const head = document.createElement('div')
    head.className = 'mf-lobby-row'
    const name = document.createElement('strong')
    name.textContent = state?.name || this.cfg!.roomName
    head.append(name)
    const meta = document.createElement('span')
    meta.className = 'mf-lobby-meta'
    const players = state?.players.length || 1
    meta.textContent = `${players}/${state?.maxPlayers || this.cfg!.maxPlayers} \u00B7 ${this.net!.isHost ? 'host' : 'guest'}`
    head.append(meta)
    card.append(head)
    const list = document.createElement('div')
    list.className = 'mf-lobby-players'
    for (const p of state?.players || []) {
      const row = document.createElement('div')
      row.className = 'mf-lobby-player'
      const who = document.createElement('span')
      who.textContent = (p.isHost ? '\u{1F451} ' : '') + p.name
      row.append(who)
      const flag = document.createElement('span')
      flag.style.cssText = 'margin-left:auto;color:' + (p.ready ? '#c3f48a' : '#8fb8ad')
      flag.textContent = p.ready ? 'Ready' : 'Not ready'
      row.append(flag)
      list.append(row)
    }
    card.append(list)
    const actions = document.createElement('div')
    actions.className = 'mf-lobby-actions'
    const ready = document.createElement('button')
    ready.textContent = this.net!.getLobbyState()?.players.find((p) => p.id === (this.net as any).peerId)?.ready || this.net!.isHost && (this.net as any).lobbySelfReady ? 'Not ready' : 'Ready'
    ready.onclick = () => {
      const me = this.net!.getLobbyState()?.players.find((p) => p.id === (this.net as any).peerId)
      const current = this.net!.isHost ? Boolean((this.net as any).lobbySelfReady) : Boolean(me?.ready)
      this.net!.setLobbyReady(!current)
    }
    actions.append(ready)
    if (this.net!.isHost) {
      const start = document.createElement('button')
      start.textContent = 'Start match'
      start.onclick = () => this.net!.startLobbyGame()
      actions.append(start)
    } else {
      const waiting = document.createElement('span')
      waiting.className = 'mf-lobby-empty'
      waiting.textContent = 'Waiting for host to start…'
      actions.append(waiting)
    }
    const leave = document.createElement('button')
    leave.className = 'danger'
    leave.textContent = 'Leave'
    leave.onclick = () => {
      this.net!.disconnect()
      this.view = 'browse'
      this.status = ''
      this.render()
      void this.refreshRooms()
    }
    actions.append(leave)
    card.append(actions)
    root.append(card)
  }

  private joinRoom(room: LobbyRoomInfo) {
    if (!room.hasPassword) {
      this.connectLobby(room.room)
      return
    }
    // Inline password prompt: reuse the create-form card as a join dialog.
    this.status = ''
    this.statusError = false
    const root = this.root
    root.textContent = ''
    const card = document.createElement('div')
    card.className = 'mf-lobby-card'
    const title = document.createElement('h2')
    title.textContent = `Join "${room.name}"`
    card.append(title)
    const sub = document.createElement('div')
    sub.className = 'mf-lobby-sub'
    sub.textContent = 'This room is password protected.'
    card.append(sub)
    const field = document.createElement('input')
    field.type = 'password'
    field.placeholder = 'Room password'
    field.autofocus = true
    card.append(field)
    const actions = document.createElement('div')
    actions.className = 'mf-lobby-actions'
    const cancel = document.createElement('button')
    cancel.className = 'ghost'
    cancel.textContent = 'Cancel'
    cancel.onclick = () => this.render()
    const go = document.createElement('button')
    go.textContent = 'Join'
    go.onclick = () => this.connectLobby(room.room, field.value)
    field.onkeydown = (ev) => { if (ev.key === 'Enter') go.onclick?.(undefined as never) }
    actions.append(cancel, go)
    card.append(actions)
    root.append(card)
  }

  private input(value: string, type: string, onchange: (v: string) => void) {
    const el = document.createElement('input')
    el.type = type
    el.value = value
    el.oninput = () => onchange(el.value)
    return el
  }

  private label(text: string) {
    const el = document.createElement('span')
    el.style.cssText = 'font-size:12px;color:#9fc7bd'
    el.textContent = text
    return el
  }

  private field(label: string, control: HTMLElement) {
    const row = document.createElement('div')
    row.className = 'mf-lobby-row'
    const lab = document.createElement('label')
    lab.textContent = label
    row.append(lab, control)
    return row
  }
}
