import { transformSync } from 'esbuild'
import type { GameAPI } from '../../runtime/src/types'
import { createEventGraphLifecycle } from '../../runtime/src/eventGraph'
import { createDatabaseRuntime } from '../../runtime/src/database'
import { compileEventGraphToScript } from './nativizeEventGraph'
import type { EventGraphData } from '../../project-schema/src/eventGraph'
import { test, expect, vi } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { makeProject, makeEntity } from '../../project-schema/src'
import { buildGame, exportProject, importProject } from './index'
test('project archive round trip includes assets, script and hierarchy', async () => {
  const project = makeProject('Archive')
  project.assets.push({
    id: 'code',
    type: 'script',
    name: 'test.ts',
    data: 'export const n:number=1',
    properties: {},
  })
  project.scenes[0].entities.push(makeEntity('Floor', 'box'))
  expect(await importProject(exportProject(project))).toEqual(project)
})
test('export links JS modules, strips unused assets and contains HTML at ZIP root', async () => {
  const project = makeProject('Example')
  const e = makeEntity('Rotator', 'box')
  e.components.push({ type: 'script', asset: 'code' })
  project.scenes[0].entities.push(e)
  project.assets.push({
    id: 'code',
    type: 'script',
    name: 'update.ts',
    data: 'export const turns: number = 3',
    properties: {},
  })
  const build = await buildGame(project, 'yandex', async (file) => '// fixture: ' + file)
  const archive = unzipSync(new Uint8Array(await build.blob.arrayBuffer()))
  expect(strFromU8(archive['index.html'])).toContain('./game.js')
  const config = JSON.parse(strFromU8(archive['project.json']))
  expect(strFromU8(archive[config.modules.code.slice(2)])).toMatch(/export const turns = 3/)
  expect(strFromU8(archive['game.js'])).toContain('yandex.js')
})
test('rejects corrupt archives and TypeScript syntax errors', async () => {
  await expect(importProject(new Blob(['{}']))).rejects.toThrow()
  const p = makeProject()
  p.assets.push({ id: 'bad', type: 'script', name: 'bad.ts', data: 'export const x: =', properties: {} })
  const e = makeEntity('Bad script')
  e.components.push({ type: 'script', asset: 'bad' })
  p.scenes[0].entities.push(e)
  await expect(buildGame(p, 'web', async () => '')).rejects.toThrow(/bad.ts/)
})

test('export retains a material referenced only by a 3D decal', async () => {
  const project = makeProject('Decal Materials')
  const material = { id: 'decal-material', name: 'Puddle', type: 'material' as const, data: '',
    properties: { color: '#556677', roughness: 0.2, metalness: 0.8 } }
  project.assets.push(material)
  const decal = makeEntity('Puddle decal')
  decal.components = [{ type: 'decal', material: material.id, projection: 'surface', projectionDepth: 0.6 }]
  project.scenes[0].entities.push(decal)
  const result = await buildGame(project, 'web', async file => '// fixture: ' + file)
  const zip = unzipSync(new Uint8Array(await result.blob.arrayBuffer()))
  const config = JSON.parse(strFromU8(zip['project.json']))
  expect(config.project.assets.map((a: { id: string }) => a.id)).toContain(material.id)
})

test('nativized export retains graphs that require the interpreter and reports why', async () => {
  const project = makeProject('Graph compatibility')
  project.settings.export = { nativizeEventGraphs: true }
  const entity = makeEntity('Graph actor')
  const base = { version: 1, variables: [], functions: [], edges: [] }
  for (const [id, type] of [['compiled', 'event.start'], ['interpreted', 'func.call']]) {
    project.assets.push({ id, name: id, type: 'graph', data: JSON.stringify({
      ...base, nodes: [{ id: 'node', type, x: 0, y: 0 }],
    }), properties: {} })
    entity.components.push({ type: 'eventGraph', asset: id })
  }
  project.scenes[0].entities.push(entity)
  const build = await buildGame(project, 'web', async () => '// runtime')
  const exported = JSON.parse(strFromU8(build.files['project.json']))
  expect(build.report.nativizedGraphs).toBe(1)
  expect(build.report.graphFallbacks).toEqual(['interpreted: func.call'])
  expect(exported.project.scenes[0].entities.at(-1).components.slice(-2).map((component: {type: string}) => component.type))
    .toEqual(['script', 'eventGraph'])
  expect(exported.project.assets.find((asset: {id: string}) => asset.id === 'interpreted').type).toBe('graph')
})

