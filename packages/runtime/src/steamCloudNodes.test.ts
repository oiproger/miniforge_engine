import { describe, expect, it } from 'vitest'
import { createEventGraphLifecycle } from './eventGraph'
import { SaveManager } from './saveSystem'
import { SteamManager } from './steam'
import { AOT_SUPPORTED_NODE_TYPES, compileEventGraphToScript } from '../../exporter/src/nativizeEventGraph'
import { createPlatform } from '../../platform-sdk/src/web'
import type { EventGraphData } from '../../project-schema/src/eventGraph'

function makeMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, String(v)) },
    removeItem: (k: string) => { map.delete(k) },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size },
  }
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

function makeMockApi(steamOverrides: Record<string, any>) {
  const vars: Record<string, any> = {}
  return {
    vars,
    entity: { id: 'self' },
    events: { on: () => () => {}, emit: () => {} },
    steam: {
      isCloudEnabled: () => true,
      cloudWrite: async () => true,
      cloudRead: async () => '{"level":2}',
      cloudDelete: async () => true,
      listCloudFiles: async () => ['save.json'],
      readStat: async () => 0,
      writeStat: async () => true,
      clearAchievement: async () => true,
      queryAchievement: async () => false,
      isDlcInstalled: async () => true,
      clearRichPresence: async () => {},
      setLobbyData: async () => true,
      ...steamOverrides,
    },
  } as any
}

