import type { UIElement, Vec3 } from '../../../project-schema/src'
import { buildHtmlWidgetSrcdoc } from '../overlay'
import type { WorldUIAdapter, WorldUIScreenSpec } from './types'

type Pt2 = [number, number]

/**
 * Rotates a local point using YXZ Euler order (R_y * R_x * R_z),
 * matching SceneNode.worldMatrix() and LittleJS matrix4Compose.
 */
export function rotatePointYXZ(p: Vec3, rot: Vec3): Vec3 {
  const [rx, ry, rz] = rot
  let [x, y, z] = p
  // Rotate Z
  const cz = Math.cos(rz), sz = Math.sin(rz)
  const x1 = x * cz - y * sz
  const y1 = x * sz + y * cz
  x = x1; y = y1
  // Rotate X
  const cx = Math.cos(rx), sx = Math.sin(rx)
  const y2 = y * cx - z * sx
  const z2 = y * sx + z * cx
  y = y2; z = z2
  // Rotate Y
  const cy = Math.cos(ry), sy = Math.sin(ry)
  const x3 = x * cy + z * sy
  const z3 = -x * sy + z * cy
  return [x3, y, z3]
}

/**
 * Computes the 4 world-space corners [topLeft, topRight, bottomRight, bottomLeft]
 * on the front (+Z) face of a 3D UI panel. Uses the live column-major worldMatrix
 * when available so it matches the rendered 3D mesh pixel-for-pixel (including
 * parent hierarchy, animations, and YXZ Euler order).
 */
export function computeScreenCorners3D(spec: WorldUIScreenSpec): [Vec3, Vec3, Vec3, Vec3] {
  const m = spec.worldMatrix
  if (m && m.length === 16) {
    const hw = Math.max(0.05, Math.abs(spec.width || 1)) * 0.5
    const hh = Math.max(0.05, Math.abs(spec.height || 1)) * 0.5
    const nLen = Math.hypot(m[8], m[9], m[10]) || 1
    const ox = (m[8] / nLen) * 0.005
    const oy = (m[9] / nLen) * 0.005
    const oz = (m[10] / nLen) * 0.005
    const xform = (lx: number, ly: number, lz: number): Vec3 => [
      m[0] * lx + m[4] * ly + m[8] * lz + m[12] + ox,
      m[1] * lx + m[5] * ly + m[9] * lz + m[13] + oy,
      m[2] * lx + m[6] * ly + m[10] * lz + m[14] + oz,
    ]
    return [
      xform(-hw, hh, 0.5),
      xform(hw, hh, 0.5),
      xform(hw, -hh, 0.5),
      xform(-hw, -hh, 0.5),
    ]
  }

  const halfW = Math.max(0.05, spec.width * Math.abs(spec.scale[0] || 1) * 0.5)
  const halfH = Math.max(0.05, spec.height * Math.abs(spec.scale[1] || 1) * 0.5)
  const frontZ = Math.abs(spec.scale[2] || 0) * 0.5 + 0.005

  const localCorners: [Vec3, Vec3, Vec3, Vec3] = [
    [-halfW, halfH, frontZ],
    [halfW, halfH, frontZ],
    [halfW, -halfH, frontZ],
    [-halfW, -halfH, frontZ],
  ]

  return localCorners.map((c) => {
    const r = rotatePointYXZ(c, spec.rotation)
    return [
      spec.position[0] + r[0],
      spec.position[1] + r[1],
      spec.position[2] + r[2],
    ] as Vec3
  }) as [Vec3, Vec3, Vec3, Vec3]
}

/**
 * Solves the 2D projective homography mapping the rectangle
 * (0,0), (w,0), (w,h), (0,h) to screen-space quad points (tl, tr, br, bl)
 * and returns a CSS `matrix3d(...)` transform string.
 */
