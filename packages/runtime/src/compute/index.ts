import { MINIFORGE_ENGINE_VERSION, type Asset, type ComputeSettings, type SecuritySettings } from '../../../project-schema/src'
import { ComputeAssetRunner, type ComputeAssetRunResult } from './assetRunner'
import type { EngineSubsystem, EngineSubsystemStatus } from '../architecture'
import { CapabilityManager, type ComputeBackendChoice, type DeviceCapabilities } from '../capabilities'
import { CpuComputeBackend } from './cpuBackend'
import {
  createHeatDiffusionSimulation,
  createNBodySimulation,
  createWaveFieldSimulation,
  type GridSimOptions,
  type NBodyOptions,
  type WaveSimOptions,
} from './simulations'
import type {
  ComputeBackend,
  ComputeBufferDescriptor,
  ComputeBufferHandle,
  ComputeDispatchPass,
  ComputePipelineDescriptor,
  ComputePipelineHandle,
  ComputeProfileSample,
  ScientificSimulation,
  SimulationPresetId,
} from './types'
import { WebGPUComputeBackend, type WebGPUInjectedEnv } from './webgpuBackend'

export * from './types'
export { ComputeAssetRunner, createInitialBufferData } from './assetRunner'
export type { ComputeAssetRunResult } from './assetRunner'
export { WebGPUComputeBackend } from './webgpuBackend'
export { CpuComputeBackend } from './cpuBackend'
export {
  NBODY_WGSL,
  HEAT2D_WGSL,
  WAVE2D_WGSL,
  createNBodySimulation,
  createHeatDiffusionSimulation,
  createWaveFieldSimulation,
} from './simulations'

export interface ComputeEngineOptions {
  preferredBackend?: ComputeSettings['preferredBackend']
  enableProfiling?: boolean
  capabilities?: DeviceCapabilities | null
  webgpuEnv?: WebGPUInjectedEnv
  assets?: Asset[]
  security?: Partial<SecuritySettings>
}

/**
 * Miniforge 4.0 Compute Engine — unified high-performance compute subsystem.
 * Automatically selects WebGPU (WGSL) when available and seamlessly falls back to CPU Worker/Sync.
 */
export class ComputeEngine {
  private backend: ComputeBackend | null = null
  private preferred: ComputeSettings['preferredBackend']
  private profilingEnabled: boolean
  private profileHistory: ComputeProfileSample[] = []
  private status: EngineSubsystemStatus = 'idle'
  private capManager = new CapabilityManager()
  private initialCaps: DeviceCapabilities | null
  private webgpuEnv?: WebGPUInjectedEnv
  private assetRunner: ComputeAssetRunner

  constructor(options: ComputeEngineOptions = {}) {
    this.preferred = options.preferredBackend ?? 'auto'
    this.profilingEnabled = Boolean(options.enableProfiling)
    this.initialCaps = options.capabilities ?? null
    this.webgpuEnv = options.webgpuEnv
    this.assetRunner = new ComputeAssetRunner(
      () => this.ensureBackend(),
      async () => { if (!this.backend) await this.init() },
      options.assets ?? [],
      options.security,
    )
  }

  getBackendKind(): ComputeBackendChoice {
    return this.backend?.kind ?? 'cpu-sync'
  }

  getStatus(): EngineSubsystemStatus {
    return this.status
  }

  async init(): Promise<ComputeBackendChoice> {
    if (this.backend && this.status === 'ready') return this.backend.kind

    const caps = this.initialCaps ?? (await this.capManager.probe(this.webgpuEnv ? { navigator: this.webgpuEnv } : undefined))
    const chosen = this.capManager.selectComputeBackend(caps, this.preferred)

    if (chosen === 'webgpu') {
      const gpuBackend = new WebGPUComputeBackend(this.webgpuEnv)
      const ok = await gpuBackend.init()
      if (ok) {
        this.backend = gpuBackend
        this.status = 'ready'
        return 'webgpu'
      }
    }

    const fallbackKind: 'cpu-worker' | 'cpu-sync' =
      chosen === 'cpu-worker' || (chosen === 'webgpu' && caps.hardware.workerSupported)
        ? 'cpu-worker'
        : 'cpu-sync'
    const cpu = new CpuComputeBackend(fallbackKind)
    await cpu.init()
    this.backend = cpu
    this.status = 'ready'
    return cpu.kind
  }

