import { anchors, type Anchor } from '../../../packages/project-schema/src'

/**
 * Pure math behind the visual HUD layout editor: drag-to-reanchor placement,
 * guide snapping and anchor selection. All coordinates are stage-normalized
 * fractions (0 = left/top edge, 1 = right/bottom edge).
 */

const AX: Record<string, number> = { left: 0, center: 0.5, right: 1 }
const AY: Record<string, number> = { top: 0, center: 0.5, bottom: 1 }

/** Which point of the element's box the anchor pins (fractions within the box). */
export function refFractions(anchor: Anchor | undefined): { rx: number; ry: number } {
  const [vertical, horizontal = 'center'] = (anchor || 'top-left').split('-')
  return {
    rx: AX[horizontal] ?? 0.5,
    ry: AY[vertical] ?? 0.5,
  }
}

function anchorPoint(a: Anchor): { ax: number; ay: number } {
  const [vertical, horizontal = 'center'] = a.split('-')
  return { ax: AX[horizontal] ?? 0.5, ay: AY[vertical] ?? 0.5 }
}

/** Percent offset the anchor expects for a pinned point (inward-positive). */
function offsetFor(pinned: number, a: number, outwardEdge: boolean): number {
  return outwardEdge ? (a - pinned) * 100 : (pinned - a) * 100
}

export interface ElementBox {
  /** Box left/top in stage fractions plus box size in stage fractions. */
  left: number
  top: number
  width: number
  height: number
}

export interface Placement {
  anchor: Anchor
  x: number
  y: number
}

/**
 * Express a dragged element box through the most natural anchor. The element
 * never visually jumps: every candidate anchor produces the same box, the
 * chosen one simply keeps the offsets small. Anchors that would need outward
 * (negative) offsets are penalized, and the current anchor gets a small
 * hysteresis bonus so it does not flicker at candidate boundaries.
 */
export function resolvePlacement(box: ElementBox, current: Anchor | undefined): Placement {
  let best: { anchor: Anchor; x: number; y: number; score: number } | null = null
  for (const a of anchors) {
    const { ax, ay } = anchorPoint(a)
    const [vertical, horizontal = 'center'] = a.split('-')
    const pinnedX = box.left + refFractions(a).rx * box.width
    const pinnedY = box.top + refFractions(a).ry * box.height
    const x = offsetFor(pinnedX, ax, horizontal === 'right')
    const y = offsetFor(pinnedY, ay, vertical === 'bottom')
    let score = Math.abs(x) + Math.abs(y)
    score += 25 * Math.max(0, -x) + 25 * Math.max(0, -y)
    if (a === current) score -= 2
    if (!best || score < best.score) best = { anchor: a, x, y, score }
  }
  return { anchor: best!.anchor, x: best!.x, y: best!.y }
}

/** Guide lines (stage fractions) the drag magnetically snaps to. */
export const GUIDE_TARGETS = [0, 0.03, 0.5, 0.97, 1]

export interface SnapResult {
  /** How much to shift the box so the nearest point lands on a guide. */
  shift: number
  /** The guide fraction that snapped, or null when free-dragging. */
  snapped: number | null
}

/** Snap the closest of the given box points (edges / center) onto a guide. */
export function snapAxis(points: number[], tol = 0.012): SnapResult {
  let bestShift = 0
  let bestDist = tol
  let snapped: number | null = null
  for (const p of points) {
    for (const t of GUIDE_TARGETS) {
      const dist = Math.abs(p - t)
      if (dist < bestDist) {
        bestDist = dist
        bestShift = t - p
        snapped = t
      }
    }
  }
  return { shift: bestShift, snapped }
}

export const round2 = (n: number) => Math.round(n * 100) / 100
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
