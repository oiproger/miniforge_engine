import type { Vec3 } from '../../../project-schema/src'
import type { XRGrabbableTarget, XRHandedness, XRPanelHit, XRPanelTarget, XRTeleportArc } from './types'

export function eulerToQuat(pitch: number, yaw: number, roll = 0): [number, number, number, number] {
  const c1 = Math.cos(yaw * 0.5)
  const s1 = Math.sin(yaw * 0.5)
  const c2 = Math.cos(pitch * 0.5)
  const s2 = Math.sin(pitch * 0.5)
  const c3 = Math.cos(roll * 0.5)
  const s3 = Math.sin(roll * 0.5)
  return [
    s2 * c1 * c3 + c2 * s1 * s3,
    c2 * s1 * c3 - s2 * c1 * s3,
    c2 * c1 * s3 - s2 * s1 * c3,
    c2 * c1 * c3 + s2 * s1 * s3,
  ]
}

export function forwardFromEuler(pitch: number, yaw: number): Vec3 {
  const cp = Math.cos(pitch)
  const x = -Math.sin(yaw) * cp
  const y = Math.sin(pitch)
  const z = -Math.cos(yaw) * cp
  const len = Math.hypot(x, y, z) || 1
  return [x / len, y / len, z / len]
}

export function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / len, v[1] / len, v[2] / len]
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/**
 * Computes a parabolic VR teleportation arc starting from the controller ray
 * and intersecting a horizontal walkable floor plane (`y = floorY`).
 */
export function computeTeleportArc(
  origin: Vec3,
  direction: Vec3,
  hand: XRHandedness,
  opts?: {
    speed?: number
    gravity?: number
    floorY?: number
    maxSteps?: number
    stepDt?: number
    maxDistance?: number
  },
): XRTeleportArc {
  const dir = normalize3(direction)
  const speed = opts?.speed ?? 8.5
  const gravity = opts?.gravity ?? -9.81
  const floorY = opts?.floorY ?? 0
  const maxSteps = opts?.maxSteps ?? 36
  const stepDt = opts?.stepDt ?? 0.055
  const maxDistance = opts?.maxDistance ?? 18

  const points: Vec3[] = [[origin[0], origin[1], origin[2]]]
  let px = origin[0]
  let py = origin[1]
  let pz = origin[2]
  let vx = dir[0] * speed
  let vy = dir[1] * speed
  let vz = dir[2] * speed

  for (let i = 1; i <= maxSteps; i++) {
    const nx = px + vx * stepDt
    const ny = py + vy * stepDt + 0.5 * gravity * stepDt * stepDt
    const nz = pz + vz * stepDt
    vy += gravity * stepDt

    if (py >= floorY && ny <= floorY && py !== ny) {
      const t = (py - floorY) / (py - ny)
      const hx = px + (nx - px) * t
      const hz = pz + (nz - pz) * t
      const hit: Vec3 = [hx, floorY, hz]
      points.push(hit)
      const dist = Math.hypot(hx - origin[0], hz - origin[2])
      return {
        active: true,
        valid: dist <= maxDistance,
        points,
        target: dist <= maxDistance ? hit : null,
        hand,
      }
    }

    px = nx
    py = ny
    pz = nz
    points.push([px, py, pz])
  }

  return { active: true, valid: false, points, target: null, hand }
}

/**
 * Intersects a controller laser ray with a 3D world-space XR UI panel.
 * Returns UV in [0..1, 0..1] (u left->right, v top->bottom) if hit.
 */
