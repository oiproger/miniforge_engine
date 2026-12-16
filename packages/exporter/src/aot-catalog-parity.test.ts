import { test, expect, vi, beforeEach } from 'vitest'
import {
  GRAPH_NODE_CATALOG, DB_GRAPH_NODES, UI_WIDGET_ACTIONS, GRAPH_RUNTIME_EVENTS,
  makeProject, makeEntity,
  type EventGraphData, type GraphNode, type GraphNodeSpec,
} from '../../project-schema/src'
import { nativizeProjectEventGraphs } from './nativizeEventGraph'
import { createEventGraphLifecycle } from '../../runtime/src/eventGraph'
import type { GameAPI } from '../../runtime/src/types'
import { transformSync } from 'esbuild'

// The generated module and the interpreter both reach for window timers.
beforeEach(() => {
  vi.stubGlobal('window', globalThis)
  vi.spyOn(Math, 'random').mockReturnValue(0.42)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

// Node types that stay interpreter-only by design: graph functions are inlined
// by the interpreter's function scopes, and world transforms need runtime-side
// vector math that the nativizer cannot express without engine imports.
const INTERPRETER_ONLY = new Set(['func.call', 'func.entry', 'func.return', 'entity.getWorldTransform'])

type Call = unknown[]

const mockSceneNode = () => ({
  position: { x: 1, y: 2, z: 3, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z } },
  rotation: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z } },
  scale: { x: 1, y: 1, z: 1, fromArray(a: number[]) { this.x = a[0]; this.y = a[1]; this.z = a[2] } },
})

