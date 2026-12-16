import { describe, expect, it, vi } from 'vitest'
import {
  I18nRegistry,
  MINIFORGE_ENGINE_VERSION,
  makeProject,
  migrateProjectToV4,
} from '../../project-schema/src'
import { EngineKernel, SimulationClock } from './architecture'
import { CapabilityManager, detectCapabilities } from './capabilities'
import { PERFORMANCE_PROFILES, applyPerformanceProfile } from './performance'
import { RuntimePluginHost } from './plugins'
import {
  ScriptTimeoutError,
  ScriptWatchdog,
  SecurityViolationError,
  compileSandboxedScript,
  createSandboxPolicy,
  createScopedApi,
  instrumentLoopGuards,
  validateUntrustedScript,
} from './sandbox'
import type { GameAPI, GraphicsAPI } from './types'

describe('Miniforge 4.0 Block I — Project Migration & i18n', () => {
  it('migrates Miniforge 3.x projects non-destructively while preserving version 1 and custom settings', () => {
    const legacy = makeProject('Legacy v3 Game')
    legacy.settings.customFlag = 'keep-me'
    legacy.settings.language = 'ru'

    const migrated = migrateProjectToV4(legacy)
    expect(migrated.version).toBe(1)
    expect(migrated.id).toBe(legacy.id)
    expect(migrated.scenes).toHaveLength(1)
    expect(migrated.settings.customFlag).toBe('keep-me')
    expect(migrated.settings.engineVersion).toBe(MINIFORGE_ENGINE_VERSION)
    expect(migrated.settings.simulation.fixedStepHz).toBe(60)
    expect(migrated.settings.simulation.maxSubSteps).toBe(4)
    expect(migrated.settings.performance.profile).toBe('balanced')
    expect(migrated.settings.security.trustLevel).toBe('trusted')
    expect(migrated.settings.compute.preferredBackend).toBe('auto')
    expect(migrated.settings.xr.enabled).toBe(false)
  })

  it('supports RU/EN localization, interpolation, fallback, and custom dictionaries', () => {
    const i18n = new I18nRegistry('en')
    expect(i18n.t('perf.low')).toContain('Low')
    expect(i18n.t('perf.applied', { profile: 'VR' })).toBe('Performance profile applied: VR')

    i18n.setLocale('ru-RU')
    expect(i18n.getLocale()).toBe('ru')
    expect(i18n.t('perf.low')).toContain('Низкий')
    expect(i18n.t('edu.progress', { done: 3, total: 5 })).toBe('Прогресс: 3/5')

    i18n.registerMessages('ru', { 'custom.greeting': 'Привет, {name}!' })
    expect(i18n.t('custom.greeting', { name: 'Инженер' })).toBe('Привет, Инженер!')
    // Missing key falls back cleanly to key name
    expect(i18n.t('nonexistent.key')).toBe('nonexistent.key')
  })
})

