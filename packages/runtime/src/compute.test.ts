import {
  makeComputeAsset,
  makeEntity,
  parseComputeAsset,
  serializeComputeAsset,
  validateProject,
  makeProject,
  type EventGraphData,
} from '../../project-schema/src'
import { createEventGraphLifecycle } from './eventGraph'
import { describe, expect, it, vi } from 'vitest'
import {
  ComputeEngine,
  CpuComputeBackend,
  HEAT2D_WGSL,
  NBODY_WGSL,
  WAVE2D_WGSL,
  WebGPUComputeBackend,
} from './compute'
import { EngineKernel } from './architecture'

/**
 * In-memory mock of WebGPU GPUDevice that executes storage/uniform writes,
 * multi-pass dispatches, staging buffer copies, and mapAsync readback.
 */
function createMockWebGPUEnv() {
  const buffers = new Map<number, Uint8Array>()
  let nextBufId = 1
  const dispatchCalls: Array<{ x: number; y: number; z: number }> = []
  let shaderCompilations = 0

  const device = {
    createBuffer: vi.fn((desc: { size: number; usage: number; label?: string }) => {
      const id = nextBufId++
      const mem = new Uint8Array(desc.size)
      buffers.set(id, mem)
      return {
        _id: id,
        size: desc.size,
        mapAsync: vi.fn(async () => {}),
        getMappedRange: vi.fn((offset = 0, size = desc.size) => mem.buffer.slice(offset, offset + size)),
        unmap: vi.fn(),
        destroy: vi.fn(),
      }
    }),
    createShaderModule: vi.fn((desc: { code: string }) => {
      shaderCompilations++
      return {
        code: desc.code,
        getCompilationInfo: async () => ({ messages: [] }),
      }
    }),
    createComputePipelineAsync: vi.fn(async () => ({
      getBindGroupLayout: () => ({ _layout: 0 }),
    })),
    createBindGroup: vi.fn((desc: { entries: any[] }) => ({ entries: desc.entries })),
    createCommandEncoder: vi.fn(() => {
      const ops: Array<() => void> = []
      return {
        beginComputePass: () => {
          let activeBindGroup: any = null
          return {
            setPipeline: () => {},
            setBindGroup: (_idx: number, bg: any) => {
              activeBindGroup = bg
            },
            dispatchWorkgroups: (x: number, y = 1, z = 1) => {
              ops.push(() => {
                dispatchCalls.push({ x, y, z })
                // Simulate a simple GPU pass: copy binding 0 -> binding 1 and double each float
                if (activeBindGroup?.entries?.length >= 2) {
                  const srcMem = buffers.get(activeBindGroup.entries[0].resource.buffer._id)
                  const dstMem = buffers.get(activeBindGroup.entries[1].resource.buffer._id)
                  if (srcMem && dstMem) {
                    const srcF = new Float32Array(srcMem.buffer)
                    const dstF = new Float32Array(dstMem.buffer)
                    for (let i = 0; i < Math.min(srcF.length, dstF.length); i++) {
                      dstF[i] = srcF[i] * 2
                    }
                  }
                }
              })
            },
            end: () => {},
          }
        },
        copyBufferToBuffer: (src: any, srcOff: number, dst: any, dstOff: number, size: number) => {
          ops.push(() => {
            const s = buffers.get(src._id)
            const d = buffers.get(dst._id)
            if (s && d) d.set(s.subarray(srcOff, srcOff + size), dstOff)
          })
        },
        finish: () => ({ ops }),
      }
    }),
    queue: {
      writeBuffer: vi.fn((buf: any, offset: number, data: Uint8Array) => {
        const mem = buffers.get(buf._id)
        if (mem) mem.set(data, offset)
      }),
      submit: vi.fn((cmdBufs: Array<{ ops: Array<() => void> }>) => {
        for (const cb of cmdBufs) {
          for (const op of cb.ops) op()
        }
      }),
      onSubmittedWorkDone: vi.fn(async () => {}),
    },
    destroy: vi.fn(),
  }

  return {
    gpu: {
      requestAdapter: vi.fn(async () => ({
        features: new Set<string>(),
        limits: { maxStorageBufferBindingSize: 134217728, maxComputeWorkgroupsPerDimension: 65535 },
        requestDevice: async () => device,
      })),
    },
    device,
    dispatchCalls,
    getShaderCompilations: () => shaderCompilations,
  }
}