function createRecordingApi() {
  const calls: Call[] = []
  const tweenCbs: (() => void)[] = []
  const onHandlers = new Map<string, (payload: any) => void>()
  const rpcHandlers = new Map<string, (payload: any, sender: string) => void>()
  let chatHandler: ((msg: any) => void) | undefined
  let peerJoinHandler: ((peerId: string) => void) | undefined
  let peerLeaveHandler: ((peerId: string) => void) | undefined
  const pressedQueue: boolean[] = []
  const rec = (name: string, ret?: unknown) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return ret
  }
  const recAsync = (name: string, ret?: unknown) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return Promise.resolve(ret === undefined ? structuredClone(ret) : ret)
  }
  const sceneNode = mockSceneNode()
  const tween = () => {
    calls.push(['createTween'])
    const t: any = {
      tweenProperty: (target: unknown, prop: string, to: number, dur: number) => { calls.push(['tweenProperty', prop, to, dur]); return t },
      setTrans: (v: string) => { calls.push(['setTrans', v]); return t },
      setEase: (v: string) => { calls.push(['setEase', v]); return t },
      parallel: () => t,
      to: (target: unknown, to: any, dur: number) => { calls.push(['tween.to', to, dur]); return t },
      tweenCallback: (cb: () => void) => { calls.push(['tweenCallback']); tweenCbs.push(cb); return t },
    }
    return t
  }
  const api = {
    entity: { id: 'actor', name: 'Actor' },
    object: { position: { x: 0, y: 0, z: 0 } },
    time: 0,
    vars: { score: 2, hp: 5 } as Record<string, any>,
    worldState: {
      get: (key: string, fb: unknown) => { calls.push(['worldState.get', key, fb]); return fb },
      set: rec('worldState.set'),
    },
    find: (id: string) => { calls.push(['find', id]); return id === 'actor' || id === 'child-1' ? sceneNode : undefined },
    findByName: (name: string) => { calls.push(['findByName', name]); return 'actor' },
    findByTag: (tag: string) => { calls.push(['findByTag', tag]); return ['actor'] },
    findByComponent: (ct: string) => { calls.push(['findByComponent', ct]); return ['actor'] },
    getParent: rec('getParent', ''),
    getChildByName: rec('getChildByName', 'child-1'),
    getChildren: rec('getChildren', ['child-1']),
    getComponent: rec('getComponent', { intensity: 2 }),
    setComponentProperty: rec('setComponentProperty', true),
    setActive: rec('setActive'),
    destroy: rec('destroy'),
    spawnPrefab: rec('spawnPrefab', 'spawn-1'),
    setParent: rec('setParent', true),
    addTag: rec('addTag'),
    removeTag: rec('removeTag'),
    hasTag: rec('hasTag', true),
    getTags: rec('getTags', ['actor', 'enemy']),
    materials: {
      setColor: rec('materials.setColor'),
      setEmissive: rec('materials.setEmissive'),
      set: rec('materials.set'),
      setShader: rec('materials.setShader'),
      setShaderUniform: rec('materials.setShaderUniform'),
      getSurfaceAt: rec('materials.getSurfaceAt', { materialName: 'grass', entityId: 'actor', isTerrain: false, layerIndex: 2 }),
    },
    lights: { setIntensity: rec('lights.setIntensity'), setFlashlight: rec('lights.setFlashlight'), setGlow: rec('lights.setGlow') },
    environment: { setFog: rec('environment.setFog') },
    graphics: { setPostProcess: rec('graphics.setPostProcess') },
    particles: { burst: rec('particles.burst'), play: rec('particles.play'), stop: rec('particles.stop') },
    decals: { spawn: rec('decals.spawn') },
    createTween: tween,
    audio: {
      play: recAsync('audio.play', 'handle-1'), stop: rec('audio.stop'), stopAll: rec('audio.stopAll'),
      setVolume: rec('audio.setVolume'), setBusVolume: rec('audio.setBusVolume'), setPosition: rec('audio.setPosition'),
      setSpeed: rec('audio.setSpeed'), setLowpass: rec('audio.setLowpass'),
    },
    ui: {
      getValue: rec('ui.getValue', 42), current: rec('ui.current', 'screen-1'),
      isWidgetVisible: rec('ui.isWidgetVisible', true), hasWidget: rec('ui.hasWidget', true),
      bindValue: rec('ui.bindValue'), setColors: rec('ui.setColors'), open: rec('ui.open'), close: rec('ui.close'),
      back: rec('ui.back'), mount: rec('ui.mount'), unmount: rec('ui.unmount'), setHtml: rec('ui.setHtml'),
      setBlur: rec('ui.setBlur'), createScreen: rec('ui.createScreen', 'screen-2'), removeScreen: rec('ui.removeScreen'),
      createWidget: rec('ui.createWidget', 'widget-1'), updateWidget: rec('ui.updateWidget', true),
      removeWidget: rec('ui.removeWidget'), setText: rec('ui.setText'), setVisible: rec('ui.setVisible'),
      sendEvent: rec('ui.sendEvent', true),
    },
    dialogue: { start: rec('dialogue.start'), stop: rec('dialogue.stop'), getQuestStatus: rec('dialogue.getQuestStatus', 'active'), setQuestStatus: rec('dialogue.setQuestStatus') },
    sequencer: { play: rec('sequencer.play'), stop: rec('sequencer.stop') },
    steam: {
      getUser: () => { calls.push(['steam.getUser']); return { name: 'Lina' } },
      init: recAsync('steam.init', { steamId: 'sid' }),
      unlockAchievement: recAsync('steam.unlockAchievement', true),
      setRichPresence: recAsync('steam.setRichPresence', true),
      listLobbies: recAsync('steam.listLobbies', [{ id: 'lob-1' }]),
      inviteFriends: recAsync('steam.inviteFriends', true),
      relayStatus: recAsync('steam.relayStatus', { ok: true }),
      createLobby: recAsync('steam.createLobby', { id: 'lob-1' }),
      joinLobby: recAsync('steam.joinLobby', { id: 'lob-2' }),
      leaveLobby: recAsync('steam.leaveLobby', true),
      isCloudEnabled: () => true,
      cloudWrite: recAsync('steam.cloudWrite', true),
      cloudRead: recAsync('steam.cloudRead', '{"hp":100}'),
      cloudDelete: recAsync('steam.cloudDelete', true),
      listCloudFiles: recAsync('steam.listCloudFiles', ['save.json']),
      readStat: recAsync('steam.readStat', 42),
      writeStat: recAsync('steam.writeStat', true),
      clearAchievement: recAsync('steam.clearAchievement', true),
      queryAchievement: recAsync('steam.queryAchievement', true),
      isDlcInstalled: recAsync('steam.isDlcInstalled', true),
      clearRichPresence: recAsync('steam.clearRichPresence', undefined),
      setLobbyData: recAsync('steam.setLobbyData', true),
      getPendingInvite: () => { calls.push(['steam.getPendingInvite']); return null },
    },
    compute: {
      getBackend: () => { calls.push(['compute.getBackend']); return 'cpu-fallback' },
      runAsset: recAsync('compute.runAsset', { durationMs: 1.25, backend: 'cpu-fallback', dispatch: [4, 1, 1], outputs: {} }),
      setUniform: (a: string, n: string, v: number) => { calls.push(['compute.setUniform', a, n, v]); return true },
      getUniform: () => 0,
      resetAsset: (a: string) => { calls.push(['compute.resetAsset', a]); return true },
      applyToScene: recAsync('compute.applyToScene', 16),
      listAssets: () => [],
      readBuffer: recAsync('compute.readBuffer', new Float32Array(0)),
      writeBuffer: () => true,
    },
    xr: {
      isActive: () => { calls.push(['xr.isActive']); return true },
      getMode: () => { calls.push(['xr.getMode']); return 'desktop-emulator' },
      enterVR: recAsync('xr.enterVR', 'desktop-emulator'),
      exitVR: recAsync('xr.exitVR', undefined),
      teleportTo: (t: [number, number, number]) => { calls.push(['xr.teleportTo', t]); return true },
      setPanelText: (e: string, txt: string) => { calls.push(['xr.setPanelText', e, txt]) },
      getController: (h: string) => {
        calls.push(['xr.getController', h])
        return { pose: { position: [0.3, 1.2, -0.4] }, trigger: 0.5, grip: 0.2, grabbedEntityId: 'box-1' }
      },
    },
    lab: {
      recordSample: (ch: string, v: number) => { calls.push(['lab.recordSample', ch, v]); return { t: 0.5, v } },
      startRecording: (r?: boolean) => { calls.push(['lab.startRecording', Boolean(r)]) },
      stopRecording: () => { calls.push(['lab.stopRecording']) },
      addAnnotation: (lbl: string, ch?: string) => { calls.push(['lab.addAnnotation', lbl, ch ?? '']); return { id: 'ann-1', t: 0.5, label: lbl, channelId: ch } },
      getStats: (ch: string) => { calls.push(['lab.getStats', ch]); return { channelId: ch, count: 4, current: 2.5, min: 1, max: 3, mean: 2.0, rms: 2.1, stdDev: 0.5, peakToPeak: 2 } },
      isRecording: () => { calls.push(['lab.isRecording']); return true },
      getTime: () => { calls.push(['lab.getTime']); return 1.25 },
      setParameter: (k: string, v: number, e?: string) => { calls.push(['lab.setParameter', k, v, e ?? '']); return true },
      resetExperiment: (e?: string) => { calls.push(['lab.resetExperiment', e ?? '']) },
      loadPreset: (preset: string) => { calls.push(['lab.loadPreset', preset]); return true },
    },
    edu: {
      completeTask: (id: string, note?: string) => { calls.push(['edu.completeTask', id, note ?? '']); return true },
      reportMetric: (k: string, v: any) => { calls.push(['edu.reportMetric', k, v]) },
      getProgress: () => { calls.push(['edu.getProgress']); return { scorePercent: 80, earnedPoints: 80, maxPoints: 100, passed: true } },
      getScore: () => { calls.push(['edu.getScore']); return 80 },
      isPassed: () => { calls.push(['edu.isPassed']); return true },
    },
    ui3d: {
      setText: (e: string, w: string, t: string) => { calls.push(['ui3d.setText', e, w, t]); return true },
      setValue: (e: string, w: string, v: any) => { calls.push(['ui3d.setValue', e, w, v]); return true },
      getValue: (e: string, w: string) => { calls.push(['ui3d.getValue', e, w]); return 42 },
      appendLog: (e: string, l: string, w?: string) => { calls.push(['ui3d.appendLog', e, l, w ?? '']); return true },
      setVisible: (e: string, vis: boolean) => { calls.push(['ui3d.setVisible', e, vis]); return true },
      setSourceScreen: (e: string, sid: string) => { calls.push(['ui3d.setSourceScreen', e, sid]); return true },
    },
    engine: {
      setTimeScale: (scale: number) => { calls.push(['engine.setTimeScale', scale]); return scale },
    },
    net: {
      onRpc: (name: string, fn: (payload: any, sender: string) => void) => { calls.push(['net.onRpc', name]); rpcHandlers.set(name, fn); return () => {} },
      onChat: (fn: (msg: any) => void) => { calls.push(['net.onChat']); chatHandler = fn; return () => {} },
      onPeerJoin: (fn: (peerId: string) => void) => { calls.push(['net.onPeerJoin']); peerJoinHandler = fn; return () => {} },
      onPeerLeave: (fn: (peerId: string) => void) => { calls.push(['net.onPeerLeave']); peerLeaveHandler = fn; return () => {} },
      getEntityVar: rec('net.getEntityVar', 5),
      isHost: () => { calls.push(['net.isHost']); return false },
      peerId: () => { calls.push(['net.peerId']); return 'client' },
      getPeers: () => { calls.push(['net.getPeers']); return [{}, {}] },
      isConnected: () => { calls.push(['net.isConnected']); return true },
      room: () => { calls.push(['net.room']); return 'room-1' },
      getLastError: () => { calls.push(['net.getLastError']); return '' },
      getSyncedField: rec('net.getSyncedField', 5),
      setSyncedField: rec('net.setSyncedField', true),
      sendChat: rec('net.sendChat'),
      setEntityVar: rec('net.setEntityVar'),
      rpc: rec('net.rpc'),
      hostLan: recAsync('net.hostLan', true),
      discoverLan: recAsync('net.discoverLan', ['lan-1']),
      connect: recAsync('net.connect', true),
      disconnect: rec('net.disconnect'),
    },
    input: {
      pressed: (action: string) => { calls.push(['input.pressed', action]); return pressedQueue.shift() ?? false },
      move: [0.25, 0.75] as number[],
      pointer: () => { calls.push(['input.pointer']); return { x: 0.5, y: 0.25 } },
      gamepadAxis: (axis: number, pad: number) => { calls.push(['input.gamepadAxis', axis, pad]); return axis + pad * 10 },
      gamepadButton: (button: number, pad: number) => { calls.push(['input.gamepadButton', button, pad]); return button === 5 && pad === 1 },
      isGamepadConnected: (pad: number) => { calls.push(['input.isGamepadConnected', pad]); return pad === 1 },
    },
    player: { id: 'player-1', position: [1, 2, 3], isGrounded: true, isSprinting: false, teleport: rec('player.teleport'), setSpeed: rec('player.setSpeed') },
    camera: {
      position: { x: 1, y: 2, z: 3 }, forward: { x: 0, y: 0, z: 1, toArray: () => [0, 0, 1] }, fov: 60,
      shake: rec('camera.shake'), lookAt: rec('camera.lookAt'),
      worldToScreen: rec('camera.worldToScreen', { x: 10, y: 20, xPercent: 0.1, yPercent: 0.2, depth: 0.5, visible: true }),
      screenToRay: rec('camera.screenToRay', { origin: [0, 0, 0], direction: [0, 0, -1] }),
    },
    physics: {
      applyImpulse: rec('physics.applyImpulse'), setVelocity: rec('physics.setVelocity'),
      raycastHit: rec('physics.raycastHit', { id: 'hit-1', distance: 2, point: [0, 1, 0], normal: [0, 1, 0], normalAvailable: true }),
    },
    animation: {
      getCurrentState: rec('animation.getCurrentState', 'actor-idle'), setParam: rec('animation.setParam'),
      setTrigger: rec('animation.setTrigger'), playState: rec('animation.playState'), play: rec('animation.play'),
      crossfade: rec('animation.crossfade'), pause: rec('animation.pause'), resume: rec('animation.resume'),
      stop: rec('animation.stop'), getBonePosition: rec('animation.getBonePosition', [0, 0, 0]),
    },
    nav: {
      moveAgent: rec('nav.moveAgent'), stopAgent: rec('nav.stopAgent'), isAgentMoving: rec('nav.isAgentMoving', false),
      setObstacle: rec('nav.setObstacle'), findPath: rec('nav.findPath', ['a', 'b']),
    },
    terrain: { getLayerAt: rec('terrain.getLayerAt', { height: 1, layerIndex: 2, materialId: 'grass', weights: [1] }) },
    touch: { setVisible: rec('touch.setVisible') },
    saveSystem: { save: recAsync('saveSystem.save', { localSaved: true }), load: recAsync('saveSystem.load', { loaded: true }) },
    platform: { showInterstitial: recAsync('platform.showInterstitial', true), showRewarded: recAsync('platform.showRewarded', true) },
    db: {
      list: rec('db.list', []), rows: rec('db.rows', []), get: rec('db.get', null), has: rec('db.has', false),
      set: rec('db.set', true), upsertRow: rec('db.upsertRow', true), delete: rec('db.delete', true),
      removeRow: rec('db.removeRow', true), reset: rec('db.reset', true),
    },
    events: {
      emit: rec('events.emit'),
      on: (name: string, fn: (payload: any) => void) => { calls.push(['events.on', name]); onHandlers.set(name, fn); return () => {} },
    },
    fire: (name: string, payload?: any) => onHandlers.get(name)?.(payload),
    fireRpc: (name: string, payload: any, sender: string) => rpcHandlers.get(name)?.(payload, sender),
    fireChat: (msg: any) => chatHandler?.(msg),
    firePeerJoin: (peerId: string) => peerJoinHandler?.(peerId),
    firePeerLeave: (peerId: string) => peerLeaveHandler?.(peerId),
    queuePressed: (down: boolean) => { pressedQueue.push(down) },
    fireTweenCallbacks: () => { for (const cb of tweenCbs.splice(0)) cb() },
  } as unknown as GameAPI & Record<string, any>
  return { api, calls }
}