describe('Miniforge 4.0 Block I — SimulationClock & EngineKernel', () => {
  it('decouples fixed-timestep physics from variable render framerate and clamps spiral-of-death', () => {
    const clock = new SimulationClock({ fixedStepHz: 60, maxSubSteps: 4, timeScale: 1 })
    const fixedSteps: number[] = []
    const renders: Array<{ dt: number; alpha: number }> = []

    // 1/30s frame => exactly 2 fixed steps at 60Hz
    const res1 = clock.advance(
      1 / 30,
      (dt) => fixedSteps.push(dt),
      (dt, alpha) => renders.push({ dt, alpha }),
    )
    expect(res1.subSteps).toBe(2)
    expect(fixedSteps).toHaveLength(2)
    expect(fixedSteps[0]).toBeCloseTo(1 / 60, 6)
    expect(renders).toHaveLength(1)

    // Huge lag spike (0.5s) clamped to maxSubSteps=4
    const res2 = clock.advance(0.5, (dt) => fixedSteps.push(dt))
    expect(res2.subSteps).toBe(4)
  })

  it('supports pause, resume, timeScale, and deterministic stepOnce while paused', () => {
    const clock = new SimulationClock({ fixedStepHz: 50 })
    let steps = 0
    clock.pause()
    const rPaused = clock.advance(0.1, () => steps++)
    expect(rPaused.subSteps).toBe(0)
    expect(steps).toBe(0)

    const simTime = clock.stepOnce(() => steps++)
    expect(steps).toBe(1)
    expect(simTime).toBeCloseTo(0.02, 6)

    clock.resume()
    clock.setTimeScale(2)
    const rFast = clock.advance(0.02, () => steps++)
    expect(rFast.subSteps).toBe(2)
    expect(steps).toBe(3)
  })

  it('coordinates logical subsystems in EngineKernel lifecycle', async () => {
    const kernel = new EngineKernel({ fixedStepHz: 60 })
    const events: string[] = []
    kernel.register({
      id: 'physics',
      name: 'Physics Backend',
      init: () => { events.push('init:physics') },
      onFixedUpdate: (_dt, idx) => { events.push(`fixed:physics:${idx}`) },
      dispose: () => { events.push('dispose:physics') },
    })
    kernel.register({
      id: 'graphics',
      name: 'Graphics Backend',
      init: () => { events.push('init:graphics') },
      onRender: () => { events.push('render:graphics') },
      dispose: () => { events.push('dispose:graphics') },
    })

    await kernel.initAll()
    expect(kernel.list().map((s) => s.id)).toEqual(['physics', 'graphics'])

    const tick = kernel.tick(1 / 60)
    expect(tick.subSteps).toBe(1)
    expect(events).toEqual([
      'init:physics',
      'init:graphics',
      'fixed:physics:1',
      'render:graphics',
    ])

    kernel.disposeAll()
    expect(events.slice(-2)).toEqual(['dispose:graphics', 'dispose:physics'])
    expect(kernel.list()).toHaveLength(0)
  })
})

describe('Miniforge 4.0 Block I — CapabilityManager', () => {
  it('selects WebGPU and High profile on capable desktop hardware', async () => {
    const mgr = new CapabilityManager()
    const caps = await mgr.probe({
      navigator: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        hardwareConcurrency: 16,
        deviceMemory: 16,
        maxTouchPoints: 0,
        getGamepads: () => [],
        gpu: {
          requestAdapter: async () => ({
            features: new Set(['shader-f16']),
            limits: { maxStorageBufferBindingSize: 134217728, maxComputeWorkgroupsPerDimension: 65535 },
            info: { description: 'NVIDIA GeForce RTX 4070' },
          }),
        },
        xr: { isSessionSupported: async () => false },
      },
      window: { devicePixelRatio: 1, innerWidth: 1920, crossOriginIsolated: true },
      document: {
        createElement: () => ({
          getContext: (kind: string) =>
            kind === 'webgl2'
              ? {
                  getSupportedExtensions: () => ['EXT_color_buffer_float'],
                  getParameter: () => 16384,
                  MAX_TEXTURE_SIZE: 0x0d33,
                }
              : null,
        }),
      },
      WebAssembly: { instantiate: () => {}, validate: () => true },
      SharedArrayBuffer: ArrayBuffer,
      Worker: function MockWorker() {},
    })

    expect(caps.webgpu.supported).toBe(true)
    expect(caps.webgpu.computePipelines).toBe(true)
    expect(caps.webgl2.supported).toBe(true)
    expect(caps.wasm.simd).toBe(true)
    expect(caps.wasm.threads).toBe(true)
    expect(mgr.selectComputeBackend(caps, 'auto')).toBe('webgpu')
    expect(mgr.selectGraphicsMode(caps, false)).toBe('webgl2')
    expect(mgr.selectGraphicsMode(caps, true)).toBe('webgpu')
    expect(mgr.recommendPerformanceProfile(caps)).toBe('high')
  })

  it('selects VR profile on WebXR headsets and Low + CPU fallback on mobile', async () => {
    const mgr = new CapabilityManager()
    const vrCaps = await detectCapabilities({
      navigator: {
        userAgent: 'Mozilla/5.0 (Linux; Android 12; Quest 3)',
        hardwareConcurrency: 8,
        deviceMemory: 8,
        xr: { isSessionSupported: async (mode: string) => mode === 'immersive-vr' },
      },
      window: { devicePixelRatio: 1.5, innerWidth: 1832 },
      document: undefined,
      WebAssembly: { instantiate: () => {}, validate: () => false },
      Worker: function MockWorker() {},
    })
    expect(vrCaps.webxr.immersiveVr).toBe(true)
    expect(mgr.recommendPerformanceProfile(vrCaps, true)).toBe('vr')
    expect(mgr.recommendPerformanceProfile(vrCaps, false)).toBe('low')
    expect(mgr.selectComputeBackend(vrCaps, 'auto')).toBe('cpu-worker')

    const noWorkerCaps = await detectCapabilities({
      navigator: { userAgent: 'iPhone Mobile', hardwareConcurrency: 4, deviceMemory: 4, maxTouchPoints: 5 },
      window: { devicePixelRatio: 2, innerWidth: 390 },
      document: undefined,
      Worker: undefined,
    })
    expect(mgr.selectComputeBackend(noWorkerCaps, 'auto')).toBe('cpu-sync')
    expect(mgr.recommendPerformanceProfile(noWorkerCaps)).toBe('low')
  })
})

