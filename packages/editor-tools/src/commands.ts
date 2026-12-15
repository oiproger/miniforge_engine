import { mat4, quat, vec3 } from 'gl-matrix'
import { sampleTerrainGridHeight, type Terrain } from '../../project-schema/src'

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