interface Probe {
  type: string
  graph: EventGraphData
  phases: string[]          // lifecycle phases to run in order
  flush?: 'micro' | 'macro' // wait for async completion after last phase
  fireTween?: boolean
}

function buildProbe(spec: GraphNodeSpec, configOverride?: GraphNode['config']): Probe {
  const graph: EventGraphData = { version: 1, nodes: [], variables: [], edges: [], functions: [] }
  const add = (id: string, type: string, inputs?: GraphNode['inputs'], config?: GraphNode['config']) =>
    graph.nodes.push({ id, type, inputs, config, x: 0, y: 0 })
  const link = (fromNode: string, toNode: string, fromPin = 'exec', toPin = 'exec') =>
    graph.edges.push({ id: `e${graph.edges.length}`, fromNode, toNode, fromPin, toPin })
  let emitN = 0
  const emit = (pinSource: string | null, outPin: string, eventName: string, payloadFrom?: string) => {
    const id = `emit${++emitN}`
    add(id, 'flow.emitEvent', { eventName })
    if (payloadFrom && pinSource) link(pinSource, id, payloadFrom, 'payload')
    if (pinSource === 'start') link('start', id)
    else if (pinSource) link(pinSource, id, outPin)
    return id
  }
  add('start', 'event.start')
  add('probe', spec.type, undefined, configOverride)
  const specAny = spec as any
  if (!(specAny.pure || !(spec.outputs || []).some((p: any) => p.type === 'exec'))) {
    // Exec node: run it from the start event.
    link('start', 'probe')
  }
  if (specAny.pure || !(spec.outputs || []).some((p: any) => p.type === 'exec')) {
    // Pure node: one emit per data output pin.
    for (const out of (spec.outputs || []) as any[]) emit('start', 'exec', `out:${out.id}`, out.id)
  } else {
    // Exec node: data outputs emitted after the exec continuation.
    const dataOuts = (spec.outputs || []).filter((p: any) => p.type !== 'exec') as any[]
    for (const out of dataOuts) emit('probe', 'exec', `out:${out.id}`, out.id)
    for (const out of (spec.outputs || []) as any[]) {
      if (out.type === 'exec' && out.id !== 'exec') emit('probe', out.id, `phase:${out.id}`, out.id === 'completed' || out.id === 'failed' ? 'result' : undefined)
    }
  }
  // Default inputs for special nodes.
  const probe = graph.nodes.find((n) => n.id === 'probe')!
  if (spec.type === 'var.get' || spec.type === 'var.set') {
    graph.variables.push({ id: 'vc', name: 'Counter', type: 'number', defaultValue: 3, scope: 'local' })
    probe.config = { varId: 'vc' }
  }
  if (spec.type === 'array.forEach') probe.inputs = { array: [10, 20] }
  if (spec.type === 'array.contains') probe.inputs = { array: [1, 2], value: 2 }
  if (spec.type === 'array.get') probe.inputs = { array: [5, 6], index: 1 }
  if (spec.type === 'array.length') probe.inputs = { array: [1, 2, 3] }
  if (spec.type === 'array.make') probe.inputs = { itemsJson: '[1,2]' }
  if (spec.type === 'map.get' || spec.type === 'map.keys') probe.inputs = { map: { a: 1 }, key: 'a' }
  if (spec.type === 'map.make') probe.inputs = { json: '{"a":1}' }
  if (spec.type === 'object.make') probe.inputs = { json: '{"f":9}' }
  if (spec.type === 'object.getField') probe.inputs = { object: { f: 9 }, field: 'f' }
  if (spec.type === 'object.toJson') probe.inputs = { value: { z: 1 } }
  if (spec.type === 'object.fromJson') probe.inputs = { json: '{"k":2}' }
  if (spec.type === 'array.set') probe.inputs = { array: [1], index: 0, value: 7 }
  if (spec.type === 'array.push') probe.inputs = { array: [1], value: 2 }
  if (spec.type === 'array.removeAt') probe.inputs = { array: [1, 2], index: 0 }
  if (spec.type === 'map.set') probe.inputs = { map: {}, key: 'k', value: 3 }
  if (spec.type === 'map.delete') probe.inputs = { map: { k: 1 }, key: 'k' }
  if (spec.type === 'object.setField') probe.inputs = { object: {}, field: 'f', value: 4 }
  if (spec.type === 'enum.switch') {
    probe.config = { caseCount: 2 }
    probe.inputs = { value: 'State_1', case0: 'State_0', case1: 'State_1' }
  }
  if (spec.type === 'logic.compare') probe.config = { op: '>' }
  if (spec.type === 'logic.bool') probe.config = { op: 'XOR' }
  if (spec.type === 'math.op') probe.config = { op: 'pow' }
  if (spec.type === 'vec3.math') probe.config = { op: 'sub' }
  if (spec.type === 'math.random') probe.inputs = { min: 1, max: 5 }
  if (spec.type === 'physics.raycast') probe.inputs = { origin: [0, 1, 0], direction: [0, -1, 0], length: 4, exclude: ['door'] }
  if (spec.type === 'flow.delay') probe.inputs = { duration: 0.01 }
  if (spec.type === 'flow.forLoop') probe.inputs = { first: 0, last: 2 }
  if (spec.type === 'flow.branch') probe.inputs = { condition: true }
  if (spec.type === 'ui.createWidget') probe.inputs = { id: 'lbl_a', screenId: '', parentId: 'panel_1', asset: '', event: '', widgetType: 'label', text: 'Hi', x: 10, y: 10, anchor: '', action: '', target: '', color: '' }
  if (spec.type === 'ui.createScreen') probe.inputs = { id: 'win_a', name: '', background: '', modal: false, openNow: true }
  if (spec.type === 'steam.joinLobby') probe.inputs = { lobbyId: 'lob-2' }
  if (spec.type === 'steam.createLobby') probe.inputs = { name: 'My Lobby', maxMembers: 4 }
  if (spec.type === 'steam.isDlcInstalled') probe.inputs = { appId: 480 }
  if (spec.type === 'compute.run') probe.inputs = { asset: 'particles3d', passes: 2 }
  if (spec.type === 'compute.setUniform') probe.inputs = { asset: 'particles3d', name: 'dt', value: 0.016 }
  if (spec.type === 'compute.reset') probe.inputs = { asset: 'particles3d' }
  if (spec.type === 'compute.applyToScene') probe.inputs = { asset: 'particles3d', tag: 'compute_particle', binding: 1, scale: 4 }
  if (spec.type === 'xr.enterVR') probe.inputs = { emulator: true }
  if (spec.type === 'xr.teleport') probe.inputs = { target: [2, 0, -3] }
  if (spec.type === 'xr.setPanelText') probe.inputs = { entity: 'panel-1', text: 'Ready' }
  if (spec.type === 'xr.getControllerPose') probe.inputs = { hand: 'right' }
  if (spec.type === 'lab.recordSample') probe.inputs = { channel: 'height_y', value: 3.14 }
  if (spec.type === 'lab.startRecording') probe.inputs = { resetTime: true }
  if (spec.type === 'lab.addAnnotation') probe.inputs = { label: 'Drop released', channel: 'height_y' }
  if (spec.type === 'lab.getLatest') probe.inputs = { channel: 'height_y' }
  if (spec.type === 'edu.completeTask') probe.inputs = { taskId: 'task-1', note: 'done' }
  if (spec.type === 'edu.reportMetric') probe.inputs = { key: 'lab_verified', value: 1 }
  if (spec.type === 'ui3d.setText') probe.inputs = { entity: 'self', widgetId: 'status', text: 'Online' }
  if (spec.type === 'ui3d.setValue') probe.inputs = { entity: 'self', widgetId: 'slider_1', value: 75 }
  if (spec.type === 'ui3d.appendLog') probe.inputs = { entity: 'self', line: 'Sample ok', widgetId: 'log_1' }
  if (spec.type === 'ui3d.getValue') probe.inputs = { entity: 'self', widgetId: 'slider_1' }
  if (spec.type === 'lab.setParameter') probe.inputs = { key: 'length', value: 2.5, entity: '' }
  if (spec.type === 'lab.resetExperiment') probe.inputs = { entity: '' }
  if (spec.type === 'lab.loadPreset') probe.inputs = { preset: 'archimedes' }
  if (spec.type === 'ui3d.setVisible') probe.inputs = { entity: 'self', visible: false }
  if (spec.type === 'ui3d.setSourceScreen') probe.inputs = { entity: 'self', screenId: 'menu' }
  if (spec.type === 'engine.setTimeScale') probe.inputs = { scale: 0.5 }
  if (spec.type === 'net.connect') probe.inputs = { mode: 'client-server-ws', room: 'lobby-1', url: '' }
  if (spec.type === 'input.pointer' || spec.type === 'input.move' || spec.type === 'input.pressed') probe.inputs = {}
  return {
    type: spec.type,
    graph,
    phases: ['onCreate', 'onStart'],
    flush: 'micro',
    fireTween: spec.type === 'tween.moveTo',
  }
}