describe('Miniforge 4.0 Block II — WebGPU Compute Backend', () => {
  it('compiles WGSL, runs multi-pass compute dispatches, synchronizes, and reads back results', async () => {
    const mock = createMockWebGPUEnv()
    const backend = new WebGPUComputeBackend({ gpu: mock.gpu })
    expect(backend.isAvailable).toBe(true)
    expect(await backend.init()).toBe(true)

    const bufA = backend.createBuffer({
      label: 'input',
      size: 16,
      usage: 'storage',
      initialData: new Float32Array([1, 2, 3, 4]),
    })
    const bufB = backend.createBuffer({ label: 'mid', size: 16, usage: 'storage' })
    const bufC = backend.createBuffer({ label: 'out', size: 16, usage: 'storage' })

    const pipe = await backend.createPipeline({
      label: 'double',
      wgsl: '@compute @workgroup_size(4) fn main() {}',
      cpuKernel: () => {},
    })

    // Two sequential passes: A -> B (*2), then B -> C (*2) => total *4
    const sample = await backend.dispatchPasses(
      [
        {
          pipeline: pipe,
          bindings: [
            { binding: 0, buffer: bufA },
            { binding: 1, buffer: bufB },
          ],
          workgroups: [1, 1, 1],
        },
        {
          pipeline: pipe,
          bindings: [
            { binding: 0, buffer: bufB },
            { binding: 1, buffer: bufC },
          ],
          workgroups: [1, 1, 1],
        },
      ],
      'two-pass-double',
    )

    expect(sample.backend).toBe('webgpu')
    expect(sample.passes).toBe(2)
    expect(mock.getShaderCompilations()).toBe(1)
    expect(mock.dispatchCalls).toHaveLength(2)

    const out = await backend.readFloat32(bufC)
    expect(Array.from(out)).toEqual([4, 8, 12, 16])

    backend.dispose()
    expect(mock.device.destroy).toHaveBeenCalled()
  })
})

describe('Miniforge 4.0 Block II — ComputeEngine Auto-Fallback & Kernel Integration', () => {
  it('selects WebGPU when available and falls back to CPU when unavailable', async () => {
    const mock = createMockWebGPUEnv()
    const gpuEngine = new ComputeEngine({ preferredBackend: 'auto', webgpuEnv: { gpu: mock.gpu } })
    expect(await gpuEngine.init()).toBe('webgpu')
    gpuEngine.dispose()

    const cpuEngine = new ComputeEngine({ preferredBackend: 'cpu-sync', enableProfiling: true })
    expect(await cpuEngine.init()).toBe('cpu-sync')

    const kernel = new EngineKernel()
    kernel.register(cpuEngine.asSubsystem())
    await kernel.initAll()
    expect(kernel.list().some((s) => s.id === 'compute' && s.status === 'ready')).toBe(true)

    // Custom multi-pass CPU compute test + profiling
    const a = cpuEngine.createBuffer({ size: 16, usage: 'storage', initialData: new Float32Array([2, 4, 6, 8]) })
    const b = cpuEngine.createBuffer({ size: 16, usage: 'storage' })
    const pipe = await cpuEngine.createPipeline({
      label: 'square',
      wgsl: '// wgsl',
      cpuKernel: ({ buffers }) => {
        const src = buffers.get(0) as Float32Array
        const dst = buffers.get(1) as Float32Array
        for (let i = 0; i < src.length; i++) dst[i] = src[i] * src[i]
      },
    })
    await cpuEngine.dispatchPasses(
      [{ pipeline: pipe, bindings: [{ binding: 0, buffer: a }, { binding: 1, buffer: b }], workgroups: [1, 1, 1] }],
      'square-pass',
    )
    const result = await cpuEngine.readFloat32(b)
    expect(Array.from(result)).toEqual([4, 16, 36, 64])
    expect(cpuEngine.getProfileHistory()).toHaveLength(1)

    kernel.disposeAll()
  })
})

