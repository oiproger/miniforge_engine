import { test, expect } from 'vitest'
import { makeProject, type EventGraphData, type GraphNode, GRAPH_NODE_CATALOG, GRAPH_RUNTIME_EVENTS,
  UI_WIDGET_ACTIONS, makeEntity } from '../../project-schema/src'
import { readFileSync } from 'node:fs'
import { createEventGraphLifecycle } from '../../runtime/src/eventGraph'
import type { GameAPI } from '../../runtime/src/types'
import { buildGame, importProject, exportProject } from './index'
import { strFromU8 } from 'fflate'

function graphBuilder() {
  const graph: EventGraphData = { version: 1, nodes: [], variables: [], edges: [], functions: [] }
  const add = (id: string, type: string, inputs?: GraphNode['inputs'], config?: GraphNode['config']) =>
    graph.nodes.push({ id, type, inputs, config, x: 0, y: 0 })
  const link = (fromNode: string, toNode: string, fromPin = 'exec', toPin = 'exec') =>
    graph.edges.push({ id: String(graph.edges.length), fromNode, toNode, fromPin, toPin })
  add('start', 'event.start')
  return { graph, add, link }
}

async function ship(graph: EventGraphData) {
  const project = makeProject()
  project.settings.export = { nativizeEventGraphs: true }
  project.assets.push({ id: 'g', name: 'Logic', type: 'graph', properties: {}, data: JSON.stringify(graph) })
  const actor = makeEntity('Actor')
  actor.components.push({ type: 'eventGraph', asset: 'g' })
  project.scenes[0].entities.push(actor)
  const reopened = await importProject(exportProject(project))
  return buildGame(reopened, 'web', async () => '// test runtime')
}

async function compare(graph: EventGraphData, expected: unknown[]) {
  const { files, report } = await ship(graph)
  expect(report.nativizedGraphs).toBe(1)
  const path = JSON.parse(strFromU8(files['project.json'])).modules.g.slice(2)
  const compiled = await import('data:text/javascript;base64,' + Buffer.from(files[path]).toString('base64'))
  for (const create of [(api: GameAPI) => createEventGraphLifecycle(graph, api), compiled.default]) {
    const calls: unknown[] = []
    const api = {
      entity: { id: 'actor' }, vars: { score: 2 },
      events: { emit: (_: string, payload: unknown) => calls.push(payload) },
      getTags: (id: string) => [id, 'enemy'], hasTag: (id: string, tag: string) => id === 'actor' && tag === 'enemy',
      steam: { getUser: () => ({ name: 'Lina' }) },
      net: { isHost: () => false, peerId: () => 'client', getPeers: () => [{}, {}],
        getEntityVar: (id: string, key: string, fallback: number) => [id, key, fallback] },
      input: { gamepadAxis: (axis: number, pad: number) => axis + pad * 10,
        gamepadButton: (button: number, pad: number) => button === 5 && pad === 1,
        isGamepadConnected: (pad: number) => pad === 1 },
      animation: { getCurrentState: (id: string) => id + '-idle', playState: (...args: unknown[]) => calls.push(args) },
      materials: { setShader: (...args: unknown[]) => calls.push(args), setShaderUniform: (...args: unknown[]) => calls.push(args) },
    } as unknown as GameAPI
    create(api).onStart()
    expect(calls).toEqual(expected)
  }
}

test('catalog entries have runtime dispatch paths, including generated events and widgets', () => {
  const source = readFileSync('packages/runtime/src/eventGraph.ts', 'utf8')
  const dynamic = new Set<string>([...GRAPH_RUNTIME_EVENTS, ...UI_WIDGET_ACTIONS].map(n => n.type))
  expect(GRAPH_NODE_CATALOG.filter(n => !dynamic.has(n.type) && !source.includes("'" + n.type + "'"))).toEqual([])
})

test('network, Steam, gamepad, tags and state pins survive archive and AOT', async () => {
  const { graph, add, link } = graphBuilder()
  const outputs: [string, string, unknown][] = [
    ['net.getEntityVar', 'value', ['actor', 'hp', -1]], ['net.isHost', 'isHost', false],
    ['net.peerId', 'peerId', 'client'], ['net.playerCount', 'count', 2], ['steam.getUserName', 'name', 'Lina'],
    ['anim.getState', 'state', 'actor-idle'], ['entity.getTags', 'tags', ['actor', 'enemy']],
    ['entity.getTags', 'count', 2], ['entity.hasTag', 'result', true], ['input.gamepadButton', 'pressed', true],
    ['input.gamepadAxis', 'value', 13], ['input.gamepadConnected', 'connected', true],
  ]
  outputs.forEach(([type, pin], i) => {
    add('read' + i, type, { id: 'self', fallback: -1, axis: 3, button: 5, pad: 1 })
    add('send' + i, 'flow.emitEvent', { eventName: 'result' })
    link('start', 'send' + i)
    link('read' + i, 'send' + i, pin, 'payload')
  })
  await compare(graph, outputs.map(row => row[2]))
})

test('reads refresh after a write, and branch outputs stay in scope for the next sequence pin', async () => {
  const { graph, add, link } = graphBuilder()
  graph.variables.push({ id: 'v', type: 'number', name: 'Value', defaultValue: 1 })
  add('seq', 'flow.sequence')
  add('branch', 'flow.branch')
  add('set', 'var.set', { value: 9 }, { varId: 'v' })
  add('change', 'vars.set', { key: 'score', value: 5 })
  add('get', 'vars.get', { key: 'score' })
  add('sum', 'math.op', { b: 1 })
  for (const id of ['before', 'after', 'result']) add(id, 'flow.emitEvent', { eventName: id })
  link('start', 'seq')
  link('seq', 'branch', 'then0')
  link('branch', 'set', 'true')
  link('seq', 'result', 'then1')
  link('set', 'result', 'value', 'payload')
  link('seq', 'before', 'then2')
  link('before', 'change')
  link('change', 'after')
  link('get', 'sum', 'value', 'a')
  for (const id of ['before', 'after']) link('sum', id, 'result', 'payload')
  await compare(graph, [9, 3, 6])
})

test('shader and animation actions honor target, self, and zero inputs', async () => {
  const { graph, add, link } = graphBuilder()
  add('shader', 'fx.setShader', { id: 'door', shader: 'metal' })
  add('uniform', 'fx.setShaderUniform', { target: 'self', name: ' u_speed ', value: 0 })
  add('anim', 'anim.playState', { id: 'door', state: 'Open', blendTime: 0 })
  link('start', 'shader')
  link('shader', 'uniform')
  link('uniform', 'anim')
  await compare(graph, [['door', 'metal'], ['actor', 'u_speed', 0], ['door', 'Open', 0]])
})

test('long execution chains stay intact instead of silently compiling a prefix', async () => {
  const { graph, add, link } = graphBuilder()
  let prev = 'start'
  for (let i = 0; i < 50; i++) {
    add(String(i), 'vars.set', { key: 'step', value: i })
    link(prev, String(i))
    prev = String(i)
  }
  const { files, report } = await ship(graph)
  expect(report.graphFallbacks).toEqual(['Logic: cyclic or oversized graph'])
  const config = JSON.parse(strFromU8(files['project.json']))
  const api = { vars: {} } as GameAPI
  createEventGraphLifecycle(JSON.parse(config.project.assets.at(-1).data), api).onStart!()
  expect(api.vars.step).toBe(49)
})