function eventProbe(type: string, inputs?: GraphNode['inputs'], phases?: string[]): Probe {
  const graph: EventGraphData = { version: 1, nodes: [], variables: [], edges: [], functions: [] }
  graph.nodes.push({ id: 'start', type, inputs, x: 0, y: 0 })
  graph.nodes.push({ id: 'emit', type: 'flow.emitEvent', inputs: { eventName: 'fired' }, x: 0, y: 0 })
  graph.edges.push({ id: 'e0', fromNode: 'start', fromPin: 'exec', toNode: 'emit', toPin: 'exec' })
  return { type, graph, phases: phases ?? ['onCreate', 'onStart'], flush: 'micro' }
}

async function runMode(mode: 'interp' | 'aot', probe: Probe) {
  const { api, calls } = createRecordingApi()
  let lifecycle: any
  // Clone per run: the interpreter mutates node inputs in place (array.push writes
  // through to the input array), and one shared graph must not leak between runs.
  const graph = JSON.parse(JSON.stringify(probe.graph))
  if (mode === 'interp') {
    lifecycle = createEventGraphLifecycle(graph, api)
  } else {
    const project = makeProject()
    project.assets.push({ id: 'g', name: 'Probe', type: 'graph', properties: {}, data: JSON.stringify(graph) })
    const fallbacks: string[] = []
    const count = nativizeProjectEventGraphs(project, (name, types) => fallbacks.push(name + ': ' + types.join(',')))
    expect(fallbacks, `${probe.type} should be AOT-compatible`).toEqual([])
    expect(count).toBe(1)
    const asset = project.assets.at(-1)!
    expect(asset.type).toBe('script')
    const js = transformSync(asset.data as string, { loader: 'ts', target: 'es2022' }).code
    const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
    lifecycle = mod.default(api)
  }
  for (const phase of probe.phases) {
    const arg = phase === 'onUpdate' || phase === 'onFixedUpdate' ? 0.016 : undefined
    lifecycle[phase]?.(arg)
  }
  const flush = async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    if (probe.flush === 'macro') await new Promise((r) => setTimeout(r, 30))
  }
  await flush()
  if (probe.fireTween) api.fireTweenCallbacks()
  await flush()
  return calls
}

