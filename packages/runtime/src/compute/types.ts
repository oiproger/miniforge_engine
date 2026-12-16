import type { ComputeBackendChoice } from '../capabilities'

export type ComputeBufferUsage = 'storage' | 'uniform' | 'readback'

export interface ComputeBufferDescriptor {
  label?: string
  size: number
  usage: ComputeBufferUsage
  initialData?: ArrayBufferView
}

export interface ComputeBufferHandle {
  readonly id: string
  readonly label?: string
  readonly size: number
  readonly usage: ComputeBufferUsage
  readonly backend: ComputeBackendChoice
  /** Internal backing storage (GPUBuffer on WebGPU, Float32Array/Uint8Array on CPU). */
  readonly raw: any
}

export interface ComputePassBinding {
  binding: number
  buffer: ComputeBufferHandle
}

export type CpuComputeKernel = (ctx: {
  buffers: Map<number, ArrayBufferView>
  workgroups: [number, number, number]
  params?: Record<string, number>
}) => void

export interface ComputePipelineDescriptor {
  label?: string
  /** WGSL compute shader source (used by WebGPU backend). */
  wgsl: string
  /** Entry point name in WGSL (default: 'main'). */
  entryPoint?: string
  /** Equivalent CPU kernel executed when running on CPU fallback backend. */
  cpuKernel: CpuComputeKernel
}

export interface ComputePipelineHandle {
  readonly id: string
  readonly label?: string
  readonly entryPoint: string
  readonly backend: ComputeBackendChoice
  readonly wgsl: string
  readonly cpuKernel: CpuComputeKernel
  readonly raw: any
}

export interface ComputeDispatchPass {
  pipeline: ComputePipelineHandle
  bindings: ComputePassBinding[]
  workgroups: [number, number, number]
  params?: Record<string, number>
}

export interface ComputeProfileSample {
  label: string
  backend: ComputeBackendChoice
  passes: number
  durationMs: number
  timestamp: number
}

export interface ComputeBackend {
  readonly kind: ComputeBackendChoice
  readonly isAvailable: boolean
  init(): Promise<boolean>
  createBuffer(desc: ComputeBufferDescriptor): ComputeBufferHandle
  writeBuffer(handle: ComputeBufferHandle, data: ArrayBufferView, byteOffset?: number): void
  createPipeline(desc: ComputePipelineDescriptor): Promise<ComputePipelineHandle>
  dispatchPasses(passes: ComputeDispatchPass[], label?: string): Promise<ComputeProfileSample>
  readBuffer(handle: ComputeBufferHandle): Promise<Uint8Array>
  readFloat32(handle: ComputeBufferHandle): Promise<Float32Array>
  disposeBuffer(handle: ComputeBufferHandle): void
  dispose(): void
}

export type SimulationPresetId = 'nbody' | 'heat2d' | 'wave2d'

export interface SimulationMetrics {
  preset: SimulationPresetId
  backend: ComputeBackendChoice
  stepCount: number
  lastStepMs: number
  summary: Record<string, number>
}

export interface ScientificSimulation {
  readonly id: SimulationPresetId
  readonly name: string
  readonly wgsl: string
  readonly backend: ComputeBackendChoice
  init(): Promise<void>
  step(dt?: number): Promise<SimulationMetrics>
  reset(): Promise<void>
  setParams(params: Record<string, number>): void
  getParams(): Record<string, number>
  /** Returns normalized visualization data (e.g. Float32Array positions or 2D scalar grid). */
  getVisualData(): Promise<{ kind: 'particles' | 'grid'; width: number; height: number; data: Float32Array }>
  /** Optional interactive perturbation (e.g. drop wave/heat at normalized [0..1, 0..1]). */
  interact?(nx: number, ny: number, strength?: number): void
  dispose(): void
}
