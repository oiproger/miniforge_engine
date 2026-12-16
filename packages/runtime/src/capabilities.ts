import type { ComputeSettings, PerformanceProfileId } from '../../project-schema/src'

export type ComputeBackendChoice = 'webgpu' | 'cpu-worker' | 'cpu-sync'
export type GraphicsModeChoice = 'webgpu' | 'webgl2' | 'fallback'

export interface CapabilityProbeEnv {
  navigator?: any
  window?: any
  document?: any
  WebAssembly?: any
  SharedArrayBuffer?: any
  Worker?: any
}

export interface DeviceCapabilities {
  webgl2: {
    supported: boolean
    renderer?: string
    vendor?: string
    maxTextureSize?: number
    extensions: string[]
  }
  webgpu: {
    supported: boolean
    computePipelines: boolean
    adapterName?: string
    maxStorageBufferBindingSize?: number
    maxComputeWorkgroupsPerDimension?: number
    features: string[]
  }
  wasm: {
    supported: boolean
    simd: boolean
    threads: boolean
  }
  webxr: {
    supported: boolean
    immersiveVr: boolean
    immersiveAr: boolean
  }
  input: {
    keyboard: boolean
    mouse: boolean
    touch: boolean
    maxTouchPoints: number
    gamepad: boolean
    pointerLock: boolean
  }
  hardware: {
    concurrency: number
    deviceMemoryGb?: number
    devicePixelRatio: number
    isMobile: boolean
    workerSupported: boolean
  }
  detectedAt: number
}

// Minimal valid WebAssembly module containing a v128.const SIMD instruction
const WASM_SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
])

function probeWebGL2(doc: any): DeviceCapabilities['webgl2'] {
  if (!doc || typeof doc.createElement !== 'function') {
    return { supported: false, extensions: [] }
  }
  try {
    const canvas = doc.createElement('canvas')
    const gl = canvas?.getContext?.('webgl2')
    if (!gl) return { supported: false, extensions: [] }
    const extensions = typeof gl.getSupportedExtensions === 'function' ? gl.getSupportedExtensions() || [] : []
    let renderer: string | undefined
    let vendor: string | undefined
    try {
      const dbg = gl.getExtension?.('WEBGL_debug_renderer_info')
      if (dbg) {
        renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '')
      } else if (typeof gl.getParameter === 'function') {
        renderer = String(gl.getParameter(gl.RENDERER) || '')
        vendor = String(gl.getParameter(gl.VENDOR) || '')
      }
    } catch {
      // Ignore restricted renderer info
    }
    let maxTextureSize: number | undefined
    try {
      if (typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
        maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || undefined
      }
    } catch {
      // Ignore
    }
    return { supported: true, renderer, vendor, maxTextureSize, extensions }
  } catch {
    return { supported: false, extensions: [] }
  }
}

async function probeWebGPU(nav: any): Promise<DeviceCapabilities['webgpu']> {
  const gpu = nav?.gpu
  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return { supported: false, computePipelines: false, features: [] }
  }
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) {
      return { supported: false, computePipelines: false, features: [] }
    }
    const features = adapter.features ? Array.from(adapter.features as Iterable<string>) : []
    const limits = adapter.limits || {}
    const info = adapter.info || {}
    const adapterName = info.description || info.device || info.architecture || undefined
    const maxStorageBufferBindingSize = Number(limits.maxStorageBufferBindingSize) || undefined
    const maxComputeWorkgroupsPerDimension = Number(limits.maxComputeWorkgroupsPerDimension) || undefined
    return {
      supported: true,
      computePipelines: true,
      adapterName,
      maxStorageBufferBindingSize,
      maxComputeWorkgroupsPerDimension,
      features,
    }
  } catch {
    return { supported: false, computePipelines: false, features: [] }
  }
}

async function probeWebXR(nav: any): Promise<DeviceCapabilities['webxr']> {
  const xr = nav?.xr
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return { supported: false, immersiveVr: false, immersiveAr: false }
  }
  let immersiveVr = false
  let immersiveAr = false
  try {
    immersiveVr = Boolean(await xr.isSessionSupported('immersive-vr'))
  } catch {
    immersiveVr = false
  }
  try {
    immersiveAr = Boolean(await xr.isSessionSupported('immersive-ar'))
  } catch {
    immersiveAr = false
  }
  return {
    supported: immersiveVr || immersiveAr,
    immersiveVr,
    immersiveAr,
  }
}

function probeWasm(wasmObj: any, sabCtor: any, win: any): DeviceCapabilities['wasm'] {
  const supported = typeof wasmObj === 'object' && typeof wasmObj?.instantiate === 'function'
  let simd = false
  if (supported && typeof wasmObj.validate === 'function') {
    try {
      simd = Boolean(wasmObj.validate(WASM_SIMD_PROBE))
    } catch {
      simd = false
    }
  }
  const threads = Boolean(supported && typeof sabCtor === 'function' && (win?.crossOriginIsolated ?? false))
  return { supported, simd, threads }
}