const catalogSpecs = [...GRAPH_NODE_CATALOG, ...DB_GRAPH_NODES, ...UI_WIDGET_ACTIONS].map((spec) => {
  const anySpec = spec as any
  if (!('outputs' in anySpec)) {
    // UI_WIDGET_ACTIONS entries describe fields instead of inputs/outputs; the
    // nativizer treats them as exec actions with numeric field outputs.
    return {
      ...anySpec,
      category: 'Audio & UI',
      pure: false,
      inputs: [{ id: 'exec', label: '', type: 'exec' as const }, { id: 'id', label: '', type: 'string' as const }, ...anySpec.fields],
      outputs: [{ id: 'exec', label: '', type: 'exec' as const }],
    }
  }
  return anySpec as GraphNodeSpec
})
const execSpecs = catalogSpecs.filter((s) => !INTERPRETER_ONLY.has(s.type) && !s.type.startsWith('event.'))

test('every catalog node type compiles to AOT and matches interpreter behavior', async () => {
  expect(catalogSpecs.length).toBeGreaterThan(180)
  const failures: string[] = []
  for (const spec of execSpecs) {
    const probe = buildProbe(spec)
    let interp: Call[]
    let aot: Call[]
    try {
      interp = await runMode('interp', probe)
      aot = await runMode('aot', probe)
    } catch (error) {
      failures.push(`${spec.type}: threw ${(error as Error).message.split('\n')[0]}`)
      continue
    }
    try {
      expect(aot).toEqual(interp)
    } catch {
      failures.push(`${spec.type}: interpreter=${JSON.stringify(interp.slice(0, 6))} aot=${JSON.stringify(aot.slice(0, 6))}`)
    }
  }
  expect(failures, failures.join('\n')).toEqual([])
}, 300_000)

