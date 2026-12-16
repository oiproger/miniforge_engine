import { migrateLegacyNodeTypes } from '../../runtime/src/eventGraph'
import {
  parseEventGraph,
  UI_WIDGET_ACTIONS,
  DB_GRAPH_NODES,
  GRAPH_RUNTIME_EVENTS,
  parseDbJson,
  type EventGraphData,
  type GraphEdge,
  type GraphNode,
  type Project,
} from '../../project-schema/src'

interface ScopeCtx {
  nodes: Map<string, GraphNode>
  edges: GraphEdge[]
  graph: EventGraphData
  outVars: Map<string, string>
  counter: { n: number; work: number }
}

class NeedsInterpreter extends Error {}

function checkExpansion(ctx: ScopeCtx, depth: number) {
  // Recursive inlining can duplicate a shared subgraph exponentially.
  if (depth > 48 || ++ctx.counter.work > 12000)
    throw new NeedsInterpreter('cyclic or oversized graph')
}

const lit = (v: unknown) => JSON.stringify(v === undefined ? null : v)



function genExpr(ctx: ScopeCtx, node: GraphNode, pinId: string, fallback: unknown, depth = 0): string {
  checkExpansion(ctx, depth)
  const edge = ctx.edges.find((e) => e.toNode === node.id && e.toPin === pinId)
  if (edge) {
    const outKey = edge.fromNode + ':' + edge.fromPin
    const bound = ctx.outVars.get(outKey)
    if (bound) return bound
    const srcNode = ctx.nodes.get(edge.fromNode)
    if (srcNode) {
      const expression = genPureOutput(ctx, srcNode, edge.fromPin, depth + 1)
      if (expression.length > 200000) throw new NeedsInterpreter('oversized expression')
      return expression
    }
  }
  if (node.inputs && node.inputs[pinId] !== undefined) return lit(node.inputs[pinId])
  return lit(fallback)
}

