import type {
  ComputeBackend,
  ComputeBufferDescriptor,
  ComputeBufferHandle,
  ComputeDispatchPass,
  ComputePipelineDescriptor,
  ComputePipelineHandle,
  ComputeProfileSample,
} from './types'

// Standard WebGPU GPUBufferUsage bitflags (defined explicitly for Node/TS compatibility without @webgpu/types)
const GPU_BUFFER_USAGE = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
} as const

const GPU_MAP_MODE_READ = 0x0001

export interface WebGPUInjectedEnv {
  gpu?: any
}

/**
 * WebGPU + WGSL compute backend supporting storage/uniform buffers, compiled compute pipelines,
 * multi-pass dispatches, GPU synchronization, staging readback, and resource reuse.
 */
export class WebGPUComputeBackend implements ComputeBackend {
  readonly kind = 'webgpu' as const
  private adapter: any = null
  private device: any = null
  private buffers = new Map<string, ComputeBufferHandle>()
  private pipelines = new Map<string, ComputePipelineHandle>()
  private nextId = 1
  private env?: WebGPUInjectedEnv

  constructor(env?: WebGPUInjectedEnv) {
    this.env = env
  }

  get isAvailable(): boolean {
    const gpu = this.env ? this.env.gpu : typeof navigator !== 'undefined' ? (navigator as any).gpu : undefined
    return Boolean(gpu && typeof gpu.requestAdapter === 'function')
  }

  getDevice(): any {
    return this.device
  }

  async init(): Promise<boolean> {
    if (this.device) return true
    const gpu = this.env ? this.env.gpu : typeof navigator !== 'undefined' ? (navigator as any).gpu : undefined
    if (!gpu || typeof gpu.requestAdapter !== 'function') return false
    try {
      this.adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
      if (!this.adapter) return false
      this.device = await this.adapter.requestDevice()
      return Boolean(this.device)
    } catch {
      this.adapter = null
      this.device = null
      return false
    }
  }

  private requireDevice(): any {
    if (!this.device) {
      throw new Error('[Miniforge Compute:WebGPU] Backend not initialized. Call init() first.')
    }
    return this.device
  }

  createBuffer(desc: ComputeBufferDescriptor): ComputeBufferHandle {
    const device = this.requireDevice()
    // WebGPU requires buffer sizes to be 4-byte aligned (uniforms 16-byte aligned is safer)
    const alignedSize = Math.max(16, Math.ceil(desc.size / 16) * 16)
    let usage: number = GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.COPY_DST | GPU_BUFFER_USAGE.COPY_SRC
    if (desc.usage === 'uniform') {
      usage = GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST
    } else if (desc.usage === 'readback') {
      usage = GPU_BUFFER_USAGE.MAP_READ | GPU_BUFFER_USAGE.COPY_DST
    }

    const gpuBuf = device.createBuffer({
      label: desc.label,
      size: alignedSize,
      usage,
    })

    const handle: ComputeBufferHandle = {
      id: `wgpu-buf-${this.nextId++}`,
      label: desc.label,
      size: desc.size,
      usage: desc.usage,
      backend: 'webgpu',
      raw: gpuBuf,
    }

    if (desc.initialData) {
      this.writeBuffer(handle, desc.initialData, 0)
    }
    this.buffers.set(handle.id, handle)
    return handle
  }

  writeBuffer(handle: ComputeBufferHandle, data: ArrayBufferView, byteOffset = 0): void {
    const device = this.requireDevice()
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    device.queue.writeBuffer(handle.raw, byteOffset, bytes)
  }