describe('Steam Cloud project flag and Event Graph / AOT Steam nodes', () => {
  it('blocks Steam Cloud operations when cloudSaves is false and keeps SaveManager local', async () => {
    const prevStorage = (globalThis as any).localStorage
    ;(globalThis as any).localStorage = makeMemoryStorage()
    try {
      const ipcCalls: string[] = []
      const invoke = async <T>(cmd: string): Promise<T | null> => {
        ipcCalls.push(cmd)
        if (cmd === 'steam_init') return { steamId: '76561198000000001', name: 'Tester', appId: 480, native: true } as T
        if (cmd === 'steam_cloud_write') return true as T
        if (cmd === 'steam_cloud_read') return '{"cloud":true}' as T
        if (cmd === 'steam_cloud_delete') return true as T
        if (cmd === 'steam_cloud_list') return ['slot1.json'] as T
        return null
      }

      const steamDisabled = new SteamManager({ invoke, cloudSaves: false })
      await steamDisabled.init(480)
      expect(steamDisabled.isNative()).toBe(true)
      expect(steamDisabled.isCloudEnabled()).toBe(false)
      expect(await steamDisabled.cloudWrite('slot1.json', '{"x":1}')).toBe(false)
      expect(await steamDisabled.cloudRead('slot1.json')).toBeNull()
      expect(await steamDisabled.cloudDelete('slot1.json')).toBe(false)
      expect(await steamDisabled.listCloudFiles()).toEqual([])
      expect(ipcCalls).toEqual(['steam_init'])

      // SaveManager with base web platform (when steamCloudEnabled is false) stays purely local
      const vars: Record<string, any> = { coins: 77 }
      const saveManager = new SaveManager({
        projectId: 'proj-local-only',
        platform: createPlatform('proj-local-only'),
        events: { emit: () => {} },
        getSceneId: () => 'main',
        getScene: () => ({ id: 'main', name: 'Main', entities: [] } as any),
        getWorld: () => ({ objects: new Map() } as any),
        getVars: () => vars,
        getWorldState: () => ({}),
        setWorldState: () => {},
        getPlayer: () => ({ id: '', position: [0, 0, 0], speed: 5, isCrouching: false, setSpeed: () => {}, setCrouch: () => {}, teleport: () => {} } as any),
        getCamera: () => ({ yaw: 0, pitch: 0, setLook: () => {} } as any),
        setActive: () => {},
        loadScene: async () => {},
      })
      const saved = await saveManager.save('slot1')
      expect(saved.localSaved).toBe(true)
      expect(saved.cloudSaved).toBe(false)
      vars.coins = 0
      expect(await saveManager.load('slot1')).toBe(true)
      expect(vars.coins).toBe(77)

      // When cloudSaves is enabled (default), SteamManager invokes native cloud IPC
      const steamEnabled = new SteamManager({ invoke, cloudSaves: true })
      await steamEnabled.init(480)
      expect(steamEnabled.isCloudEnabled()).toBe(true)
      expect(await steamEnabled.cloudWrite('slot1.json', '{"x":1}')).toBe(true)
      expect(await steamEnabled.cloudRead('slot1.json')).toBe('{"cloud":true}')
      expect(await steamEnabled.listCloudFiles()).toEqual(['slot1.json'])
      expect(await steamEnabled.cloudDelete('slot1.json')).toBe(true)
      expect(ipcCalls).toContain('steam_cloud_write')
      expect(ipcCalls).toContain('steam_cloud_read')
      steamDisabled.dispose()
      steamEnabled.dispose()
    } finally {
      ;(globalThis as any).localStorage = prevStorage
    }
  })

  it('Event Graph & AOT surface Steam Cloud read errors and disabled-cloud errors on Failed pin', async () => {
    const graph: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        { id: 'ev', type: 'event.start', x: 0, y: 0 },
        { id: 'n1', type: 'steam.cloudRead', x: 140, y: 0, inputs: { filename: 'missing.json' } },
        { id: 'set_ok', type: 'vars.set', x: 320, y: 0, inputs: { key: 'res' } },
        { id: 'set_err', type: 'vars.set', x: 320, y: 120, inputs: { key: 'err' } },
      ],
      edges: [
        { id: 'e1', fromNode: 'ev', fromPin: 'exec', toNode: 'n1', toPin: 'exec' },
        { id: 'e2', fromNode: 'n1', fromPin: 'completed', toNode: 'set_ok', toPin: 'exec' },
        { id: 'e3', fromNode: 'n1', fromPin: 'result', toNode: 'set_ok', toPin: 'value' },
        { id: 'e4', fromNode: 'n1', fromPin: 'failed', toNode: 'set_err', toPin: 'exec' },
        { id: 'e5', fromNode: 'n1', fromPin: 'error', toNode: 'set_err', toPin: 'value' },
      ],
    }

    // 1) Read returns null -> Failed pin with explicit error message
    const api1 = makeMockApi({ cloudRead: async () => null })
    createEventGraphLifecycle(graph, api1).onStart?.()
    await flushMicrotasks()
    expect(api1.vars.res).toBeUndefined()
    expect(String(api1.vars.err)).toContain('Steam Cloud read failed: missing.json')

    // 2) Cloud disabled in project settings -> Failed pin with disabled message
    const apiDisabled = makeMockApi({ isCloudEnabled: () => false })
    createEventGraphLifecycle(graph, apiDisabled).onStart?.()
    await flushMicrotasks()
    expect(String(apiDisabled.vars.err)).toContain('Steam Cloud disabled in project settings')

    // 3) Success even with empty string ""
    const apiEmpty = makeMockApi({ cloudRead: async () => '' })
    createEventGraphLifecycle(graph, apiEmpty).onStart?.()
    await flushMicrotasks()
    expect(apiEmpty.vars.res).toBe('')
    expect(apiEmpty.vars.err).toBeUndefined()

    // 4) AOT compiles cleanly and supports all new Steam nodes
    const aotCode = compileEventGraphToScript(graph, 'SteamCloudReadTest')
    expect(aotCode).toContain('api.steam.cloudRead')
    for (const t of [
      'steam.cloudRead', 'steam.cloudDelete', 'steam.listCloudFiles',
      'steam.readStat', 'steam.writeStat', 'steam.clearAchievement',
      'steam.queryAchievement', 'steam.isDlcInstalled',
      'steam.clearRichPresence', 'steam.setLobbyData',
    ]) {
      expect(AOT_SUPPORTED_NODE_TYPES.has(t)).toBe(true)
    }
  })

  it('Event Graph & AOT handle steam.readStat success (including 0) and null error on Failed pin', async () => {
    const statGraph: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        { id: 'ev', type: 'event.start', x: 0, y: 0 },
        { id: 'n1', type: 'steam.readStat', x: 140, y: 0, inputs: { name: 'deaths', floatingPoint: false } },
        { id: 'set_ok', type: 'vars.set', x: 320, y: 0, inputs: { key: 'stat' } },
        { id: 'set_err', type: 'vars.set', x: 320, y: 120, inputs: { key: 'err' } },
      ],
      edges: [
        { id: 'e1', fromNode: 'ev', fromPin: 'exec', toNode: 'n1', toPin: 'exec' },
        { id: 'e2', fromNode: 'n1', fromPin: 'completed', toNode: 'set_ok', toPin: 'exec' },
        { id: 'e3', fromNode: 'n1', fromPin: 'result', toNode: 'set_ok', toPin: 'value' },
        { id: 'e4', fromNode: 'n1', fromPin: 'failed', toNode: 'set_err', toPin: 'exec' },
        { id: 'e5', fromNode: 'n1', fromPin: 'error', toNode: 'set_err', toPin: 'value' },
      ],
    }

    // Numeric 0 is a valid stat -> Completed
    const apiZero = makeMockApi({ readStat: async () => 0 })
    createEventGraphLifecycle(statGraph, apiZero).onStart?.()
    await flushMicrotasks()
    expect(apiZero.vars.stat).toBe(0)
    expect(apiZero.vars.err).toBeUndefined()

    // Null stat -> Failed with explicit error
    const apiFail = makeMockApi({ readStat: async () => null })
    createEventGraphLifecycle(statGraph, apiFail).onStart?.()
    await flushMicrotasks()
    expect(apiFail.vars.stat).toBeUndefined()
    expect(String(apiFail.vars.err)).toContain('Steam stat read failed: deaths')

    const aotCode = compileEventGraphToScript(statGraph, 'SteamStatTest')
    expect(aotCode).toContain('api.steam.readStat')
  })
})
