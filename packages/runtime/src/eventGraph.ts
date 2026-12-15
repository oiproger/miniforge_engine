import { parseDbJson } from '../../project-schema/src/database'
import { Vector3 } from '../../graphics/src/scene'
import { GRAPH_RUNTIME_EVENTS, UI_WIDGET_ACTIONS } from '../../project-schema/src/eventGraph'
import type {
  EventGraphData,
  GraphEdge,
  GraphFunction,
  GraphNode,
  Vec3,
} from '../../project-schema/src'
import type { ScriptLifecycle } from './lifecycle'
import type { GameAPI } from './types'

const MAX_STEPS = 2000
const MAX_CALL_DEPTH = 48
const warnedNodeTypes = new Set<string>()

// Unknown node types used to be skipped silently, which hid broken graphs from
// authors. func.* and event.* nodes are structural and handled by dedicated paths.
function warnUnknownNodeType(type: string) {
  if (type.startsWith('func.') || type.startsWith('event.') || warnedNodeTypes.has(type)) return
  warnedNodeTypes.add(type)
  console.warn(`[EventGraph] no handler for node type "${type}" — the node will do nothing. Update the engine or replace the node.`)
}

// Node type names from pre-release drafts of the engine (they only ever existed
// inside an early AOT nativizer draft, never in the catalog). Hand-edited or
// partially upgraded projects can still carry them, and neither the interpreter
// nor the exporter has handlers for such names, so they are migrated on entry.
export const LEGACY_NODE_TYPES: Record<string, string> = {
  'world.surfaceAt': 'mat.getSurfaceAt',
  'world.setMatColor': 'mat.setColor',
  'world.setMatEmissive': 'mat.setEmissive',
  'world.setLightIntensity': 'light.setIntensity',
  'world.setFlashlight': 'light.setFlashlight',
  'world.setFog': 'env.setFog',
  'world.burstParticles': 'fx.particleBurst',
  'world.spawnDecal': 'fx.decalSpawn',
  'world.tweenMove': 'tween.moveTo',
  'ad.show': 'platform.ad',
}

export function migrateLegacyNodeTypes(graph: EventGraphData): EventGraphData {
  for (const node of graph.nodes) {
    const current = LEGACY_NODE_TYPES[node.type]
    if (current) node.type = current
    if (node.type === 'platform.ad' && node.inputs && node.inputs.kind !== undefined && node.inputs.rewarded === undefined) {
      node.inputs.rewarded = node.inputs.kind === 'rewarded'
      delete node.inputs.kind
    }
  }
  for (const fn of graph.functions ?? []) {
    for (const node of fn.nodes ?? []) {
      const current = LEGACY_NODE_TYPES[node.type]
      if (current) node.type = current
    }
  }
  return graph
}

function toVec3(val: any, fallback: Vec3 = [0, 0, 0]): Vec3 {
  if (Array.isArray(val) && val.length >= 3) {
    return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0]
  }
  if (val && typeof val === 'object' && 'x' in val && 'y' in val && 'z' in val) {
    return [Number(val.x) || 0, Number(val.y) || 0, Number(val.z) || 0]
  }
  if (typeof val === 'string') {
    const parts = val.split(',').map((s) => Number(s.trim()))
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      return [parts[0], parts[1], parts[2]]
    }
  }
  return [...fallback]
}

interface ExecScope {
  nodes: Map<string, GraphNode>
  edges: GraphEdge[]
  fn?: GraphFunction
  eventData: Record<string, any>
  reads?: Map<string, Record<string, any>>
  nodeOutputs: Map<string, Record<string, any>>
  returnValues?: Record<string, any>
  returned?: boolean
}

export function createEventGraphLifecycle(
  graph: EventGraphData,
  api: GameAPI,
  overrides: Record<string, any> = {},
): ScriptLifecycle {
  migrateLegacyNodeTypes(graph)
  // Initialize Blueprint variables
  const localVars = new Map<string, any>()
  for (const v of graph.variables) {
    const initVal = overrides[v.name] !== undefined ? overrides[v.name] : v.defaultValue
    localVars.set(v.id, structuredClone(initVal))
  }

  const doOnceFired = new Set<string>()
  const flipFlopState = new Map<string, boolean>()
  const gateOpen = new Map<string, boolean>()
  const activeTimers = new Set<number>()
  const unsubs: (() => void)[] = []
  const inputPrev = new Map<string, boolean>()
  let destroyed = false

  const mainNodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const mainScopeBase = { nodes: mainNodes, edges: graph.edges }

  const readVar = (varId: string) => {
    const def = graph.variables.find((v) => v.id === varId)
    if (!def) return undefined
    if (def.scope === 'vars') return api.vars[def.name] ?? def.defaultValue
    if (def.scope === 'worldState') return api.worldState.get(def.name, def.defaultValue)
    return localVars.has(varId) ? localVars.get(varId) : def.defaultValue
  }

  const writeVar = (varId: string, value: any) => {
    const def = graph.variables.find((v) => v.id === varId)
    if (!def) return value
    if (def.scope === 'vars') api.vars[def.name] = value
    else if (def.scope === 'worldState') api.worldState.set(def.name, value)
    else localVars.set(varId, value)
    return value
  }

  const resolveEntityId = (raw: any): string => {
    const s = String(raw ?? '').trim()
    return !s || s === 'self' ? api.entity.id : s
  }

  function evalInput(scope: ExecScope, node: GraphNode, pinId: string, fallback?: any, depth = 0): any {
    const edge = scope.edges.find((e) => e.toNode === node.id && e.toPin === pinId)
    if (edge) {
      return evalOutput(scope, edge.fromNode, edge.fromPin, depth + 1)
    }
    if (node.inputs && node.inputs[pinId] !== undefined) return node.inputs[pinId]
    return fallback
  }

  function evalOutput(scope: ExecScope, nodeId: string, pinId: string, depth = 0): any {
    if (depth > MAX_CALL_DEPTH) return undefined
    const cached = scope.nodeOutputs.get(nodeId) ?? scope.reads?.get(nodeId)
    if (cached && pinId in cached) return cached[pinId]
    const node = scope.nodes.get(nodeId)
    if (!node) return undefined

    const out = evalPureNode(scope, node, depth)
    if (out) {
      // A random sample belongs to the event. Derived values depend on mutable state
      // and only remain valid while evaluating inputs of the current action.
      if (node.type === 'math.random') scope.nodeOutputs.set(nodeId, out)
      else (scope.reads ??= new Map()).set(nodeId, out)
      return out[pinId]
    }
    return undefined
  }