test('event source nodes subscribe and fire identically in interpreter and AOT', async () => {
  const probes: Probe[] = [
    eventProbe('event.start'),
    eventProbe('event.custom', { eventName: 'boom' }, ['onCreate', 'onStart']),
    eventProbe('event.netRpc', { name: 'rpc1' }),
    eventProbe('event.peerJoin'),
    eventProbe('event.peerLeave'),
    eventProbe('event.netChat'),
    eventProbe('event.animationFinished'),
    eventProbe('event.sceneLoaded'),
    eventProbe('event.navArrived'),
    eventProbe('event.sequenceFinished'),
    eventProbe('event.steamLobbyInvite'),
    eventProbe('event.onVRSessionStart'),
    eventProbe('event.onVRSessionEnd'),
    eventProbe('event.onXRGrab'),
    eventProbe('event.onUI3DClick'),
    eventProbe('event.onEduTaskCompleted'),
    eventProbe('event.onEduPassed'),
    eventProbe('event.onLabThreshold', { channel: 'temp_c', operator: '>=', threshold: 50, once: false }),
    eventProbe('event.click', undefined, ['onCreate', 'onPointerClick']),
    eventProbe('event.collision', undefined, ['onCreate', 'onCollisionEnter']),
    eventProbe('event.triggerEnter', undefined, ['onCreate', 'onTriggerEnter']),
    eventProbe('event.triggerExit', undefined, ['onCreate', 'onTriggerExit']),
    eventProbe('event.enable', undefined, ['onCreate', 'onEnable']),
    eventProbe('event.disable', undefined, ['onCreate', 'onDisable']),
    eventProbe('event.destroy', undefined, ['onCreate', 'onDestroy']),
  ]
  for (const probe of probes) {
    const interp = await runMode('interp', probe)
    const aot = await runMode('aot', probe)
    expect(aot, probe.type + ' subscriptions').toEqual(interp)
    // Fire the subscribed source and compare handling.
    const type = probe.type
    const fire = (api: any) => {
      if (type === 'event.custom') api.fire('boom', { marker: 'payload-1' })
      else if (type === 'event.netRpc') api.fireRpc('rpc1', { n: 1 }, 'host')
      else if (type === 'event.netChat') api.fireChat({ name: 'Ann', text: 'hello' })
      else if (type === 'event.peerJoin') api.firePeerJoin('peer-9')
      else if (type === 'event.peerLeave') api.firePeerLeave('peer-9')
      else if (type === 'event.animationFinished') api.fire('animation.finished', { source: 'actor', clip: 'Walk' })
      else if (type === 'event.sceneLoaded') api.fire('scene.loaded', { id: 'scene-1' })
      else if (type === 'event.navArrived') api.fire('nav.arrived', { id: 'actor' })
      else if (type === 'event.sequenceFinished') api.fire('sequence.finished', { assetId: 'seq-1' })
      else if (type === 'event.steamLobbyInvite') api.fire('steam.lobbyInvite', { lobbyId: 'lob', friendId: 'fr' })
      else if (type === 'event.onVRSessionStart') api.fire('xr.sessionStart', { mode: 'desktop-emulator' })
      else if (type === 'event.onVRSessionEnd') api.fire('xr.sessionEnd', { previousMode: 'desktop-emulator' })
      else if (type === 'event.onXRGrab') api.fire('xr.grab', { hand: 'right', entityId: 'beaker-1' })
      else if (type === 'event.onUI3DClick') api.fire('ui3d.click', { entityId: 'screen-1', widgetId: 'btn_run', action: 'lab.toggleRecord', eventName: 'run' })
      else if (type === 'event.onEduTaskCompleted') api.fire('edu.taskCompleted', { taskId: 't1', title: 'Measure pH', points: 25 })
      else if (type === 'event.onEduPassed') api.fire('edu.assignmentPassed', { assignmentId: 'a1', scorePercent: 95, grade: 'A' })
      else if (type === 'event.onLabThreshold') {
        api.fire('lab.sample', { channelId: 'temp_c', t: 0.5, v: 42 })
        api.fire('lab.sample', { channelId: 'temp_c', t: 1.0, v: 55 })
        api.fire('lab.sample', { channelId: 'temp_c', t: 1.5, v: 60 })
      }
    }
    const fired1 = await runWithFire('interp', probe, fire)
    const fired2 = await runWithFire('aot', probe, fire)
    expect(fired2, type + ' fired handling').toEqual(fired1)
  }
})

