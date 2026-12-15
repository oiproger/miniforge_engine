import { describe, expect, it } from 'vitest'
import {
  applyAtmosphere,
  atmosphereFields,
  atmospherePresetNames,
  atmospherePresets,
  atmosphereSwatch,
} from './atmospherePresets'

const required: ReadonlySet<string> = new Set(atmosphereFields)

describe('atmosphere presets', () => {
  it('ships exactly the five curated looks', () => {
    expect(atmospherePresetNames).toEqual(['Sunny Day', 'Noir Night', 'Sunset', 'Retro PS1', 'Foggy Horror'])
    expect(Object.keys(atmospherePresets)).toEqual(atmospherePresetNames)
  })

  it('defines the full shared field set so switching presets never leaves stale values', () => {
    for (const name of atmospherePresetNames) {
      const p = atmospherePresets[name]
      for (const field of required) expect(p, name + ' missing ' + field).toHaveProperty(field)
    }
  })

  it('Sunny Day: bright sky, light haze, gentle bloom, vivid saturation', () => {
    const p = atmospherePresets['Sunny Day']
    expect(p.skyEnabled).toBe(true)
    expect(p.fogDensity).toBeLessThan(0.01)
    expect(p.bloom).toBeGreaterThan(0)
    expect(p.saturation).toBeGreaterThan(1)
    expect(p.skyStarIntensity).toBe(0)
  })

  it('Noir Night: dark, moonlit, heavy vignette + grain, drained color', () => {
    const p = atmospherePresets['Noir Night']
    expect(p.ambient).toBeLessThan(0.6)
    expect(p.sunIntensity).toBeLessThan(0.4)
    expect(p.vignette).toBeGreaterThan(0.3)
    expect(p.grain).toBeGreaterThan(0.15)
    expect(p.saturation).toBeLessThan(0.5)
    expect(p.skyStarIntensity).toBe(1)
  })

  it('Sunset: warm sun near the horizon with warm haze', () => {
    const p = atmospherePresets['Sunset']
    expect(p.sunDirection).toEqual([-6, 3, 5])
    expect(p.sunColor).toBe('#ffb066')
    expect(p.skyHorizonColor).toBe('#f5b47a')
    expect(p.fogColor).toBe('#e5a478')
  })

  it('Retro PS1: chunky low resolution, flat shading, no smooth tone mapping', () => {
    const p = atmospherePresets['Retro PS1']
    expect(p.resolutionScale).toBeLessThan(0.7)
    expect(p.pixelRatioLimit).toBe(1)
    expect(p.skyEnabled).toBe(false)
    expect(p.toneMapping).toBe('none')
    expect(p.smoothShading).toBe(false)
    expect(p.scanlines).toBeGreaterThan(0)
  })

  it('Foggy Horror: dense depth fog, low ambient, eerie grain', () => {
    const p = atmospherePresets['Foggy Horror']
    expect(p.fogDensity).toBeGreaterThan(0.05)
    expect(p.fogDepth).toBe(true)
    expect(p.fogFadeEnd).toBeGreaterThan(0)
    expect(p.ambient).toBeLessThan(0.8)
    expect(p.grain).toBeGreaterThan(0.1)
    expect(p.vignette).toBeGreaterThan(0.3)
  })

  it('applyAtmosphere restyles an environment in place', () => {
    const env: Record<string, unknown> = { background: '#242b35', ambient: 1.3, bloom: 0.9, scanlines: 0.4 }
    applyAtmosphere(env, 'Sunny Day')
    expect(env.background).toBe('#9fd3ef')
    expect(env.bloom).toBe(0.18)
    expect(env.scanlines).toBe(0)
    expect(env.skyEnabled).toBe(true)
  })

  it('swatches preview the mood as a sky-to-fog gradient', () => {
    expect(atmosphereSwatch('Sunny Day')).toBe('linear-gradient(135deg, #2f6fb4, #cfe6f4)')
    expect(atmosphereSwatch('Retro PS1')).toBe('linear-gradient(135deg, #5e7482, #66787f)')
  })
})