describe('Miniforge 4.0 Block I — Security Sandbox & Plugin Isolation', () => {
  it('blocks forbidden globals and escape patterns in untrusted scripts', () => {
    expect(validateUntrustedScript('const x = 1 + 2; // window.alert is ok in comment').ok).toBe(true)
    expect(validateUntrustedScript('const s = "fetch()";').ok).toBe(true)

    const bad1 = validateUntrustedScript('window.location = "https://evil.test"')
    expect(bad1.ok).toBe(false)
    expect(bad1.violations.some((v) => v.includes('window'))).toBe(true)

    const bad2 = validateUntrustedScript('const f = ({})["constructor"]("return process")()')
    expect(bad2.ok).toBe(false)

    const bad3 = validateUntrustedScript('eval("1+1"); fetch("https://example.com")')
    expect(bad3.ok).toBe(false)
  })

  it('terminates infinite loops via loop guard instrumentation', () => {
    const policy = createSandboxPolicy({ trustLevel: 'untrusted', maxLoopIterations: 1500 }, 'student-script')
    const guarded = instrumentLoopGuards('while (true) { }', 1500)
    expect(guarded).toContain('__mfLoopCount')

    const runner = compileSandboxedScript('while (true) { }', policy, ['exports'])
    expect(() => runner({})).toThrow(ScriptTimeoutError)
  })

  it('enforces capability permissions on GameAPI via createScopedApi', () => {
    const mockApi = {
      net: { connect: vi.fn() },
      steam: { unlockAchievement: vi.fn() },
      save: { set: vi.fn(), get: vi.fn() },
      audio: { play: vi.fn() },
    } as unknown as GameAPI

    const violations: SecurityViolationError[] = []
    const policy = createSandboxPolicy(
      { trustLevel: 'untrusted', allowedPermissions: ['audio', 'scene.read'] },
      'edu-lab-1',
    )
    const scoped = createScopedApi(mockApi, policy, (e) => violations.push(e))

    // Allowed
    scoped.audio.play('click')
    expect(mockApi.audio.play).toHaveBeenCalledWith('click')

    // Denied
    expect(() => scoped.net.connect()).toThrow(SecurityViolationError)
    expect(() => scoped.steam.unlockAchievement('a1')).toThrow(SecurityViolationError)
    expect(() => scoped.save.set('k', 1)).toThrow(SecurityViolationError)
    expect(violations).toHaveLength(3)
    expect(violations[0].permission).toBe('network')
    expect(violations[1].permission).toBe('steam')
    expect(violations[2].permission).toBe('storage')
  })

  it('blocks edu.completeTask, engine.setTimeScale, and performance.applyProfile in untrusted sandbox', () => {
    const mockApi = {
      edu: {
        completeTask: vi.fn(() => true),
        getProgress: vi.fn(() => null),
      },
      engine: {
        setTimeScale: vi.fn(),
        setFixedStepHz: vi.fn(),
        listSubsystems: vi.fn(() => []),
      },
      performance: {
        applyProfile: vi.fn(),
        getProfile: vi.fn(() => 'medium'),
      },
    } as unknown as GameAPI

    const violations: SecurityViolationError[] = []
    const policy = createSandboxPolicy(
      { trustLevel: 'untrusted', allowedPermissions: ['scene.read'] },
      'student-script',
    )
    const scoped = createScopedApi(mockApi, policy, (e) => violations.push(e))

    // Read-only methods still work
    expect(scoped.edu?.getProgress()).toBeNull()
    expect(scoped.engine?.listSubsystems()).toEqual([])
    expect(scoped.performance?.getProfile()).toBe('medium')

    // Mutating / grading-bypass methods are blocked
    expect(() => scoped.edu?.completeTask('t1')).toThrow(SecurityViolationError)
    expect(() => scoped.engine?.setTimeScale(10)).toThrow(SecurityViolationError)
    expect(() => scoped.engine?.setFixedStepHz(120)).toThrow(SecurityViolationError)
    expect(() => scoped.performance?.applyProfile('low')).toThrow(SecurityViolationError)
    expect(violations).toHaveLength(4)
  })


  it('quarantines misbehaving scripts in ScriptWatchdog', () => {
    const wd = new ScriptWatchdog(2)
    expect(() =>
      wd.run('hang-script', 50, () => {
        throw new ScriptTimeoutError('hang-script', 1000, 'loop-limit')
      }),
    ).toThrow(ScriptTimeoutError)
    expect(wd.isQuarantined('hang-script')).toBe(true)

    const skipped = vi.fn()
    wd.run('hang-script', 50, skipped)
    expect(skipped).not.toHaveBeenCalled()
  })

  it('enforces untrusted plugin policy in RuntimePluginHost', () => {
    const project = makeProject('Untrusted Edu Project')
    project.settings.security = {
      trustLevel: 'untrusted',
      allowUntrustedPlugins: false,
      allowedPermissions: ['scene.read'],
    }
    project.assets.push({
      id: 'plg-1',
      name: 'Student Plugin',
      type: 'plugin',
      data: JSON.stringify({
        id: 'plg-1',
        name: 'Student Plugin',
        version: '1.0.0',
        enabled: true,
        code: 'exports.registerRuntime = function(ctx) { ctx.onGameStart(function(api){ api.net.connect(); }); };',
      }),
      properties: {},
    })

    // 1. Blocked completely when allowUntrustedPlugins is false
    const hostBlocked = new RuntimePluginHost(project)
    expect(hostBlocked.getSecurityReport().blockedPlugins).toHaveLength(1)
    expect(hostBlocked.getSecurityReport().loadedPlugins).toHaveLength(0)

    // 2. Loaded in sandboxed mode when allowUntrustedPlugins is true, but api.net.connect() is denied at runtime
    project.settings.security.allowUntrustedPlugins = true
    const hostSandboxed = new RuntimePluginHost(project)
    expect(hostSandboxed.getSecurityReport().loadedPlugins).toHaveLength(1)
    const netConnect = vi.fn()
    hostSandboxed.start({ net: { connect: netConnect } } as unknown as GameAPI)
    expect(netConnect).not.toHaveBeenCalled()
  })
})