  private ensureBackend(): ComputeBackend {
    if (!this.backend) {
      // Lazy sync fallback if caller invokes createBuffer before await init()
      const cpu = new CpuComputeBackend('cpu-sync')
      this.backend = cpu
      this.status = 'ready'
    }
    return this.backend
  }

  createBuffer(desc: ComputeBufferDescriptor): ComputeBufferHandle {
    return this.ensureBackend().createBuffer(desc)
  }

  writeBuffer(handle: ComputeBufferHandle, data: ArrayBufferView, byteOffset = 0): void {
    this.ensureBackend().writeBuffer(handle, data, byteOffset)
  }

  async createPipeline(desc: ComputePipelineDescriptor): Promise<ComputePipelineHandle> {
    if (!this.backend) await this.init()
    return this.ensureBackend().createPipeline(desc)
  }

  async dispatchPasses(passes: ComputeDispatchPass[], label?: string): Promise<ComputeProfileSample> {
    if (!this.backend) await this.init()
    const sample = await this.ensureBackend().dispatchPasses(passes, label)
    if (this.profilingEnabled) {
      this.profileHistory.push(sample)
      if (this.profileHistory.length > 200) this.profileHistory.shift()
    }
    return sample
  }

  async readBuffer(handle: ComputeBufferHandle): Promise<Uint8Array> {
    return this.ensureBackend().readBuffer(handle)
  }

  async readFloat32(handle: ComputeBufferHandle): Promise<Float32Array> {
    return this.ensureBackend().readFloat32(handle)
  }

  disposeBuffer(handle: ComputeBufferHandle): void {
    this.ensureBackend().disposeBuffer(handle)
  }

  getProfileHistory(): ComputeProfileSample[] {
    return [...this.profileHistory]
  }

  clearProfileHistory(): void {
    this.profileHistory = []
  }

  async createSimulation(
    preset: SimulationPresetId,
    options?: NBodyOptions | GridSimOptions | WaveSimOptions,
  ): Promise<ScientificSimulation> {
    if (!this.backend) await this.init()
    const be = this.ensureBackend()
    let sim: ScientificSimulation
    if (preset === 'nbody') {
      sim = createNBodySimulation(be, options as NBodyOptions)
    } else if (preset === 'heat2d') {
      sim = createHeatDiffusionSimulation(be, options as GridSimOptions)
    } else {
      sim = createWaveFieldSimulation(be, options as WaveSimOptions)
    }
    await sim.init()
    return sim
  }

  registerAssets(assets: Asset[]): void {
    this.assetRunner.registerAssets(assets)
  }

  listAssets(): Array<{ id: string; name: string; dimension: string }> {
    return this.assetRunner.listAssets()
  }

  runAsset(
    idOrName: string,
    uniformsOverride?: Record<string, number>,
    passes = 1,
  ): Promise<ComputeAssetRunResult> {
    return this.assetRunner.runAsset(idOrName, uniformsOverride, passes)
  }

  setAssetUniform(idOrName: string, name: string, value: number): Promise<void> {
    return this.assetRunner.setUniform(idOrName, name, value)
  }

  getAssetUniform(idOrName: string, name: string): Promise<number | undefined> {
    return this.assetRunner.getUniform(idOrName, name)
  }

  readAssetBuffer(idOrName: string, binding = 1): Promise<Float32Array> {
    return this.assetRunner.readBuffer(idOrName, binding)
  }

  writeAssetBuffer(idOrName: string, binding: number, data: ArrayBufferView): Promise<void> {
    return this.assetRunner.writeBuffer(idOrName, binding, data)
  }

  resetAsset(idOrName: string): Promise<void> {
    return this.assetRunner.resetAsset(idOrName)
  }

  getAssetSpec(idOrName: string) {
    return this.assetRunner.getSpec(idOrName)
  }

    asSubsystem(): EngineSubsystem {
    return {
      id: 'compute',
      name: 'Compute Backend',
      version: MINIFORGE_ENGINE_VERSION,
      init: async () => {
        await this.init()
      },
      getStatus: () => this.status,
      dispose: () => this.dispose(),
    }
  }

  dispose(): void {
    if (this.backend) this.assetRunner.dispose()
    this.backend?.dispose()
    this.backend = null
    this.profileHistory = []
    this.status = 'disposed'
  }
}
