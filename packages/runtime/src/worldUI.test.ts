import { describe, expect, it, vi } from 'vitest'
import { WorldUIRuntime, computeQuadMatrix3d, computeScreenCorners3D } from './worldUI'
import type { WorldUIAdapter, WorldUIScreenSpec } from './worldUI'
import { LabRuntime } from './lab'
import { SceneNode, Vector3 } from '../../graphics/src/scene'

function makeMockCanvas2D() {
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
  }
  return {
    width: 640,
    height: 480,
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement
}

function makeScreenSpec(overrides: Partial<WorldUIScreenSpec> = {}): WorldUIScreenSpec {
  return {
    entityId: 'screen_1',
    entityName: 'Lab Terminal',
    sourceType: 'widgets',
    position: [0, 1.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    width: 2.0,
    height: 1.5,
    resolutionW: 640,
    resolutionH: 480,
    background: '#0b111b',
    accentColor: '#38bdf8',
    title: 'Lab Terminal',
    interactive: true,
    billboard: false,
    widgets: [
      { id: 'hdr', type: 'heading', text: 'Experiment Controls' },
      { id: 'btn_mark', type: 'button', label: 'Add Marker', action: 'lab.mark', eventName: 'on_mark' },
      { id: 'tog_auto', type: 'toggle', label: 'Auto Record', value: false, eventName: 'on_toggle' },
      { id: 'sld_len', type: 'slider', label: 'Length', value: 1.5, min: 0.5, max: 3.0, step: 0.1, unit: 'm', eventName: 'on_slider' },
      { id: 'inp_note', type: 'input', label: 'Note', value: '', placeholder: 'Type note...', action: 'lab.mark', eventName: 'on_note' },
      { id: 'log_out', type: 'log', label: 'Log', lines: ['Booted'] },
      // Extra text lines to force scrollable overflow (maxScrollY > 0)
      { id: 't1', type: 'text', text: 'Line 1' },
      { id: 't2', type: 'text', text: 'Line 2' },
      { id: 't3', type: 'text', text: 'Line 3' },
      { id: 't4', type: 'text', text: 'Line 4' },
      { id: 't5', type: 'text', text: 'Line 5' },
    ],
    ...overrides,
  }
}

function createFakeDom() {
  const containerListeners = new Map<string, Array<(e: unknown) => void>>()
  const windowListeners = new Map<string, Array<(e: unknown) => void>>()

  const container = {
    style: { cursor: '' },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = containerListeners.get(type) ?? []
      list.push(fn)
      containerListeners.set(type, list)
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = containerListeners.get(type) ?? []
      containerListeners.set(type, list.filter((f) => f !== fn))
    },
  } as unknown as HTMLElement

  const fakeWindow = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = windowListeners.get(type) ?? []
      list.push(fn)
      windowListeners.set(type, list)
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = windowListeners.get(type) ?? []
      windowListeners.set(type, list.filter((f) => f !== fn))
    },
  }

  return {
    container,
    fakeWindow,
    emitContainer: (type: string, ev: unknown) => {
      for (const fn of containerListeners.get(type) ?? []) fn(ev)
    },
    emitWindow: (type: string, ev: unknown) => {
      for (const fn of windowListeners.get(type) ?? []) fn(ev)
    },
  }
}

