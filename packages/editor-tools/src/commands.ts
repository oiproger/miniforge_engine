import { mat4, quat, vec3 } from 'gl-matrix'
import { sampleTerrainGridHeight, type Terrain, type Vec3 } from '../../project-schema/src'

export type ViewportCommandKind = 'snap-ground' | 'align-surface' | 'camera-to-view'

/** Editor camera pose shared with the runtime camera convention (yaw around Y, pitch around X, 'yxz' order). */
export interface CameraPose {
  position: [number, number, number]
  yaw: number
  pitch: number
}

const SOLID_PRIMITIVES = ['box', 'sphere', 'capsule', 'cone', 'cylinder']

/**
 * Vertical offset so the entity bottom rests on the snapped surface.
 * Primitives are unit sized with a center pivot (see graphics buildBox/buildCapsule/buildLathe),
 * so half of the world Y scale lifts the bottom onto the hit point. Flat shapes and imported
 * models keep their pivot on the surface.
 */
export function groundOffset(shape: string | undefined, scaleY: number): number {
  if (!shape || !SOLID_PRIMITIVES.includes(shape)) return 0
  return Math.abs(scaleY) / 2
}

/** Forward direction for the runtime yaw/pitch convention: dir = (-sin(yaw)cos(pitch), sin(pitch), -cos(yaw)cos(pitch)). */
export function lookDirection(yaw: number, pitch: number): [number, number, number] {
  const cp = Math.cos(pitch)
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]
}

/** Inverse of lookDirection for directions with pitch within +/-90 degrees. */
export function poseFromDirection(direction: [number, number, number]): { yaw: number; pitch: number } {
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1
  const dx = direction[0] / len,
    dy = direction[1] / len,
    dz = direction[2] / len
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  }
}

/** Editor orbit camera pose matching the viewport fly/orbit sync formulas in SceneViewport. */
export function orbitCameraPose(
  target: [number, number, number],
  yaw: number,
  pitch: number,
  distance: number,
): CameraPose {
  const cp = Math.cos(pitch)
  return {
    position: [
      target[0] + distance * Math.sin(yaw) * cp,
      target[1] + distance * Math.sin(pitch),
      target[2] + distance * Math.cos(yaw) * cp,
    ],
    yaw,
    pitch,
  }
}

/** Entity [x, y, z] euler ('yxz' order, like SceneNode.worldMatrix) for a camera looking with yaw/pitch. */
export function eulerFromYawPitch(yaw: number, pitch: number): [number, number, number] {
  return [pitch, yaw, 0]
}

/**
 * Terrain surface normal at grid coordinates via central differences of the heightfield.
 * Returns a unit vector; flat terrain yields [0, 1, 0].
 */
export function terrainNormal(t: Terrain, gx: number, gz: number): [number, number, number] {
  const cell = t.size / t.segments
  const hL = sampleTerrainGridHeight(t, gx - 1, gz)
  const hR = sampleTerrainGridHeight(t, gx + 1, gz)
  const hD = sampleTerrainGridHeight(t, gx, gz - 1)
  const hU = sampleTerrainGridHeight(t, gx, gz + 1)
  const dhdx = (hR - hL) / (2 * cell)
  const dhdz = (hU - hD) / (2 * cell)
  const n = vec3.fromValues(-dhdx, 1, -dhdz)
  vec3.normalize(n, n)
  return [n[0], n[1], n[2]]
}

/** Local 'yxz' euler (radians) from a quaternion — same extraction as SceneNode.setWorldRotation. */
export function eulerYXZFromQuat(q: quat): Vec3 {
  const m = mat4.fromQuat(mat4.create(), q)
  return [
    Math.asin(-Math.max(-1, Math.min(1, m[9]))),
    Math.atan2(m[8], m[10]),
    Math.atan2(m[1], m[5]),
  ]
}

/** Quaternion from a local 'yxz' euler (radians) — the local part of SceneNode.worldRotation. */
export function quatFromEulerYXZ(e: Vec3): quat {
  const k = 180 / Math.PI
  return quat.fromEuler(quat.create(), e[0] * k, e[1] * k, e[2] * k, 'yxz')
}