describe('Miniforge 4.0 Block II — Scientific Simulations (Physical Invariants)', () => {
  it('N-Body Gravity attracts symmetric bodies and conserves net momentum', async () => {
    const engine = new ComputeEngine({ preferredBackend: 'cpu-sync' })
    await engine.init()

    const sim = await engine.createSimulation('nbody', {
      count: 2,
      dt: 0.01,
      G: 1.0,
      softening: 0.05,
      initialPositions: new Float32Array([-1, 0, 0, 2, 1, 0, 0, 2]),
      initialVelocities: new Float32Array([0, 0, 0, 0, 0, 0, 0, 0]),
    })

    expect(NBODY_WGSL).toContain('@compute')
    const m1 = await sim.step()
    const m2 = await sim.step()
    const vis = await sim.getVisualData()

    expect(m2.stepCount).toBe(2)
    // Bodies moved toward each other: x0 > -1 and x1 < 1
    expect(vis.data[0]).toBeGreaterThan(-1)
    expect(vis.data[4]).toBeLessThan(1)
    // Symmetric masses => total momentum remains ~0
    expect(m1.summary.momentumMag).toBeCloseTo(0, 3)
    expect(m2.summary.momentumMag).toBeCloseTo(0, 3)
    expect(m2.summary.kineticEnergy).toBeGreaterThan(0)

    sim.dispose()
    engine.dispose()
  })

  it('2D Heat Diffusion spreads heat outward while conserving total thermal energy', async () => {
    const engine = new ComputeEngine({ preferredBackend: 'cpu-sync' })
    await engine.init()
    const sim = await engine.createSimulation('heat2d', { width: 24, height: 24, alpha: 0.2, dt: 1.0 })

    expect(HEAT2D_WGSL).toContain('@compute')
    const m1 = await sim.step()
    let mLast = m1
    for (let i = 0; i < 15; i++) {
      mLast = await sim.step()
    }

    // Peak temperature must decrease as heat diffuses outward
    expect(mLast.summary.maxTemp).toBeLessThan(m1.summary.maxTemp)
    // Total heat conserved under insulated Neumann boundaries
    expect(mLast.summary.totalHeat).toBeCloseTo(m1.summary.totalHeat, 1)
    // Minimum temperature rises above 0 as heat reaches outer cells
    expect(mLast.summary.avgTemp).toBeCloseTo(m1.summary.avgTemp, 3)

    sim.dispose()
    engine.dispose()
  })

  it('2D Wave Field propagates radial impulse stably without divergence', async () => {
    const backend = new CpuComputeBackend('cpu-sync')
    await backend.init()
    const engine = new ComputeEngine({ preferredBackend: 'cpu-sync' })
    await engine.init()
    const sim = await engine.createSimulation('wave2d', { width: 24, height: 24, speed: 0.45, damping: 0.99 })

    expect(WAVE2D_WGSL).toContain('@compute')
    const m1 = await sim.step()
    let mLast = m1
    for (let i = 0; i < 12; i++) {
      mLast = await sim.step()
    }

    expect(Number.isFinite(mLast.summary.maxAmplitude)).toBe(true)
    expect(Number.isFinite(mLast.summary.waveEnergy)).toBe(true)
    expect(mLast.summary.maxAmplitude).toBeGreaterThan(0)
    expect(mLast.summary.maxAmplitude).toBeLessThan(2.0)

    sim.dispose()
    engine.dispose()
    backend.dispose()
  })
})

