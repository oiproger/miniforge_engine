import {
  parseComputeAsset,
  type Asset,
  type ComputeAssetBufferDef,
  type ComputeShaderAsset,
  type SecuritySettings,
} from '../../../project-schema/src'
import { compileSandboxedScript, createSandboxPolicy, ScriptWatchdog } from '../sandbox'
import type { ComputeBackend, ComputeBufferHandle, ComputePipelineHandle, ComputeProfileSample } from './types'

export interface ComputeAssetRunResult {
  assetId: string
  assetName: string
  backend: ComputeBackend['kind']
  passes: number
  durationMs: number
  stepCount: number
  uniforms: Record<string, number>
}

interface CompiledComputeAsset {
  assetId: string
  assetName: string
  spec: ComputeShaderAsset
  pipeline: ComputePipelineHandle
  buffers: Map<number, ComputeBufferHandle>
  uniforms: Record<string, number>
  stepCount: number
}

export function createInitialBufferData(
  def: ComputeAssetBufferDef,
  gridSize: [number, number, number] = [16, 16, 16],
): Float32Array {
  const totalFloats = Math.max(4, Math.floor(def.count) * Math.max(1, Math.floor(def.stride)))
  const arr = new Float32Array(totalFloats)

  if (def.initMode === 'zeros') {
    return arr
  }
  if (def.initMode === 'ramp') {
    for (let i = 0; i < totalFloats; i++) arr[i] = i / Math.max(1, totalFloats - 1)
    return arr
  }
  if (def.initMode === 'particles3d') {
    const n = Math.floor(totalFloats / 4)
    // Deterministic 3D spherical shell / Fibonacci lattice distribution
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / Math.max(1, n)
      const y = 1 - 2 * t
      const radAtY = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = golden * i
      const shellR = 0.45 + 0.55 * ((i % 7) / 6)
      arr[i * 4 + 0] = Math.cos(theta) * radAtY * shellR
      arr[i * 4 + 1] = y * shellR
      arr[i * 4 + 2] = Math.sin(theta) * radAtY * shellR
      arr[i * 4 + 3] = 0.5 + (i % 4) * 0.25
    }
    return arr
  }
  if (def.initMode === 'volume3d') {
    const [w, h, d] = gridSize
    const cx = w * 0.5, cy = h * 0.5, cz = d * 0.5
    const r2 = Math.max(2, Math.min(w, h, d) * 0.22) ** 2
    for (let z = 0; z < d; z++) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (z * h + y) * w + x
          if (idx >= totalFloats) continue
          const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2
          arr[idx] = d2 <= r2 ? 1.0 : 0.0
        }
      }
    }
    return arr
  }
  if (def.initMode === 'heat2d' || def.initMode === 'wave2d') {
    const [w, h] = gridSize
    const cx = w * 0.5, cy = h * 0.5
    const r2 = Math.max(4, Math.min(w, h) * 0.14) ** 2
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (idx >= totalFloats) continue
        const d2 = (x - cx) ** 2 + (y - cy) ** 2
        arr[idx] = def.initMode === 'heat2d' ? (d2 <= r2 ? 1.0 : 0.0) : (d2 <= r2 ? Math.exp(-d2 / (r2 * 0.45)) : 0.0)
      }
    }
    return arr
  }
  return arr
}

/**
 * Compiles, caches, and executes user-authored `asset.type === 'compute'` assets
 * across both WebGPU (WGSL) and sandboxed CPU fallback kernels.
 */
export class ComputeAssetRunner {
  private assets = new Map<string, Asset>()
  private nameToId = new Map<string, string>()
  private compiled = new Map<string, CompiledComputeAsset>()
  private watchdog = new ScriptWatchdog(5)
  private security?: Partial<SecuritySettings>

  constructor(
    private readonly getBackend: () => ComputeBackend,
    private readonly ensureInit: () => Promise<void>,
    projectAssets: Asset[] = [],
    security?: Partial<SecuritySettings>,
  ) {
    this.security = security
    this.registerAssets(projectAssets)
  }

  registerAssets(projectAssets: Asset[]): void {
    for (const a of projectAssets) {
      if (a.type !== 'compute') continue
      this.assets.set(a.id, a)
      this.nameToId.set(a.name, a.id)
      this.nameToId.set(a.name.replace(/\.wgsl$/i, ''), a.id)
    }
  }

  listAssets(): Array<{ id: string; name: string; dimension: string }> {
    const out: Array<{ id: string; name: string; dimension: string }> = []
    for (const a of this.assets.values()) {
      out.push({ id: a.id, name: a.name, dimension: String(a.properties?.dimension || '3d') })
    }
    return out
  }

  resolveAsset(idOrName: string): Asset | undefined {
    if (this.assets.has(idOrName)) return this.assets.get(idOrName)
    const id = this.nameToId.get(idOrName)
    return id ? this.assets.get(id) : undefined
  }

