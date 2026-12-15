import { describe, expect, it } from 'vitest'
import {
  GUIDE_TARGETS,
  refFractions,
  resolvePlacement,
  snapAxis,
  type ElementBox,
} from './hudLayoutMath'

const box = (left: number, top: number, width = 0.2, height = 0.1): ElementBox => ({
  left,
  top,
  width,
  height,
})

describe('refFractions', () => {
  it('pins corners, edges and centers of the element box', () => {
    expect(refFractions('top-left')).toEqual({ rx: 0, ry: 0 })
    expect(refFractions('bottom-right')).toEqual({ rx: 1, ry: 1 })
    expect(refFractions('center')).toEqual({ rx: 0.5, ry: 0.5 })
    expect(refFractions('top-center')).toEqual({ rx: 0.5, ry: 0 })
    expect(refFractions(undefined)).toEqual({ rx: 0, ry: 0 })
  })
})

describe('resolvePlacement', () => {
  it('keeps a corner-hugging element on top-left with small inward offsets', () => {
    const p = resolvePlacement(box(0.03, 0.05), 'top-left')
    expect(p.anchor).toBe('top-left')
    expect(p.x).toBeCloseTo(3)
    expect(p.y).toBeCloseTo(5)
  })

  it('re-anchors to bottom-right when dragged to the opposite corner', () => {
    const p = resolvePlacement(box(0.75, 0.85), 'top-left')
    expect(p.anchor).toBe('bottom-right')
    expect(p.x).toBeCloseTo(5)
    expect(p.y).toBeCloseTo(5)
  })

  it('chooses the center anchor for a centered element', () => {
    const p = resolvePlacement(box(0.4, 0.45), 'top-left')
    expect(p.anchor).toBe('center')
    expect(p.x).toBeCloseTo(0)
    expect(p.y).toBeCloseTo(0)
  })

  it('keeps right-edge elements on a right anchor with inward offsets', () => {
    const p = resolvePlacement(box(0.9, 0.1, 0.08, 0.08), 'top-center')
    expect(['top-right', 'center-right']).toContain(p.anchor)
    expect(p.x).toBeCloseTo(2)
    expect(p.y).toBeGreaterThanOrEqual(0)
  })

  it('applies hysteresis so the anchor does not flicker at boundaries', () => {
    // center-left and bottom-left score an (FP-noisy) tie at ~42.5
    const b = box(0.2, 0.675, 0.2, 0.1)
    const neutral = resolvePlacement(b, 'top-left')
    expect(['center-left', 'bottom-left']).toContain(neutral.anchor)
    expect(resolvePlacement(b, 'center-left').anchor).toBe('center-left')
    expect(resolvePlacement(b, 'bottom-left').anchor).toBe('bottom-left')
  })

  it('never changes the visual box: any anchor expresses the same geometry', () => {
    const b = box(0.3, 0.6, 0.25, 0.15)
    const p = resolvePlacement(b, 'center')
    const { rx, ry } = refFractions(p.anchor)
    const pinnedX = b.left + rx * b.width
    const pinnedY = b.top + ry * b.height
    const ax = p.anchor.includes('right') ? 1 : p.anchor.includes('left') ? 0 : 0.5
    const ay = p.anchor.startsWith('bottom') ? 1 : p.anchor.startsWith('top') ? 0 : 0.5
    const backX = p.anchor.includes('right') ? ax - p.x / 100 : p.x / 100 + ax
    const backY = p.anchor.startsWith('bottom') ? ay - p.y / 100 : p.y / 100 + ay
    expect(backX).toBeCloseTo(pinnedX, 6)
    expect(backY).toBeCloseTo(pinnedY, 6)
  })
})

describe('snapAxis', () => {
  it('snaps the element center to the stage center guide', () => {
    const r = snapAxis([0.49, 0.59, 0.69])
    expect(r.snapped).toBe(0.5)
    expect(r.shift).toBeCloseTo(0.01)
  })

  it('snaps edges to the safe-area guide', () => {
    const r = snapAxis([0.022, 0.523, 0.7])
    expect(r.snapped).toBe(0.03)
    expect(r.shift).toBeCloseTo(0.008)
  })

  it('stays free when nothing is close to a guide', () => {
    const r = snapAxis([0.2, 0.35, 0.8])
    expect(r.snapped).toBeNull()
    expect(r.shift).toBe(0)
  })

  it('uses symmetric guide targets', () => {
    expect(GUIDE_TARGETS).toEqual([0, 0.03, 0.5, 0.97, 1])
  })
})