/**
 * New local euler after applying a world-space rotation `r` to an entity:
 * world' = r * (parentWorld * local), so local' = parentWorld⁻¹ * r * parentWorld * local.
 * `parentWorldQuat` is null for top-level entities.
 */
export function rotatedLocalEuler(localEuler: Vec3, parentWorldQuat: quat | null, r: quat): Vec3 {
  const local = quatFromEulerYXZ(localEuler)
  const world = parentWorldQuat ? quat.multiply(quat.create(), parentWorldQuat, local) : local
  const rotated = quat.multiply(quat.create(), r, world)
  const out = parentWorldQuat
    ? quat.multiply(quat.create(), quat.invert(quat.create(), parentWorldQuat), rotated)
    : rotated
  return eulerYXZFromQuat(out)
}

/** Point rotated around a world pivot by `angle` radians about a unit world axis. */
export function rotatePointAroundPivot(p: Vec3, pivot: Vec3, axis: Vec3, angle: number): Vec3 {
  const rel = vec3.subtract(
    vec3.create(),
    vec3.fromValues(p[0], p[1], p[2]),
    vec3.fromValues(pivot[0], pivot[1], pivot[2]),
  )
  const rotated = vec3.transformQuat(
    vec3.create(),
    rel,
    quat.setAxisAngle(quat.create(), vec3.fromValues(axis[0], axis[1], axis[2]), angle),
  )
  const out = vec3.add(rotated, rotated, vec3.fromValues(pivot[0], pivot[1], pivot[2]))
  return [out[0], out[1], out[2]]
}

/** Point scaled around a world pivot, per world axis. */
export function scalePointAroundPivot(p: Vec3, pivot: Vec3, factor: Vec3): Vec3 {
  return [
    pivot[0] + (p[0] - pivot[0]) * factor[0],
    pivot[1] + (p[1] - pivot[1]) * factor[1],
    pivot[2] + (p[2] - pivot[2]) * factor[2],
  ]
}

/** Local scale multiplied by a world-axis scale factor (exact for parents without their own scale). */
export function scaledLocalScale(localScale: Vec3, factor: Vec3): Vec3 {
  return [localScale[0] * factor[0], localScale[1] * factor[1], localScale[2] * factor[2]]
}

/**
 * World-space direction of a viewport gizmo axis. Handles are drawn along the primary node's
 * parent-space axis, so the world direction is that axis rotated by the parent's world rotation
 * (identity for top-level nodes).
 */
export function gizmoAxisWorld(parentWorldQuat: quat | null, axis: 0 | 1 | 2): Vec3 {
  const unit = vec3.fromValues(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0)
  const v = parentWorldQuat ? vec3.transformQuat(vec3.create(), unit, parentWorldQuat) : unit
  const out = vec3.normalize(vec3.create(), v)
  return [out[0], out[1], out[2]]
}

/**
 * Entity euler ('yxz' order) aligning local +Y with a surface normal while keeping the
 * current yaw: first yaw about Y, then the minimal tilt that maps up to the normal.
 */
export function eulerYXZForNormal(normal: [number, number, number], currentYaw: number): [number, number, number] {
  const n = vec3.fromValues(normal[0], normal[1], normal[2])
  const len = vec3.len(n)
  if (!Number.isFinite(len) || len < 1e-6) return [0, currentYaw, 0]
  vec3.normalize(n, n)
  const up = vec3.fromValues(0, 1, 0)
  const tilt = quat.rotationTo(quat.create(), up, n)
  const yawQ = quat.setAxisAngle(quat.create(), up, currentYaw)
  const total = quat.multiply(quat.create(), tilt, yawQ)
  const m = mat4.fromQuat(mat4.create(), total)
  // Same 'yxz' extraction used by SceneNode.setWorldRotation.
  return [
    Math.asin(-Math.max(-1, Math.min(1, m[9]))),
    Math.atan2(m[8], m[10]),
    Math.atan2(m[1], m[5]),
  ]
}