describe('WorldUIRuntime (Interactive 3D World-Space UI)', () => {
  it('raycasts 3D screen planes accurately including rotation and bounds', () => {
    const screen = makeScreenSpec({ position: [0, 1.5, 0], width: 2.0, height: 1.0 })
    const adapter: WorldUIAdapter = {
      getScreens: () => [screen],
      screenToRay: () => ({ origin: [0, 1.5, 3], direction: [0, 0, -1] }),
      getCameraPosition: () => [0, 1.5, 3],
      setEntityCanvasTexture: vi.fn(),
    }
    const rt = new WorldUIRuntime(adapter)
    rt.update()

    // Direct center hit from front (+Z looking -Z)
    const centerHit = rt.raycast([0, 1.5, 3], [0, 0, -1])
    expect(centerHit).not.toBeNull()
    expect(centerHit!.entityId).toBe('screen_1')
    expect(centerHit!.u).toBeCloseTo(0.5, 5)
    expect(centerHit!.v).toBeCloseTo(0.5, 5)
    expect(centerHit!.px).toBeCloseTo(320, 2)
    expect(centerHit!.py).toBeCloseTo(240, 2)
    expect(centerHit!.distance).toBeCloseTo(3, 5)

    // Back-side hit flips U horizontally so interaction stays aligned
    const backHit = rt.raycast([0.5, 1.5, -3], [0, 0, 1])
    expect(backHit).not.toBeNull()
    expect(backHit!.u).toBeCloseTo(0.25, 5)

    // Miss outside screen width
    const miss = rt.raycast([1.5, 1.5, 3], [0, 0, -1])
    expect(miss).toBeNull()

    // Rotated 90 deg around Y (faces +X)
    screen.rotation = [0, Math.PI / 2, 0]
    const rotHit = rt.raycast([4, 1.5, 0], [-1, 0, 0])
    expect(rotHit).not.toBeNull()
    expect(rotHit!.distance).toBeCloseTo(4, 5)
  })

  it('supports programmatic setText, setValue, getValue, appendLog, focus, and blur', () => {
    const screen = makeScreenSpec()
    const events: Array<{ name: string; data: unknown }> = []
    const adapter: WorldUIAdapter = {
      getScreens: () => [screen],
      screenToRay: () => ({ origin: [0, 1.5, 3], direction: [0, 0, -1] }),
      getCameraPosition: () => [0, 1.5, 3],
      setEntityCanvasTexture: vi.fn(),
      onEvent: (name, data) => events.push({ name, data: (data ?? {}) as Record<string, unknown> }),
    }
    const rt = new WorldUIRuntime(adapter)
    rt.update()

    expect(rt.setText('screen_1', 'hdr', 'Updated Header')).toBe(true)
    expect(rt.getValue('screen_1', 'hdr')).toBe('Updated Header')

    expect(rt.setValue('screen_1', 'sld_len', 2.2)).toBe(true)
    expect(rt.getValue('screen_1', 'sld_len')).toBe(2.2)

    expect(rt.appendLog('screen_1', 'New entry', 'log_out')).toBe(true)
    const logWidget = screen.widgets.find((w) => w.id === 'log_out')
    expect(logWidget?.lines).toContain('New entry')

    expect(rt.focus('screen_1', 'inp_note')).toBe(true)
    expect(rt.hasFocus()).toBe(true)
    expect(rt.getFocused()).toEqual({ entityId: 'screen_1', widgetId: 'inp_note' })

    rt.blur()
    expect(rt.hasFocus()).toBe(false)
    expect(events.some((e) => e.name === 'ui3d.blur')).toBe(true)
  })

  it('handles mouse click, slider drag, wheel scroll, and keyboard input when focused', () => {
    const origDoc = globalThis.document
    const origWin = globalThis.window
    const mockCanvas = makeMockCanvas2D()
    const { container, fakeWindow, emitContainer, emitWindow } = createFakeDom()

    // Stub document.createElement('canvas') and window for Node test environment
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => mockCanvas },
    })
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: fakeWindow,
    })

    try {
      const screen = makeScreenSpec()
      const lab = new LabRuntime()
      const events: Array<{ name: string; data: Record<string, unknown> }> = []
      const setTex = vi.fn()
      // Map (x, y) in pixels directly to a ray aimed at the corresponding 3D point on the screen
      const screenToRay = (x: number, y: number) => {
        const u = x / 640
        const v = y / 480
        const wx = (u - 0.5) * screen.width
        const wy = screen.position[1] + (0.5 - v) * screen.height
        return { origin: [wx, wy, 3] as [number, number, number], direction: [0, 0, -1] as [number, number, number] }
      }

      const adapter: WorldUIAdapter = {
        getScreens: () => [screen],
        screenToRay,
        getCameraPosition: () => [0, 1.5, 3],
        setEntityCanvasTexture: setTex,
        getLabRuntime: () => lab,
        onEvent: (name, data) => events.push({ name, data: (data ?? {}) as Record<string, unknown> }),
      }

      const rt = new WorldUIRuntime(adapter)
      rt.attachToContainer(container)
      rt.update()
      expect(setTex).toHaveBeenCalledWith('screen_1', mockCanvas)

      // 1. Click the 'btn_mark' button (heading takes y=64..94, button starts around y=94..132)
      const hitBtn = rt.raycast(screenToRay(120, 110).origin, [0, 0, -1])
      expect(hitBtn?.widgetId).toBe('btn_mark')

      const stopPropagation = vi.fn()
      emitContainer('pointerdown', { button: 0, clientX: 120, clientY: 110, stopPropagation })
      expect(stopPropagation).toHaveBeenCalled()
      expect(rt.hasFocus()).toBe(true)
      expect(events.some((e) => e.name === 'ui3d.click' && e.data.widgetId === 'btn_mark')).toBe(true)
      expect(lab.getAnnotations().length).toBe(1)

      // 2. Wheel scroll down on the 3D screen
      const preventDefault = vi.fn()
      emitContainer('wheel', { clientX: 120, clientY: 110, deltaY: 120, preventDefault, stopPropagation })
      expect(preventDefault).toHaveBeenCalled()
      const scrollAfterWheel = rt.scroll('screen_1', 0)
      expect(scrollAfterWheel).toBeGreaterThan(0)

      // 3. Keyboard Tab navigation & typing into focused 'inp_note' input widget
      rt.focus('screen_1', 'inp_note')
      const stopImmediatePropagation = vi.fn()
      for (const ch of ['H', 'i', '!']) {
        emitWindow('keydown', { key: ch, preventDefault, stopImmediatePropagation })
      }
      expect(rt.getValue('screen_1', 'inp_note')).toBe('Hi!')

      // Backspace removes last character
      emitWindow('keydown', { key: 'Backspace', preventDefault, stopImmediatePropagation })
      expect(rt.getValue('screen_1', 'inp_note')).toBe('Hi')

      // Enter submits input -> adds lab annotation and clears input
      emitWindow('keydown', { key: 'Enter', preventDefault, stopImmediatePropagation })
      expect(rt.getValue('screen_1', 'inp_note')).toBe('')
      expect(events.some((e) => e.name === 'ui3d.submit' && e.data.value === 'Hi')).toBe(true)
      expect(lab.getAnnotations().some((a) => a.label === 'Hi')).toBe(true)

      // 4. Focus slider and adjust via ArrowRight
      rt.focus('screen_1', 'sld_len')
      emitWindow('keydown', { key: 'ArrowRight', preventDefault, stopImmediatePropagation })
      expect(rt.getValue('screen_1', 'sld_len')).toBeCloseTo(1.6, 3)

      // 5. Focus toggle and flip via Space
      rt.focus('screen_1', 'tog_auto')
      emitWindow('keydown', { key: ' ', preventDefault, stopImmediatePropagation })
      expect(rt.getValue('screen_1', 'tog_auto')).toBe(true)

      // 6. Escape blurs 3D UI focus
      emitWindow('keydown', { key: 'Escape', preventDefault, stopImmediatePropagation })
      expect(rt.hasFocus()).toBe(false)

      rt.dispose()
    } finally {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: origDoc })
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWin })
    }
  })

  it('computes 3D screen corners and CSS matrix3d perspective homography for HTML UI / UI Editor screens', () => {
    const spec = makeScreenSpec({
      sourceType: 'html',
      position: [0, 2, 0],
      rotation: [0, 0, 0],
      scale: [2, 1, 0.1],
      width: 1,
      height: 1,
    })
    const [tl, tr, br, bl] = computeScreenCorners3D(spec)
    expect(tl[0]).toBeCloseTo(-1, 4)
    expect(tl[1]).toBeCloseTo(2.5, 4)
    expect(tr[0]).toBeCloseTo(1, 4)
    expect(br[1]).toBeCloseTo(1.5, 4)
    expect(bl[0]).toBeCloseTo(-1, 4)
    expect(tl[2]).toBeGreaterThan(0.05)

    // Identity quad (640x480 -> 640x480)
    const idMat = computeQuadMatrix3d(640, 480, [0, 0], [640, 0], [640, 480], [0, 480])
    expect(idMat).toBe('matrix3d(1.0000000000,0,0,0,0,1.0000000000,0,0,0,0,1,0,0,0,0,1)')

    // Perspective-skewed quad maps all 4 corners accurately via CSS matrix3d
    const dst: Array<[number, number]> = [[120, 80], [540, 110], [520, 430], [100, 460]]
    const perspMat = computeQuadMatrix3d(640, 480, dst[0], dst[1], dst[2], dst[3])
    expect(perspMat).not.toBeNull()
    const vals = perspMat!.slice(9, -1).split(',').map(Number)
    expect(vals.length).toBe(16)
    expect(vals.every(Number.isFinite)).toBe(true)
    const srcPts: Array<[number, number]> = [[0, 0], [640, 0], [640, 480], [0, 480]]
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = srcPts[i]
      const x = vals[0] * sx + vals[4] * sy + vals[12]
      const y = vals[1] * sx + vals[5] * sy + vals[13]
      const w = vals[3] * sx + vals[7] * sy + vals[15]
      expect(x / w).toBeCloseTo(dst[i][0], 3)
      expect(y / w).toBeCloseTo(dst[i][1], 3)
    }

    // Matches SceneNode.worldMatrix() (YXZ Euler + non-uniform scale + parent hierarchy)
    const parent = new SceneNode('parent')
    parent.position.set(1, 0.5, -2)
    parent.rotation.set(0.15, 0.6, 0.1)
    const child = new SceneNode('panel')
    child.position.set(0.3, 1.1, 0.2)
    child.rotation.set(-0.2, 0.4, 0.05)
    child.scale.set(2.2, 1.4, 0.06)
    parent.add(child)

    const wm = Array.from(child.worldMatrix())
    const matCorners = computeScreenCorners3D(
      makeScreenSpec({
        sourceType: 'uiScreen',
        uiScreenId: 'playing',
        worldMatrix: wm,
        width: 1,
        height: 1,
      }),
    )
    const expectedTL = child.localToWorld(new Vector3(-0.5, 0.5, 0.5))
    expect(Math.hypot(matCorners[0][0] - expectedTL.x, matCorners[0][1] - expectedTL.y, matCorners[0][2] - expectedTL.z)).toBeCloseTo(0.005, 4)

    // Without parent, fallback YXZ Euler matches SceneNode.worldMatrix()
    const solo = new SceneNode('solo')
    solo.position.set(0.5, 1.6, -1.2)
    solo.rotation.set(0.25, -0.5, 0.12)
    solo.scale.set(2.2, 1.4, 0.06)
    const viaMatrix = computeScreenCorners3D(
      makeScreenSpec({ sourceType: 'html', worldMatrix: Array.from(solo.worldMatrix()), width: 1, height: 1 }),
    )
    const viaEuler = computeScreenCorners3D(
      makeScreenSpec({
        sourceType: 'html',
        position: [0.5, 1.6, -1.2],
        rotation: [0.25, -0.5, 0.12],
        scale: [2.2, 1.4, 0.06],
        width: 1,
        height: 1,
      }),
    )
    for (let i = 0; i < 4; i++) {
      expect(viaEuler[i][0]).toBeCloseTo(viaMatrix[i][0], 5)
      expect(viaEuler[i][1]).toBeCloseTo(viaMatrix[i][1], 5)
      expect(viaEuler[i][2]).toBeCloseTo(viaMatrix[i][2], 5)
    }
  })
})