function genPureOutput(ctx: ScopeCtx, node: GraphNode, pinId: string, depth: number): string {
  const g = (p: string, fb: unknown = '') => genExpr(ctx, node, p, fb, depth)
  const eid = (pin = 'entity') => `_eid(${g(pin, '')})`

  switch (node.type) {
    case 'ui.getValue': return `(api.ui.getValue(String(${g('id', '')})) ?? 0)`
    case 'ui.current': return "(api.ui.current() ?? '')"
    case 'ui.isWidgetVisible': return `api.ui.isWidgetVisible(String(${g('id', '')}))`
    case 'ui.hasWidget': return `api.ui.hasWidget(String(${g('id', '')}))`
    case 'var.get': {
      const varId = String(node.config?.varId || node.inputs?.varId || '')
      return `_readVar(${lit(varId)})`
    }
    case 'vars.get':
      return `((v) => v !== undefined ? v : ${g('fallback', 0)})(api.vars[String(${g('key', '')})])`
    case 'worldState.get':
      return `api.worldState.get(String(${g('key', '')}), ${g('fallback', 0)})`
    case 'math.op': {
      const a = `Number(${g('a', 0)}) || 0`
      const b = `Number(${g('b', 1)}) || 0`
      const op = String(node.config?.op ?? '+')
      if (op === '+') return `((${a}) + (${b}))`
      if (op === '-') return `((${a}) - (${b}))`
      if (op === '*') return `((${a}) * (${b}))`
      if (op === '/') return `((${b}) ? ((${a}) / (${b})) : 0)`
      if (op === '%') return `((${b}) ? ((${a}) % (${b})) : 0)`
      if (op === 'min') return `Math.min(${a}, ${b})`
      if (op === 'max') return `Math.max(${a}, ${b})`
      if (op === 'pow') return `Math.pow(${a}, ${b})`
      return `((${a}) + (${b}))`
    }
    case 'math.clamp':
      return `Math.max(Number(${g('min', 0)}) || 0, Math.min(_numberOr(${g('max', 1)}, 1), Number(${g('value', 0)}) || 0))`
    case 'math.lerp':
      return `((a, b, t) => a + (b - a) * t)(Number(${g('a', 0)}) || 0, Number(${g('b', 1)}) || 0, Number(${g('alpha', 0.5)}) || 0)`
    case 'math.random':
      return `_sampleOnce(_draws, ${lit(node.id)}, () => ((mn, mx) => mn + Math.random() * (mx - mn))(Number(${g('min', 0)}) || 0, _numberOr(${g('max', 1)}, 1)))`
    case 'logic.compare': {
      const a = g('a', 0), b = g('b', 0), op = String(node.config?.op ?? '==')
      if (op === '==') return `(${a} == ${b})`
      if (op === '!=') return `(${a} != ${b})`
      if (op === '>') return `(Number(${a}) > Number(${b}))`
      if (op === '>=') return `(Number(${a}) >= Number(${b}))`
      if (op === '<') return `(Number(${a}) < Number(${b}))`
      if (op === '<=') return `(Number(${a}) <= Number(${b}))`
      return `(${a} == ${b})`
    }
    case 'logic.bool': {
      const a = `Boolean(${g('a', false)})`, b = `Boolean(${g('b', false)})`, op = String(node.config?.op ?? 'AND')
      if (op === 'OR') return `(${a} || ${b})`
      if (op === 'NOT') return `(!${a})`
      if (op === 'XOR') return `(${a} !== ${b})`
      return `(${a} && ${b})`
    }
    case 'logic.select': {
      const hasA = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'a') || (node.inputs && node.inputs.a !== undefined)
      const hasB = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'b') || (node.inputs && node.inputs.b !== undefined)
      return `(Boolean(${g('cond', true)}) ? ${hasA ? g('a') : 'undefined'} : ${hasB ? g('b') : 'undefined'})`
    }
    case 'str.concat':
      return `(String(${g('a', '')}) + String(${g('b', '')}))`
    case 'vec3.make':
      return `[Number(${g('x', 0)}) || 0, Number(${g('y', 0)}) || 0, Number(${g('z', 0)}) || 0]`
    case 'vec3.break': {
      const v = `_v3(${g('vec', [0, 0, 0])})`
      if (pinId === 'x') return `${v}[0]`
      if (pinId === 'y') return `${v}[1]`
      return `${v}[2]`
    }
    case 'vec3.math': {
      const a = `_v3(${g('a', [0, 0, 0])})`, b = `_v3(${g('b', [0, 0, 0])})`, op = String(node.config?.op ?? 'add')
      if (pinId === 'distance') return `Math.hypot(${a}[0]-${b}[0], ${a}[1]-${b}[1], ${a}[2]-${b}[2])`
      if (op === 'sub') return `[${a}[0]-${b}[0], ${a}[1]-${b}[1], ${a}[2]-${b}[2]]`
      if (op === 'scale') return `((s) => [${a}[0]*s, ${a}[1]*s, ${a}[2]*s])(Number(${g('scalar', 1)}) || 0)`
      if (op === 'normalize') return `((v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l] })(${a})`
      return `[${a}[0]+${b}[0], ${a}[1]+${b}[1], ${a}[2]+${b}[2]]`
    }
    case 'entity.self':
      if (pinId === 'name') return 'api.entity.name'
      if (pinId === 'time') return 'api.time'
      if (pinId === 'position') return '((p) => p ? [p.x, p.y, p.z] : [0,0,0])(api.object?.position)'
      return 'api.entity.id'
    case 'entity.findByTag': {
      const list = `api.findByTag(String(${g('tag', '')}))`
      if (pinId === 'entities') return list
      if (pinId === 'count') return `${list}.length`
      return `(${list}[0] || '')`
    }
    case 'entity.findByName': {
      const id = `(api.findByName(String(${g('name', '')})) || '')`
      return pinId === 'found' ? `Boolean(${id})` : id
    }
    case 'entity.findByComponent': {
      const list = `api.findByComponent(String(${g('componentType', '')}))`
      if (pinId === 'entities') return list
      if (pinId === 'count') return `${list}.length`
      return `(${list}[0] || '')`
    }
    case 'entity.getParent': {
      const p = `(api.getParent(${eid()}) || '')`
      return pinId === 'hasParent' ? `Boolean(${p})` : p
    }
    case 'entity.getChildByName': {
      const c = `(api.getChildByName(${eid()}, String(${g('name', '')})) || '')`
      return pinId === 'found' ? `Boolean(${c})` : c
    }
    case 'entity.getChildren': {
      const list = `api.getChildren(${eid()})`
      return pinId === 'count' ? `${list}.length` : list
    }
    case 'steam.getUserName': return 'api.steam.getUser().name'
    case 'compute.getBackend': return "(api.compute?.getBackend?.() ?? 'cpu-fallback')"
    case 'xr.isActive':
      return pinId === 'mode' ? "(api.xr?.getMode?.() ?? 'none')" : "Boolean(api.xr?.isActive?.())"
    case 'xr.getControllerPose': {
      const h = `(String(${g('hand', 'right')}) === 'left' ? 'left' : 'right')`
      if (pinId === 'trigger') return `(api.xr?.getController?.(${h})?.trigger ?? 0)`
      if (pinId === 'grip') return `(api.xr?.getController?.(${h})?.grip ?? 0)`
      if (pinId === 'grabbed') return `(api.xr?.getController?.(${h})?.grabbedEntityId ?? '')`
      return `((_c: any) => _c ? [..._c.pose.position] : [0, 0, 0])(api.xr?.getController?.(${h}))`
    }
    case 'lab.getLatest': {
      const ch = `String(${g('channel', 'sensor_1')}).trim()`
      if (pinId === 'mean') return `(api.lab?.getStats?.(${ch})?.mean ?? 0)`
      if (pinId === 'count') return `(api.lab?.getStats?.(${ch})?.count ?? 0)`
      return `(api.lab?.getStats?.(${ch})?.current ?? 0)`
    }
    case 'lab.isRecording':
      return pinId === 'time' ? `(api.lab?.getTime?.() ?? 0)` : `Boolean(api.lab?.isRecording?.())`
    case 'edu.getProgress':
      if (pinId === 'score') return '(api.edu?.getProgress?.()?.earnedPoints ?? 0)'
      if (pinId === 'passed') return 'Boolean(api.edu?.getProgress?.()?.passed)'
      return '(api.edu?.getProgress?.()?.scorePercent ?? 0)'
    case 'edu.isPassed':
      return 'Boolean(api.edu?.isPassed?.())'
    case 'edu.getScore':
      return '(api.edu?.getScore?.() ?? 0)'
    case 'ui3d.getValue':
      return `((_id: string, _w: string) => _id && _w ? api.ui3d?.getValue?.(_id, _w) : undefined)(${eid('entity')}, String(${g('widgetId', '')}).trim())`
    case 'net.getEntityVar': return `api.net.getEntityVar(${eid('id')}, String(${g('key', 'hp')}), ${g('fallback', 0)})`
    case 'net.isHost': return 'api.net.isHost()'
    case 'net.peerId': return 'api.net.peerId()'
    case 'net.playerCount': return 'api.net.getPeers().length'
    case 'input.gamepadAxis': return `api.input.gamepadAxis(Number(${g('axis', 0)}), Number(${g('pad', 0)}))`
    case 'input.gamepadButton': return `api.input.gamepadButton(Number(${g('button', 0)}), Number(${g('pad', 0)}))`
    case 'input.gamepadConnected': return `api.input.isGamepadConnected(Number(${g('pad', 0)}))`
    case 'anim.getState': return `(api.animation.getCurrentState(${eid('id')}) ?? '')`
    case 'entity.hasTag':
      return `api.hasTag(${eid()}, String(${g('tag', 'enemy')}))`
    case 'entity.getTags': {
      const list = `api.getTags(${eid()})`
      return pinId === 'count' ? `${list}.length` : list
    }
    case 'entity.hasComponent':
      return `Boolean(api.getComponent(${eid()}, String(${g('componentType', '')})))`
    case 'entity.getComponentProp': {
      const c = `api.getComponent(${eid()}, String(${g('componentType', '')}))`
      const prop = `String(${g('property', '')})`
      if (pinId === 'found') return `Boolean((c => c && (${prop}) in c)(${c}))`
      return `((c, k, fb) => (c && k in c ? c[k] : fb))(${c}, ${prop}, ${g('fallback', '')})`
    }
    case 'entity.getPos':
      return `((o) => o ? [o.position.x, o.position.y, o.position.z] : [0,0,0])(api.find(${eid('id')}))`
    case 'input.pressed':
      return `api.input.pressed(String(${g('action', 'Jump')}))`
    case 'input.move': {
      if (pinId === 'x') return 'api.input.move[0]'
      if (pinId === 'z') return 'api.input.move[1]'
      return '[api.input.move[0], 0, api.input.move[1]]'
    }
    case 'player.info':
      if (pinId === 'position') return '(api.player.position ?? [0,0,0])'
      if (pinId === 'grounded') return 'api.player.isGrounded'
      if (pinId === 'sprinting') return 'api.player.isSprinting'
      return "(api.player.id ?? '')"
    case 'camera.info':
      if (pinId === 'fov') return 'api.camera.fov'
      return pinId === 'forward'
        ? 'api.camera.forward.toArray()'
        : 'api.camera.position.toArray()'
    case 'physics.raycast': {
      const ray = `api.physics.raycastHit(_v3(${g('origin', [0, 1, 0])}), _v3(${g('direction', [0, -1, 0])}), Number(${g('length', 10)}) || 10, [api.entity.id, ..._ids(${g('exclude', [])})])`
      if (pinId === 'hit') return `Boolean(${ray})`
      if (pinId === 'normalAvailable') return `((hit) => Boolean(hit && hit.normalAvailable !== false))(${ray})`
      const fallback = pinId === 'id' ? "''" : pinId === 'normal' ? '[0,1,0]' : pinId === 'point' ? '[0,0,0]' : '0'
      return `(${ray}?.[${lit(pinId)}] ?? ${fallback})`
    }
    case 'anim.getBonePos':
      return `(api.animation.getBonePosition(${eid('id')}, String(${g('bone', '')})) || [0,0,0])`
    case 'nav.isMoving':
      return `api.nav.isAgentMoving(${eid('id')})`
    case 'mat.getSurfaceAt': {
      const s = `api.materials.getSurfaceAt(_v3(${g('position', [0, 1, 0])}), [0, -1, 0], Number(${g('maxDist', 3)}) || 3)`
      if (pinId === 'isTerrain') return `Boolean((${s})?.isTerrain)`
      if (pinId === 'materialName') return `((${s})?.materialName ?? '')`
      if (pinId === 'entityId') return `((${s})?.entityId ?? '')`
      return `((${s})?.layerIndex ?? -1)`
    }
    case 'net.getSyncedField':
      return `api.net.getSyncedField(_eid(${g('id', '')}), String(${g('path', '')}))`
    case 'net.status': {
      if (pinId === 'connected') return `Boolean(api.net.isConnected())`
      if (pinId === 'peers') return `api.net.getPeers()`
      if (pinId === 'room') return `(api.net.room?.() ?? '')`
      return `(api.net.getLastError?.() ?? '')`
    }
    case 'steam.pendingInvite': {
      const invite = `(api.steam.getPendingInvite?.() ?? null)`
      if (pinId === 'pending') return `Boolean(${invite})`
      if (pinId === 'friendId') return `((${invite})?.friendId ?? '')`
      return `((${invite})?.lobbyId ?? '')`
    }
    case 'nav.findPath':
      return `api.nav.findPath(_v3(${g('start', [0, 0, 0])}), _v3(${g('goal', [0, 0, 0])}), { zoneId: String(${g('zone', '')}) || undefined })`
    case 'scene.current':
      return `(api.scene.current?.() ?? '')`
    case 'terrain.layerAt': {
      const layer = `api.terrain.getLayerAt(_v3(${g('position', [0, 0, 0])})[0], _v3(${g('position', [0, 0, 0])})[2])`
      if (pinId === 'found') return `Boolean(${layer})`
      if (pinId === 'height') return `((${layer})?.height ?? 0)`
      if (pinId === 'layerIndex') return `((${layer})?.layerIndex ?? -1)`
      if (pinId === 'materialId') return `((${layer})?.materialId ?? '')`
      return `((${layer})?.weights ?? [])`
    }
    case 'input.pointer':
      return `((p: any) => p ? p[${lit(pinId)}] : undefined)(api.input.pointer())`
    case 'array.make':
      return `_parseArr(${g('itemsJson', '[]')})`
    case 'array.get':
      return `((a, i) => Array.isArray(a) ? a[Math.floor(Number(i)||0)] : undefined)(${g('array', [])}, ${g('index', 0)})`
    case 'array.length':
      return `((a) => Array.isArray(a) ? a.length : 0)(${g('array', [])})`
    case 'array.contains': {
      const idx = `((a, v) => Array.isArray(a) ? a.indexOf(v) : -1)(${g('array', [])}, ${g('value', '')})`
      return pinId === 'index' ? idx : `(${idx} >= 0)`
    }
    case 'map.make':
      return `_parseObj(${g('json', '{}')})`
    case 'map.get': {
      const m = g('map', {}), k = `String(${g('key', '')})`
      if (pinId === 'hasKey') return `Boolean((o => o && typeof o === 'object' && (${k}) in o)(${m}))`
      return `((o, k, fb) => (o && typeof o === 'object' && k in o ? o[k] : fb))(${m}, ${k}, ${g('fallback', '')})`
    }
    case 'map.keys': {
      const ks = `((o) => o && typeof o === 'object' ? Object.keys(o) : [])(${g('map', {})})`
      return pinId === 'size' ? `${ks}.length` : ks
    }
    case 'object.make':
      return `_parseObj(${g('json', '{}')})`
    case 'object.getField':
      return `((o, f, fb) => (o && typeof o === 'object' && f in o ? o[f] : fb))(${g('object', {})}, String(${g('field', '')}), ${g('fallback', '')})`
    case 'object.toJson':
      return `JSON.stringify(${g('value', null)})`
    case 'object.fromJson': {
      const j = `String(${g('json', '{}')})`
      if (pinId === 'ok') return `((s) => { try { JSON.parse(s); return true } catch { return false } })(${j})`
      return `((s) => { try { return JSON.parse(s) } catch { return null } })(${j})`
    }
    case 'db.list':
      return 'api.db.list()'
    case 'db.rows':
      return `api.db.rows(String(${g('db', '')}))`
    case 'db.get':
      return `api.db.get(String(${g('db', '')}), String(${g('row', '')}), ${g('path', '')})`
    case 'db.has':
      return `api.db.has(String(${g('db', '')}), String(${g('row', '')}), ${g('path', '')})`
    case 'quest.getStatus':
      return `((q) => q ? api.dialogue.getQuestStatus(q) : 'inactive')(String(${g('questId', '')}))`
    case 'camera.screenToRay':
      return `api.camera.screenToRay(Number(${g('x', 0)}) || 0, Number(${g('y', 0)}) || 0)[${lit(pinId)}]`
    case 'camera.worldToScreen': {
      const sp = `api.camera.worldToScreen(_v3(${g('position', [0, 0, 0])}))`
      return `(${sp})[${lit(pinId)}]`
    }
    case 'enum.equals':
      return `(String(${g('a', '')}) === String(${g('b', '')}))`
    default:
      return 'undefined'
  }
}

function genFromPin(ctx: ScopeCtx, fromNodeId: string, fromPin: string, indent: string, depth = 0): string {
  checkExpansion(ctx, depth)
  const edges = ctx.edges.filter((e) => e.fromNode === fromNodeId && e.fromPin === fromPin)
  let code = ''
  for (const edge of edges) {
    const node = ctx.nodes.get(edge.toNode)
    if (node) code += genExecNode(ctx, node, edge.toPin, indent, depth + 1)
  }
  return code
}