  private async ensureCompiled(idOrName: string): Promise<CompiledComputeAsset> {
    await this.ensureInit()
    const asset = this.resolveAsset(idOrName)
    if (!asset) {
      throw new Error(`[Miniforge Compute] Compute asset not found: "${idOrName}"`)
    }
    const existing = this.compiled.get(asset.id)
    if (existing) return existing

    const spec = parseComputeAsset(asset.data)
    const backend = this.getBackend()
    const gridSize: [number, number, number] = spec.gridSize ?? [16, 16, 16]
    const buffers = new Map<number, ComputeBufferHandle>()

    for (const def of spec.buffers) {
      const initData = createInitialBufferData(def, gridSize)
      const handle = backend.createBuffer({
        label: `${asset.name}:${def.name}`,
        size: initData.byteLength,
        usage: def.usage,
        initialData: initData,
      })
      buffers.set(def.binding, handle)
    }

    const policy = createSandboxPolicy(this.security, `compute:${asset.id}`)
    const compiledCpuFn = compileSandboxedScript(spec.cpuCode, policy, [
      'buffers',
      'uniforms',
      'workgroups',
      'gridSize',
    ])

    const uniforms: Record<string, number> = { ...spec.uniforms }
    const pipeline = await backend.createPipeline({
      label: asset.name,
      wgsl: spec.wgsl,
      entryPoint: spec.entryPoint,
      cpuKernel: ({ buffers: boundViews, workgroups }) => {
        this.watchdog.run(policy.sourceId, Math.max(policy.maxHookMs, 250), () => {
          compiledCpuFn(boundViews, uniforms, workgroups, gridSize)
        })
      },
    })

    const entry: CompiledComputeAsset = {
      assetId: asset.id,
      assetName: asset.name,
      spec,
      pipeline,
      buffers,
      uniforms,
      stepCount: 0,
    }
    this.compiled.set(asset.id, entry)
    return entry
  }

  private packUniforms(entry: CompiledComputeAsset): Float32Array {
    const values = Object.values(entry.uniforms)
    const len = Math.max(4, Math.ceil(values.length / 4) * 4)
    const arr = new Float32Array(len)
    for (let i = 0; i < values.length; i++) arr[i] = Number(values[i]) || 0
    return arr
  }

  async runAsset(
    idOrName: string,
    uniformsOverride?: Record<string, number>,
    passes = 1,
  ): Promise<ComputeAssetRunResult> {
    const entry = await this.ensureCompiled(idOrName)
    if (uniformsOverride) {
      for (const [k, v] of Object.entries(uniformsOverride)) {
        if (Number.isFinite(v)) entry.uniforms[k] = v
      }
    }

    const backend = this.getBackend()
    // Sync uniform buffer (binding 0 if usage === 'uniform')
    for (const def of entry.spec.buffers) {
      if (def.usage === 'uniform') {
        const h = entry.buffers.get(def.binding)
        if (h) backend.writeBuffer(h, this.packUniforms(entry))
      }
    }

    const bindings = Array.from(entry.buffers.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([binding, buffer]) => ({ binding, buffer }))

    const passCount = Math.max(1, Math.min(64, Math.floor(passes || 1)))
    const dispatchPasses = Array.from({ length: passCount }, () => ({
      pipeline: entry.pipeline,
      bindings,
      workgroups: entry.spec.dispatchSize,
      params: entry.uniforms,
    }))

    const sample: ComputeProfileSample = await backend.dispatchPasses(dispatchPasses, `asset:${entry.assetName}`)
    entry.stepCount += passCount

    return {
      assetId: entry.assetId,
      assetName: entry.assetName,
      backend: sample.backend,
      passes: passCount,
      durationMs: sample.durationMs,
      stepCount: entry.stepCount,
      uniforms: { ...entry.uniforms },
    }
  }

  async setUniform(idOrName: string, name: string, value: number): Promise<void> {
    const entry = await this.ensureCompiled(idOrName)
    if (Number.isFinite(value)) entry.uniforms[name] = value
  }

  async getUniform(idOrName: string, name: string): Promise<number | undefined> {
    const entry = await this.ensureCompiled(idOrName)
    return entry.uniforms[name]
  }

  async readBuffer(idOrName: string, binding = 1): Promise<Float32Array> {
    const entry = await this.ensureCompiled(idOrName)
    const buf = entry.buffers.get(binding)
    if (!buf) throw new Error(`[Miniforge Compute] Buffer binding ${binding} not found in "${entry.assetName}"`)
    return this.getBackend().readFloat32(buf)
  }

  async writeBuffer(idOrName: string, binding: number, data: ArrayBufferView): Promise<void> {
    const entry = await this.ensureCompiled(idOrName)
    const buf = entry.buffers.get(binding)
    if (!buf) throw new Error(`[Miniforge Compute] Buffer binding ${binding} not found in "${entry.assetName}"`)
    this.getBackend().writeBuffer(buf, data)
  }

  async resetAsset(idOrName: string): Promise<void> {
    const entry = await this.ensureCompiled(idOrName)
    const backend = this.getBackend()
    const gridSize: [number, number, number] = entry.spec.gridSize ?? [16, 16, 16]
    for (const def of entry.spec.buffers) {
      const h = entry.buffers.get(def.binding)
      if (h) {
        backend.writeBuffer(h, createInitialBufferData(def, gridSize))
      }
    }
    entry.stepCount = 0
  }

  getSpec(idOrName: string): ComputeShaderAsset | undefined {
    const a = this.resolveAsset(idOrName)
    if (!a) return undefined
    try {
      return parseComputeAsset(a.data)
    } catch {
      return undefined
    }
  }

  dispose(): void {
    const backend = this.getBackend()
    for (const entry of this.compiled.values()) {
      for (const buf of entry.buffers.values()) {
        backend.disposeBuffer(buf)
      }
    }
    this.compiled.clear()
    this.watchdog.reset()
  }
}
