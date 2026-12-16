import type { Vec3 } from '../../../project-schema/src'
import type { WorldUIAdapter, WorldUIHit, WorldUIScreenSpec, WorldUIWidget } from './types'

import { rotatePointYXZ, WorldUIDomProjector } from './dom3d'

export * from './types'
export { computeQuadMatrix3d, computeScreenCorners3D, rotatePointYXZ, WorldUIDomProjector } from './dom3d'

interface WidgetHitBox {
  widgetId: string
  type: WorldUIWidget['type']
  x: number
  y: number
  w: number
  h: number
  trackX?: number
  trackW?: number
}

interface ScreenRuntimeState {
  entityId: string
  canvas: HTMLCanvasElement | null
  scrollY: number
  maxScrollY: number
  hoveredWidgetId: string | null
  cursorPx: { x: number; y: number } | null
  hitBoxes: WidgetHitBox[]
  dirty: boolean
  lastDrawMs: number
  logLines: Map<string, string[]>
  spec: WorldUIScreenSpec
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function triggerDownload(filename: string, content: string, mime: string) {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

/**
 * Miniforge 4.0 Interactive 3D World-Space UI Runtime:
 * Renders live Canvas2D UI onto 3D meshes in the scene via `setEntityLiveCanvasTexture`,
 * and supports full mouse raycast clicking, slider dragging, mouse wheel scrolling,
 * and keyboard typing/navigation when focused on a 3D screen.
 */
export class WorldUIRuntime {
  private states = new Map<string, ScreenRuntimeState>()
  private focusedScreenId: string | null = null
  private focusedWidgetId: string | null = null
  private hoveredScreenId: string | null = null
  private draggingSlider: { entityId: string; widgetId: string } | null = null
  private container: HTMLElement | null = null
  private cleanupDom: Array<() => void> = []
  private disposed = false
  private domProjector: WorldUIDomProjector

  constructor(private adapter: WorldUIAdapter) {
    this.domProjector = new WorldUIDomProjector(adapter)
  }

  attachToContainer(container: HTMLElement): void {
    this.detachFromContainer()
    if (!container || typeof container.addEventListener !== 'function' || typeof window === 'undefined') return
    this.container = container
    this.domProjector.attach(container)

    const getCanvasXY = (e: MouseEvent | WheelEvent) => {
      const rect = container.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }

    const onPointerMove = (e: PointerEvent) => {
      const { x, y } = getCanvasXY(e)
      const ray = this.adapter.screenToRay(x, y)
      const hit = this.raycast(ray.origin, ray.direction)

      if (this.draggingSlider) {
        const st = this.states.get(this.draggingSlider.entityId)
        if (st) {
          const dragHit = this.raycastSingle(ray.origin, ray.direction, st.spec)
          if (dragHit) {
            this.updateSliderFromPx(st, this.draggingSlider.widgetId, dragHit.px)
            st.cursorPx = { x: dragHit.px, y: dragHit.py }
            st.dirty = true
          }
        }
        return
      }

      const prevHovered = this.hoveredScreenId
      this.hoveredScreenId = hit ? hit.entityId : null

      for (const st of this.states.values()) {
        if (hit && st.entityId === hit.entityId) {
          const prevW = st.hoveredWidgetId
          st.hoveredWidgetId = hit.widgetId ?? null
          st.cursorPx = { x: hit.px, y: hit.py }
          if (prevW !== st.hoveredWidgetId || prevHovered !== st.entityId) {
            st.dirty = true
          } else {
            st.dirty = true
          }
        } else if (st.cursorPx !== null || st.hoveredWidgetId !== null) {
          st.cursorPx = null
          st.hoveredWidgetId = null
          st.dirty = true
        }
      }
      container.style.cursor = hit ? (hit.widgetId ? 'pointer' : 'default') : ''
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const { x, y } = getCanvasXY(e)
      const ray = this.adapter.screenToRay(x, y)
      const hit = this.raycast(ray.origin, ray.direction)

      if (!hit) {
        if (this.focusedScreenId) this.blur()
        return
      }

      e.stopPropagation()
      const st = this.states.get(hit.entityId)
      if (!st) return

      const prevFocus = this.focusedScreenId
      this.focusedScreenId = hit.entityId
      if (prevFocus && prevFocus !== hit.entityId) {
        const old = this.states.get(prevFocus)
        if (old) old.dirty = true
      }
      st.dirty = true

      if (!hit.widgetId) {
        this.focusedWidgetId = null
        return
      }

      const w = st.spec.widgets.find((item) => item.id === hit.widgetId)
      if (!w) return

      this.focusedWidgetId = w.id
      if (w.type === 'button') {
        this.activateButton(st, w)
      } else if (w.type === 'toggle') {
        w.value = !Boolean(w.value)
        this.onWidgetChanged(st, w)
      } else if (w.type === 'slider') {
        this.draggingSlider = { entityId: st.entityId, widgetId: w.id }
        this.updateSliderFromPx(st, w.id, hit.px)
      } else if (w.type === 'input') {
        this.adapter.onEvent?.('ui3d.focus', { entityId: st.entityId, widgetId: w.id })
      }
      st.dirty = true
    }

    const onPointerUp = () => {
      if (this.draggingSlider) {
        this.draggingSlider = null
      }
    }

    const onWheel = (e: WheelEvent) => {
      const { x, y } = getCanvasXY(e)
      const ray = this.adapter.screenToRay(x, y)
      const hit = this.raycast(ray.origin, ray.direction)
      const targetId = hit?.entityId ?? this.focusedScreenId
      if (!targetId) return
      const st = this.states.get(targetId)
      if (!st || st.maxScrollY <= 0) return
      e.preventDefault()
      e.stopPropagation()
      this.scroll(targetId, e.deltaY * 0.65)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.focusedScreenId) return
      const st = this.states.get(this.focusedScreenId)
      if (!st) {
        this.focusedScreenId = null
        return
      }

      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.blur()
        return
      }

      const interactiveWidgets = st.spec.widgets.filter((w) =>
        w.type === 'button' || w.type === 'slider' || w.type === 'toggle' || w.type === 'input',
      )

      if (e.key === 'Tab' && interactiveWidgets.length) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const idx = interactiveWidgets.findIndex((w) => w.id === this.focusedWidgetId)
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? interactiveWidgets.length - 1 : idx - 1)
          : (idx + 1) % interactiveWidgets.length
        this.focusedWidgetId = interactiveWidgets[nextIdx].id
        st.dirty = true
        return
      }