function genExecNode(ctx: ScopeCtx, node: GraphNode, inPin: string, indent: string, depth: number): string {
  const g = (p: string, fb: unknown = '') => genExpr(ctx, node, p, fb)
  const eid = (pin = 'entity') => `_eid(${g(pin, '')})`
  const next = (pin = 'exec', extraIndent = indent) => genFromPin(ctx, node.id, pin, extraIndent, depth + 1)
  const v = (p: string) => {
    const slot = ctx.outVars.get(node.id + ':' + p)
    if (slot) return slot
    const name = `_v${++ctx.counter.n}`
    ctx.outVars.set(node.id + ':' + p, name)
    return name
  }
  // Mirror of the interpreter complete(): continue the exec wire immediately and
  // run the completed/failed branches once the promise settles.
  const complete = (promiseExpr: string, isSuccess?: string) => {
    const outR = v('result'), outE = v('error')
    const check = isSuccess ?? '((r: any) => Boolean(r))'
    return `${indent}{ const _res = ${promiseExpr}; void Promise.resolve(_res).then((res: any) => { if (_dead) return; ${outR} = res; ${outE} = ''; if ((${check})(res)) {
${next('completed', indent + '  ')}${indent}  } else {
${next('failed', indent + '  ')}${indent}  }
${indent}  }, (err: any) => { if (_dead) return; ${outR} = undefined; ${outE} = String(err);
${next('failed', indent + '  ')}${indent}  }); }
` + next()
  }

  const widgetAction = UI_WIDGET_ACTIONS.find((action) => action.type === node.type)
  if (widgetAction) {
    const fields = widgetAction.fields.map(({ id, defaultValue }) => `${id}: Number(${g(id, defaultValue)})`)
    return `${indent}{ const _wid = String(${g('id', '')}); if (_wid) api.ui.updateWidget(_wid, { ${fields.join(', ')} }); }\n` + next()
  }
  switch (node.type) {
    case 'flow.branch':
      return `${indent}if (Boolean(${g('condition', true)})) {\n${next('true', indent + '  ')}${indent}} else {\n${next('false', indent + '  ')}${indent}}\n`
    case 'flow.sequence':
      return next('then0') + next('then1') + next('then2')
    case 'flow.forLoop': {
      const idxVar = v('index')
      const endVar = `_end${++ctx.counter.n}`
      return `${indent}for (let ${idxVar} = Math.floor(Number(${g('first', 0)}) || 0), ${endVar} = Math.min(Math.floor(Number(${g('last', 5)}) || 0), ${idxVar} + 500); ${idxVar} <= ${endVar}; ${idxVar}++) {\n${next('body', indent + '  ')}${indent}}\n${next('completed')}`
    }
    case 'array.forEach': {
      const arrVar = `_arr${++ctx.counter.n}`
      const idxVar = v('index')
      const elVar = v('element')
      return `${indent}{ const ${arrVar} = ${g('array', [])}; if (Array.isArray(${arrVar})) { for (let ${idxVar} = 0; ${idxVar} < ${arrVar}.length; ${idxVar}++) { const ${elVar} = ${arrVar}[${idxVar}];\n${next('loopBody', indent + '  ')}${indent}} } }\n${next('completed')}`
    }
    case 'flow.delay': {
      const tid = `_t${++ctx.counter.n}`
      return `${indent}{ const ${tid} = window.setTimeout(() => { _timers.delete(${tid}); if (_dead) return;\n${next('completed', indent + '  ')}${indent}}, Math.max(0, (Number(${g('duration', 1)}) || 0) * 1000)); _timers.add(${tid}); }\n`
    }
    case 'flow.doOnce': {
      const key = lit(node.id)
      if (inPin === 'reset') return `${indent}_doOnce.delete(${key});\n`
      return `${indent}if (!_doOnce.has(${key})) { _doOnce.add(${key});\n${next('completed', indent + '  ')}${indent}}\n`
    }
    case 'flow.flipFlop': {
      const key = lit(node.id)
      const isA = v('isA')
      return `${indent}{ const ${isA} = !_flip.get(${key}); _flip.set(${key}, ${isA}); if (${isA}) {\n${next('a', indent + '  ')}${indent}} else {\n${next('b', indent + '  ')}${indent}} }\n`
    }
    case 'flow.gate': {
      const key = lit(node.id)
      if (inPin === 'open') return `${indent}_gate.set(${key}, true);\n`
      if (inPin === 'close') return `${indent}_gate.set(${key}, false);\n`
      if (inPin === 'toggle') return `${indent}_gate.set(${key}, !(_gate.get(${key}) ?? true));\n`
      return `${indent}if (_gate.get(${key}) ?? true) {\n${next('exec', indent + '  ')}${indent}}\n`
    }
    case 'flow.emitEvent': {
      // The interpreter emits undefined when payload is neither wired nor set.
      const hasPayload = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'payload') ||
        (node.inputs && node.inputs.payload !== undefined)
      return `${indent}api.events.emit(String(${g('eventName', '')}), ${hasPayload ? g('payload', null) : 'undefined'});\n` + next()
    }
    case 'flow.print':
      return `${indent}_print(${g('value', '')});\n` + next()
    case 'enum.switch': {
      const sv = `_sw${++ctx.counter.n}`
      const count = Math.max(1, Math.min(16, Number(node.config?.caseCount ?? 4)))
      let code = `${indent}{ const ${sv} = String(${g('value', '')});\n`
      for (let i = 0; i < count; i++) {
        const kw = i === 0 ? 'if' : 'else if'
        code += `${indent}  ${kw} (${sv} === String(${g('case' + i, '')})) {\n${next('out' + i, indent + '    ')}${indent}  }\n`
      }
      code += `${indent}  else {\n${next('default', indent + '    ')}${indent}  }\n${indent}}\n`
      return code
    }
    case 'var.set': {
      const varId = String(node.config?.varId || node.inputs?.varId || '')
      const out = v('value')
      const hasValue = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'value') || (node.inputs && node.inputs.value !== undefined)
      return `${indent}${out} = _writeVar(${lit(varId)}, ${hasValue ? g('value', null) : 'undefined'});\n` + next()
    }
    case 'vars.set':
      return `${indent}api.vars[String(${g('key', '')})] = ${g('value', 0)};\n` + next()
    case 'worldState.set':
      return `${indent}api.worldState.set(String(${g('key', '')}), ${g('value', 1)});\n` + next()
    case 'entity.setPos':
      return `${indent}{ const _o = api.find(${eid('id')}); const _p = _v3(${g('position', [0, 0, 0])}); if (_o) _o.position.set(_p[0], _p[1], _p[2]); }\n` + next()
    case 'entity.setRot':
      return `${indent}{ const _o = api.find(${eid('id')}); const _r = _v3(${g('rotation', [0, 0, 0])}); if (_o) _o.rotation.set(_r[0], _r[1], _r[2]); }\n` + next()
    case 'entity.setActive':
      return `${indent}api.setActive(${eid('id')}, Boolean(${g('active', true)}));\n` + next()
    case 'entity.spawnPrefab': {
      const out = v('spawnedId')
      return `${indent}${out} = ((id) => id ? api.spawnPrefab(id, _v3(${g('position', [0, 0, 0])})) : '')(String(${g('assetId', '')}));\n` + next()
    }
    case 'entity.destroy':
      return `${indent}api.destroy(${eid('id')});\n` + next()
    case 'scene.load':
      return `${indent}{ const _sid = String(${g('sceneId', '')}); if (_sid) api.scene.load(_sid); }\n` + next()
    case 'entity.addTag':
      return `${indent}api.addTag(${eid()}, String(${g('tag', '')}));\n` + next()
    case 'entity.removeTag':
      return `${indent}api.removeTag(${eid()}, String(${g('tag', '')}));\n` + next()
    case 'entity.setComponentProp': {
      const out = v('updated')
      return `${indent}const ${out} = api.setComponentProperty(_eid(${g('entity', '')}), String(${g('componentType', '')}), String(${g('property', '')}), ${g('value', '')});\n` + next()
    }
    case 'array.set': {
      const out = v('array')
      return `${indent}const ${out} = ((a: any) => Array.isArray(a) ? a : [])(${g('array', [])}); const _ai = Math.floor(Number(${g('index', 0)}) || 0); if (_ai >= 0) ${out}[_ai] = ${g('value', '')};\n` + next()
    }
    case 'array.push': {
      const out = v('array'), len = v('length')
      return `${indent}const ${out} = Array.isArray(${g('array', [])}) ? ${g('array', [])} : []; ${out}.push(${g('value', '')}); const ${len} = ${out}.length;\n` + next()
    }
    case 'array.removeAt': {
      const out = v('array'), rem = v('removed')
      return `${indent}const ${out} = Array.isArray(${g('array', [])}) ? ${g('array', [])} : []; const ${rem} = ${out}.splice(Math.floor(Number(${g('index', 0)}) || 0), 1)[0];\n` + next()
    }
    case 'map.set': {
      const out = v('map')
      return `${indent}const ${out} = ((m) => m && typeof m === 'object' ? m : {})(${g('map', {})}); ${out}[String(${g('key', '')})] = ${g('value', '')};\n` + next()
    }
    case 'map.delete': {
      const out = v('map')
      return `${indent}const ${out} = ((m) => m && typeof m === 'object' ? m : {})(${g('map', {})}); delete ${out}[String(${g('key', '')})];\n` + next()
    }
    case 'object.setField': {
      const out = v('object')
      return `${indent}const ${out} = ((o) => o && typeof o === 'object' ? o : {})(${g('object', {})}); ${out}[String(${g('field', '')})] = ${g('value', '')};\n` + next()
    }
    case 'player.teleport':
      return `${indent}api.player.teleport(_v3(${g('position', [0, 2, 0])}), Number(${g('yawDelta', 0)}) || 0);\n` + next()
    case 'player.setSpeed':
      return `${indent}api.player.setSpeed(Number(${g('speed', 5)}) || 5);\n` + next()
    case 'camera.shake':
      return `${indent}api.camera.shake(Number(${g('intensity', 0.35)}) || 0.35, Number(${g('duration', 0.4)}) || 0.4);\n` + next()
    case 'camera.lookAt':
      return `${indent}api.camera.lookAt(_v3(${g('target', [0, 0, 0])}));\n` + next()
    case 'physics.impulse':
      return `${indent}api.physics.applyImpulse(_eid(${g('id', '')}), _v3(${g('impulse', [0, 5, 0])}));\n` + next()
    case 'physics.setVelocity':
      return `${indent}api.physics.setVelocity(_eid(${g('id', '')}), _v3(${g('velocity', [0, 0, 0])}));\n` + next()
    case 'anim.play':
      return `${indent}api.animation.play(_eid(${g('id', '')}), String(${g('clip', '')}), Boolean(${g('loop', true)}), Number(${g('speed', 1)}) || 1);\n` + next()
    case 'anim.crossfade':
      return `${indent}api.animation.crossfade(_eid(${g('id', '')}), String(${g('clip', '')}), Number(${g('duration', 0.25)}) || 0.25, Boolean(${g('loop', true)}));\n` + next()
    case 'nav.moveAgent':
      return `${indent}api.nav.moveAgent(_eid(${g('id', '')}), _v3(${g('goal', [0, 0, 0])}), { speed: Number(${g('speed', 2.8)}) || 2.8, walkClip: String(${g('walkClip', '')}) || undefined, idleClip: String(${g('idleClip', '')}) || undefined });\n` + next()
    case 'nav.stopAgent':
      return `${indent}api.nav.stopAgent(_eid(${g('id', '')}));\n` + next()
    case 'mat.setColor':
      return `${indent}api.materials.setColor(_eid(${g('id', '')}), String(${g('color', '#ffffff')}), Number(${g('opacity', 1)}));\n` + next()
    case 'mat.setEmissive':
      return `${indent}api.materials.setEmissive(_eid(${g('id', '')}), String(${g('color', '#ffffff')}), Number(${g('intensity', 1)}));\n` + next()
    case 'light.setIntensity':
      return `${indent}api.lights.setIntensity(_eid(${g('id', '')}), Number(${g('intensity', 2)}) || 0);\n` + next()
    case 'light.setFlashlight':
      return `${indent}api.lights.setFlashlight({ enabled: Boolean(${g('enabled', true)}), intensity: Number(${g('intensity', 3)}) || 3, range: Number(${g('range', 20)}) || 20 });\n` + next()
    case 'env.setFog':
      return `${indent}api.environment.setFog(Number(${g('density', 0.02)}) || 0, String(${g('color', '#9ab2c4')}));\n` + next()
    case 'fx.particleBurst':
      return `${indent}api.particles.burst(_eid(${g('id', '')}), Number(${g('count', 24)}) || 24);\n` + next()
    case 'fx.decalSpawn':
      return `${indent}api.decals.spawn({ position: _v3(${g('position', [0, 0.02, 0])}), color: String(${g('color', '#222222')}), lifetime: Number(${g('lifetime', 15)}) || 15 });\n` + next()
    case 'tween.moveTo':
      return `${indent}{ const _o = api.find(_eid(${g('id', '')})); const _to = _v3(${g('target', [0, 2, 0])}); if (_o) { const _d = Math.max(0.01, Number(${g('duration', 0.6)}) || 0.6); const _tw = api.createTween(); _tw.tweenProperty(_o.position, 'x', _to[0], _d).setTrans('sine').setEase('inOut'); _tw.parallel().tweenProperty(_o.position, 'y', _to[1], _d).setTrans('sine').setEase('inOut'); _tw.parallel().tweenProperty(_o.position, 'z', _to[2], _d).setTrans('sine').setEase('inOut'); _tw.tweenCallback(() => { if (_dead) return;\n${next('finished', indent + '  ')}${indent} }); } }\n` + next()
    case 'audio.play': {
      const out = v('handle')
      return `${indent}const ${out} = api.audio.play(String(${g('assetId', '')}), { volume: Number(${g('volume', 1)}) || 1, pitch: Number(${g('pitch', 1)}) || 1, loop: Boolean(${g('loop', false)}), position: Boolean(${g('spatial', false)}) ? _v3(${g('position')}) : undefined, bus: ${g('bus', 'sfx')} });\n` + next()
    }
    case 'ui.bindValue':
      return `${indent}api.ui.bindValue(String(${g('id', '')}), String(${g('variable', 'health')}));\n` + next()
    case 'ui.setColors':
      return `${indent}api.ui.setColors(String(${g('id', '')}), String(${g('color', '#ffffff')}), String(${g('background', 'transparent')}));\n` + next()
    case 'ui.open':
      return `${indent}{ const _sid = String(${g('screenId', '')}); if (_sid) api.ui.open(_sid); }\n` + next()
    case 'ui.close':
      return `${indent}api.ui.close();\n` + next()
    case 'ui.back':
      return `${indent}api.ui.back();\n` + next()
    case 'ui.mount':
      return `${indent}api.ui.mount(String(${g('id', 'hud_custom')}), String(${g('html', '')}), String(${g('css', '')}) || undefined);\n` + next()
    case 'ui.unmount':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.unmount(_id); }\n` + next()
    case 'ui.setHtml':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.setHtml(_id, String(${g('html', '')})); }\n` + next()
    case 'ui.setBlur':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.setBlur(_id, Number(${g('blurPx', 0)}) || 0); }\n` + next()
    case 'ui.createScreen': {
      const out = v('screenId')
      return `${indent}const ${out} = api.ui.createScreen(String(${g('id', '')}), { name: String(((nm) => nm === null ? (String(${g('id', '')}) || 'Custom Screen') : nm)(${g('name', null)})), background: String(${g('background', '')}) || undefined, modal: Boolean(${g('modal', false)}), open: Boolean(${g('openNow', true)}) });\n` + next()
    }
    case 'ui.removeScreen':
      return `${indent}{ const _sid = String(${g('screenId', '')}); if (_sid) api.ui.removeScreen(_sid); }\n` + next()
    case 'ui.createWidget': {
      const out = v('widgetId')
      return `${indent}const ${out} = api.ui.createWidget({ parentId: String(${g('parentId', '')}) || undefined, asset: String(${g('asset', '')}) || undefined, event: String(${g('event', '')}) || undefined, id: String(${g('id', '')}) || undefined, screen: String(${g('screenId', '')}) || undefined, type: String(${g('widgetType', 'label')}) || 'label', text: String(${g('text', '')}), x: Number(${g('x', 24)}) || 0, y: Number(${g('y', 24)}) || 0, anchor: String(${g('anchor', 'top-left')}) || 'top-left', action: String(${g('action', 'event')}) || 'event', target: String(${g('target', '')}) || undefined, color: String(${g('color', '#ffffff')}) || undefined });\n` + next()
    }
    case 'ui.updateWidget':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.updateWidget(_id, { ...((value) => value === '' ? {} : { text: value })(String(${g('text', '')})), ...((value) => value === '' || value === undefined ? {} : { value: Number(value) })(${g('value', 100)}), ...((value) => value === '' ? {} : { color: value })(String(${g('color', '')})), visible: Boolean(${g('visible', true)}) }); }\n` + next()
    case 'ui.removeWidget':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.removeWidget(_id); }\n` + next()
    case 'ui.setText':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.setText(_id, String(${g('text', '')})); }\n` + next()
    case 'ui.setVisible':
      return `${indent}{ const _id = String(${g('id', '')}); if (_id) api.ui.setVisible(_id, Boolean(${g('visible', true)})); }\n` + next()
    case 'audio.stop':
      return `${indent}{ const _h = String(${g('handle', '')}); if (_h) api.audio.stop(_h); }\n` + next()
    case 'audio.stopAll':
      return `${indent}api.audio.stopAll();\n` + next()
    case 'audio.setVolume':
      return `${indent}{ const _h = String(${g('handle', '')}); if (_h) api.audio.setVolume(_h, Number(${g('volume', 1)}) || 0, Number(${g('fade', 0)}) || 0); }\n` + next()
    case 'audio.setBusVolume':
      return `${indent}api.audio.setBusVolume(String(${g('bus', 'master')}), Number(${g('volume', 1)}) || 0);\n` + next()
    case 'dialogue.start':
      return `${indent}{ const _id = String(${g('assetId', '')}); if (_id) api.dialogue.start(_id); }\n` + next()
    case 'dialogue.stop':
      return `${indent}api.dialogue.stop();\n` + next()
    case 'db.set':
    case 'db.upsertRow': {
      const fallback = node.type === 'db.set' ? 'null' : '{}'
      const wired = ctx.edges.some(edge => edge.toNode === node.id && edge.toPin === 'value')
      const raw = node.inputs?.value === undefined ? fallback : node.inputs.value
      const parsed = typeof raw === 'string' ? parseDbJson(raw) : raw
      const value = wired ? g('value', fallback)
        : parsed === undefined ? 'undefined' : `JSON.parse(${lit(JSON.stringify(parsed))})`
      const args = `String(${g('db', '')}), String(${g('row', '')})`
      const call = node.type === 'db.set'
        ? `api.db.set(${args}, ${g('path', '')}, ${value})`
        : `api.db.upsertRow(${args}, ${value})`
      return `${indent}${v('ok')} = ${call};\n` + next()
    }
    case 'db.delete':
      return `${indent}${v('ok')} = api.db.delete(String(${g('db', '')}), String(${g('row', '')}), ${g('path', '')});\n` + next()
    case 'db.removeRow':
      return `${indent}${v('ok')} = api.db.removeRow(String(${g('db', '')}), String(${g('row', '')}));\n` + next()
    case 'db.reset':
      return `${indent}${v('ok')} = api.db.reset(String(${g('db', '')}));\n` + next()
    case 'quest.setStatus':
      return `${indent}{ const _qid = String(${g('questId', '')}).trim(); if (_qid) api.dialogue.setQuestStatus(_qid, String(${g('status', 'active')}) || 'active'); }\n` + next()
    case 'sequencer.play':
      return `${indent}{ const _aid = String(${g('assetId', '')}); if (_aid) api.sequencer.play(_aid); }\n` + next()
    case 'sequencer.stop':
      return `${indent}{ const _aid = String(${g('assetId', '')}); if (_aid) api.sequencer.stop(_aid); }\n` + next()
    case 'fx.particlePlay':
      return `${indent}{ const _id = _eid(${g('id', '')}); if (_id) api.particles.play(_id); }\n` + next()
    case 'fx.particleStop':
      return `${indent}{ const _id = _eid(${g('id', '')}); if (_id) api.particles.stop(_id); }\n` + next()
    case 'steam.unlockAchievement':
      return `${indent}{ const _ach = String(${g('id', '')}).trim(); if (_ach) void api.steam.unlockAchievement(_ach); }\n` + next()
    case 'steam.setRichPresence':
      return `${indent}{ const _k = String(${g('key', 'status')}).trim(); if (_k) void api.steam.setRichPresence(_k, String(${g('value', '')})); }\n` + next()
    case 'steam.listLobbies':
      return complete(`api.steam.init().then((user: any) => { if (!user.steamId) throw new Error('Steam unavailable'); return api.steam.listLobbies() })`, '((r: any) => Array.isArray(r))')
    case 'steam.inviteFriends':
      return complete(`api.steam.inviteFriends()`)
    case 'steam.relayStatus':
      return complete(`api.steam.relayStatus()`)
    case 'steam.createLobby':
      return complete(`api.steam.createLobby({ name: String(${g('name', 'My Lobby')}).trim(), maxMembers: Number(${g('maxMembers', 4)}) || 4 }).then(async (lobby: any) => await api.net.connect({ mode: 'steam-p2p', room: lobby.id }) ? lobby : null)`)
    case 'steam.joinLobby':
      return complete(`(String(${g('lobbyId', '')}).trim() ? api.steam.joinLobby(String(${g('lobbyId', '')}).trim()).then(async (lobby: any) => lobby && await api.net.connect({ mode: 'steam-p2p', room: lobby.id }) ? lobby : null) : Promise.reject(new Error('Missing Steam lobby ID')))`)
    case 'steam.leaveLobby':
      return `${indent}api.net.disconnect();\n` + complete(`api.steam.leaveLobby().then(() => true)`)
    case 'steam.cloudSave':
      return complete(`((_fn: string, _data: string) => !_fn ? Promise.reject(new Error('Missing Steam Cloud filename')) : api.steam.isCloudEnabled && !api.steam.isCloudEnabled() ? Promise.reject(new Error('Steam Cloud disabled in project settings')) : api.steam.cloudWrite(_fn, _data))(String(${g('filename', 'save.json')}).trim(), String(${g('data', '{}')}))`)
    case 'steam.cloudRead':
      return complete(`((_fn: string) => !_fn ? Promise.reject(new Error('Missing Steam Cloud filename')) : api.steam.isCloudEnabled && !api.steam.isCloudEnabled() ? Promise.reject(new Error('Steam Cloud disabled in project settings')) : api.steam.cloudRead(_fn).then((d: any) => { if (typeof d !== 'string') throw new Error('Steam Cloud read failed: ' + _fn); return d }))(String(${g('filename', 'save.json')}).trim())`, `((r: any) => typeof r === 'string')`)
    case 'steam.cloudDelete':
      return complete(`((_fn: string) => !_fn ? Promise.reject(new Error('Missing Steam Cloud filename')) : api.steam.isCloudEnabled && !api.steam.isCloudEnabled() ? Promise.reject(new Error('Steam Cloud disabled in project settings')) : api.steam.cloudDelete(_fn))(String(${g('filename', 'save.json')}).trim())`)
    case 'steam.listCloudFiles':
      return complete(`(api.steam.isCloudEnabled && !api.steam.isCloudEnabled() ? Promise.reject(new Error('Steam Cloud disabled in project settings')) : api.steam.listCloudFiles())`, `((r: any) => Array.isArray(r))`)
    case 'steam.readStat':
      return complete(`((_n: string, _fp: boolean) => !_n ? Promise.reject(new Error('Missing Steam stat name')) : api.steam.readStat(_n, _fp).then((val: any) => { if (typeof val !== 'number' || Number.isNaN(val)) throw new Error('Steam stat read failed: ' + _n); return val }))(String(${g('name', 'kills')}).trim(), Boolean(${g('floatingPoint', false)}))`, `((r: any) => typeof r === 'number' && !Number.isNaN(r))`)
    case 'steam.writeStat':
      return complete(`((_n: string, _v: number, _fp: boolean) => !_n ? Promise.reject(new Error('Missing Steam stat name')) : Number.isNaN(_v) ? Promise.reject(new Error('Invalid Steam stat value')) : api.steam.writeStat(_n, _v, _fp))(String(${g('name', 'kills')}).trim(), Number(${g('value', 0)}), Boolean(${g('floatingPoint', false)}))`)
    case 'steam.clearAchievement':
      return complete(`((_id: string) => _id ? api.steam.clearAchievement(_id) : Promise.reject(new Error('Missing Steam achievement ID')))(String(${g('id', '')}).trim())`)
    case 'steam.queryAchievement':
      return complete(`((_id: string) => _id ? api.steam.queryAchievement(_id) : Promise.reject(new Error('Missing Steam achievement ID')))(String(${g('id', '')}).trim())`, `((r: any) => typeof r === 'boolean')`)
    case 'steam.isDlcInstalled':
      return complete(`((_aid: number) => Number.isInteger(_aid) && _aid > 0 ? api.steam.isDlcInstalled(_aid) : Promise.reject(new Error('Invalid Steam DLC AppID')))(Number(${g('appId', 0)}))`, `((r: any) => typeof r === 'boolean')`)
    case 'steam.clearRichPresence':
      return `${indent}void api.steam.clearRichPresence();
` + next()
    case 'steam.setLobbyData':
      return complete(`((_k: string, _v: string) => _k ? api.steam.setLobbyData(_k, _v) : Promise.reject(new Error('Missing Steam lobby data key')))(String(${g('key', 'map')}).trim(), String(${g('value', '')}))`)
    case 'compute.run':
      return complete(`((_a: string, _p: number) => _a && api.compute ? api.compute.runAsset(_a, undefined, Math.max(1, Math.round(_p || 1))).then((r: any) => r.durationMs) : Promise.reject(new Error('Missing compute asset ID or name')))(String(${g('asset', '')}).trim(), Number(${g('passes', 1)}))`, `((r: any) => typeof r === 'number' && !Number.isNaN(r))`)
    case 'compute.setUniform':
      return complete(`((_a: string, _n: string, _v: number) => _a && _n && api.compute && !Number.isNaN(_v) ? Promise.resolve(api.compute.setUniform(_a, _n, _v)).then(() => true) : Promise.reject(new Error('Invalid compute uniform arguments')))(String(${g('asset', '')}).trim(), String(${g('name', 'dt')}).trim(), Number(${g('value', 0)}))`)
    case 'compute.reset':
      return complete(`((_a: string) => _a && api.compute ? Promise.resolve(api.compute.resetAsset(_a)).then(() => true) : Promise.reject(new Error('Missing compute asset ID or name')))(String(${g('asset', '')}).trim())`)
    case 'compute.applyToScene':
      return complete(`((_a: string, _t: string, _b: number, _s: number) => _a && api.compute ? api.compute.applyToScene(_a, { tag: _t || 'compute_particle', binding: Number.isFinite(_b) ? _b : 1, scale: _s || 4 }) : Promise.reject(new Error('Missing compute asset ID or name')))(String(${g('asset', '')}).trim(), String(${g('tag', 'compute_particle')}).trim(), Number(${g('binding', 1)}), Number(${g('scale', 4)}))`, `((r: any) => typeof r === 'number' && !Number.isNaN(r))`)
    case 'xr.enterVR':
      return complete(`((_emu: boolean) => api.xr ? api.xr.enterVR({ emulator: _emu }) : Promise.reject(new Error('XR subsystem unavailable')))(Boolean(${g('emulator', true)}))`, `((r: any) => typeof r === 'string' && r !== 'none')`)
    case 'xr.exitVR':
      return complete(`(api.xr ? api.xr.exitVR().then(() => true) : Promise.reject(new Error('XR subsystem unavailable')))`)
    case 'xr.teleport':
      return `${indent}{ const _t: any = ${g('target', [0, 0, 0])}; api.xr?.teleportTo?.(Array.isArray(_t) ? [Number(_t[0]) || 0, Number(_t[1]) || 0, Number(_t[2]) || 0] : [0, 0, 0]); }
` + next()
    case 'xr.setPanelText':
      return `${indent}{ const _e = String(${g('entity', '')}).trim(); if (_e) api.xr?.setPanelText?.(_e, String(${g('text', '')})); }
` + next()
    case 'lab.recordSample':
      return `${indent}{ const _ch = String(${g('channel', 'sensor_1')}).trim(); const _v = Number(${g('value', 0)}); if (_ch && Number.isFinite(_v)) api.lab?.recordSample?.(_ch, _v); }
` + next()
    case 'lab.startRecording':
      return `${indent}api.lab?.startRecording?.(Boolean(${g('resetTime', false)}));
` + next()
    case 'lab.stopRecording':
      return `${indent}api.lab?.stopRecording?.();
` + next()
    case 'lab.addAnnotation':
      return `${indent}{ const _ch = String(${g('channel', '')}).trim() || undefined; api.lab?.addAnnotation?.(String(${g('label', 'Event')}), _ch); }
` + next()
    case 'lab.setParameter': {
      const out = v('ok')
      return `${indent}const ${out} = ((_k: string, _v: number, _rawE: string) => Boolean(_k && Number.isFinite(_v) && api.lab?.setParameter?.(_k, _v, _rawE ? _eid(_rawE) : undefined)))(String(${g('key', '')}).trim(), Number(${g('value', 0)}), String(${g('entity', '')}).trim());
` + next()
    }
    case 'lab.resetExperiment':
      return `${indent}{ const _rawE = String(${g('entity', '')}).trim(); api.lab?.resetExperiment?.(_rawE ? _eid(_rawE) : undefined); }
` + next()
    case 'lab.loadPreset': {
      const out = v('ok')
      return `${indent}const ${out} = ((_p: string) => Boolean(_p && api.lab?.loadPreset?.(_p)))(String(${g('preset', '')}).trim());
` + next()
    }
    case 'edu.completeTask':
      return `${indent}{ const _tid = String(${g('taskId', '')}).trim(); const _n = String(${g('note', '')}).trim() || undefined; if (_tid) api.edu?.completeTask?.(_tid, _n); }
` + next()
    case 'edu.reportMetric':
      return `${indent}{ const _k = String(${g('key', '')}).trim(); const _v = ${g('value', 0)}; if (_k) api.edu?.reportMetric?.(_k, typeof _v === 'boolean' || typeof _v === 'string' ? _v : Number(_v) || 0); }
` + next()
    case 'ui3d.setText':
      return `${indent}{ const _id = _eid(${g('entity', '')}); const _w = String(${g('widgetId', '')}).trim(); if (_id && _w) api.ui3d?.setText?.(_id, _w, String(${g('text', '')})); }
` + next()
    case 'ui3d.setValue':
      return `${indent}{ const _id = _eid(${g('entity', '')}); const _w = String(${g('widgetId', '')}).trim(); if (_id && _w) api.ui3d?.setValue?.(_id, _w, ${g('value', 0)}); }
` + next()
    case 'ui3d.appendLog':
      return `${indent}{ const _id = _eid(${g('entity', '')}); const _w = String(${g('widgetId', '')}).trim() || undefined; if (_id) api.ui3d?.appendLog?.(_id, String(${g('line', '')}), _w); }
` + next()
    case 'ui3d.setVisible': {
      const out = v('ok')
      return `${indent}const ${out} = ((_id: string, _vis: boolean) => Boolean(_id && api.ui3d?.setVisible?.(_id, _vis)))(_eid(${g('entity', '')}), Boolean(${g('visible', true)}));
` + next()
    }
    case 'ui3d.setSourceScreen': {
      const out = v('ok')
      return `${indent}const ${out} = ((_id: string, _sid: string) => Boolean(_id && _sid && api.ui3d?.setSourceScreen?.(_id, _sid)))(_eid(${g('entity', '')}), String(${g('screenId', '')}).trim());
` + next()
    }
    case 'engine.setTimeScale': {
      const out = v('scale')
      return `${indent}const ${out} = ((_s: number) => { const _safe = Number.isFinite(_s) ? _s : 1; const _res = api.engine?.setTimeScale?.(_safe); return typeof _res === 'number' && Number.isFinite(_res) ? _res : _safe; })(Number(${g('scale', 1)}));
` + next()
    }
    case 'net.hostLan':
      return complete(`api.net.hostLan({ room: String(${g('room', 'lobby-1')}), port: Number(${g('port', 8765)}) || 8765 })`)
    case 'net.sendChat':
      return `${indent}api.net.sendChat(String(${g('text', '')}));\n` + next()
    case 'net.setEntityVar':
      return `${indent}{ const _id = _eid(${g('id', '')}); const _key = String(${g('key', 'hp')}).trim(); if (_id && _key) api.net.setEntityVar(_id, _key, ${g('value', 0)}); }\n` + next()
    case 'net.sendRpc':
      return `${indent}{ const _rpc = String(${g('name', '')}).trim(); if (_rpc) api.net.rpc(_rpc, ${g('payload', null)}, String(${g('target', 'all')}).trim() || 'all'); }\n` + next()
    case 'net.connect':
      return complete(`api.net.connect({ mode: (${g('mode')}) || undefined, room: String(${g('room', 'lobby-1')}).trim() || 'lobby-1', url: String(${g('url', '')}).trim() || 'local' })`)
    case 'net.disconnect':
      return `${indent}api.net.disconnect();\n` + next()
    case 'net.setSyncedField': {
      const out = v('updated')
      const hasValue = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'value') || (node.inputs && node.inputs.value !== undefined)
      return `${indent}const ${out} = api.net.setSyncedField(_eid(${g('id', '')}), String(${g('path', '')}), ${hasValue ? g('value') : 'undefined'});\n` + next()
    }
    case 'net.discoverLan':
      return complete(`api.net.discoverLan()`, '((r: any) => Array.isArray(r))')
    case 'anim.setParam':
      return `${indent}{ const name = String(${g('name', 'speed')}).trim(); if (name) api.animation.setParam(${eid('id')}, name, ${g('value', 0)}); }\n` + next()
    case 'anim.setTrigger':
      return `${indent}{ const name = String(${g('name', 'jump')}).trim(); if (name) api.animation.setTrigger(${eid('id')}, name); }\n` + next()
    case 'anim.playState':
      return `${indent}{ const state = String(${g('state', 'Idle')}).trim(); if (state) api.animation.playState(${eid('id')}, state, Number(${g('blendTime', 0.2)}) || 0); }\n` + next()
    case 'fx.setShader':
      return `${indent}{ const _id = _eid(${g('id', '')}); if (_id) api.materials.setShader(_id, String(${g('shader', '')}).trim() || null); }\n` + next()
    case 'fx.setShaderUniform':
      return `${indent}{ const _t = String(${g('target', 'self')}).trim(); const name = String(${g('name', 'u_speed')}).trim(); if (name) api.materials.setShaderUniform(_eid(_t), name, ${g('value', 1.0)}); }\n` + next()
    case 'fx.setShaderColor':
      return `${indent}{ const _t = String(${g('target', 'self')}).trim(); const name = String(${g('name', 'u_color')}).trim(); if (name) api.materials.setShaderUniform(_eid(_t), name, String(${g('color', '#38bdf8')}).trim()); }\n` + next()
    case 'light.setGlow':
      return `${indent}{ const _id = _eid(${g('id', '')}); if (_id) api.lights.setGlow(_id, Number(${g('glow', 1.5)}) || 0, Number(${g('falloff', 1.2)}) || 1); }\n` + next()
    case 'nav.setObstacle':
      return `${indent}api.nav.setObstacle(_v3(${g('center', [0, 0, 0])}), Number(${g('radius', 1.5)}) || 1, Boolean(${g('blocked', true)}));\n` + next()
    case 'touch.setVisible':
      return `${indent}api.touch.setVisible(Boolean(${g('visible', true)}));\n` + next()
    case 'tween.scaleTo':
      return `${indent}{ const _o = api.find(_eid(${g('id', '')})); const _to = _v3(${g('target', [1, 1, 1])}); if (_o) { const _d = Math.max(0.01, Number(${g('duration', 0.4)}) || 0.4); const _tw = api.createTween(); _tw.tweenProperty(_o.scale, 'x', _to[0], _d).setTrans('sine').setEase('inOut'); _tw.parallel().tweenProperty(_o.scale, 'y', _to[1], _d).setTrans('sine').setEase('inOut'); _tw.parallel().tweenProperty(_o.scale, 'z', _to[2], _d).setTrans('sine').setEase('inOut'); } }\n` + next()
    case 'save.saveSlot':
      return complete(`api.saveSystem.save(String(${g('slot', 'autosave')}) || 'autosave')`, '((r: any) => Boolean(r && (r.localSaved || r.cloudSaved)))')
    case 'save.loadSlot':
      return complete(`api.saveSystem.load(String(${g('slot', 'autosave')}) || 'autosave')`)
    case 'platform.ad': {
      const out = v('success')
      return `${indent}void (Boolean(${g('rewarded', false)}) ? api.platform.showRewarded() : api.platform.showInterstitial()).then((success: any) => { if (_dead) return; ${out} = Boolean(success);\n${next('completed', indent + '  ')}${indent} });\n`
    }
    case 'mat.set':
      return `${indent}{ const _mid = String(${g('materialId', '')}); if (_mid) api.materials.set(_eid(${g('id', '')}), _mid); }\n` + next()
    case 'entity.setParent': {
      const out = v('updated')
      return `${indent}const ${out} = api.setParent(_eid(${g('id', '')}), String(${g('parent', '')}).trim() || null);\n` + next()
    }
    case 'entity.setScale':
      return `${indent}{ const _o = api.find(_eid(${g('id', '')})); const _s = _v3(${g('scale', [1, 1, 1])}); if (_o) _o.scale.fromArray(_s); }\n` + next()
    case 'anim.pause':
    case 'anim.resume':
    case 'anim.stop':
      return `${indent}api.animation.${node.type.split('.')[1]}(_eid(${g('id', '')}));\n` + next()
    case 'audio.setPosition':
      return `${indent}api.audio.setPosition(String(${g('handle', '')}), _v3(${g('position')}));\n` + next()
    case 'audio.setSpeed':
      return `${indent}api.audio.setSpeed(String(${g('handle', '')}), Number(${g('value', 1)}) || 1);\n` + next()
    case 'audio.setLowpass':
      return `${indent}api.audio.setLowpass(String(${g('handle', '')}), Number(${g('value', 20000)}) || 20000);\n` + next()
    case 'graphics.setPostProcess':
      return `${indent}{ const _opts = ${g('options')}; if (_opts && typeof _opts === 'object' && !Array.isArray(_opts)) api.graphics.setPostProcess(_opts); }\n` + next()
    case 'ui.sendEvent': {
      const out = v('sent')
      const hasPayload = ctx.edges.some((e) => e.toNode === node.id && e.toPin === 'payload') || (node.inputs && node.inputs.payload !== undefined)
      return `${indent}const ${out} = api.ui.sendEvent(String(${g('id', '')}), String(${g('name', '')}), ${hasPayload ? g('payload') : 'undefined'});\n` + next()
    }
    case 'ui.patchWidget': {
      const out = v('updated')
      return `${indent}const ${out} = Boolean((() => { const _patch = ${g('patch')}; return _patch && typeof _patch === 'object' && !Array.isArray(_patch) && api.ui.updateWidget(String(${g('id', '')}), _patch); })());\n` + next()
    }
    default:
      return next()
  }
}

