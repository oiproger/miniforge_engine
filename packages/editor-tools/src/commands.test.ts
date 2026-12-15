import { describe, expect, it } from 'vitest'
import { makeTerrain } from '../../project-schema/src'
import {
  eulerFromYawPitch,
  eulerYXZForNormal,
  groundOffset,
  lookDirection,
  orbitCameraPose,
  poseFromDirection,
  terrainNormal,
} from './commands'

describe('groundOffset', () => {
  it('lifts solid primitives by half their world height (unit-size center pivot)', () => {
    expect(groundOffset('box', 1)).toBeCloseTo(0.5)
    expect(groundOffset('sphere', 2)).toBeCloseTo(1)
    expect(groundOffset('capsule', 3)).toBeCloseTo(1.5)
    expect(groundOffset('cylinder', 1.4)).toBeCloseTo(0.7)
    expect(groundOffset('cone', 0.8)).toBeCloseTo(0.4)
  })

  it('keeps flat shapes and models pivoted on the surface', () => {
    expect(groundOffset('plane', 2)).toBe(0)
    expect(groundOffset('model', 3)).toBe(0)
    expect(groundOffset(undefined, 2)).toBe(0)
  })
})

describe('lookDirection / poseFromDirection', () => {
  it('round-trips yaw and pitch', () => {
    for (const [yaw, pitch] of [
      [0, 0],
      [0.7, 0.4],
      [-2.1, -0.3],
      [3.0, 0.8],
    ] as const) {
      const back = poseFromDirection(lookDirection(yaw, pitch))
      expect(back.yaw).toBeCloseTo(yaw, 5)
      expect(back.pitch).toBeCloseTo(pitch, 5)
    }
  })

  it('matches the SceneViewport fly sync convention', () => {
    // From syncOrbitFromFly: fwdX = -sin(yaw)*cos(pitch), fwdY = sin(pitch), fwdZ = -cos(yaw)*cos(pitch)
    const yaw = 1.1,
      pitch = 0.25
    const dir = lookDirection(yaw, pitch)
    expect(dir[0]).toBeCloseTo(-Math.sin(yaw) * Math.cos(pitch), 6)
    expect(dir[1]).toBeCloseTo(Math.sin(pitch), 6)
    expect(dir[2]).toBeCloseTo(-Math.cos(yaw) * Math.cos(pitch), 6)
  })
})

describe('orbitCameraPose', () => {
  it('matches the SceneViewport orbit camera formula', () => {
    const target: [number, number, number] = [3, 1, -2]
    const yaw = 0.69,
      pitch = 0.49,
      distance = 23
    const pose = orbitCameraPose(target, yaw, pitch, distance)
    expect(pose.position[0]).toBeCloseTo(target[0] + distance * Math.sin(yaw) * Math.cos(pitch), 6)
    expect(pose.position[1]).toBeCloseTo(target[1] + distance * Math.sin(pitch), 6)
    expect(pose.position[2]).toBeCloseTo(target[2] + distance * Math.cos(yaw) * Math.cos(pitch), 6)
    expect(pose.yaw).toBe(yaw)
    expect(pose.pitch).toBe(pitch)
  })
})

describe('eulerFromYawPitch', () => {
  it('uses the runtime camera convention rotation.set(pitch, yaw, 0)', () => {
    expect(eulerFromYawPitch(1.2, -0.3)).toEqual([-0.3, 1.2, 0])
  })
})

describe('terrainNormal', () => {
  it('returns up for a flat terrain', () => {
    const t = makeTerrain()
    const n = terrainNormal(t, t.segments / 2, t.segments / 2)
    expect(n[0]).toBeCloseTo(0, 5)
    expect(n[1]).toBeCloseTo(1, 5)
    expect(n[2]).toBeCloseTo(0, 5)
  })

  it('tilts against the height gradient', () => {
    const t = makeTerrain()
    const mid = Math.floor(t.segments / 2)
    // Ramp: height rises with x → normal leans toward -x.
    for (let i = 0; i <= t.segments; i++)
      for (let j = 0; j <= t.segments; j++)
        t.heights[j * (t.segments + 1) + i] = (i - mid) * 0.25
    const n = terrainNormal(t, mid, mid)
    expect(n[0]).toBeLessThan(0)
    expect(n[1]).toBeGreaterThan(0)
    expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5)
  })
})

describe('eulerYXZForNormal', () => {
  const upAligned = (e: [number, number, number]) => {
    // Apply 'yxz' euler like SceneNode.worldMatrix and map local +Y through it.
    const k = 180 / Math.PI
    const q = require('gl-matrix').quat.fromEuler(
      require('gl-matrix').quat.create(),
      e[0] * k,
      e[1] * k,
      e[2] * k,
      'yxz',
    )
    const out = require('gl-matrix').vec3.transformQuat(
      require('gl-matrix').vec3.create(),
      require('gl-matrix').vec3.fromValues(0, 1, 0),
      q,
    )
    return [out[0], out[1], out[2]] as [number, number, number]
  }

  it('returns identity tilt for an up normal and preserves yaw', () => {
    const e = eulerYXZForNormal([0, 1, 0], 0.8)
    expect(e[0]).toBeCloseTo(0, 5)
    expect(e[1]).toBeCloseTo(0.8, 5)
    expect(Math.abs(e[2])).toBeLessThan(1e-5)
    const y = upAligned(e)
    expect(y[0]).toBeCloseTo(0, 5)
    expect(y[1]).toBeCloseTo(1, 5)
    expect(y[2]).toBeCloseTo(0, 5)
  })

  it('aligns local +Y with a 45-degree slope', () => {
    const n: [number, number, number] = [Math.SQRT1_2, Math.SQRT1_2, 0]
    const e = eulerYXZForNormal(n, 0)
    const y = upAligned(e)
    expect(y[0]).toBeCloseTo(n[0], 4)
    expect(y[1]).toBeCloseTo(n[1], 4)
    expect(y[2]).toBeCloseTo(n[2], 4)
  })

  it('keeps yaw influence while aligning', () => {
    const n: [number, number, number] = [0, Math.SQRT1_2, Math.SQRT1_2]
    const e = eulerYXZForNormal(n, 1.4)
    const y = upAligned(e)
    expect(y[0]).toBeCloseTo(n[0], 4)
    expect(y[1]).toBeCloseTo(n[1], 4)
    expect(y[2]).toBeCloseTo(n[2], 4)
  })

  it('tolerates degenerate normals', () => {
    const e = eulerYXZForNormal([0, 0, 0], 0.5)
    expect(e[1]).toBeCloseTo(0.5, 5)
  })
})
