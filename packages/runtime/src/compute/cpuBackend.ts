import type {
  ComputeBackend,
  ComputeBufferDescriptor,
  ComputeBufferHandle,
  ComputeDispatchPass,
  ComputePipelineDescriptor,
  ComputePipelineHandle,
  ComputeProfileSample,
} from './types'

/**
 * Deterministic CPU Compute Backend ('cpu-sync' or 'cpu-worker').
 * Mirrors the WebGPU storage/uniform buffer and multi-pass dispatch contract so all
 * simulations and user compute jobs run identically on devices without WebGPU.
 */
export class CpuComputeBackend implements ComputeBackend {
  readonly kind: 'cpu-sync' | 'cpu-worker'
  readonly isAvailable = true
  private buffers = new Map<string, ComputeBufferHandle>()
  private pipelines = new Map<string, ComputePipelineHandle>()
  private nextId = 1

  constructor(mode: 'cpu-sync' | 'cpu-worker' = 'cpu-sync') {
    this.kind = mode
  }

  async init(): Promise<boolean> {
    return true
  }

  createBuffer(desc: ComputeBufferDescriptor): ComputeBufferHandle {
    const alignedSize = Math.max(4, Math.ceil(desc.size / 4) * 4)
    const raw = new ArrayBuffer(alignedSize)
    const handle: ComputeBufferHandle = {
      id: `cpu-buf-${this.nextId++}`,
      label: desc.label,
      size: desc.size,
      usage: desc.usage,
      backend: this.kind,
      raw,
    }
    if (desc.initialData) {
      this.writeBuffer(handle, desc.initialData, 0)
    }
    this.buffers.set(handle.id, handle)
    return handle
  }

  writeBuffer(handle: ComputeBufferHandle, data: ArrayBufferView, byteOffset = 0): void {
    const dst = new Uint8Array(handle.raw as ArrayBuffer)
    const src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    dst.set(src, byteOffset)
  }

  async createPipeline(desc: ComputePipelineDescriptor): Promise<ComputePipelineHandle> {
    const handle: ComputePipelineHandle = {
      id: `cpu-pipe-${this.nextId++}`,
      label: desc.label,
      entryPoint: desc.entryPoint || 'main',
      backend: this.kind,
      wgsl: desc.wgsl,
      cpuKernel: desc.cpuKernel,
      raw: null,
    }
    this.pipelines.set(handle.id, handle)
    return handle
  }

  async dispatchPasses(passes: ComputeDispatchPass[], label = 'cpu-compute-passes'): Promise<ComputeProfileSample> {
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
    const t0 = now()

    // For 'cpu-worker' mode in browser environments, yield a microtask/macrotask slice
    // so long multi-pass simulations don't starve UI event handling.
    if (this.kind === 'cpu-worker') {
      await Promise.resolve()
    }

    for (const pass of passes) {
      const boundViews = new Map<number, ArrayBufferView>()
      for (const b of pass.bindings) {
        const ab = b.buffer.raw as ArrayBuffer
        boundViews.set(b.binding, new Float32Array(ab, 0, Math.floor(b.buffer.size / 4)))
      }
      pass.pipeline.cpuKernel({
        buffers: boundViews,
        workgroups: pass.workgroups,
        params: pass.params,
      })
    }

    return {
      label,
      backend: this.kind,
      passes: passes.length,
      durationMs: now() - t0,
      timestamp: Date.now(),
    }
  }

  async readBuffer(handle: ComputeBufferHandle): Promise<Uint8Array> {
    const src = new Uint8Array(handle.raw as ArrayBuffer, 0, handle.size)
    return new Uint8Array(src)
  }

  async readFloat32(handle: ComputeBufferHandle): Promise<Float32Array> {
    const bytes = await this.readBuffer(handle)
    return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
  }

  disposeBuffer(handle: ComputeBufferHandle): void {
    this.buffers.delete(handle.id)
  }

  dispose(): void {
    this.buffers.clear()
    this.pipelines.clear()
  }
}