  async createPipeline(desc: ComputePipelineDescriptor): Promise<ComputePipelineHandle> {
    const device = this.requireDevice()
    const entryPoint = desc.entryPoint || 'main'
    const shaderModule = device.createShaderModule({
      label: desc.label ? `${desc.label}:wgsl` : undefined,
      code: desc.wgsl,
    })

    if (typeof shaderModule.getCompilationInfo === 'function') {
      const info = await shaderModule.getCompilationInfo()
      const errors = (info?.messages || []).filter((m: any) => m.type === 'error')
      if (errors.length > 0) {
        const msg = errors.map((e: any) => `Line ${e.lineNum ?? '?'}: ${e.message}`).join('; ')
        throw new Error(`[Miniforge Compute:WGSL] Shader compilation error: ${msg}`)
      }
    }

    const pipeline =
      typeof device.createComputePipelineAsync === 'function'
        ? await device.createComputePipelineAsync({
            label: desc.label,
            layout: 'auto',
            compute: { module: shaderModule, entryPoint },
          })
        : device.createComputePipeline({
            label: desc.label,
            layout: 'auto',
            compute: { module: shaderModule, entryPoint },
          })

    const handle: ComputePipelineHandle = {
      id: `wgpu-pipe-${this.nextId++}`,
      label: desc.label,
      entryPoint,
      backend: 'webgpu',
      wgsl: desc.wgsl,
      cpuKernel: desc.cpuKernel,
      raw: pipeline,
    }
    this.pipelines.set(handle.id, handle)
    return handle
  }

  async dispatchPasses(passes: ComputeDispatchPass[], label = 'compute-passes'): Promise<ComputeProfileSample> {
    const device = this.requireDevice()
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
    const t0 = now()

    const encoder = device.createCommandEncoder({ label })
    for (const pass of passes) {
      const layout = pass.pipeline.raw.getBindGroupLayout(0)
      const bindGroup = device.createBindGroup({
        layout,
        entries: pass.bindings.map((b) => ({
          binding: b.binding,
          resource: { buffer: b.buffer.raw },
        })),
      })
      const cpass = encoder.beginComputePass({ label: pass.pipeline.label })
      cpass.setPipeline(pass.pipeline.raw)
      cpass.setBindGroup(0, bindGroup)
      cpass.dispatchWorkgroups(
        Math.max(1, Math.floor(pass.workgroups[0])),
        Math.max(1, Math.floor(pass.workgroups[1])),
        Math.max(1, Math.floor(pass.workgroups[2])),
      )
      cpass.end()
    }

    const commandBuffer = encoder.finish()
    device.queue.submit([commandBuffer])
    if (typeof device.queue.onSubmittedWorkDone === 'function') {
      await device.queue.onSubmittedWorkDone()
    }

    return {
      label,
      backend: 'webgpu',
      passes: passes.length,
      durationMs: now() - t0,
      timestamp: Date.now(),
    }
  }

  async readBuffer(handle: ComputeBufferHandle): Promise<Uint8Array> {
    const device = this.requireDevice()
    const alignedSize = Math.max(16, Math.ceil(handle.size / 16) * 16)
    const staging = device.createBuffer({
      label: `${handle.label || handle.id}:staging`,
      size: alignedSize,
      usage: GPU_BUFFER_USAGE.MAP_READ | GPU_BUFFER_USAGE.COPY_DST,
    })
    try {
      const encoder = device.createCommandEncoder({ label: 'readback' })
      encoder.copyBufferToBuffer(handle.raw, 0, staging, 0, alignedSize)
      device.queue.submit([encoder.finish()])
      await staging.mapAsync(GPU_MAP_MODE_READ)
      const mapped = staging.getMappedRange(0, handle.size)
      const copy = new Uint8Array(mapped.slice(0))
      staging.unmap()
      return copy
    } finally {
      staging.destroy?.()
    }
  }

  async readFloat32(handle: ComputeBufferHandle): Promise<Float32Array> {
    const bytes = await this.readBuffer(handle)
    return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
  }

  disposeBuffer(handle: ComputeBufferHandle): void {
    handle.raw?.destroy?.()
    this.buffers.delete(handle.id)
  }

  dispose(): void {
    for (const buf of this.buffers.values()) {
      buf.raw?.destroy?.()
    }
    this.buffers.clear()
    this.pipelines.clear()
    this.device?.destroy?.()
    this.device = null
    this.adapter = null
  }
}