async function runWithFire(mode: 'interp' | 'aot', probe: Probe, fire: (api: any) => void) {
  const { api, calls } = createRecordingApi()
  let lifecycle: any
  const graph = JSON.parse(JSON.stringify(probe.graph))
  if (mode === 'interp') lifecycle = createEventGraphLifecycle(graph, api)
  else {
    const project = makeProject()
    project.assets.push({ id: 'g', name: 'Probe', type: 'graph', properties: {}, data: JSON.stringify(graph) })
    const fallbacks: string[] = []
    nativizeProjectEventGraphs(project, (name, types) => fallbacks.push(name + ': ' + types.join(',')))
    expect(fallbacks).toEqual([])
    const asset = project.assets.at(-1)!
    const js = transformSync(asset.data as string, { loader: 'ts', target: 'es2022' }).code
    const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
    lifecycle = mod.default(api)
  }
  lifecycle.onCreate?.()
  await Promise.resolve()
  fire(api)
  await Promise.resolve()
  await Promise.resolve()
  return calls
}

test('input action events poll pressed/released identically', async () => {
  const probe = eventProbe('event.inputAction', { action: 'Interact' }, ['onCreate'])
  const run = async (mode: 'interp' | 'aot') => {
    const { api, calls } = createRecordingApi()
    let lifecycle: any
    const graph = JSON.parse(JSON.stringify(probe.graph))
    if (mode === 'interp') lifecycle = createEventGraphLifecycle(graph, api)
    else {
      const project = makeProject()
      project.assets.push({ id: 'g', name: 'Probe', type: 'graph', properties: {}, data: JSON.stringify(graph) })
      nativizeProjectEventGraphs(project)
      const asset = project.assets.at(-1)!
      const js = transformSync(asset.data as string, { loader: 'ts', target: 'es2022' }).code
      const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
      lifecycle = mod.default(api)
    }
    lifecycle.onCreate?.()
    api.queuePressed(true)
    lifecycle.onUpdate?.(0.016)
    await Promise.resolve()
    api.queuePressed(false)
    lifecycle.onUpdate?.(0.016)
    await Promise.resolve()
    return calls
  }
  expect(await run('aot')).toEqual(await run('interp'))
})