test('compiled graph matches the interpreter for raycast, prefab, rotation and emitted payload', () => {
  const nodes = [
    { id: 'start', type: 'event.start' },
    { id: 'spawn', type: 'entity.spawnPrefab', inputs: { assetId: 'npc', position: [1, 2, 3] } },
    { id: 'rotate', type: 'entity.setRot', inputs: { rotation: [0, Math.PI / 2, 0] } },
    { id: 'emit', type: 'flow.emitEvent', inputs: { eventName: 'marker.target' } },
    { id: 'ray', type: 'physics.raycast', inputs: { direction: [0, -1, 0], length: 4, exclude: ['helper'] } },
  ].map((node) => ({ ...node, x: 0, y: 0 }))
  const graph: EventGraphData = {
    version: 1, nodes, functions: [], variables: [],
    edges: [
      { id: 'e1', fromNode: 'start', fromPin: 'exec', toNode: 'spawn', toPin: 'exec' },
      { id: 'e2', fromNode: 'spawn', fromPin: 'exec', toNode: 'rotate', toPin: 'exec' },
      { id: 'e3', fromNode: 'spawn', fromPin: 'spawnedId', toNode: 'rotate', toPin: 'id' },
      { id: 'e4', fromNode: 'rotate', fromPin: 'exec', toNode: 'emit', toPin: 'exec' },
      { id: 'e5', fromNode: 'ray', fromPin: 'id', toNode: 'emit', toPin: 'payload' },
    ],
  }
  const compiled = transformSync(compileEventGraphToScript(graph, 'Parity')
    .replace('export default function', 'const create = function'), { loader: 'ts' }).code
  const load = new Function(compiled + '\nreturn create')() as (api: GameAPI) => ReturnType<typeof createEventGraphLifecycle>
  const run = (create: (api: GameAPI) => { onStart?(): void }) => {
    const calls: unknown[][] = []
    const mock = {
      entity: { id: 'player' },
      spawnPrefab: (asset: string, position: unknown) => {
        calls.push(['spawn', asset, position])
        return 'npc-1'
      },
      find: (id: string) => ({ rotation: { set: (...angles: number[]) => calls.push(['rotation', id, ...angles]) } }),
      events: { emit: (...args: unknown[]) => calls.push(['event', ...args]) },
      physics: {
        raycastHit: (...args: unknown[]) => {
          calls.push(['raycast', ...args])
          return { id: 'wall' }
        },
      },
    } as unknown as GameAPI
    create(mock).onStart?.()
    return calls
  }
  const expected = [
    ['spawn', 'npc', [1, 2, 3]],
    ['rotation', 'npc-1', 0, Math.PI / 2, 0],
    ['raycast', [0, 1, 0], [0, -1, 0], 4, ['player', 'helper']],
    ['event', 'marker.target', 'wall'],
  ]
  expect(run((api) => createEventGraphLifecycle(graph, api))).toEqual(expected)
  expect(run(load)).toEqual(expected)
})

