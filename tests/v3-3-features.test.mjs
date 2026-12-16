import { describe, expect, it } from 'vitest'
import { makeProject, makeEntity } from '../packages/project-schema/src'
import {
  auditProject,
  removeUnusedTextures,
} from '../packages/project-schema/src/exportAudit'
import {
  COMMUNITY_SHOWCASE,
  findShowcaseEntry,
  normalizeFetchedPlugin,
} from '../packages/project-schema/src/showcase'
import {
  ONBOARDING_TIPS,
  markTipDone,
  onboardingComplete,
  readOnboardingState,
  writeOnboardingState,
  STARTER_SCRIPT_CODE,
} from '../packages/project-schema/src/onboarding'

describe('v3.3 Pre-Export Audit', () => {
  it('passes a clean default project', () => {
    const report = auditProject(makeProject('Clean Game'))
    expect(report.counts.errors).toBe(0)
    expect(report.readyToExport).toBe(true)
    expect(report.stats.unusedTextures).toEqual([])
  })

  it('flags missing assets referenced by components as errors', () => {
    const p = makeProject('Broken Links')
    const e = makeEntity('Model Prop', 'model')
    e.components = [{ type: 'mesh', shape: 'model', asset: 'asset-missing-model', material: '' }]
    p.scenes[0].entities.push(e)
    const report = auditProject(p)
    expect(report.stats.brokenReferences).toBeGreaterThanOrEqual(1)
    expect(report.readyToExport).toBe(false)
    const finding = report.findings.find((f) => f.severity === 'error' && f.assetId === 'asset-missing-model')
    expect(finding).toBeTruthy()
    expect(finding && finding.message).toContain('Model Prop')
  })

  it('reports script/audio components without assets as warnings', () => {
    const p = makeProject('Empty Components')
    const e = makeEntity('SFX Emitter')
    e.components = [{ type: 'script', asset: '' }, { type: 'audio', asset: '' }]
    p.scenes[0].entities.push(e)
    const report = auditProject(p)
    const warnings = report.findings.filter((f) => f.severity === 'warning' && f.entityId === e.id)
    expect(warnings.some((f) => f.message.includes('Script component'))).toBe(true)
    expect(warnings.some((f) => f.message.includes('Audio Source'))).toBe(true)
    expect(report.readyToExport).toBe(true) // warnings don't block export
  })

  it('detects unused textures and removes them with removeUnusedTextures', () => {
    const p = makeProject('Texture Hoarder')
    p.assets.push({ id: 'tex-used', name: 'Used', type: 'texture', data: '', properties: {} })
    p.assets.push({ id: 'tex-orphan-1', name: 'Orphan A', type: 'texture', data: '', properties: {} })
    p.assets.push({ id: 'tex-orphan-2', name: 'Orphan B', type: 'texture', data: '', properties: {} })
    const e = makeEntity('Billboard')
    e.components = [{ type: 'billboard', texture: 'tex-used', width: 2, height: 2 }]
    p.scenes[0].entities.push(e)
    const report = auditProject(p)
    expect(report.stats.unusedTextures.sort()).toEqual(['tex-orphan-1', 'tex-orphan-2'])
    const removed = removeUnusedTextures(p)
    expect(removed).toBe(2)
    expect(p.assets.find((a) => a.id === 'tex-used')).toBeTruthy()
    expect(p.assets.find((a) => a.id === 'tex-orphan-1')).toBeUndefined()
  })

  it('warns about missing icon, bad SemVer and malformed identifier', () => {
    const p = makeProject('Config Sanity')
    p.settings.export = { appName: '', version: 'not-semver', identifier: 'bad identifier' }
    const report = auditProject(p)
    const areas = report.findings.filter((f) => f.severity !== 'info').map((f) => f.area)
    expect(areas).toContain('icon')
    expect(areas).toContain('settings')
    expect(areas).toContain('web')
    expect(report.findings.some((f) => f.message.includes('app name is empty'))).toBe(true)
    expect(report.findings.some((f) => f.message.includes('not valid SemVer'))).toBe(true)
  })

  it('warns when Steam ships with the Spacewar test AppID', () => {
    const p = makeProject('Steam Game')
    p.settings.steam = { enabled: true, appId: 480 }
    const report = auditProject(p, { steamEnabled: true })
    const steamFindings = report.findings.filter((f) => f.area === 'steam')
    expect(steamFindings.some((f) => f.message.includes('Spacewar'))).toBe(true)
    expect(steamFindings.some((f) => f.message.includes('Rich Presence'))).toBe(true)
  })
})

