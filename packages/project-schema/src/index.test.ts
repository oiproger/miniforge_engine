import { describe, expect, it } from 'vitest'
import { createTemplate, templates } from '../../../templates'
import {
  duplicateEntity,
  getScene,
  instantiatePrefab,
  makeEntity,
  makePrefab,
  makeProject,
  parseProject,
  removeEntity,
  reparentEntity,
  serializeProject,
  validateProject,
} from './index'
import { readFileSync } from 'node:fs'

describe('versioned scene format', () => {
  it('round trips scripts, transforms, user metadata and localization losslessly', () => {
    const p = makeProject('A bilingual level')
    const actor = makeEntity('Ship', 'capsule')
    actor.properties = { health: 80, buffs: ['fast'] }
    actor.transform.position = [1, 2, -3]
    actor.components.push({ type: 'script', asset: 'orbit', params: { speed: 2 } })
    getScene(p).entities.push(actor)
    p.locales.ru.greet = 'Привет, {name}!'
    p.assets.push({
      id: 'orbit',
      type: 'script',
      name: 'orbit.ts',
      data: 'export default {}',
      properties: {},
    })
    expect(parseProject(serializeProject(p))).toEqual(p)
  })
  it.each(templates.map((t) => t.id))('builds a valid %s project', (key) => {
    const p = createTemplate(key)
    expect(validateProject(p)).toBe(p)
    expect(getScene(p).entities.some((e) => e.components.some((c) => c.type === 'camera'))).toBe(true)
    expect(getScene(p).entities.some((e) => e.components.some((c) => c.type === 'light'))).toBe(true)
    for (const e of getScene(p).entities)
      for (const c of e.components.filter((c) => c.type === 'mesh')) {
        const assetId = c.shape === 'model' ? c.asset : c.material
        const assetType = c.shape === 'model' ? 'model' : 'material'
        expect(p.assets.some((a) => a.id === assetId && a.type === assetType)).toBe(true)
      }
  })
  it('opens the shipped Coin Rush project from disk', () => {
    const p = parseProject(
      readFileSync(new URL('../../../examples/Coin Rush 3D.json', import.meta.url), 'utf8'),
    )
    const entities = getScene(p).entities
    expect(entities.filter((e) => e.components.some((c) => c.kind === 'collectible'))).toHaveLength(10)
    expect(entities.filter((e) => e.components.some((c) => c.kind === 'player'))).toHaveLength(1)
    expect(p.assets.filter((a) => a.type === 'prefab')).toHaveLength(6)
  })
  it('rejects corrupt transforms and missing or cyclic parents', () => {
    const p = makeProject()
    const a = makeEntity('Root'),
      b = makeEntity('Child')
    const entities = getScene(p).entities
    entities.push(a, b)
    b.parent = a.id
    a.parent = b.id
    expect(() => validateProject(p)).toThrow(/cycle/)
    a.parent = 'unknown'
    expect(() => validateProject(p)).toThrow(/parent/)
    a.parent = null
    b.transform.position[2] = Infinity
    expect(() => validateProject(p)).toThrow(/position/)
    b.transform.position[2] = 0
    b.id = a.id
    expect(() => validateProject(p)).toThrow(/duplicate/)
  })
  it('validates schema version before attempting to use the scene', () => {
    expect(() => parseProject('{"version":9}')).toThrow(/version/)
  })
  it('clones entire subtrees, rebinds internal links, preserves outside references, removes descendants', () => {
    const scene = getScene(makeProject())
    const a = makeEntity('Root'),
      b = makeEntity('Child'),
      c = makeEntity('Outside')
    b.parent = a.id
    b.components = [{ type: 'behavior', kind: 'follow', params: { target: a.id, other: c.id } }]
    scene.entities = [a, b, c]
    const copy = duplicateEntity(scene, a.id)
    const childCopy = scene.entities.find((e) => e.parent === copy.id)!
    expect(copy.name).toBe('Root Copy')
    expect(childCopy.components[0].params).toEqual({ target: copy.id, other: c.id })
    expect(childCopy.id).not.toBe(b.id)
    expect(reparentEntity(scene, a.id, b.id)).toBe(false)
    expect(reparentEntity(scene, copy.id, c.id)).toBe(true)
    removeEntity(scene, c.id)
    expect(scene.entities).toEqual([a, b])
  })
  it('instantiates shared prefab assets without mutating their data', () => {
    const p = createTemplate('coin-rush'),
      scene = getScene(p)
    const prefab = makePrefab(scene, 'pine-0'),
      saved = prefab.data
    const first = instantiatePrefab(scene, prefab)
    const second = instantiatePrefab(scene, prefab, first.id)
    expect(second.parent).toBe(first.id)
    expect(first.id).not.toBe(second.id)
    expect(prefab.data).toBe(saved)
    expect(validateProject(p)).toBe(p)
  })
})