      const focusedWidget = this.focusedWidgetId
        ? st.spec.widgets.find((w) => w.id === this.focusedWidgetId)
        : undefined

      if (focusedWidget?.type === 'input') {
        e.preventDefault()
        e.stopImmediatePropagation()
        const cur = String(focusedWidget.value ?? '')
        if (e.key === 'Backspace') {
          focusedWidget.value = cur.slice(0, -1)
          this.onWidgetChanged(st, focusedWidget)
        } else if (e.key === 'Enter') {
          this.submitInput(st, focusedWidget)
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          focusedWidget.value = cur + e.key
          this.onWidgetChanged(st, focusedWidget)
        }
        st.dirty = true
        return
      }

      if (focusedWidget?.type === 'slider' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const min = Number(focusedWidget.min ?? 0)
        const max = Number(focusedWidget.max ?? 100)
        const step = Number(focusedWidget.step ?? (max - min) / 20) || 1
        const cur = Number(focusedWidget.value ?? min)
        const next = Math.max(min, Math.min(max, cur + (e.key === 'ArrowRight' ? step : -step)))
        focusedWidget.value = Number(next.toFixed(4))
        this.onWidgetChanged(st, focusedWidget)
        st.dirty = true
        return
      }

      if (focusedWidget && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (focusedWidget.type === 'button') this.activateButton(st, focusedWidget)
        else if (focusedWidget.type === 'toggle') {
          focusedWidget.value = !Boolean(focusedWidget.value)
          this.onWidgetChanged(st, focusedWidget)
        }
        st.dirty = true
        return
      }

      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.scroll(st.entityId, e.key === 'PageUp' ? -160 : -44)
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.scroll(st.entityId, e.key === 'PageDown' ? 160 : 44)
      }
    }

    container.addEventListener('pointermove', onPointerMove)
    container.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    container.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKeyDown, true)

    this.cleanupDom = [
      () => container.removeEventListener('pointermove', onPointerMove),
      () => container.removeEventListener('pointerdown', onPointerDown),
      () => window.removeEventListener('pointerup', onPointerUp),
      () => container.removeEventListener('wheel', onWheel),
      () => window.removeEventListener('keydown', onKeyDown, true),
    ]
  }

  detachFromContainer(): void {
    this.domProjector.detach()
    for (const fn of this.cleanupDom) fn()
    this.cleanupDom = []
    if (this.container) this.container.style.cursor = ''
    this.container = null
  }

  hasFocus(): boolean {
    return this.focusedScreenId !== null || this.domProjector.hasFocus()
  }

  forwardEventToHtml(name: string, data: unknown): void {
    this.domProjector.forwardEvent(name, data)
  }

  getFocused(): { entityId: string | null; widgetId: string | null } {
    return { entityId: this.focusedScreenId, widgetId: this.focusedWidgetId }
  }

  focus(entityId: string, widgetId?: string): boolean {
    const st = this.states.get(entityId)
    if (!st) return false
    const prev = this.focusedScreenId
    this.focusedScreenId = entityId
    this.focusedWidgetId = widgetId ?? null
    if (prev && prev !== entityId) {
      const old = this.states.get(prev)
      if (old) old.dirty = true
    }
    st.dirty = true
    return true
  }

  blur(): void {
    this.domProjector.blur()
    const prev = this.focusedScreenId
    this.focusedScreenId = null
    this.focusedWidgetId = null
    if (prev) {
      const st = this.states.get(prev)
      if (st) st.dirty = true
    }
    this.adapter.onEvent?.('ui3d.blur', { entityId: prev })
  }

  scroll(entityId: string, deltaY: number): number {
    const st = this.states.get(entityId)
    if (!st) return 0
    st.scrollY = Math.max(0, Math.min(st.maxScrollY, st.scrollY + deltaY))
    st.dirty = true
    return st.scrollY
  }

  setText(entityId: string, widgetId: string, text: string): boolean {
    const st = this.states.get(entityId)
    if (!st) return false
    const w = st.spec.widgets.find((item) => item.id === widgetId)
    if (!w) return false
    w.text = text
    w.label = w.type === 'heading' || w.type === 'button' ? text : w.label
    st.dirty = true
    return true
  }

  setValue(entityId: string, widgetId: string, value: number | boolean | string): boolean {
    const st = this.states.get(entityId)
    if (!st) return false
    const w = st.spec.widgets.find((item) => item.id === widgetId)
    if (!w) return false
    w.value = value
    st.dirty = true
    return true
  }

  getValue(entityId: string, widgetId: string): number | boolean | string | undefined {
    const st = this.states.get(entityId)
    const w = st?.spec.widgets.find((item) => item.id === widgetId)
    return w?.value ?? w?.text
  }

  appendLog(entityId: string, line: string, widgetId?: string): boolean {
    const st = this.states.get(entityId)
    if (!st) return false
    const target = widgetId
      ? st.spec.widgets.find((w) => w.id === widgetId)
      : st.spec.widgets.find((w) => w.type === 'log')
    if (!target) return false
    let lines = st.logLines.get(target.id)
    if (!lines) {
      lines = Array.isArray(target.lines) ? [...target.lines] : []
      st.logLines.set(target.id, lines)
    }
    lines.push(line)
    if (lines.length > 80) lines.splice(0, lines.length - 80)
    target.lines = lines
    st.dirty = true
    return true
  }

  redraw(entityId?: string): void {
    for (const st of this.states.values()) {
      if (!entityId || st.entityId === entityId) st.dirty = true
    }
  }

  /**
   * Raycast a 3D ray against all interactive worldUI screens and return the nearest hit
   * with exact local UV, canvas pixel coordinates, and hovered widget ID.
   */
  raycast(origin: Vec3, direction: Vec3): WorldUIHit | null {
    let best: WorldUIHit | null = null
    for (const st of this.states.values()) {
      if (!st.spec.interactive) continue
      const hit = this.raycastSingle(origin, direction, st.spec)
      if (hit && (!best || hit.distance < best.distance)) {
        const box = this.findHitBox(st, hit.px, hit.py)
        best = { ...hit, widgetId: box?.widgetId }
      }
    }
    return best
  }

  private raycastSingle(origin: Vec3, direction: Vec3, spec: WorldUIScreenSpec): WorldUIHit | null {
    const m = spec.worldMatrix
    let normal: Vec3
    let right: Vec3
    let up: Vec3
    let center: Vec3
    let w: number
    let h: number
    if (m && m.length === 16) {
      const sx = Math.hypot(m[0], m[1], m[2]) || 1
      const sy = Math.hypot(m[4], m[5], m[6]) || 1
      const sz = Math.hypot(m[8], m[9], m[10]) || 1
      right = [m[0] / sx, m[1] / sx, m[2] / sx]
      up = [m[4] / sy, m[5] / sy, m[6] / sy]
      normal = [m[8] / sz, m[9] / sz, m[10] / sz]
      center = [m[12], m[13], m[14]]
      w = Math.max(0.1, Math.abs(spec.width || 1) * sx)
      h = Math.max(0.1, Math.abs(spec.height || 1) * sy)
    } else {
      normal = rotatePointYXZ([0, 0, 1], spec.rotation)
      right = rotatePointYXZ([1, 0, 0], spec.rotation)
      up = rotatePointYXZ([0, 1, 0], spec.rotation)
      center = spec.position
      w = Math.max(0.1, spec.width * Math.abs(spec.scale[0] || 1))
      h = Math.max(0.1, spec.height * Math.abs(spec.scale[1] || 1))
    }

    const denom = dot3(direction, normal)
    if (Math.abs(denom) < 1e-6) return null

    const diff = sub3(center, origin)
    const t = dot3(diff, normal) / denom
    if (t <= 0.05 || t > 40) return null

    const hitPos: Vec3 = [
      origin[0] + direction[0] * t,
      origin[1] + direction[1] * t,
      origin[2] + direction[2] * t,
    ]
    const rel = sub3(hitPos, center)
    const localX = dot3(rel, right)
    const localY = dot3(rel, up)

    if (Math.abs(localX) > w * 0.5 || Math.abs(localY) > h * 0.5) return null

    // Flip U if viewing from the back side so interaction matches visual texture
    const rawU = localX / w + 0.5
    const u = denom > 0 ? 1 - rawU : rawU
    const v = 0.5 - localY / h
    return {
      entityId: spec.entityId,
      u,
      v,
      px: u * spec.resolutionW,
      py: v * spec.resolutionH,
      distance: t,
    }
  }

  private findHitBox(st: ScreenRuntimeState, px: number, py: number): WidgetHitBox | undefined {
    for (let i = st.hitBoxes.length - 1; i >= 0; i--) {
      const b = st.hitBoxes[i]
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return b
      }
    }
    return undefined
  }

  private updateSliderFromPx(st: ScreenRuntimeState, widgetId: string, px: number): void {
    const w = st.spec.widgets.find((item) => item.id === widgetId)
    const box = st.hitBoxes.find((b) => b.widgetId === widgetId)
    if (!w || !box || box.trackX === undefined || !box.trackW) return
    const ratio = Math.max(0, Math.min(1, (px - box.trackX) / box.trackW))
    const min = Number(w.min ?? 0)
    const max = Number(w.max ?? 100)
    const step = Number(w.step ?? 0)
    let val = min + ratio * (max - min)
    if (step > 0) val = Math.round(val / step) * step
    val = Math.max(min, Math.min(max, Number(val.toFixed(4))))
    if (w.value !== val) {
      w.value = val
      this.onWidgetChanged(st, w)
    }
  }

  private activateButton(st: ScreenRuntimeState, w: WorldUIWidget): void {
    const lab = this.adapter.getLabRuntime?.()
    if (w.action === 'lab.toggleRecord' && lab) {
      if (lab.isRecording()) lab.stopRecording()
      else lab.startRecording(false)
      this.appendLog(st.entityId, `[${lab.getTime().toFixed(2)}s] Recording ${lab.isRecording() ? 'started' : 'paused'}`)
    } else if (w.action === 'lab.reset' && lab) {
      lab.resetApparatus()
      lab.clearData()
      this.appendLog(st.entityId, '[0.00s] Experiment reset')
    } else if (w.action === 'lab.mark' && lab) {
      const ann = lab.addAnnotation(w.label || '3D Panel Marker')
      this.appendLog(st.entityId, `[${ann.t.toFixed(2)}s] Marker: ${ann.label}`)
    } else if (w.action === 'lab.exportCsv' && lab) {
      triggerDownload('lab-3d-export.csv', lab.exportCSV(), 'text/csv;charset=utf-8')
      this.appendLog(st.entityId, 'Exported CSV measurements')
    } else if (w.action === 'lab.exportJson' && lab) {
      triggerDownload('lab-3d-report.json', lab.exportJSON(), 'application/json;charset=utf-8')
      this.appendLog(st.entityId, 'Exported JSON report')
    }
    this.adapter.onEvent?.('ui3d.click', {
      entityId: st.entityId,
      widgetId: w.id,
      action: w.action,
      eventName: w.eventName,
    })
    if (w.eventName) {
      this.adapter.onEvent?.(w.eventName, { entityId: st.entityId, widgetId: w.id })
    }
  }

  private onWidgetChanged(st: ScreenRuntimeState, w: WorldUIWidget): void {
    const lab = this.adapter.getLabRuntime?.()
    if (lab && w.action === 'setApparatusParam' && w.paramKey && typeof w.value === 'number') {
      const apps = lab.listApparatus()
      const target = w.targetEntity
        ? apps.find((a) => a.entityId === w.targetEntity || a.entityName === w.targetEntity)
        : apps[0]
      if (target) {
        lab.setApparatusParam(target.entityId, w.paramKey, w.value)
      }
    }
    this.adapter.onEvent?.('ui3d.change', {
      entityId: st.entityId,
      widgetId: w.id,
      value: w.value,
      eventName: w.eventName,
    })
    if (w.eventName) {
      this.adapter.onEvent?.(w.eventName, { entityId: st.entityId, widgetId: w.id, value: w.value })
    }
  }

  private submitInput(st: ScreenRuntimeState, w: WorldUIWidget): void {
    const text = String(w.value ?? '').trim()
    if (!text) return
    const lab = this.adapter.getLabRuntime?.()
    if (w.action === 'lab.mark' && lab) {
      const ann = lab.addAnnotation(text)
      this.appendLog(st.entityId, `[${ann.t.toFixed(2)}s] Note: ${text}`)
    } else {
      this.appendLog(st.entityId, `> ${text}`)
    }
    this.adapter.onEvent?.('ui3d.submit', {
      entityId: st.entityId,
      widgetId: w.id,
      value: text,
      eventName: w.eventName,
    })
    if (w.eventName) {
      this.adapter.onEvent?.(w.eventName, { entityId: st.entityId, widgetId: w.id, value: text })
    }
    w.value = ''
  }

  update(): void {
    if (this.disposed) return
    const specs = this.adapter.getScreens()
    const seen = new Set<string>()
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()

    for (const spec of specs) {
      if (spec.billboard && this.adapter.setEntityRotation) {
        const cam = this.adapter.getCameraPosition()
        const dx = cam[0] - spec.position[0]
        const dz = cam[2] - spec.position[2]
        const yaw = Math.atan2(dx, dz)
        spec.rotation = [0, yaw, 0]
        this.adapter.setEntityRotation(spec.entityId, [0, yaw, 0])
        spec.worldMatrix = this.adapter.getEntityWorldMatrix?.(spec.entityId)
      }
    }

    // Update 3D-projected DOM surfaces (HTML UI assets, UI Editor Screens & Elements)
    this.domProjector.update(specs)

    for (const spec of specs) {
      if (spec.sourceType && spec.sourceType !== 'widgets') continue
      seen.add(spec.entityId)
      let st = this.states.get(spec.entityId)
      if (!st) {
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
        if (canvas) {
          canvas.width = spec.resolutionW
          canvas.height = spec.resolutionH
        }
        st = {
          entityId: spec.entityId,
          canvas,
          scrollY: 0,
          maxScrollY: 0,
          hoveredWidgetId: null,
          cursorPx: null,
          hitBoxes: [],
          dirty: true,
          lastDrawMs: 0,
          logLines: new Map(),
          spec,
        }
        this.states.set(spec.entityId, st)
      } else {
        st.spec = spec
        if (st.canvas && (st.canvas.width !== spec.resolutionW || st.canvas.height !== spec.resolutionH)) {
          st.canvas.width = spec.resolutionW
          st.canvas.height = spec.resolutionH
          st.dirty = true
        }
      }



      const hasLiveScope = spec.widgets.some((w) => w.type === 'labScope')
      const hasFocusedInput = this.focusedScreenId === spec.entityId && this.focusedWidgetId !== null
      const periodicRefresh = (hasLiveScope && now - st.lastDrawMs >= 80) || (hasFocusedInput && now - st.lastDrawMs >= 420)

      if (st.dirty || periodicRefresh) {
        this.renderScreen(st, now)
        st.dirty = false
        st.lastDrawMs = now
      }
    }

    for (const id of [...this.states.keys()]) {
      if (!seen.has(id)) {
        if (this.focusedScreenId === id) this.blur()
        this.states.delete(id)
      }
    }
  }

  private renderScreen(st: ScreenRuntimeState, nowMs: number): void {
    const canvas = st.canvas
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width
    const H = canvas.height
    const { spec } = st
    const accent = spec.accentColor || '#38bdf8'
    const isFocused = this.focusedScreenId === spec.entityId
    const headerH = 48
    const padX = 20
    const contentW = W - padX * 2 - 14 // reserve space for scrollbar

    // Background
    ctx.fillStyle = spec.background || '#0b111b'
    ctx.fillRect(0, 0, W, H)

    // Outer frame border (glows when focused)
    ctx.strokeStyle = isFocused ? accent : 'rgba(148, 163, 184, 0.35)'
    ctx.lineWidth = isFocused ? 5 : 2
    ctx.strokeRect(2, 2, W - 4, H - 4)

    // Header bar
    ctx.fillStyle = isFocused ? 'rgba(56, 189, 248, 0.22)' : 'rgba(30, 41, 59, 0.9)'
    ctx.fillRect(4, 4, W - 8, headerH - 4)
    ctx.fillStyle = '#f8fafc'
    ctx.font = 'bold 19px system-ui, -apple-system, sans-serif'
    ctx.fillText(spec.title || spec.entityName, padX, 32)

    const statusBadge = isFocused ? 'FOCUSED · ESC to release' : 'CLICK TO INTERACT · WHEEL TO SCROLL'
    ctx.font = '12px monospace'
    const bw = ctx.measureText(statusBadge).width
    ctx.fillStyle = isFocused ? '#7dd3fc' : '#94a3b8'
    ctx.fillText(statusBadge, W - bw - padX, 30)

    // Clip scrollable content body
    ctx.save()
    ctx.beginPath()
    ctx.rect(4, headerH + 2, W - 8, H - headerH - 6)
    ctx.clip()

    const hitBoxes: WidgetHitBox[] = []
    let y = headerH + 16 - st.scrollY
    const startY = headerH + 16
    const lab = this.adapter.getLabRuntime?.()

    for (const w of spec.widgets) {
      const hovered = st.hoveredWidgetId === w.id
      const focused = isFocused && this.focusedWidgetId === w.id

      if (w.type === 'heading') {
        ctx.fillStyle = w.color || accent
        ctx.font = 'bold 17px system-ui, sans-serif'
        ctx.fillText(w.text || w.label || '', padX, y + 18)
        y += 30
      } else if (w.type === 'text') {
        ctx.fillStyle = w.color || '#cbd5e1'
        ctx.font = '14px system-ui, sans-serif'
        const lines = wrapText(ctx, w.text || '', contentW)
        for (const ln of lines) {
          ctx.fillText(ln, padX, y + 15)
          y += 20
        }
        y += 6
      } else if (w.type === 'button') {
        const bh = 38
        ctx.fillStyle = hovered || focused ? accent : 'rgba(56, 189, 248, 0.18)'
        ctx.strokeStyle = focused ? '#fde047' : accent
        ctx.lineWidth = focused ? 2.5 : 1.5
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, bh, 8)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = hovered || focused ? '#0b111b' : '#f1f5f9'
        ctx.font = 'bold 15px system-ui, sans-serif'
        const lbl = w.label || w.text || w.id
        const tw = ctx.measureText(lbl).width
        ctx.fillText(lbl, padX + (contentW - tw) * 0.5, y + 24)
        hitBoxes.push({ widgetId: w.id, type: w.type, x: padX, y, w: contentW, h: bh })
        y += bh + 12
      } else if (w.type === 'toggle') {
        const th = 36
        const on = Boolean(w.value)
        ctx.fillStyle = hovered || focused ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)'
        ctx.strokeStyle = focused ? '#fde047' : 'rgba(148,163,184,0.22)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, th, 8)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#e2e8f0'
        ctx.font = '15px system-ui, sans-serif'
        ctx.fillText(w.label || w.id, padX + 12, y + 23)

        const pillW = 48
        const pillH = 22
        const px = padX + contentW - pillW - 12
        const py = y + (th - pillH) * 0.5
        ctx.fillStyle = on ? accent : '#334155'
        ctx.beginPath()
        ctx.roundRect(px, py, pillW, pillH, 11)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(on ? px + pillW - 11 : px + 11, py + 11, 8, 0, Math.PI * 2)
        ctx.fill()

        hitBoxes.push({ widgetId: w.id, type: w.type, x: padX, y, w: contentW, h: th })
        y += th + 12
      } else if (w.type === 'slider') {
        const sh = 50
        const min = Number(w.min ?? 0)
        const max = Number(w.max ?? 100)
        const val = Number(w.value ?? min)
        const ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0

        ctx.fillStyle = hovered || focused ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)'
        ctx.strokeStyle = focused ? '#fde047' : 'rgba(148,163,184,0.22)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, sh, 8)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#e2e8f0'
        ctx.font = '14px system-ui, sans-serif'
        ctx.fillText(w.label || w.id, padX + 12, y + 20)

        const valStr = `${val.toFixed(w.step && w.step < 1 ? 2 : 1)}${w.unit ? ' ' + w.unit : ''}`
        ctx.fillStyle = '#7dd3fc'
        ctx.font = 'bold 14px monospace'
        const vw = ctx.measureText(valStr).width
        ctx.fillText(valStr, padX + contentW - vw - 12, y + 20)

        const trackX = padX + 14
        const trackY = y + 34
        const trackW = contentW - 28
        ctx.fillStyle = '#1e293b'
        ctx.beginPath()
        ctx.roundRect(trackX, trackY - 3, trackW, 6, 3)
        ctx.fill()
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.roundRect(trackX, trackY - 3, trackW * ratio, 6, 3)
        ctx.fill()
        ctx.fillStyle = '#f8fafc'
        ctx.beginPath()
        ctx.arc(trackX + trackW * ratio, trackY, hovered || focused ? 9 : 7, 0, Math.PI * 2)
        ctx.fill()

        hitBoxes.push({ widgetId: w.id, type: w.type, x: padX, y, w: contentW, h: sh, trackX, trackW })
        y += sh + 12
      } else if (w.type === 'input') {
        const ih = 44
        ctx.fillStyle = '#060a10'
        ctx.strokeStyle = focused ? '#fde047' : hovered ? accent : 'rgba(148,163,184,0.35)'
        ctx.lineWidth = focused ? 2.5 : 1.5
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, ih, 8)
        ctx.fill()
        ctx.stroke()

        const val = String(w.value ?? '')
        const showCaret = focused && Math.floor(nowMs / 480) % 2 === 0
        ctx.font = '15px monospace'
        ctx.fillStyle = val ? '#f8fafc' : '#64748b'
        const display = val ? val + (showCaret ? '|' : '') : (focused && showCaret ? '|' : (w.placeholder || 'Type & press Enter...'))
        ctx.fillText(display, padX + 12, y + 27)
        hitBoxes.push({ widgetId: w.id, type: w.type, x: padX, y, w: contentW, h: ih })
        y += ih + 12
      } else if (w.type === 'labScope') {
        const scopeH = 155
        ctx.fillStyle = '#060a10'
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, scopeH, 8)
        ctx.fill()
        ctx.stroke()

        // Grid
        ctx.strokeStyle = 'rgba(148,163,184,0.14)'
        ctx.lineWidth = 1
        for (let gi = 1; gi < 4; gi++) {
          const gy = y + (scopeH / 4) * gi
          ctx.beginPath(); ctx.moveTo(padX, gy); ctx.lineTo(padX + contentW, gy); ctx.stroke()
        }

        const chs = lab ? lab.listChannels() : []
        if (!chs.length) {
          ctx.fillStyle = '#64748b'
          ctx.font = '13px system-ui, sans-serif'
          ctx.fillText('Live 3D Oscilloscope — waiting for Lab channels...', padX + 14, y + scopeH * 0.5)
        } else {
          let minV = Infinity, maxV = -Infinity, minT = Infinity, maxT = -Infinity
          const all = chs.slice(0, 4).map((ch) => {
            const pts = lab!.getSeries(ch.id, 200)
            for (const p of pts) {
              if (p.v < minV) minV = p.v
              if (p.v > maxV) maxV = p.v
              if (p.t < minT) minT = p.t
              if (p.t > maxT) maxT = p.t
            }
            return { ch, pts }
          })
          if (!Number.isFinite(minV)) { minV = -1; maxV = 1; minT = 0; maxT = 1 }
          if (Math.abs(maxV - minV) < 1e-4) { minV -= 1; maxV += 1 }
          const padV = (maxV - minV) * 0.12
          minV -= padV; maxV += padV
          const spanT = Math.max(0.01, maxT - minT)

          for (const { ch, pts } of all) {
            if (pts.length < 2) continue
            ctx.strokeStyle = ch.color || accent
            ctx.lineWidth = 2.2
            ctx.beginPath()
            for (let i = 0; i < pts.length; i++) {
              const px = padX + 8 + ((pts[i].t - minT) / spanT) * (contentW - 16)
              const py = y + scopeH - 24 - ((pts[i].v - minV) / (maxV - minV)) * (scopeH - 36)
              if (i === 0) ctx.moveTo(px, py)
              else ctx.lineTo(px, py)
            }
            ctx.stroke()
          }

          // Bottom legend inside scope
          ctx.font = '12px monospace'
          let lx = padX + 10
          for (const { ch } of all) {
            const latest = lab!.getLatest(ch.id)
            const txt = `${ch.id}: ${latest === null ? '—' : latest.toFixed(2)}${ch.unit ? ' ' + ch.unit : ''}`
            ctx.fillStyle = ch.color || accent
            ctx.fillText(txt, lx, y + scopeH - 7)
            lx += ctx.measureText(txt).width + 16
          }
        }
        y += scopeH + 12
      } else if (w.type === 'log') {
        const lines = st.logLines.get(w.id) ?? (Array.isArray(w.lines) ? w.lines : ['Ready.'])
        const boxH = Math.max(90, lines.length * 19 + 18)
        ctx.fillStyle = '#05080d'
        ctx.strokeStyle = 'rgba(148,163,184,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(padX, y, contentW, boxH, 8)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#93c5fd'
        ctx.font = '13px monospace'
        let ly = y + 20
        for (const ln of lines) {
          ctx.fillText(ln, padX + 10, ly)
          ly += 19
        }
        y += boxH + 12
      }
    }

    const totalContentH = y + st.scrollY - startY + 12
    const visibleH = H - headerH - 20
    st.maxScrollY = Math.max(0, totalContentH - visibleH)
    if (st.scrollY > st.maxScrollY) st.scrollY = st.maxScrollY
    st.hitBoxes = hitBoxes

    ctx.restore()

    // Scrollbar indicator when scrollable
    if (st.maxScrollY > 0) {
      const trackX = W - 12
      const trackY = headerH + 8
      const trackH = H - headerH - 16
      ctx.fillStyle = 'rgba(148,163,184,0.16)'
      ctx.beginPath()
      ctx.roundRect(trackX, trackY, 6, trackH, 3)
      ctx.fill()

      const thumbH = Math.max(28, (visibleH / (visibleH + st.maxScrollY)) * trackH)
      const thumbY = trackY + (st.scrollY / st.maxScrollY) * (trackH - thumbH)
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.roundRect(trackX, thumbY, 6, thumbH, 3)
      ctx.fill()
    }

    // Virtual 3D hover cursor
    if (st.cursorPx) {
      ctx.fillStyle = '#fde047'
      ctx.strokeStyle = '#0b111b'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(st.cursorPx.x, st.cursorPx.y, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    this.adapter.setEntityCanvasTexture(spec.entityId, canvas)
  }

  dispose(): void {
    this.disposed = true
    this.detachFromContainer()
    this.states.clear()
  }
}