export function computeQuadMatrix3d(
  w: number,
  h: number,
  tl: Pt2,
  tr: Pt2,
  br: Pt2,
  bl: Pt2,
): string | null {
  if (w <= 0 || h <= 0) return null
  const src: Pt2[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]
  const dst: Pt2[] = [tl, tr, br, bl]

  // Build 8x9 augmented matrix for A * x = b
  const M: number[][] = []
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = src[i]
    const [dx, dy] = dst[i]
    M.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, dx])
    M.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, dy])
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < 8; col++) {
    let pivotRow = col
    let maxAbs = Math.abs(M[col][col])
    for (let row = col + 1; row < 8; row++) {
      const v = Math.abs(M[row][col])
      if (v > maxAbs) {
        maxAbs = v
        pivotRow = row
      }
    }
    if (maxAbs < 1e-10) return null
    if (pivotRow !== col) {
      const tmp = M[col]
      M[col] = M[pivotRow]
      M[pivotRow] = tmp
    }
    const pivot = M[col][col]
    for (let j = col; j <= 8; j++) M[col][j] /= pivot
    for (let row = 0; row < 8; row++) {
      if (row === col) continue
      const factor = M[row][col]
      if (factor === 0) continue
      for (let j = col; j <= 8; j++) M[row][j] -= factor * M[col][j]
    }
  }

  const [a, b, c, d, e, f, g, hVal] = M.map((r) => r[8])
  if (![a, b, c, d, e, f, g, hVal].every(Number.isFinite)) return null

  // CSS matrix3d is column-major 4x4:
  // [ a d 0 g
  //   b e 0 hVal
  //   0 0 1 0
  //   c f 0 1 ]
  const fmt = (n: number) => (Math.abs(n) < 1e-12 ? '0' : n.toFixed(10))
  return `matrix3d(${fmt(a)},${fmt(d)},0,${fmt(g)},${fmt(b)},${fmt(e)},0,${fmt(hVal)},0,0,1,0,${fmt(c)},${fmt(f)},0,1)`
}

function uiElementLayout(item: UIElement): Partial<CSSStyleDeclaration> {
  const x = `${item.x ?? 0}%`
  const y = `${item.y ?? 0}%`
  const w = item.width ? `${item.width}%` : ''
  const h = item.height ? `${item.height}%` : ''
  const anchor = item.anchor || 'top-left'
  const style: Partial<CSSStyleDeclaration> = { width: w, height: h }
  let tx = '0%'
  let ty = '0%'
  if (anchor.includes('left')) style.left = x
  else if (anchor.includes('right')) style.right = x
  else {
    style.left = `calc(50% + ${x})`
    tx = '-50%'
  }
  if (anchor.startsWith('top')) style.top = y
  else if (anchor.startsWith('bottom')) style.bottom = y
  else {
    style.top = `calc(50% + ${y})`
    ty = '-50%'
  }
  if (tx !== '0%' || ty !== '0%') style.transform = `translate(${tx}, ${ty})`
  return style
}

interface MountedDomSurface {
  entityId: string
  frameId: string
  root: HTMLDivElement
  iframe: HTMLIFrameElement | null
  contentKey: string
  elementNodes: Map<string, HTMLElement>
  nestedFrames: HTMLIFrameElement[]
}

/**
 * Projects native HTML UI assets and UI Editor Screens/Elements directly into 3D space
 * using real-time CSS `matrix3d` perspective homography, preserving native mouse clicks,
 * wheel scrolling, and keyboard focus input.
 */
export class WorldUIDomProjector {
  private layer: HTMLDivElement | null = null
  private surfaces = new Map<string, MountedDomSurface>()
  private focusedEntityId: string | null = null
  private onMessageHandler: ((ev: MessageEvent) => void) | null = null
  private onKeyDownHandler: ((ev: KeyboardEvent) => void) | null = null

  constructor(private adapter: WorldUIAdapter) {}

  attach(container: HTMLElement): void {
    this.detach()
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    if (!container || typeof container.appendChild !== 'function') return

    const layer = document.createElement('div')
    layer.className = 'mf-world-ui-dom-layer'
    layer.style.cssText =
      'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:6;user-select:none;'
    container.appendChild(layer)
    this.layer = layer

    this.onMessageHandler = (ev: MessageEvent) => {
      const d = ev.data
      if (!d?.__mfHtml || typeof d.frameId !== 'string') return
      for (const s of this.surfaces.values()) {
        const matchesMain = s.iframe && ev.source === s.iframe.contentWindow && d.frameId === s.frameId
        const matchesNested = s.nestedFrames.some((f) => ev.source === f.contentWindow)
        if (!matchesMain && !matchesNested) continue
        if (d.kind === 'emit' && d.payload?.name) {
          this.adapter.onEvent?.(String(d.payload.name), d.payload.data)
        } else if (d.kind === 'setVar' && d.payload?.key) {
          this.adapter.onSetVar?.(String(d.payload.key), d.payload.value)
        } else if (d.kind === 'action' && d.payload?.name) {
          this.adapter.onUIAction?.(String(d.payload.name), d.payload.data ? String(d.payload.data) : undefined)
          this.adapter.onEvent?.(String(d.payload.name), d.payload.data)
        }
        break
      }
    }
    window.addEventListener('message', this.onMessageHandler)

    this.onKeyDownHandler = (ev: KeyboardEvent) => {
      if (!this.focusedEntityId) return
      if (ev.key === 'Escape') {
        this.blur()
        ev.preventDefault()
        ev.stopPropagation()
        return
      }
      // Keep keyboard input inside focused 3D DOM UI instead of triggering game WASD controls
      const active = document.activeElement
      const s = this.surfaces.get(this.focusedEntityId)
      if (s && active && (s.root.contains(active) || active === s.iframe)) {
        ev.stopPropagation()
      }
    }
    window.addEventListener('keydown', this.onKeyDownHandler, true)
  }