export async function detectCapabilities(env?: CapabilityProbeEnv): Promise<DeviceCapabilities> {
  const nav = env && 'navigator' in env ? env.navigator : typeof navigator !== 'undefined' ? navigator : undefined
  const win = env && 'window' in env ? env.window : typeof window !== 'undefined' ? window : undefined
  const doc = env && 'document' in env ? env.document : typeof document !== 'undefined' ? document : undefined
  const wasmObj = env && 'WebAssembly' in env ? env.WebAssembly : typeof WebAssembly !== 'undefined' ? WebAssembly : undefined
  const sabCtor =
    env && 'SharedArrayBuffer' in env
      ? env.SharedArrayBuffer
      : typeof SharedArrayBuffer !== 'undefined'
        ? SharedArrayBuffer
        : undefined
  const workerCtor = env && 'Worker' in env ? env.Worker : typeof Worker !== 'undefined' ? Worker : undefined

  const webgl2 = probeWebGL2(doc)
  const [webgpu, webxr] = await Promise.all([probeWebGPU(nav), probeWebXR(nav)])
  const wasm = probeWasm(wasmObj, sabCtor, win)

  const ua = String(nav?.userAgent || '')
  const maxTouchPoints = Number(nav?.maxTouchPoints) || 0
  const touch = maxTouchPoints > 0 || Boolean(win && 'ontouchstart' in win)
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|Quest|Oculus|Pico/i.test(ua) || (touch && (win?.innerWidth ?? 1280) < 900)
  const concurrency = Math.max(1, Number(nav?.hardwareConcurrency) || 4)
  const deviceMemoryGb = Number(nav?.deviceMemory) || undefined
  const devicePixelRatio = Math.max(1, Number(win?.devicePixelRatio) || 1)

  return {
    webgl2,
    webgpu,
    wasm,
    webxr,
    input: {
      keyboard: !isMobile || Boolean(win),
      mouse: Boolean(win?.matchMedia?.('(pointer: fine)')?.matches ?? !isMobile),
      touch,
      maxTouchPoints,
      gamepad: typeof nav?.getGamepads === 'function',
      pointerLock: Boolean(doc && ('pointerLockElement' in doc || typeof doc.body?.requestPointerLock === 'function')),
    },
    hardware: {
      concurrency,
      deviceMemoryGb,
      devicePixelRatio,
      isMobile,
      workerSupported: typeof workerCtor === 'function',
    },
    detectedAt: Date.now(),
  }
}

/**
 * Probes device graphics/compute/XR/WASM/input capabilities and selects optimal backends and profiles.
 */
export class CapabilityManager {
  private cached: DeviceCapabilities | null = null

  async probe(env?: CapabilityProbeEnv): Promise<DeviceCapabilities> {
    this.cached = await detectCapabilities(env)
    return this.cached
  }

  getCached(): DeviceCapabilities | null {
    return this.cached
  }

  selectComputeBackend(
    caps: DeviceCapabilities,
    preferred: ComputeSettings['preferredBackend'] = 'auto',
  ): ComputeBackendChoice {
    if (preferred === 'cpu-sync') return 'cpu-sync'
    if (preferred === 'cpu-worker') {
      return caps.hardware.workerSupported ? 'cpu-worker' : 'cpu-sync'
    }
    if (preferred === 'webgpu') {
      if (caps.webgpu.supported && caps.webgpu.computePipelines) return 'webgpu'
      return caps.hardware.workerSupported ? 'cpu-worker' : 'cpu-sync'
    }
    // auto
    if (caps.webgpu.supported && caps.webgpu.computePipelines) return 'webgpu'
    if (caps.hardware.workerSupported) return 'cpu-worker'
    return 'cpu-sync'
  }

  selectGraphicsMode(caps: DeviceCapabilities, preferWebGPU = false): GraphicsModeChoice {
    if (preferWebGPU && caps.webgpu.supported) return 'webgpu'
    if (caps.webgl2.supported) return 'webgl2'
    if (caps.webgpu.supported) return 'webgpu'
    return 'fallback'
  }

  recommendPerformanceProfile(caps: DeviceCapabilities, xrRequested = false): PerformanceProfileId {
    if (xrRequested && caps.webxr.immersiveVr) return 'vr'
    const lowMem = caps.hardware.deviceMemoryGb !== undefined && caps.hardware.deviceMemoryGb <= 4
    const lowCores = caps.hardware.concurrency <= 4
    if (caps.hardware.isMobile || (lowMem && lowCores)) return 'low'
    const highMem = caps.hardware.deviceMemoryGb === undefined || caps.hardware.deviceMemoryGb >= 8
    const dedicatedHint = /RTX|GTX|Radeon RX|Apple M[1-9]|GeForce|Quadro/i.test(
      `${caps.webgl2.renderer || ''} ${caps.webgpu.adapterName || ''}`,
    )
    if ((caps.webgpu.supported || dedicatedHint) && highMem && caps.hardware.concurrency >= 8) {
      return 'high'
    }
    return 'balanced'
  }
}