/** Ahead-of-time compile an Event Graph asset into a native ES module ScriptLifecycle (zero eval, CSP-safe). */
export function compileEventGraphToScript(graph: EventGraphData, assetName: string): string {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const counter = { n: 0, work: 0 }

  const makeCtx = (initialOutputs: [string, string][] = []): ScopeCtx => ({
    nodes,
    edges: graph.edges,
    graph,
    outVars: new Map(initialOutputs),
    counter,
  })

  // Output pins that are assigned before the node's continuation code runs, so
  // they can be referenced from any generated branch. Async nodes expose
  // result/error once their promise settles, matching the interpreter.
  const resultPins: Record<string, string[]> = {
    'var.set': ['value'], 'entity.spawnPrefab': ['spawnedId'],
    'db.set': ['ok'], 'db.upsertRow': ['ok'], 'db.delete': ['ok'], 'db.removeRow': ['ok'], 'db.reset': ['ok'],
    'platform.ad': ['success'],
    'save.saveSlot': ['result', 'error'], 'save.loadSlot': ['result', 'error'],
    'net.hostLan': ['result', 'error'], 'net.discoverLan': ['result', 'error'], 'net.connect': ['result', 'error'],
    'steam.listLobbies': ['result', 'error'], 'steam.inviteFriends': ['result', 'error'],
    'steam.relayStatus': ['result', 'error'], 'steam.createLobby': ['result', 'error'],
    'steam.joinLobby': ['result', 'error'], 'steam.leaveLobby': ['result', 'error'],
    'steam.cloudSave': ['result', 'error'], 'steam.cloudRead': ['result', 'error'],
    'steam.cloudDelete': ['result', 'error'], 'steam.listCloudFiles': ['result', 'error'],
    'steam.readStat': ['result', 'error'], 'steam.writeStat': ['result', 'error'],
    'steam.clearAchievement': ['result', 'error'], 'steam.queryAchievement': ['result', 'error'],
    'steam.isDlcInstalled': ['result', 'error'], 'steam.setLobbyData': ['result', 'error'],
    'compute.run': ['result', 'error'], 'compute.setUniform': ['result', 'error'],
    'compute.reset': ['result', 'error'], 'compute.applyToScene': ['result', 'error'],
    'xr.enterVR': ['result', 'error'], 'xr.exitVR': ['result', 'error'],
  }
  const hasRandom = graph.nodes.some((node) => node.type === 'math.random')
  // Each event node gets its own execution scope; continuations capture that scope.
  const emitNode = (ctx: ScopeCtx, n: GraphNode, pin: string, indent: string) => {
    const declarations: string[] = []
    for (const node of graph.nodes) {
      const outputs = resultPins[node.type]
      if (!outputs) continue
      for (const output of outputs) {
        const slot = '_out' + (++counter.n)
        ctx.outVars.set(node.id + ':' + output, slot)
        declarations.push('let ' + slot + ': any;')
      }
    }
    if (hasRandom) declarations.push('const _draws = new Map<string, number>();')
    const body = genFromPin(ctx, n.id, pin, declarations.length ? indent + '  ' : indent)
    if (!declarations.length || !body) return body
    return `${indent}{
${indent}  ${declarations.join(' ')}
${body}${indent}}
`
  }
  const emitEvents = (evType: string, pinBindings: [string, string][] = [], outPin = 'exec') => {
    let body = ''
    for (const n of graph.nodes) {
      if (n.type !== evType) continue
      const ctx = makeCtx(pinBindings.map(([pin, varName]) => [n.id + ':' + pin, varName]))
      body += emitNode(ctx, n, outPin, '      ')
    }
    return body
  }

  // Custom event subscriptions in onCreate
  let customSubs = ''
  for (const n of graph.nodes) {
    if (n.type === 'event.netRpc') {
      const rpcName = String(n.inputs?.name || '').trim()
      if (!rpcName) continue
      const ctx = makeCtx([[n.id + ':sender', 'sender'], [n.id + ':payload', 'payload']])
      const body = emitNode(ctx, n, 'exec', '        ')
      customSubs += `      _unsubs.push(api.net.onRpc(${lit(rpcName)}, (payload: any, sender: string) => {\n        if (_dead) return;\n${body}      }));\n`
      continue
    }
    if (n.type === 'event.peerJoin') {
      const ctx = makeCtx([[n.id + ':peerId', 'peerId']])
      const body = emitNode(ctx, n, 'exec', '        ')
      customSubs += `      _unsubs.push(api.net.onPeerJoin((peerId: string) => {\n        if (_dead) return;\n${body}      }));\n`
      continue
    }
    if (n.type === 'event.netChat') {
      const ctx = makeCtx([[n.id + ':sender', '(msg.name || msg.sender)'], [n.id + ':text', 'msg.text']])
      const body = emitNode(ctx, n, 'exec', '        ')
      customSubs += `      _unsubs.push(api.net.onChat((msg: any) => {\n        if (_dead) return;\n${body}      }));\n`
      continue
    }
    if (n.type === 'event.peerLeave') {
      const ctx = makeCtx([[n.id + ':peerId', 'peerId']])
      const body = emitNode(ctx, n, 'exec', '        ')
      customSubs += `      _unsubs.push(api.net.onPeerLeave((peerId: string) => {\n        if (_dead) return;\n${body}      }));\n`
      continue
    }
    if (n.type === 'event.onLabThreshold') {
      const ch = String(n.inputs?.channel ?? '').trim()
      const op = String(n.inputs?.operator ?? '>=')
      const threshold = Number(n.inputs?.threshold ?? 1)
      const once = Boolean(n.inputs?.once ?? false)
      const ctx = makeCtx([
        [n.id + ':channel', '_sampleCh'],
        [n.id + ':value', '_v'],
        [n.id + ':time', '_t'],
      ])
      const body = emitNode(ctx, n, 'exec', '          ')
      customSubs += `      { let _prevMet = false; let _firedOnce = false; const _ch = ${lit(ch)}; const _op = ${lit(op)}; const _th = ${Number.isFinite(threshold) ? threshold : 1}; const _once = ${once ? 'true' : 'false'}; _unsubs.push(api.events.on('lab.sample', (_payload: any) => {
        if (_dead || (_once && _firedOnce) || !_payload || typeof _payload !== 'object') return;
        const _sampleCh = String(_payload.channelId ?? '');
        if (_ch && _sampleCh !== _ch) return;
        const _v = Number(_payload.v);
        if (!Number.isFinite(_v) || !Number.isFinite(_th)) return;
        const _met = _op === '>' ? _v > _th : _op === '<=' ? _v <= _th : _op === '<' ? _v < _th : _op === '==' ? Math.abs(_v - _th) <= 1e-6 : _v >= _th;
        const _shouldFire = _met && !_prevMet;
        _prevMet = _met;
        if (!_shouldFire) return;
        _firedOnce = true;
        const _t = Number(_payload.t ?? 0);
${body}      })); }
`
      continue
    }
    if (n.type !== 'event.custom') continue
    const evName = String(n.inputs?.eventName || '').trim()
    if (!evName) continue
    const ctx = makeCtx([[n.id + ':payload', 'payload']])
    const body = emitNode(ctx, n, 'exec', '        ')
    customSubs += `      _unsubs.push(api.events.on(${lit(evName)}, (payload: any) => {\n        if (_dead) return;\n${body}      }));\n`
  }

  // Generic runtime events (animation finished, nav arrival, scene loaded, ...)
  // subscribe through api.events exactly like the interpreter does.
  let runtimeSubs = ''
  for (const n of graph.nodes) {
    const runtimeEvent = GRAPH_RUNTIME_EVENTS.find((event) => event.type === n.type)
    if (!runtimeEvent) continue
    const bindings: [string, string][] = runtimeEvent.fields.map((field) => [n.id + ':' + field.id, `(outputs && typeof outputs === 'object' ? outputs[${lit(field.id)}] : undefined)`])
    const body = emitNode(makeCtx(bindings), n, 'exec', '        ')
    runtimeSubs += `      _unsubs.push(api.events.on(${lit(runtimeEvent.name)}, (outputs: any) => {\n        if (_dead) return;\n${body}      }));\n`
  }

  // Input action polling in onUpdate
  let inputPolls = ''
  for (const n of graph.nodes) {
    if (n.type !== 'event.inputAction') continue
    const action = String(n.inputs?.action || 'Interact')
    const key = lit(n.id)
    const pressedBody = emitNode(makeCtx(), n, 'pressed', '        ')
    const releasedBody = emitNode(makeCtx(), n, 'released', '        ')
    inputPolls += `      { const _dn = api.input.pressed(${lit(action)}); if (_dn !== (_inState.get(${key}) ?? false)) { _inState.set(${key}, _dn); if (_dn) {\n${pressedBody}      } else {\n${releasedBody}      } } }\n`
  }

  const varDefs = graph.variables.map((v) => ({
    id: v.id,
    name: v.name,
    scope: v.scope || 'local',
    defaultValue: v.defaultValue,
  }))

  return `// Nativized Event Graph: ${assetName.replace(/\r?\n/g, ' ')}
export default function (api: any) {
  const _varDefs = ${JSON.stringify(varDefs)};
  const _localVars = new Map<string, any>();
  for (const d of _varDefs) {
    const ov = api.params && api.params[d.name] !== undefined ? api.params[d.name] : d.defaultValue;
    _localVars.set(d.id, typeof structuredClone === 'function' ? structuredClone(ov) : ov);
  }
  const _doOnce = new Set<string>();
  const _flip = new Map<string, boolean>();
  const _gate = new Map<string, boolean>();
  const _timers = new Set<number>();
  const _unsubs: (() => void)[] = [];
  const _inState = new Map<string, boolean>();
  let _dead = false;

  const _readVar = (id: string) => {
    const d = _varDefs.find((x: any) => x.id === id);
    if (!d) return undefined;
    if (d.scope === 'vars') return api.vars[d.name] ?? d.defaultValue;
    if (d.scope === 'worldState') return api.worldState.get(d.name, d.defaultValue);
    return _localVars.has(id) ? _localVars.get(id) : d.defaultValue;
  };
  const _writeVar = (id: string, val: any) => {
    const d = _varDefs.find((x: any) => x.id === id);
    if (!d) return val;
    if (d.scope === 'vars') api.vars[d.name] = val;
    else if (d.scope === 'worldState') api.worldState.set(d.name, val);
    else _localVars.set(id, val);
    return val;
  };
  const _numberOr = (raw: any, fallback: number) => {
    const n = Number(raw);
    return Number.isNaN(n) ? fallback : n;
  };
${hasRandom ? `  const _sampleOnce = (draws: Map<string, number>, id: string, calculate: () => number) => {
    if (!draws.has(id)) draws.set(id, calculate());
    return draws.get(id)!;
  };
` : ''}  const _eid = (raw: any) => {
    const id = String(raw ?? '').trim();
    return !id || id === 'self' ? api.entity.id : id;
  };
  const _v3 = (v: any): [number, number, number] => Array.isArray(v) && v.length >= 3 ? [Number(v[0])||0, Number(v[1])||0, Number(v[2])||0] : [0, 0, 0];
  const _print = (value: any) => {
    const line = '[EventGraph:' + api.entity.name + '] ' +
      (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));
    console.log(line);
  };
  const _ids = (v: any) => Array.isArray(v) ? v.map(String) : [];
  const _parseArr = (raw: any) => { try { const p = JSON.parse(String(raw || '[]')); if (Array.isArray(p)) return p; } catch {} return String(raw || '').split(',').map((s: string) => s.trim()).filter(Boolean); };
  const _parseObj = (raw: any) => { try { const p = JSON.parse(String(raw || '{}')); if (p && typeof p === 'object' && !Array.isArray(p)) return p; } catch {} return {}; };

  return {
    onCreate() {
${customSubs}${runtimeSubs}    },
    onStart() {
${emitEvents('event.start')}    },
    onEnable() {
${emitEvents('event.enable')}    },
    onDisable() {
${emitEvents('event.disable')}    },
    onUpdate(dt: number) {
${emitEvents('event.update', [['dt', 'dt']])}${inputPolls}    },
    onFixedUpdate(dt: number) {
${emitEvents('event.fixedUpdate', [['dt', 'dt']])}    },
    onCollisionEnter(other: any) {
${emitEvents('event.collision', [['other', 'other']])}    },
    onTriggerEnter(other: any) {
${emitEvents('event.triggerEnter', [['other', 'other']])}    },
    onTriggerExit(other: any) {
${emitEvents('event.triggerExit', [['other', 'other']])}    },
    onPointerClick() {
${emitEvents('event.click')}    },
    onDestroy() {
      if (_dead) return;
      try {
${emitEvents('event.destroy')}      } finally {
        _dead = true;
        for (const t of _timers) window.clearTimeout(t);
        _timers.clear();
        for (const off of _unsubs.splice(0)) {
          try { off(); } catch (error) { console.error('Event Graph unsubscribe', error); }
        }
      }
    },
  };
}
`
}