it.each([
  ['graph', '{'],
  ['graph', '{"nodes":[],"edges":[{"id":"dangling","fromNode":"deleted"}]}'],
  ['graph', '{"nodes":[],"edges":[],"functions":[{"id":"bad"}]}'],
  ['sequence', '{"tracks":[{"id":"broken"}]}'],
  ['dialogue', '{"nodes":null}'],
  ['plugin', '{"enabled":true}'],
] as const)('rejects damaged %s data with the asset name before saving', (type, data) => {
  const project = makeProject()
  project.assets.push({ id: 'resource', name: 'My resource', type, data, properties: {} })
  expect(() => serializeProject(project)).toThrow('My resource')
})

it('preserves older graph assets without optional sections and reads a UTF-8 BOM', () => {
  const project = makeProject()
  project.assets.push({ id: 'old', name: 'Legacy', type: 'graph', data: '{"nodes":[],"edges":[]}', properties: {} })
  expect(parseProject('\uFEFF' + serializeProject(project))).toEqual(project)
})

it('validates v4 component schemas (worldUI, xrGrabbable, labSensor) and rejects invalid values', () => {
  const validProject = makeProject('Valid V4')
  const panel = makeEntity('HUD Panel')
  panel.components.push({ type: 'worldUI', sourceType: 'uiScreen', uiScreenId: 'playing', width: 2.2, height: 1.3 })
  const grabbable = makeEntity('Beaker')
  grabbable.components.push({ type: 'xrGrabbable', grabMode: 'snap', throwMultiplier: 1.2 })
  const sensor = makeEntity('Thermometer')
  sensor.components.push({ type: 'labSensor', sensorType: 'temperature', sampleRateHz: 10 })
  getScene(validProject).entities.push(panel, grabbable, sensor)
  expect(validateProject(validProject)).toBe(validProject)

  const badUI = makeProject('Bad WorldUI')
  const e1 = makeEntity('BadPanel')
  e1.components.push({ type: 'worldUI', sourceType: 'invalidSource', width: 2 })
  getScene(badUI).entities.push(e1)
  expect(() => validateProject(badUI)).toThrow(/worldUI\.sourceType/)

  const badWidth = makeProject('Bad Width')
  const e2 = makeEntity('NegPanel')
  e2.components.push({ type: 'worldUI', sourceType: 'uiScreen', width: -1 })
  getScene(badWidth).entities.push(e2)
  expect(() => validateProject(badWidth)).toThrow(/worldUI\.width/)

  const badGrab = makeProject('Bad Grab')
  const e3 = makeEntity('BadGrab')
  e3.components.push({ type: 'xrGrabbable', grabMode: 'teleport' })
  getScene(badGrab).entities.push(e3)
  expect(() => validateProject(badGrab)).toThrow(/xrGrabbable\.grabMode/)

  const badSensor = makeProject('Bad Sensor')
  const e4 = makeEntity('BadSensor')
  e4.components.push({ type: 'labSensor', sampleRateHz: 0 })
  getScene(badSensor).entities.push(e4)
  expect(() => validateProject(badSensor)).toThrow(/labSensor\.sampleRateHz/)
})