test('all DB Assets are exported and their data survives a project archive', async () => {
  const project = makeProject('Database export')
  const data = JSON.stringify({ version: 1, columns: ['details'], rows: [{ id: 'key', values: { details: { price: 7 } } }] })
  project.assets.push(
    { id: 'db-items', name: 'Inventory', type: 'db', data, properties: {} },
    { id: 'db-empty', name: 'Optional', type: 'db', data: '{"version":1,"columns":[],"rows":[]}', properties: {} },
  )
  const build = await buildGame(project, 'web', async () => '// runtime')
  const { project: exported } = JSON.parse(strFromU8(build.files['project.json']))
  expect(exported.assets.filter((asset: { type: string }) => asset.type === 'db')).toEqual(project.assets.slice(-2))
  expect(await importProject(exportProject(project))).toEqual(project)
})

test('DB writes, reads and success pins match in interpreted and nativized graphs', () => {
  const nodes = [
    { id: 'start', type: 'event.start' },
    { id: 'old', type: 'flow.emitEvent', inputs: { eventName: 'old' } },
    { id: 'set', type: 'db.set', inputs: { db: 'Inventory', row: 'key', path: 'stats.hp', value: '12' } },
    { id: 'after', type: 'flow.emitEvent', inputs: { eventName: 'after' } },
    { id: 'status', type: 'flow.emitEvent', inputs: { eventName: 'status' } },
    { id: 'read', type: 'db.get', inputs: { db: 'Inventory', row: 'key', path: 'stats.hp' } },
  ].map(node => ({ ...node, x: 0, y: 0 }))
  const graph: EventGraphData = {
    version: 1, nodes, functions: [], variables: [],
    edges: [
      ['start', 'exec', 'old', 'exec'],
      ['old', 'exec', 'set', 'exec'],
      ['set', 'exec', 'after', 'exec'],
      ['after', 'exec', 'status', 'exec'],
      ['read', 'value', 'old', 'payload'],
      ['read', 'value', 'after', 'payload'],
      ['set', 'ok', 'status', 'payload'],
    ].map(([fromNode, fromPin, toNode, toPin], i) => ({ id: 'e' + i, fromNode, fromPin, toNode, toPin })),
  }
  const compiled = transformSync(compileEventGraphToScript(graph, 'DB parity')
    .replace('export default function', 'const create = function'), { loader: 'ts' }).code
  const load = new Function(compiled + '\nreturn create')() as (api: GameAPI) => ReturnType<typeof createEventGraphLifecycle>
  for (const create of [(api: GameAPI) => createEventGraphLifecycle(graph, api), load]) {
    const db = createDatabaseRuntime([{
      id: 'inventory', type: 'db', name: 'Inventory', properties: {},
      data: '{"version":1,"columns":["stats"],"rows":[{"id":"key","values":{"stats":{"hp":4}}}]}',
    }], () => {})
    const messages: unknown[][] = []
    const api = { db, entity: { id: 'actor', name: 'Actor' }, events: { emit: (...args: unknown[]) => messages.push(args) } } as unknown as GameAPI
    create(api).onStart?.()
    expect(messages).toEqual([['old', 4], ['after', 12], ['status', true]])
  }
})