const aotNodeTypes = new Set([
  'event.start', 'event.update', 'event.fixedUpdate', 'event.triggerEnter', 'event.triggerExit',
  'event.collision', 'event.click', 'event.custom', 'event.inputAction', 'event.enable', 'event.disable', 'event.destroy',
  'event.netRpc', 'event.peerJoin', 'event.peerLeave', 'event.netChat',
  ...GRAPH_RUNTIME_EVENTS.map((event) => event.type),
  'flow.branch', 'flow.sequence', 'flow.delay', 'flow.doOnce', 'flow.emitEvent', 'flow.print',
  'flow.forLoop', 'flow.flipFlop', 'flow.gate',
  'var.get', 'var.set', 'vars.get', 'vars.set', 'worldState.get', 'worldState.set',
  'math.op', 'math.clamp', 'math.lerp', 'math.random', 'logic.compare', 'logic.bool', 'logic.select', 'str.concat',
  'entity.findByName', 'entity.findByTag', 'entity.findByComponent', 'entity.getPos', 'entity.setPos', 'entity.setRot',
  'entity.setActive', 'entity.destroy', 'entity.spawnPrefab', 'entity.self', 'entity.getParent', 'entity.getChildByName',
  'entity.getChildren', 'entity.hasComponent', 'entity.getComponentProp', 'entity.setComponentProp',
  'entity.setParent', 'entity.setScale',
  'steam.getUserName', 'steam.unlockAchievement', 'steam.setRichPresence', 'steam.listLobbies', 'steam.inviteFriends',
  'steam.relayStatus', 'steam.createLobby', 'steam.joinLobby', 'steam.leaveLobby', 'steam.cloudSave', 'steam.cloudRead',
  'steam.cloudDelete', 'steam.listCloudFiles', 'steam.readStat', 'steam.writeStat', 'steam.clearAchievement',
  'steam.queryAchievement', 'steam.isDlcInstalled', 'steam.clearRichPresence', 'steam.setLobbyData', 'steam.pendingInvite',
  'compute.run', 'compute.setUniform', 'compute.reset', 'compute.applyToScene', 'compute.getBackend',
  'xr.enterVR', 'xr.exitVR', 'xr.teleport', 'xr.setPanelText', 'xr.isActive', 'xr.getControllerPose',
  'event.onLabThreshold',
  'lab.recordSample', 'lab.startRecording', 'lab.stopRecording', 'lab.addAnnotation', 'lab.getLatest', 'lab.isRecording',
  'lab.setParameter', 'lab.resetExperiment', 'lab.loadPreset',
  'edu.completeTask', 'edu.reportMetric', 'edu.getProgress', 'edu.isPassed', 'edu.getScore',
  'ui3d.setText', 'ui3d.setValue', 'ui3d.appendLog', 'ui3d.getValue', 'ui3d.setVisible', 'ui3d.setSourceScreen',
  'engine.setTimeScale',
  'net.getEntityVar', 'net.isHost', 'net.peerId', 'net.playerCount', 'net.getSyncedField', 'net.setSyncedField',
  'net.status', 'net.discoverLan', 'net.hostLan', 'net.sendChat', 'net.setEntityVar', 'net.sendRpc',
  'net.connect', 'net.disconnect',
  'input.gamepadAxis', 'input.gamepadButton', 'input.gamepadConnected', 'input.pressed', 'input.move', 'input.pointer',
  'player.info', 'player.teleport', 'player.setSpeed',
  'camera.info', 'camera.worldToScreen', 'camera.screenToRay', 'camera.shake', 'camera.lookAt',
  'physics.raycast', 'physics.impulse', 'physics.setVelocity',
  'dialogue.start', 'dialogue.stop', 'quest.getStatus', 'quest.setStatus',
  'anim.getState', 'anim.setParam', 'anim.setTrigger', 'anim.playState', 'anim.play', 'anim.crossfade',
  'anim.pause', 'anim.resume', 'anim.stop', 'anim.getBonePos',
  'nav.moveAgent', 'nav.stopAgent', 'nav.isMoving', 'nav.setObstacle', 'nav.findPath',
  'fx.setShader', 'fx.setShaderUniform', 'fx.setShaderColor', 'fx.particleBurst', 'fx.particlePlay', 'fx.particleStop',
  'fx.decalSpawn', 'scene.load', 'scene.current',
  'entity.hasTag', 'entity.getTags', 'entity.addTag', 'entity.removeTag',
  'mat.getSurfaceAt', 'mat.setColor', 'mat.setEmissive', 'mat.set',
  'light.setIntensity', 'light.setFlashlight', 'light.setGlow',
  'env.setFog', 'graphics.setPostProcess',
  'audio.play', 'audio.stop', 'audio.stopAll', 'audio.setVolume', 'audio.setBusVolume', 'audio.setPosition',
  'audio.setSpeed', 'audio.setLowpass',
  'ui.getValue', 'ui.hasWidget', 'ui.isWidgetVisible', 'ui.current', 'ui.bindValue', 'ui.setColors',
  'ui.open', 'ui.close', 'ui.back', 'ui.setHtml', 'ui.setText', 'ui.setVisible', 'ui.sendEvent', 'ui.patchWidget',
  'ui.mount', 'ui.unmount', 'ui.setBlur', 'ui.createScreen', 'ui.removeScreen', 'ui.createWidget', 'ui.updateWidget',
  'ui.removeWidget',
  'tween.moveTo', 'tween.scaleTo',
  'touch.setVisible', 'terrain.layerAt',
  'sequencer.play', 'sequencer.stop',
  'save.saveSlot', 'save.loadSlot',
  'platform.ad',
  'vec3.make', 'vec3.break', 'vec3.math',
  'array.make', 'array.get', 'array.set', 'array.push', 'array.removeAt', 'array.length', 'array.contains', 'array.forEach',
  'map.make', 'map.get', 'map.set', 'map.delete', 'map.keys',
  'object.make', 'object.getField', 'object.setField', 'object.toJson', 'object.fromJson',
  'enum.equals', 'enum.switch',
  ...UI_WIDGET_ACTIONS.map((action) => action.type),
  ...DB_GRAPH_NODES.map(node => node.type),
])