export function raycastXRPanel(
  rayOrigin: Vec3,
  rayDir: Vec3,
  panel: XRPanelTarget,
  viewerPosition?: Vec3,
  maxDistance = 12,
): XRPanelHit | null {
  if (!panel.interactive) return null
  const dir = normalize3(rayDir)

  // Compute panel normal & basis axes
  let normal: Vec3
  if (panel.billboard && viewerPosition) {
    normal = normalize3([
      viewerPosition[0] - panel.position[0],
      0,
      viewerPosition[2] - panel.position[2],
    ])
  } else {
    const yaw = panel.rotation[1] ?? 0
    const pitch = panel.rotation[0] ?? 0
    // Panel front faces +Z in local space rotated by yaw/pitch
    const cp = Math.cos(pitch)
    normal = normalize3([Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp])
  }

  const denom = dot3(dir, normal)
  if (Math.abs(denom) < 1e-5) return null

  const diff: Vec3 = [
    panel.position[0] - rayOrigin[0],
    panel.position[1] - rayOrigin[1],
    panel.position[2] - rayOrigin[2],
  ]
  const t = dot3(diff, normal) / denom
  if (t <= 0.01 || t > maxDistance) return null

  const hitPoint: Vec3 = [
    rayOrigin[0] + dir[0] * t,
    rayOrigin[1] + dir[1] * t,
    rayOrigin[2] + dir[2] * t,
  ]

  const upHint: Vec3 = Math.abs(normal[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]
  const right = normalize3(cross3(upHint, normal))
  const up = normalize3(cross3(normal, right))

  const rel: Vec3 = [
    hitPoint[0] - panel.position[0],
    hitPoint[1] - panel.position[1],
    hitPoint[2] - panel.position[2],
  ]
  const localX = dot3(rel, right)
  const localY = dot3(rel, up)
  const halfW = Math.max(0.05, panel.width * 0.5)
  const halfH = Math.max(0.05, panel.height * 0.5)

  if (Math.abs(localX) > halfW || Math.abs(localY) > halfH) return null

  const u = (localX + halfW) / (2 * halfW)
  const v = 1 - (localY + halfH) / (2 * halfH)
  return {
    entityId: panel.id,
    distance: t,
    point: hitPoint,
    uv: [Number(u.toFixed(4)), Number(v.toFixed(4))],
  }
}

interface ActiveGrab {
  entityId: string
  offset: Vec3
  originPosition: Vec3
  returnOnDrop: boolean
  throwVelocityScale: number
  history: Array<{ pos: Vec3; dt: number }>
}

/**
 * Tracks grabbed 3D entities per VR hand, computes smooth throw velocity on release,
 * and supports return-on-drop for virtual laboratory instruments.
 */
export class XRGrabSystem {
  private active = new Map<XRHandedness, ActiveGrab>()

  getGrabbedId(hand: XRHandedness): string | null {
    return this.active.get(hand)?.entityId ?? null
  }

  findCandidate(
    controllerPos: Vec3,
    rayOrigin: Vec3,
    rayDir: Vec3,
    targets: XRGrabbableTarget[],
    maxDirectDist = 0.65,
    maxRayDist = 3.2,
  ): XRGrabbableTarget | null {
    const dir = normalize3(rayDir)
    let best: { target: XRGrabbableTarget; score: number } | null = null

    for (const target of targets) {
      if (!target.enabled) continue
      const directDist = Math.hypot(
        target.position[0] - controllerPos[0],
        target.position[1] - controllerPos[1],
        target.position[2] - controllerPos[2],
      )
      if (directDist <= maxDirectDist) {
        if (!best || directDist < best.score) best = { target, score: directDist }
        continue
      }
      // Distance grab via controller ray
      const toObj: Vec3 = [
        target.position[0] - rayOrigin[0],
        target.position[1] - rayOrigin[1],
        target.position[2] - rayOrigin[2],
      ]
      const proj = dot3(toObj, dir)
      if (proj > 0 && proj <= maxRayDist) {
        const perpX = toObj[0] - dir[0] * proj
        const perpY = toObj[1] - dir[1] * proj
        const perpZ = toObj[2] - dir[2] * proj
        const perpDist = Math.hypot(perpX, perpY, perpZ)
        if (perpDist <= 0.45) {
          const score = maxDirectDist + proj * 0.25 + perpDist
          if (!best || score < best.score) best = { target, score }
        }
      }
    }
    return best?.target ?? null
  }

  grab(hand: XRHandedness, controllerPos: Vec3, target: XRGrabbableTarget): boolean {
    if (!target.enabled) return false
    const offset: Vec3 =
      target.grabMode === 'snap'
        ? [0, 0, 0]
        : [
            target.position[0] - controllerPos[0],
            target.position[1] - controllerPos[1],
            target.position[2] - controllerPos[2],
          ]
    this.active.set(hand, {
      entityId: target.id,
      offset,
      originPosition: [...target.position] as Vec3,
      returnOnDrop: target.returnOnDrop,
      throwVelocityScale: target.throwVelocityScale,
      history: [{ pos: [...target.position] as Vec3, dt: 0.016 }],
    })
    return true
  }

  update(hand: XRHandedness, controllerPos: Vec3, dt: number): { entityId: string; position: Vec3 } | null {
    const grab = this.active.get(hand)
    if (!grab) return null
    const nextPos: Vec3 = [
      controllerPos[0] + grab.offset[0],
      controllerPos[1] + grab.offset[1],
      controllerPos[2] + grab.offset[2],
    ]
    grab.history.push({ pos: nextPos, dt: Math.max(0.001, dt) })
    if (grab.history.length > 6) grab.history.shift()
    return { entityId: grab.entityId, position: nextPos }
  }

  release(hand: XRHandedness): { entityId: string; throwVelocity: Vec3; resetPosition?: Vec3 } | null {
    const grab = this.active.get(hand)
    if (!grab) return null
    this.active.delete(hand)

    let vx = 0
    let vy = 0
    let vz = 0
    if (grab.history.length >= 2) {
      const first = grab.history[0]
      const last = grab.history[grab.history.length - 1]
      const totalDt = grab.history.slice(1).reduce((acc, s) => acc + s.dt, 0) || 0.016
      const scale = grab.throwVelocityScale
      vx = ((last.pos[0] - first.pos[0]) / totalDt) * scale
      vy = ((last.pos[1] - first.pos[1]) / totalDt) * scale
      vz = ((last.pos[2] - first.pos[2]) / totalDt) * scale
    }

    return {
      entityId: grab.entityId,
      throwVelocity: [vx, vy, vz],
      resetPosition: grab.returnOnDrop ? grab.originPosition : undefined,
    }
  }

  clear(): void {
    this.active.clear()
  }
}
