import type { Component, Transform, Vec3 } from './index'

/**
 * A trigger volume that crossfades a global reverb or plays a music/ambience bed
 * while the player (audio listener) is inside. Pure data — the runtime tracks
 * enter/exit each frame and the viewport draws the matching wireframe gizmo.
 */
export interface ReverbZone extends Component {
  type: 'reverbZone'
  size: [number, number, number]
  mode: 'reverb' | 'music' | 'ambience'
  /** Audio asset id for `music` / `ambience` modes (looped bed while inside). */
  asset?: string
  /** 0..1 wet mix for `reverb` mode. */
  reverbAmount: number
  /** Enter/exit crossfade seconds. */
  fadeTime: number
  /** Music/ambience bed volume. */
  volume: number
  /** Fire only the first time the listener walks in. */
  once?: boolean
  shape?: 'box' | 'sphere'
}

export type ReverbZoneMode = ReverbZone['mode']

export function makeReverbZone(mode: ReverbZoneMode = 'reverb'): ReverbZone {
  return {
    type: 'reverbZone',
    size: [8, 3, 8],
    mode,
    asset: '',
    reverbAmount: 0.35,
    fadeTime: 0.8,
    volume: 0.8,
    once: false,
    shape: 'box',
  }
}

/**
 * Listener containment test shared by the runtime zone tracker and editor tooling.
 * Box: half-extents from `size` around the entity position.
 * Sphere: radius is half of the X extent.
 */
export function pointInZone(pos: Vec3, zone: ReverbZone, tr: Transform | undefined): boolean {
  const c = tr?.position ?? [0, 0, 0]
  const size = zone.size ?? [8, 3, 8]
  if (zone.shape === 'sphere') {
    const r = Math.max(0.01, size[0] / 2)
    const dx = pos[0] - c[0]
    const dy = pos[1] - c[1]
    const dz = pos[2] - c[2]
    return dx * dx + dy * dy + dz * dz <= r * r
  }
  return (
    Math.abs(pos[0] - c[0]) <= size[0] / 2 &&
    Math.abs(pos[1] - c[1]) <= size[1] / 2 &&
    Math.abs(pos[2] - c[2]) <= size[2] / 2
  )
}

/** Fields of the `audio` component that map onto the AudioEngine spatial emitter. */
export interface AudioEmitterFields {
  spatial?: boolean
  radius?: number
  refDistance?: number
  rolloff?: number
  loop?: boolean
  volume?: number
  pitch?: number
  bus?: string
}

export interface AudioEmitterOptions {
  volume: number
  loop: boolean
  pitch: number
  bus: 'sfx' | 'ambient' | 'ui'
  position?: Vec3
  refDistance: number
  maxDistance: number
  rolloff: number
}

/**
 * Map an `audio` component to AudioEngine play options.
 * Spatial emitters get a panner clamped to the configured audible radius;
 * non-spatial emitters play flat on their bus.
 */
export function emitterOptions(c: AudioEmitterFields, worldPos: Vec3): AudioEmitterOptions {
  const spatial = c.spatial !== false
  const bus: AudioEmitterOptions['bus'] = ['sfx', 'ambient', 'ui'].includes(String(c.bus))
    ? (c.bus as AudioEmitterOptions['bus'])
    : 'ambient'
  return {
    volume: Math.max(0, Math.min(1, Number(c.volume ?? 1))),
    loop: c.loop !== false,
    pitch: Math.max(0.1, Number(c.pitch ?? 1)),
    bus,
    position: spatial ? [...worldPos] : undefined,
    refDistance: Math.max(0.1, Number(c.refDistance ?? 2)),
    maxDistance: Math.max(1, Number(c.radius ?? 12)),
    rolloff: Math.max(0.1, Number(c.rolloff ?? 1.2)),
  }
}
