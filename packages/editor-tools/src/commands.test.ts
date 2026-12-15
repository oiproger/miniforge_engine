import { describe, expect, it } from 'vitest'
import { quat, vec3 } from 'gl-matrix'
import { makeTerrain } from '../../project-schema/src'
import {
  eulerFromYawPitch,
  eulerYXZForNormal,
  eulerYXZFromQuat,
  gizmoAxisWorld,
  groundOffset,
  lookDirection,
  orbitCameraPose,
  poseFromDirection,
  quatFromEulerYXZ,
  rotatePointAroundPivot,
  rotatedLocalEuler,
  scalePointAroundPivot,
  scaledLocalScale,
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

describe('rotatePointAroundPivot', () => {
  it('rotates about the world origin (right-hand rule around +Y)', () => {
    const out = rotatePointAroundPivot([1, 0, 0], [0, 0, 0], [0, 1, 0], Math.PI / 2)
    expect(out[0]).toBeCloseTo(0, 6)
    expect(out[1]).toBeCloseTo(0, 6)
    expect(out[2]).toBeCloseTo(-1, 6)
  })

  it('keeps the pivot offset and fixes points on the axis', () => {
    const out = rotatePointAroundPivot([6, 0, 0], [5, 0, 0], [0, 1, 0], Math.PI / 2)
    expect(out[0]).toBeCloseTo(5, 6)
    expect(out[2]).toBeCloseTo(-1, 6)
    const onAxis = rotatePointAroundPivot([0, 7, 0], [0, 0, 0], [0, 1, 0], 1.234)
    expect(onAxis[1]).toBeCloseTo(7, 6)
    expect(Math.hypot(onAxis[0], onAxis[2])).toBeCloseTo(0, 6)
  })
})

describe('scalePointAroundPivot / scaledLocalScale', () => {
  it('scales offsets per world axis around the pivot', () => {
    const out = scalePointAroundPivot([6, 2, -4], [5, 0, 0], [2, 3, 1])
    expect(out[0]).toBeCloseTo(7, 6)
    expect(out[1]).toBeCloseTo(6, 6)
    expect(out[2]).toBeCloseTo(-4, 6)
    const fixed = scalePointAroundPivot([5, 0, 0], [5, 0, 0], [2, 2, 2])
    expect(fixed[0]).toBeCloseTo(5, 6)
    expect(fixed[1]).toBeCloseTo(0, 6)
    expect(fixed[2]).toBeCloseTo(0, 6)
  })

  it('multiplies local scales component-wise', () => {
    expect(scaledLocalScale([2, 3, 4], [0.5, 2, 1])).toEqual([1, 6, 4])
  })
})

describe('quatFromEulerYXZ / eulerYXZFromQuat', () => {
  it('round-trips a local euler', () => {
    const e: [number, number, number] = [0.3, 1.1, -0.4]
    const back = eulerYXZFromQuat(quatFromEulerYXZ(e))
    expect(back[0]).toBeCloseTo(e[0], 5)
    expect(back[1]).toBeCloseTo(e[1], 5)
    expect(back[2]).toBeCloseTo(e[2], 5)
  })
})

describe('rotatedLocalEuler', () => {
  it('matches the per-axis convention for world-Y rotations of a top-level entity', () => {
    const local: [number, number, number] = [0.2, 0.9, -0.1]
    const angle = Math.PI / 6
    const out = rotatedLocalEuler(
      local,
      null,
      quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), angle),
    )
    // 'yxz' order puts Y outermost, so a world-Y premultiply just adds to the yaw.
    expect(out[0]).toBeCloseTo(local[0], 5)
    expect(out[1]).toBeCloseTo(local[1] + angle, 5)
    expect(out[2]).toBeCloseTo(local[2], 5)
  })

  it('compensates the parent world rotation', () => {
    const local: [number, number, number] = [0.2, 0.9, -0.1]
    const parent = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), 0.7)
    const r = quat.setAxisAngle(quat.create(), vec3.fromValues(1, 0, 0), Math.PI / 5)
    const out = rotatedLocalEuler(local, parent, r)
    const worldAfter = quat.multiply(quat.create(), parent, quatFromEulerYXZ(out))
    const expectedWorld = quat.multiply(
      quat.create(),
      r,
      quat.multiply(quat.create(), parent, quatFromEulerYXZ(local)),
    )
    const a = eulerYXZFromQuat(worldAfter)
    const b = eulerYXZFromQuat(expectedWorld)
    expect(a[0]).toBeCloseTo(b[0], 4)
    expect(a[1]).toBeCloseTo(b[1], 4)
    expect(a[2]).toBeCloseTo(b[2], 4)
  })
})

describe('gizmoAxisWorld', () => {
  it('returns unit world axes for top-level nodes', () => {
    expect(gizmoAxisWorld(null, 0)).toEqual([1, 0, 0])
    expect(gizmoAxisWorld(null, 1)).toEqual([0, 1, 0])
    expect(gizmoAxisWorld(null, 2)).toEqual([0, 0, 1])
  })

  it('rotates the axis by the parent world rotation', () => {
    const yawQuarter = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), Math.PI / 2)
    const x = gizmoAxisWorld(yawQuarter, 0)
    expect(x[0]).toBeCloseTo(0, 6)
    expect(x[2]).toBeCloseTo(-1, 6)
  })
})