test('interpreted and native graphs keep math and state results across export', async () => {
  const cases: { node: Omit<EventGraphData['nodes'][number], 'id' | 'x' | 'y'>; pin: string; expected: unknown }[] = [
    { node: { type: 'math.op', config: { op: '*' }, inputs: { a: 12 } }, pin: 'result', expected: 12 },
    { node: { type: 'math.clamp', inputs: { value: 5, min: -2, max: 0 } }, pin: 'result', expected: 0 },
    { node: { type: 'math.random', inputs: { min: 0, max: 0 } }, pin: 'result', expected: 0 },
    { node: { type: 'vars.get', inputs: { key: 'reading', fallback: 42 } }, pin: 'value', expected: null },
    { node: { type: 'vars.get', inputs: { key: 'missing', fallback: 42 } }, pin: 'value', expected: 42 },
    { node: { type: 'worldState.get', inputs: { key: 'absent' } }, pin: 'value', expected: 0 },
  ]
  for (const { node, pin, expected } of cases) {
    const graph: EventGraphData = {
      version: 1, variables: [], functions: [],
      nodes: [
        { id: 'start', type: 'event.start', x: 0, y: 0 },
        { id: 'value', x: 0, y: 0, ...node },
        { id: 'result', type: 'vars.set', x: 0, y: 0, inputs: { key: 'result' } },
      ],
      edges: [
        { id: 'run', fromNode: 'start', fromPin: 'exec', toNode: 'result', toPin: 'exec' },
        { id: 'value', fromNode: 'value', fromPin: pin, toNode: 'result', toPin: 'value' },
      ],
    }
    const p = makeProject('Graph parity')
    p.settings.export = { nativizeEventGraphs: true }
    p.assets.push({ id: 'graph-parity', type: 'graph', name: 'Graph parity', data: JSON.stringify(graph), properties: {} })
    const actor = makeEntity('Actor')
    actor.components.push({ type: 'eventGraph', asset: 'graph-parity' })
    p.scenes[0].entities.push(actor)
    const build = await buildGame(p, 'web', async () => '// runtime')
    expect(build.report.nativizedGraphs).toBe(1)
    const { modules } = JSON.parse(strFromU8(build.files['project.json']))
    const source = strFromU8(build.files[modules['graph-parity'].slice(2)])
    const native = new Function(source.replace('export default function', 'return function'))() as (
      api: GameAPI
    ) => { onStart(): void }
    const run = (create: (api: GameAPI) => { onStart?(): void }) => {
      const vars: Record<string, unknown> = { reading: null }
      const api = { vars, worldState: { get: (_key: string, fallback: unknown) => fallback } } as unknown as GameAPI
      create(api).onStart?.()
      return vars.result
    }
    expect(run((api) => createEventGraphLifecycle(graph, api)), node.type).toEqual(expected)
    expect(run(native), node.type).toEqual(expected)
  }
})

test('native random nodes reuse one sample per event, but redraw for the next event', async () => {
  const graph: EventGraphData = {
    version: 1, variables: [], functions: [],
    nodes: [
      { id: 'start', type: 'event.start', x: 0, y: 0 },
      { id: 'draw', type: 'math.random', x: 0, y: 0 },
      { id: 'store-first', type: 'vars.set', x: 0, y: 0, inputs: { key: 'first' } },
      { id: 'store-second', type: 'vars.set', x: 0, y: 0, inputs: { key: 'second' } },
    ],
    edges: [
      { id: 'a', fromNode: 'start', fromPin: 'exec', toNode: 'store-first', toPin: 'exec' },
      { id: 'b', fromNode: 'store-first', fromPin: 'exec', toNode: 'store-second', toPin: 'exec' },
      { id: 'c', fromNode: 'draw', fromPin: 'result', toNode: 'store-first', toPin: 'value' },
      { id: 'd', fromNode: 'draw', fromPin: 'result', toNode: 'store-second', toPin: 'value' },
    ],
  }
  const js = transformSync(compileEventGraphToScript(graph, 'Random').replace('export default function', 'const create = function'),
    { loader: 'ts', sourcefile: 'graph.ts' }).code
  const native = new Function(js + '\nreturn create')() as (api: GameAPI) => { onStart(): void }
  const vars: Record<string, unknown> = {}
  const random = vi.spyOn(Math, 'random')
  try {
    for (const create of [(api: GameAPI) => createEventGraphLifecycle(graph, api), native]) {
      random.mockReset().mockReturnValueOnce(0.25).mockReturnValueOnce(0.75)
      const runner = create({ vars } as unknown as GameAPI)
      runner.onStart?.()
      expect(vars).toEqual({ first: 0.25, second: 0.25 })
      runner.onStart?.()
      expect(vars).toEqual({ first: 0.75, second: 0.75 })
      expect(random).toHaveBeenCalledTimes(2)
    }
  } finally { random.mockRestore() }
})