describe('Miniforge 4.0 Compute Assets, 3D Compute & Event Graph Integration', () => {
  it('validates compute assets across 3D, 2D, and 1D templates', () => {
    const p3d = makeComputeAsset('Vortex 3D', 'particles3d', 'comp-p3d')
    const v3d = makeComputeAsset('Volume 3D', 'volume3d', 'comp-v3d')
    const proj = makeProject('Compute Test')
    proj.assets.push(p3d, v3d)
    expect(() => validateProject(proj)).not.toThrow()
    expect(parseComputeAsset(p3d.data).dimension).toBe('3d')
    expect(parseComputeAsset(v3d.data).wgsl).toContain('@workgroup_size(4, 4, 4)')
  })

  it('executes 3D Particle Vortex compute asset and updates 3D XYZ positions', async () => {
    const asset = makeComputeAsset('Vortex 3D', 'particles3d', 'comp-p3d')
    const engine = new ComputeEngine({ assets: [asset], preferredBackend: 'cpu-sync' })
    await engine.init()

    const before = (await engine.readAssetBuffer('comp-p3d', 1))!.slice()
    const res = await engine.runAsset('Vortex 3D', undefined, 5)
    const after = await engine.readAssetBuffer('comp-p3d', 1)

    expect(res.backend).toBe('cpu-sync')
    expect(after).toBeTruthy()
    expect(after!.length).toBe(before.length)

    let movedCount = 0
    for (let i = 0; i < Math.min(32, before.length / 4); i++) {
      const dx = after![i * 4] - before[i * 4]
      const dy = after![i * 4 + 1] - before[i * 4 + 1]
      const dz = after![i * 4 + 2] - before[i * 4 + 2]
      if (Math.hypot(dx, dy, dz) > 1e-4) movedCount++
    }
    expect(movedCount).toBeGreaterThan(20)
    engine.dispose()
  })

  it('executes 3D Volume Diffusion (16x16x16) and diffuses heat along X, Y, and Z', async () => {
    const asset = makeComputeAsset('Volume 3D', 'volume3d', 'comp-v3d')
    const engine = new ComputeEngine({ assets: [asset], preferredBackend: 'cpu-sync' })
    await engine.init()

    const before = (await engine.readAssetBuffer('comp-v3d', 1))!.slice()
    const idx = (x: number, y: number, z: number) => z * 16 * 16 + y * 16 + x
    const centerBefore = before[idx(8, 8, 8)]
    const zNeighborBefore = before[idx(8, 8, 12)]

    await engine.runAsset('comp-v3d', undefined, 25)
    const after = (await engine.readAssetBuffer('comp-v3d', 1))!

    expect(after[idx(8, 8, 8)]).toBeLessThan(centerBefore)
    expect(after[idx(8, 8, 12)]).toBeGreaterThan(zNeighborBefore)
    engine.dispose()
  })

  it('blocks unsafe globals in compute asset cpuCode under untrusted sandbox mode', async () => {
    const asset = makeComputeAsset('Malicious', 'custom', 'comp-bad')
    const spec = parseComputeAsset(asset.data)
    spec.cpuCode = 'const leaked = window.location.href; buffers[1][0] = leaked.length;'
    asset.data = serializeComputeAsset(spec)

    const engine = new ComputeEngine({
      assets: [asset],
      preferredBackend: 'cpu-sync',
      security: { trustLevel: 'untrusted', maxHookMs: 100 },
    })
    await engine.init()
    await expect(engine.runAsset('comp-bad')).rejects.toThrow()
    engine.dispose()
  })

  it('drives 3D scene entities from a 3D compute asset via Event Graph nodes', async () => {
    const asset = makeComputeAsset('Vortex 3D', 'particles3d', 'comp-p3d')
    const engine = new ComputeEngine({ assets: [asset], preferredBackend: 'cpu-sync' })
    await engine.init()

    const entities = [makeEntity('p1', 'sphere'), makeEntity('p2', 'sphere')]
    entities.forEach((e) => {
      e.properties = { tags: ['compute_particle'] }
    })

    let detectedBackend = ''
    let appliedCount = 0

    const mockApi: any = {
      log: () => {},
      on: () => () => {},
      fire: () => {},
      vars: {},
      worldState: {},
      compute: {
        getBackend: () => {
          detectedBackend = engine.getBackendKind()
          return detectedBackend
        },
        runAsset: (id: string, uniforms?: Record<string, number>, passes?: number) => engine.runAsset(id, uniforms, passes),
        setUniform: (id: string, name: string, value: number) => engine.setAssetUniform(id, name, value),
        getUniform: (id: string, name: string) => engine.getAssetUniform(id, name),
        resetAsset: (id: string) => engine.resetAsset(id),
        applyToScene: async (id: string, opts?: { tag?: string; binding?: number; scale?: number }) => {
          const buf = await engine.readAssetBuffer(id, opts?.binding ?? 1)
          const scale = opts?.scale ?? 4
          if (!buf) return 0
          for (let i = 0; i < entities.length; i++) {
            entities[i].transform.position = [
              buf[i * 4] * scale,
              buf[i * 4 + 1] * scale,
              buf[i * 4 + 2] * scale,
            ]
          }
          appliedCount = entities.length
          return entities.length
        },
      },
    }

    const graph: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        { id: 'n1', type: 'event.start', x: 0, y: 0 },
        { id: 'n_bg', type: 'compute.getBackend', x: 0, y: 100 },
        { id: 'n2', type: 'compute.setUniform', x: 200, y: 0, inputs: { asset: 'comp-p3d', name: 'swirl', value: 2.5 } },
        { id: 'n3', type: 'compute.run', x: 400, y: 0, inputs: { asset: 'comp-p3d', passes: 3 } },
        { id: 'n4', type: 'compute.applyToScene', x: 600, y: 0, inputs: { asset: 'comp-p3d', tag: 'compute_particle', binding: 1, scale: 5 } },
        { id: 'n_log', type: 'var.set', config: { varName: 'backend' }, x: 200, y: 120 },
      ],
      edges: [
        { id: 'e1', fromNode: 'n1', fromPin: 'exec', toNode: 'n2', toPin: 'exec' },
        { id: 'e2', fromNode: 'n2', fromPin: 'completed', toNode: 'n3', toPin: 'exec' },
        { id: 'e3', fromNode: 'n3', fromPin: 'completed', toNode: 'n4', toPin: 'exec' },
        { id: 'e4', fromNode: 'n4', fromPin: 'completed', toNode: 'n_log', toPin: 'exec' },
        { id: 'e5', fromNode: 'n_bg', fromPin: 'backend', toNode: 'n_log', toPin: 'value' },
      ],
    }

    const rt = createEventGraphLifecycle(graph, mockApi, {})
    rt.onStart?.()
    await new Promise((r) => setTimeout(r, 40))

    expect(await engine.getAssetUniform('comp-p3d', 'swirl')).toBe(2.5)
    expect(appliedCount).toBe(2)
    expect(detectedBackend).toBe('cpu-sync')
    expect(Math.hypot(...entities[0].transform.position)).toBeGreaterThan(0.1)
    rt.onDestroy?.()
    engine.dispose()
  })
})