describe('v3.3 Community Showcase', () => {
  it('catalog entries have HTTPS manifest URLs and unique ids', () => {
    const ids = COMMUNITY_SHOWCASE.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of COMMUNITY_SHOWCASE) {
      expect(entry.url.startsWith('https://')).toBe(true)
      expect(entry.url.endsWith('.mfplugin.json')).toBe(true)
      expect(entry.name.length).toBeGreaterThan(0)
    }
  })

  it('findShowcaseEntry resolves known ids and returns undefined for unknown', () => {
    expect(findShowcaseEntry('coin-magnet')?.name).toBe('Coin Magnet Behavior')
    expect(findShowcaseEntry('nope')).toBeUndefined()
  })

  it('normalizeFetchedPlugin validates real manifests and rejects junk', () => {
    const good = normalizeFetchedPlugin({
      id: 'teleporter',
      name: 'Teleporter',
      version: '2.0.0',
      author: 'Indie',
      description: 'A to B',
      category: 'gameplay',
      code: 'exports.registerRuntime = function (ctx) {}',
    })
    expect(good.ok).toBe(true)
    expect(good.manifest?.id).toBe('teleporter')

    expect(normalizeFetchedPlugin(null).ok).toBe(false)
    expect(normalizeFetchedPlugin({ code: '' }).ok).toBe(false)
    expect(normalizeFetchedPlugin({ code: 'x = <script>bad</script>' }).ok).toBe(false)
    expect(normalizeFetchedPlugin([1, 2, 3]).ok).toBe(false)
  })

  it('fills defaults from the catalog entry for sparse manifests', () => {
    const entry = findShowcaseEntry('daily-challenge')
    const result = normalizeFetchedPlugin({ code: 'exports.x = 1' }, entry)
    expect(result.ok).toBe(true)
    expect(result.manifest && result.manifest.id).toBe('daily-challenge')
    expect(result.manifest && result.manifest.name).toBe('Daily Challenge Generator')
    expect(result.manifest && result.manifest.category).toBe('gameplay')
  })
})

describe('v3.3 Interactive Onboarding', () => {
  const fakeStorage = () => {
    const store = new Map()
    return {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    }
  }

  it('tips are ordered, unique and area-tagged', () => {
    const ids = ONBOARDING_TIPS.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const tip of ONBOARDING_TIPS) {
      expect(['hub', 'scene', 'inspector', 'play', 'export']).toContain(tip.area)
    }
  })

  it('state round-trips through storage and completion detection works', () => {
    const storage = fakeStorage()
    let state = readOnboardingState(storage)
    expect(state.done).toEqual([])
    state = markTipDone(state, 'open-scene')
    writeOnboardingState(storage, state)
    const reloaded = readOnboardingState(storage)
    expect(reloaded.done).toEqual(['open-scene'])
    expect(onboardingComplete(reloaded)).toBe(false)
    let all = reloaded
    for (const tip of ONBOARDING_TIPS) all = markTipDone(all, tip.id)
    expect(onboardingComplete(all)).toBe(true)
  })

  it('markTipDone is idempotent and corrupt storage falls back to defaults', () => {
    const state = markTipDone(markTipDone({ done: [], dismissed: false }, 'first-entity'), 'first-entity')
    expect(state.done).toEqual(['first-entity'])
    const badStorage = { getItem: () => 'not-json{', setItem: () => {} }
    expect(readOnboardingState(badStorage)).toEqual({ done: [], dismissed: false })
  })

  it('starter script teaches the GameAPI loop with comments', () => {
    expect(STARTER_SCRIPT_CODE).toContain('export default function (api: GameAPI)')
    expect(STARTER_SCRIPT_CODE).toContain('onStart()')
    expect(STARTER_SCRIPT_CODE).toContain('onUpdate(deltaTime: number)')
    expect(STARTER_SCRIPT_CODE).toContain('api.vars.score')
    expect(STARTER_SCRIPT_CODE.split('\n').filter((l) => l.trim().startsWith('//')).length).toBeGreaterThanOrEqual(4)
  })
})