describe('Miniforge 4.0 Block I — Performance Profiles', () => {
  it('applies Low, Balanced, High, and VR profiles to GraphicsAPI', () => {
    for (const id of ['low', 'balanced', 'high', 'vr'] as const) {
      const gfx: Partial<GraphicsAPI> = {
        setResolutionScale: vi.fn(),
        setRenderQuality: vi.fn(),
        setShadows: vi.fn(),
        setReflections: vi.fn(),
        setPostProcess: vi.fn(),
        setCullDistance: vi.fn(),
        setOptimization: vi.fn(),
      }
      const spec = applyPerformanceProfile(id, gfx)
      expect(spec.id).toBe(id)
      expect(gfx.setResolutionScale).toHaveBeenCalledWith(PERFORMANCE_PROFILES[id].resolutionScale)
      expect(gfx.setRenderQuality).toHaveBeenCalledWith({
        anisotropy: PERFORMANCE_PROFILES[id].anisotropy,
        mipmaps: PERFORMANCE_PROFILES[id].mipmaps,
        frustumCulling: true,
        sortTransparent: PERFORMANCE_PROFILES[id].renderQuality !== 'low',
      })
      expect(gfx.setShadows).toHaveBeenCalledWith(PERFORMANCE_PROFILES[id].shadows, PERFORMANCE_PROFILES[id].shadowRange)
      expect(gfx.setReflections).toHaveBeenCalledWith(PERFORMANCE_PROFILES[id].reflectionMode)
      expect(gfx.setPostProcess).toHaveBeenCalled()
      expect(gfx.setCullDistance).toHaveBeenCalledWith(PERFORMANCE_PROFILES[id].cullDistance)
      expect(gfx.setOptimization).toHaveBeenCalled()
    }
  })
})
