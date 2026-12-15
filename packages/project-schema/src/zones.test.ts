import { describe, expect, it } from 'vitest'
import { emitterOptions, makeReverbZone, pointInZone } from './zones'

describe('reverb / music zones', () => {
  it('makeReverbZone returns box reverb defaults', () => {
    const z = makeReverbZone()
    expect(z.type).toBe('reverbZone')
    expect(z.size).toEqual([8, 3, 8])
    expect(z.mode).toBe('reverb')
    expect(z.reverbAmount).toBe(0.35)
    expect(z.fadeTime).toBe(0.8)
    expect(z.volume).toBe(0.8)
    expect(z.shape).toBe('box')
    expect(makeReverbZone('music').mode).toBe('music')
    expect(makeReverbZone('ambience').mode).toBe('ambience')
  })

  it('pointInZone box containment respects each axis half-extent', () => {
    const z = makeReverbZone()
    const tr = { position: [10, 2, -4] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] }
    expect(pointInZone([10, 2, -4], z, tr)).toBe(true)
    expect(pointInZone([13.9, 3.4, -7.9], z, tr)).toBe(true)
    expect(pointInZone([14.2, 2, -4], z, tr)).toBe(false)
    expect(pointInZone([10, 3.6, -4], z, tr)).toBe(false)
    expect(pointInZone([10, 2, -8.2], z, tr)).toBe(false)
    expect(pointInZone([50, 0, 0], z, undefined)).toBe(false)
    expect(pointInZone([0, 0, 0], z, undefined)).toBe(true)
  })

  it('pointInZone sphere mode uses half of the X extent as radius', () => {
    const z = { ...makeReverbZone(), shape: 'sphere' as const, size: [6, 3, 3] as [number, number, number] }
    expect(pointInZone([2.9, 0, 0], z, undefined)).toBe(true)
    expect(pointInZone([3.2, 0, 0], z, undefined)).toBe(false)
    expect(pointInZone([0, 2.9, 0], z, undefined)).toBe(true)
  })

  it('emitterOptions maps spatial emitter fields with clamps and fallbacks', () => {
    const opts = emitterOptions({ volume: 0.5, radius: 18, refDistance: 3, rolloff: 0.8, pitch: 1.5, bus: 'sfx' }, [1, 2, 3])
    expect(opts).toEqual({
      volume: 0.5,
      loop: true,
      pitch: 1.5,
      bus: 'sfx',
      position: [1, 2, 3],
      refDistance: 3,
      maxDistance: 18,
      rolloff: 0.8,
    })
  })

  it('emitterOptions falls back for unknown fields and drops position when non-spatial', () => {
    const opts = emitterOptions({ spatial: false, bus: 'nope', volume: 9, radius: 0, refDistance: 0, rolloff: 0, pitch: 0 }, [4, 5, 6])
    expect(opts.position).toBeUndefined()
    expect(opts.bus).toBe('ambient')
    expect(opts.volume).toBe(1)
    expect(opts.maxDistance).toBe(1)
    expect(opts.refDistance).toBe(0.1)
    expect(opts.rolloff).toBe(0.1)
    expect(opts.pitch).toBe(0.1)
  })
})