  detach(): void {
    if (this.onMessageHandler && typeof window !== 'undefined') {
      window.removeEventListener('message', this.onMessageHandler)
    }
    if (this.onKeyDownHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownHandler, true)
    }
    this.onMessageHandler = null
    this.onKeyDownHandler = null
    for (const s of this.surfaces.values()) s.root.remove()
    this.surfaces.clear()
    this.layer?.remove()
    this.layer = null
    this.focusedEntityId = null
  }

  hasFocus(): boolean {
    return this.focusedEntityId !== null
  }

  getFocusedEntityId(): string | null {
    return this.focusedEntityId
  }

  blur(): void {
    const prev = this.focusedEntityId
    this.focusedEntityId = null
    if (prev) {
      const s = this.surfaces.get(prev)
      if (s) s.root.style.outline = '1px solid rgba(148,163,184,0.35)'
    }
    if (typeof document !== 'undefined' && typeof (document.activeElement as HTMLElement | null)?.blur === 'function') {
      ;(document.activeElement as HTMLElement).blur()
    }
  }

  forwardEvent(name: string, data: unknown): void {
    const msg = { __mfToHtml: true, name, data }
    for (const s of this.surfaces.values()) {
      s.iframe?.contentWindow?.postMessage(msg, '*')
      for (const nf of s.nestedFrames) nf.contentWindow?.postMessage(msg, '*')
    }
  }

  update(screens: WorldUIScreenSpec[]): void {
    if (!this.layer || !this.adapter.worldToScreen) return
    const domScreens = screens.filter((s) => s.sourceType !== 'widgets')
    const seen = new Set<string>()
    const vars = this.adapter.getVariables?.() ?? {}

    for (const spec of domScreens) {
      seen.add(spec.entityId)
      let surface = this.surfaces.get(spec.entityId)
      if (!surface) {
        surface = this.createSurface(spec)
        this.surfaces.set(spec.entityId, surface)
        this.layer.appendChild(surface.root)
      }

      // Sync dimensions & interactivity
      surface.root.style.width = `${spec.resolutionW}px`
      surface.root.style.height = `${spec.resolutionH}px`
      surface.root.style.opacity = String(spec.opacity ?? 1)
      surface.root.style.pointerEvents = spec.interactive ? 'auto' : 'none'
      surface.root.style.overflow = spec.scrollable !== false ? 'auto' : 'hidden'
      surface.root.style.outline =
        this.focusedEntityId === spec.entityId
          ? `2px solid ${spec.accentColor || '#38bdf8'}`
          : '1px solid rgba(148,163,184,0.35)'

      // Sync bound content (HTML UI asset / UI Screen / UI Element)
      this.syncSurfaceContent(surface, spec, vars)

      // Project 3D corners to screen space and compute CSS matrix3d homography
      const corners = computeScreenCorners3D(spec)
      const projected = corners.map((c) => this.adapter.worldToScreen!(c))
      const allInFront = projected.every((p) => p.depth > 0.08)

      if (!allInFront) {
        surface.root.style.display = 'none'
        continue
      }

      const [tl, tr, br, bl] = projected
      // Back-face culling in screen space (clockwise winding in screen coordinates has positive signed area)
      const cross = (tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x)
      if (cross <= 1) {
        surface.root.style.display = 'none'
        continue
      }

      const mat = computeQuadMatrix3d(
        spec.resolutionW,
        spec.resolutionH,
        [tl.x, tl.y],
        [tr.x, tr.y],
        [br.x, br.y],
        [bl.x, bl.y],
      )
      if (!mat) {
        surface.root.style.display = 'none'
        continue
      }

      surface.root.style.display = 'block'
      surface.root.style.transform = mat
      // Depth-sort closer panels in front of farther ones
      const avgDepth = (tl.depth + tr.depth + br.depth + bl.depth) * 0.25
      surface.root.style.zIndex = String(Math.max(1, 10000 - Math.round(avgDepth * 100)))
    }

    for (const id of [...this.surfaces.keys()]) {
      if (!seen.has(id)) {
        if (this.focusedEntityId === id) this.focusedEntityId = null
        this.surfaces.get(id)?.root.remove()
        this.surfaces.delete(id)
      }
    }
  }

  private createSurface(spec: WorldUIScreenSpec): MountedDomSurface {
    const root = document.createElement('div')
    root.className = 'mf-world-ui-surface'
    root.tabIndex = 0
    root.style.cssText =
      'position:absolute;left:0;top:0;transform-origin:0 0;box-sizing:border-box;' +
      'background:rgba(11,17,27,0.92);color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;' +
      'border-radius:4px;will-change:transform;'

    root.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      this.focusedEntityId = spec.entityId
      root.focus({ preventScroll: true })
    })
    root.addEventListener(
      'wheel',
      (e) => {
        // Prevent 3D camera zoom when scrolling inside the 3D UI surface
        e.stopPropagation()
      },
      { passive: true },
    )

    return {
      entityId: spec.entityId,
      frameId: `worldui-${spec.entityId}`,
      root,
      iframe: null,
      contentKey: '',
      elementNodes: new Map(),
      nestedFrames: [],
    }
  }

  private syncSurfaceContent(
    surface: MountedDomSurface,
    spec: WorldUIScreenSpec,
    vars: Record<string, unknown>,
  ): void {
    if (spec.sourceType === 'html') {
      const asset = spec.htmlAssetId ? this.adapter.resolveHtmlAsset?.(spec.htmlAssetId) : null
      const html = asset?.html ?? spec.html ?? ''
      const css = asset?.css ?? spec.css ?? ''
      const js = asset?.js ?? spec.js ?? ''
      const key = `html:${spec.htmlAssetId || ''}:${html.length}:${css.length}:${js.length}:${html.slice(0, 64)}`
      if (surface.contentKey !== key) {
        surface.contentKey = key
        surface.root.textContent = ''
        surface.elementNodes.clear()
        surface.nestedFrames = []

        const iframe = document.createElement('iframe')
        iframe.setAttribute('sandbox', 'allow-scripts allow-forms')
        iframe.setAttribute('allowtransparency', 'true')
        iframe.style.cssText = 'width:100%;height:100%;border:0;background:transparent;display:block;color-scheme:dark;'
        const bodyHtml =
          html ||
          `<div style="padding:20px;color:#e2e8f0;font-family:system-ui,sans-serif">
            <h3 style="margin:0 0 8px;color:#38bdf8">${spec.title || spec.entityName}</h3>
            <p style="margin:0;opacity:.75;font-size:13px">Select an HTML UI asset or UI Editor Screen/Element in the Inspector.</p>
          </div>`
        iframe.srcdoc = buildHtmlWidgetSrcdoc(surface.frameId, bodyHtml, css, js)
        surface.root.appendChild(iframe)
        surface.iframe = iframe
      }
      return
    }

    // UI Editor Screen or single UI Editor Element
    const resolved =
      spec.sourceType === 'uiScreen'
        ? this.adapter.resolveUIScreen?.(spec.uiScreenId || '')
        : this.adapter.resolveUIElement?.(spec.uiElementId || '')
    const items: UIElement[] = resolved?.items ?? []
    const bg = (spec.sourceType === 'uiScreen' ? (resolved as { background?: string } | null)?.background : undefined) || spec.background || 'rgba(11,17,27,0.88)'
    const key = `${spec.sourceType}:${spec.uiScreenId || spec.uiElementId || ''}:${items.map((i) => `${i.id}:${i.type}:${i.text || ''}:${i.visible}`).join('|')}`

    if (surface.contentKey !== key) {
      surface.contentKey = key
      surface.iframe = null
      surface.root.textContent = ''
      surface.elementNodes.clear()
      surface.nestedFrames = []
      surface.root.style.background = bg

      if (!items.length) {
        const empty = document.createElement('div')
        empty.style.cssText = 'padding:20px;font-size:13px;color:#94a3b8;'
        empty.textContent =
          spec.sourceType === 'uiScreen'
            ? `No UI elements found in screen "${spec.uiScreenId || '(none)'}". Select a screen in Inspector or edit in UI Editor.`
            : `UI element "${spec.uiElementId || '(none)'}" not found. Select a UI Element in Inspector.`
        surface.root.appendChild(empty)
        return
      }

      const stage = document.createElement('div')
      stage.style.cssText = 'position:relative;width:100%;height:100%;min-height:100%;'
      surface.root.appendChild(stage)

      const itemIds = new Set(items.map((i) => i.id))
      const ordered = [
        ...items.filter((i) => !i.parentId || !itemIds.has(i.parentId)),
        ...items.filter((i) => i.parentId && itemIds.has(i.parentId)),
      ]

      for (const item of ordered) {
        const parent = item.parentId && surface.elementNodes.has(item.parentId) ? surface.elementNodes.get(item.parentId)! : stage
        const el = document.createElement(
          item.type === 'button'
            ? 'button'
            : item.type === 'image'
              ? 'img'
              : item.type === 'progress'
                ? 'progress'
                : 'div',
        )

        if (item.type === 'html') {
          const asset = item.asset ? this.adapter.resolveHtmlAsset?.(item.asset) : null
          const iframe = document.createElement('iframe')
          iframe.setAttribute('sandbox', 'allow-scripts allow-forms')
          iframe.setAttribute('allowtransparency', 'true')
          iframe.style.cssText = 'width:100%;height:100%;border:0;background:transparent;display:block;'
          iframe.srcdoc = buildHtmlWidgetSrcdoc(
            `${surface.frameId}-${item.id}`,
            item.html ?? asset?.html ?? '',
            asset?.css ?? '',
            asset?.js ?? '',
          )
          el.appendChild(iframe)
          surface.nestedFrames.push(iframe)
        } else if (el instanceof HTMLImageElement) {
          el.src = (item.asset ? this.adapter.resolveAssetData?.(item.asset) : '') || ''
          el.alt = item.text || ''
        } else if (item.type !== 'progress') {
          el.textContent = item.text || ''
        }

        el.hidden = item.visible === false
        const isRootSingle = spec.sourceType === 'uiElement' && item.id === spec.uiElementId
        Object.assign(el.style, {
          position: 'absolute',
          ...(isRootSingle
            ? { inset: '0', width: '100%', height: '100%' }
            : uiElementLayout(item)),
          color: item.color || '#f8fafc',
          fontSize: `${item.fontSize || 16}px`,
          textAlign: item.align || 'left',
          zIndex: String(item.zIndex || 0),
          background:
            item.background ||
            (item.type === 'button'
              ? 'rgba(56, 189, 248, 0.22)'
              : item.type === 'blur'
                ? 'rgba(18, 26, 32, 0.35)'
                : ''),
          borderRadius: Number.isFinite(item.borderRadius) ? `${item.borderRadius}px` : item.type === 'button' ? '8px' : '',
          border: item.borderColor
            ? `1px solid ${item.borderColor}`
            : item.type === 'button'
              ? '1px solid rgba(56, 189, 248, 0.5)'
              : 'none',
          padding: item.type === 'button' ? '8px 14px' : '',
          cursor: item.type === 'button' ? 'pointer' : '',
          boxSizing: 'border-box',
          pointerEvents: item.type === 'button' || item.type === 'html' ? 'auto' : 'none',
        })

        if (item.type === 'button') {
          el.addEventListener('click', (e) => {
            e.stopPropagation()
            if (item.action === 'event' && item.event) {
              this.adapter.onEvent?.(item.event, { entityId: spec.entityId, uiId: item.id })
            } else if (item.action) {
              this.adapter.onUIAction?.(item.action, item.target, item)
            }
            this.adapter.onEvent?.('ui3d.click', { entityId: spec.entityId, widgetId: item.id })
          })
        }

        surface.elementNodes.set(item.id, el)
        parent.appendChild(el)
      }
    }

    // Live-bind variables (progress, counter, text with variable)
    for (const item of items) {
      const el = surface.elementNodes.get(item.id)
      if (!el || ['container', 'html', 'image'].includes(item.type)) continue
      const explicit = Number.isFinite(item.value) ? item.value : undefined
      const val = explicit ?? (item.variable ? vars[item.variable] ?? 0 : undefined)
      if (el instanceof HTMLProgressElement) {
        el.max = Number.isFinite(item.max) && (item.max ?? 0) > 0 ? Number(item.max) : 100
        el.value = Number(val) || 0
      } else if (item.variable || (item.type === 'counter' && explicit !== undefined)) {
        const nextText = [item.text || '', String(val ?? 0)].filter(Boolean).join(' ')
        if (el.textContent !== nextText) el.textContent = nextText
      }
    }
  }
}