/** Node types the AOT nativizer can compile; everything else falls back to the interpreter. */
export const AOT_SUPPORTED_NODE_TYPES = aotNodeTypes

/** Compile eligible graphs and keep the interpreter for graphs with unsupported nodes. */
export function nativizeProjectEventGraphs(project: Project, onFallback?: (asset: string, types: string[]) => void): number {
  const graphAssetIds = new Set<string>()
  for (const asset of project.assets) {
    if (asset.type !== 'graph') continue
    const graphData = migrateLegacyNodeTypes(parseEventGraph(asset.data))
    const unsupported = [...new Set(graphData.nodes.map((node) => node.type).filter((type) => !aotNodeTypes.has(type)))]
    if (graphData.functions.length) unsupported.push('graph functions')
    if (unsupported.length) {
      onFallback?.(asset.name, unsupported)
      continue
    }
    try {
      asset.data = compileEventGraphToScript(graphData, asset.name)
    } catch (error) {
      if (!(error instanceof NeedsInterpreter)) throw error
      onFallback?.(asset.name, [error.message])
      continue
    }
    asset.type = 'script'
    asset.name = asset.name.replace(/\.[^.]+$/, '') + '.nativized.ts'
    graphAssetIds.add(asset.id)
  }
  if (!graphAssetIds.size) return 0

  const rewriteEntities = (entities: any[]) => {
    for (const ent of entities) {
      if (!Array.isArray(ent.components)) continue
      for (const c of ent.components) {
        if ((c.type === 'eventGraph' || c.type === 'rule') && c.asset && graphAssetIds.has(c.asset)) {
          c.type = 'script'
          c.params = { ...(c.params || {}), ...(c.overrides || {}) }
          delete c.overrides
        }
      }
    }
  }

  for (const scene of project.scenes) rewriteEntities(scene.entities)
  for (const asset of project.assets) {
    if (asset.type === 'prefab') {
      try {
        const nodes = JSON.parse(asset.data)
        if (Array.isArray(nodes)) {
          rewriteEntities(nodes)
          asset.data = JSON.stringify(nodes)
        }
      } catch {}
    }
  }
  return graphAssetIds.size
}