test('update loops, async completions and tween finished pins stay in parity', async () => {
  const mk = (type: string, inputs?: GraphNode['inputs'], flush?: 'micro' | 'macro') => {
    const probe = buildProbe(GRAPH_NODE_CATALOG.find((s) => s.type === type)!, undefined)
    if (inputs) (probe.graph.nodes.find((n) => n.id === 'probe') as GraphNode).inputs = inputs
    if (flush) probe.flush = flush
    if (type === 'event.update' || type === 'event.fixedUpdate' || type === 'event.inputAction') probe.phases = ['onCreate', 'onUpdate']
    return probe
  }
  const probes = [
    mk('flow.delay', { duration: 0.01 }, 'macro'),
    mk('save.saveSlot'),
    mk('save.loadSlot'),
    mk('net.connect'),
    mk('net.hostLan', { room: 'r1', port: 9999 }),
    mk('net.discoverLan'),
    mk('xr.enterVR'),
    mk('xr.exitVR'),
    mk('compute.run'),
    mk('compute.setUniform'),
    mk('compute.reset'),
    mk('compute.applyToScene'),
    mk('steam.listLobbies'),
    mk('steam.inviteFriends'),
    mk('steam.relayStatus'),
    mk('steam.createLobby'),
    mk('steam.joinLobby'),
    mk('steam.leaveLobby'),
    mk('steam.cloudSave', { filename: 'save.json', data: '{}' }),
    mk('platform.ad', { rewarded: true }),
    mk('platform.ad', { rewarded: false }),
    mk('tween.moveTo'),
    mk('flow.doOnce'),
    mk('flow.flipFlop'),
    mk('flow.gate'),
    mk('math.random'),
  ]
  const failures: string[] = []
  for (const probe of probes) {
    // Stateful nodes need two starts to compare across runs.
    const phases = probe.phases
    probe.phases = [...phases, ...phases.filter((p) => p !== 'onCreate')]
    let interp: Call[] = []
    let aot: Call[] = []
    try {
      interp = await runMode('interp', probe)
      aot = await runMode('aot', probe)
      expect(aot).toEqual(interp)
    } catch (error) {
      failures.push(`${probe.type}: ${(error as Error).message.split('\n')[0]} interp=${JSON.stringify(interp.slice(0, 4))} aot=${JSON.stringify(aot.slice(0, 4))}`)
    }
  }
  expect(failures, failures.join('\n')).toEqual([])
}, 120_000)

test('graphs with function nodes still fall back to the interpreter explicitly', () => {
  const project = makeProject()
  const graph: EventGraphData = {
    version: 1, nodes: [{ id: 'n1', type: 'event.start', x: 0, y: 0 }], variables: [], edges: [],
    functions: [{ id: 'f1', name: 'Tick', inputs: [], outputs: [], nodes: [], edges: [] }],
  }
  project.assets.push({ id: 'g', name: 'Fn', type: 'graph', properties: {}, data: JSON.stringify(graph) })
  const fallbacks: [string, string[]][] = []
  const count = nativizeProjectEventGraphs(project, (name, types) => fallbacks.push([name, types]))
  expect(count).toBe(0)
  expect(fallbacks).toEqual([['Fn', ['graph functions']]])
})

test('legacy node type names are migrated to current catalog names', () => {
  const project = makeProject()
  const graph: EventGraphData = {
    version: 1,
    nodes: [
      { id: 's', type: 'event.start', x: 0, y: 0 },
      { id: 'a', type: 'world.setFog', x: 0, y: 0 },
      { id: 'b', type: 'ad.show', inputs: { kind: 'rewarded' }, x: 0, y: 0 },
    ],
    variables: [], edges: [
      { id: 'e0', fromNode: 's', fromPin: 'exec', toNode: 'a', toPin: 'exec' },
      { id: 'e1', fromNode: 'a', fromPin: 'exec', toNode: 'b', toPin: 'exec' },
    ], functions: [],
  }
  project.assets.push({ id: 'g', name: 'Legacy', type: 'graph', properties: {}, data: JSON.stringify(graph) })
  const fallbacks: string[] = []
  const count = nativizeProjectEventGraphs(project, (name, types) => fallbacks.push(types.join(',')))
  expect(fallbacks, 'migrated legacy nodes must be AOT-compatible').toEqual([])
  expect(count).toBe(1)
  const compiled = project.assets.at(-1)!.data as string
  expect(compiled).toContain('api.environment.setFog')
  expect(compiled).toContain('api.platform.showRewarded')
})
