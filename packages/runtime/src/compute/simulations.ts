import type {
  ComputeBackend,
  ComputeBufferHandle,
  ComputePipelineHandle,
  ScientificSimulation,
  SimulationMetrics,
} from './types'

// ---------------------------------------------------------------------------
// 1. N-Body Gravity Simulation (WGSL + CPU Parity)
// ---------------------------------------------------------------------------

export const NBODY_WGSL = /* wgsl */ `
struct Params {
  count: f32,
  dt: f32,
  G: f32,
  softening: f32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> posIn: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> velIn: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> posOut: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> velOut: array<vec4<f32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let n = u32(params.count);
  if (i >= n) { return; }

  let p = posIn[i];
  var v = velIn[i];
  var acc = vec3<f32>(0.0, 0.0, 0.0);
  let eps2 = params.softening * params.softening;

  for (var j: u32 = 0u; j < n; j = j + 1u) {
    if (j == i) { continue; }
    let q = posIn[j];
    let diff = q.xyz - p.xyz;
    let dist2 = dot(diff, diff) + eps2;
    let invDist = inverseSqrt(dist2);
    let invDist3 = invDist * invDist * invDist;
    acc = acc + diff * (params.G * q.w * invDist3);
  }

  v = vec4<f32>(v.xyz + acc * params.dt, v.w);
  let nextPos = vec4<f32>(p.xyz + v.xyz * params.dt, p.w);
  velOut[i] = v;
  posOut[i] = nextPos;
}
`

export interface NBodyOptions {
  count?: number
  dt?: number
  G?: number
  softening?: number
  initialPositions?: Float32Array
  initialVelocities?: Float32Array
}

export function createNBodySimulation(backend: ComputeBackend, opts: NBodyOptions = {}): ScientificSimulation {
  const count = Math.max(2, Math.min(4096, Math.floor(opts.count ?? 128)))
  const params: Record<string, number> = {
    count,
    dt: opts.dt ?? 0.016,
    G: opts.G ?? 1.2,
    softening: opts.softening ?? 0.12,
  }

  let pipeline: ComputePipelineHandle | null = null
  let uniformBuf: ComputeBufferHandle | null = null
  let posA: ComputeBufferHandle | null = null
  let posB: ComputeBufferHandle | null = null
  let velA: ComputeBufferHandle | null = null
  let velB: ComputeBufferHandle | null = null
  let flip = false
  let stepCount = 0
  let lastStepMs = 0

  const buildInitialState = () => {
    if (opts.initialPositions && opts.initialVelocities) {
      return {
        pos: new Float32Array(opts.initialPositions),
        vel: new Float32Array(opts.initialVelocities),
      }
    }
    const pos = new Float32Array(count * 4)
    const vel = new Float32Array(count * 4)
    // Deterministic galaxy disk + central heavy attractor
    pos[0] = 0
    pos[1] = 0
    pos[2] = 0
    pos[3] = 25.0
    for (let i = 1; i < count; i++) {
      const angle = (i / (count - 1)) * Math.PI * 2 * 3
      const radius = 0.25 + 0.62 * Math.sqrt(i / count)
      const x = Math.cos(angle) * radius
      const y = Math.sin(angle) * radius
      const speed = Math.sqrt((params.G * 25.0) / Math.max(0.15, radius)) * 0.45
      pos[i * 4 + 0] = x
      pos[i * 4 + 1] = y
      pos[i * 4 + 2] = 0
      pos[i * 4 + 3] = 0.25 + (i % 5) * 0.1
      vel[i * 4 + 0] = -Math.sin(angle) * speed
      vel[i * 4 + 1] = Math.cos(angle) * speed
      vel[i * 4 + 2] = 0
      vel[i * 4 + 3] = 0
    }
    return { pos, vel }
  }

  const init = async () => {
    const byteSize = count * 4 * 4
    const initial = buildInitialState()
    uniformBuf = backend.createBuffer({
      label: 'nbody:uniform',
      size: 16,
      usage: 'uniform',
      initialData: new Float32Array([params.count, params.dt, params.G, params.softening]),
    })
    posA = backend.createBuffer({ label: 'nbody:posA', size: byteSize, usage: 'storage', initialData: initial.pos })
    posB = backend.createBuffer({ label: 'nbody:posB', size: byteSize, usage: 'storage', initialData: initial.pos })
    velA = backend.createBuffer({ label: 'nbody:velA', size: byteSize, usage: 'storage', initialData: initial.vel })
    velB = backend.createBuffer({ label: 'nbody:velB', size: byteSize, usage: 'storage', initialData: initial.vel })

    pipeline = await backend.createPipeline({
      label: 'nbody:step',
      wgsl: NBODY_WGSL,
      cpuKernel: ({ buffers }) => {
        const u = buffers.get(0) as Float32Array
        const pIn = buffers.get(1) as Float32Array
        const vIn = buffers.get(2) as Float32Array
        const pOut = buffers.get(3) as Float32Array
        const vOut = buffers.get(4) as Float32Array
        const n = Math.floor(u[0])
        const dt = u[1]
        const G = u[2]
        const eps2 = u[3] * u[3]

        for (let i = 0; i < n; i++) {
          const i4 = i * 4
          const px = pIn[i4], py = pIn[i4 + 1], pz = pIn[i4 + 2], pm = pIn[i4 + 3]
          let ax = 0, ay = 0, az = 0
          for (let j = 0; j < n; j++) {
            if (j === i) continue
            const j4 = j * 4
            const dx = pIn[j4] - px
            const dy = pIn[j4 + 1] - py
            const dz = pIn[j4 + 2] - pz
            const dist2 = dx * dx + dy * dy + dz * dz + eps2
            const invDist = 1 / Math.sqrt(dist2)
            const f = G * pIn[j4 + 3] * invDist * invDist * invDist
            ax += dx * f
            ay += dy * f
            az += dz * f
          }
          const vx = vIn[i4] + ax * dt
          const vy = vIn[i4 + 1] + ay * dt
          const vz = vIn[i4 + 2] + az * dt
          vOut[i4] = vx
          vOut[i4 + 1] = vy
          vOut[i4 + 2] = vz
          vOut[i4 + 3] = vIn[i4 + 3]
          pOut[i4] = px + vx * dt
          pOut[i4 + 1] = py + vy * dt
          pOut[i4 + 2] = pz + vz * dt
          pOut[i4 + 3] = pm
        }
      },
    })
    flip = false
    stepCount = 0
  }

  const step = async (dtOverride?: number): Promise<SimulationMetrics> => {
    if (!pipeline || !uniformBuf || !posA || !posB || !velA || !velB) await init()
    const dt = dtOverride ?? params.dt
    backend.writeBuffer(uniformBuf!, new Float32Array([params.count, dt, params.G, params.softening]))
    const srcPos = flip ? posB! : posA!
    const dstPos = flip ? posA! : posB!
    const srcVel = flip ? velB! : velA!
    const dstVel = flip ? velA! : velB!

    const prof = await backend.dispatchPasses(
      [
        {
          pipeline: pipeline!,
          bindings: [
            { binding: 0, buffer: uniformBuf! },
            { binding: 1, buffer: srcPos },
            { binding: 2, buffer: srcVel },
            { binding: 3, buffer: dstPos },
            { binding: 4, buffer: dstVel },
          ],
          workgroups: [Math.ceil(count / 64), 1, 1],
        },
      ],
      'nbody-step',
    )
    flip = !flip
    stepCount++
    lastStepMs = prof.durationMs

    const pos = await backend.readFloat32(dstPos)
    const vel = await backend.readFloat32(dstVel)
    let kinetic = 0
    let pxSum = 0
    let pySum = 0
    for (let i = 0; i < count; i++) {
      const m = pos[i * 4 + 3]
      const vx = vel[i * 4], vy = vel[i * 4 + 1], vz = vel[i * 4 + 2]
      kinetic += 0.5 * m * (vx * vx + vy * vy + vz * vz)
      pxSum += m * vx
      pySum += m * vy
    }

    return {
      preset: 'nbody',
      backend: backend.kind,
      stepCount,
      lastStepMs,
      summary: {
        particles: count,
        kineticEnergy: Number(kinetic.toFixed(4)),
        momentumMag: Number(Math.hypot(pxSum, pySum).toFixed(4)),
      },
    }
  }

  return {
    id: 'nbody',
    name: 'N-Body Gravity',
    wgsl: NBODY_WGSL,
    backend: backend.kind,
    init,
    step,
    async reset() {
      const initial = buildInitialState()
      if (posA && posB && velA && velB) {
        backend.writeBuffer(posA, initial.pos)
        backend.writeBuffer(posB, initial.pos)
        backend.writeBuffer(velA, initial.vel)
        backend.writeBuffer(velB, initial.vel)
      }
      flip = false
      stepCount = 0
    },
    setParams(next) {
      if (next.dt !== undefined) params.dt = Math.max(0.001, Math.min(0.1, next.dt))
      if (next.G !== undefined) params.G = Math.max(0.05, Math.min(20, next.G))
      if (next.softening !== undefined) params.softening = Math.max(0.01, Math.min(2, next.softening))
    },
    getParams: () => ({ ...params }),
    async getVisualData() {
      const activePos = flip ? posB! : posA!
      const data = await backend.readFloat32(activePos)
      return { kind: 'particles', width: count, height: 1, data }
    },
    dispose() {
      if (uniformBuf) backend.disposeBuffer(uniformBuf)
      if (posA) backend.disposeBuffer(posA)
      if (posB) backend.disposeBuffer(posB)
      if (velA) backend.disposeBuffer(velA)
      if (velB) backend.disposeBuffer(velB)
    },
  }
}

// ---------------------------------------------------------------------------
// 2. 2D Heat Diffusion PDE Simulation (WGSL + CPU Parity)
// ---------------------------------------------------------------------------

export const HEAT2D_WGSL = /* wgsl */ `
struct HeatParams {
  width: f32,
  height: f32,
  alpha: f32,
  dt: f32,
};

@group(0) @binding(0) var<uniform> params: HeatParams;
@group(0) @binding(1) var<storage, read> gridIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> gridOut: array<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = u32(params.width);
  let h = u32(params.height);
  if (gid.x >= w || gid.y >= h) { return; }

  let x = gid.x;
  let y = gid.y;
  let xm = select(x - 1u, 0u, x == 0u);
  let xp = select(x + 1u, w - 1u, x + 1u >= w);
  let ym = select(y - 1u, 0u, y == 0u);
  let yp = select(y + 1u, h - 1u, y + 1u >= h);

  let c = gridIn[y * w + x];
  let lap = gridIn[y * w + xm] + gridIn[y * w + xp] + gridIn[ym * w + x] + gridIn[yp * w + x] - 4.0 * c;
  let k = min(0.24, params.alpha * params.dt);
  gridOut[y * w + x] = c + k * lap;
}
`

export interface GridSimOptions {
  width?: number
  height?: number
  alpha?: number
  dt?: number
}

export function createHeatDiffusionSimulation(backend: ComputeBackend, opts: GridSimOptions = {}): ScientificSimulation {
  const width = Math.max(8, Math.min(256, Math.floor(opts.width ?? 64)))
  const height = Math.max(8, Math.min(256, Math.floor(opts.height ?? 64)))
  const params: Record<string, number> = {
    width,
    height,
    alpha: opts.alpha ?? 0.2,
    dt: opts.dt ?? 1.0,
  }

  let pipeline: ComputePipelineHandle | null = null
  let uniformBuf: ComputeBufferHandle | null = null
  let gridA: ComputeBufferHandle | null = null
  let gridB: ComputeBufferHandle | null = null
  let flip = false
  let stepCount = 0
  let lastStepMs = 0

  const buildInitialGrid = () => {
    const data = new Float32Array(width * height)
    const cx = width * 0.5
    const cy = height * 0.5
    const r2 = Math.max(4, Math.min(width, height) * 0.14) ** 2
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2
        data[y * width + x] = d2 <= r2 ? 1.0 : 0.0
      }
    }
    return data
  }

  const init = async () => {
    const initial = buildInitialGrid()
    uniformBuf = backend.createBuffer({
      label: 'heat2d:uniform',
      size: 16,
      usage: 'uniform',
      initialData: new Float32Array([width, height, params.alpha, params.dt]),
    })
    gridA = backend.createBuffer({ label: 'heat2d:gridA', size: initial.byteLength, usage: 'storage', initialData: initial })
    gridB = backend.createBuffer({ label: 'heat2d:gridB', size: initial.byteLength, usage: 'storage', initialData: initial })

    pipeline = await backend.createPipeline({
      label: 'heat2d:step',
      wgsl: HEAT2D_WGSL,
      cpuKernel: ({ buffers }) => {
        const u = buffers.get(0) as Float32Array
        const src = buffers.get(1) as Float32Array
        const dst = buffers.get(2) as Float32Array
        const w = Math.floor(u[0])
        const h = Math.floor(u[1])
        const k = Math.min(0.24, u[2] * u[3])
        for (let y = 0; y < h; y++) {
          const ym = y > 0 ? y - 1 : 0
          const yp = y + 1 < h ? y + 1 : h - 1
          const row = y * w
          const rowM = ym * w
          const rowP = yp * w
          for (let x = 0; x < w; x++) {
            const xm = x > 0 ? x - 1 : 0
            const xp = x + 1 < w ? x + 1 : w - 1
            const c = src[row + x]
            const lap = src[row + xm] + src[row + xp] + src[rowM + x] + src[rowP + x] - 4 * c
            dst[row + x] = c + k * lap
          }
        }
      },
    })
    flip = false
    stepCount = 0
  }

  const step = async (dtOverride?: number): Promise<SimulationMetrics> => {
    if (!pipeline || !uniformBuf || !gridA || !gridB) await init()
    const dt = dtOverride ?? params.dt
    backend.writeBuffer(uniformBuf!, new Float32Array([width, height, params.alpha, dt]))
    const src = flip ? gridB! : gridA!
    const dst = flip ? gridA! : gridB!

    const prof = await backend.dispatchPasses(
      [
        {
          pipeline: pipeline!,
          bindings: [
            { binding: 0, buffer: uniformBuf! },
            { binding: 1, buffer: src },
            { binding: 2, buffer: dst },
          ],
          workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
        },
      ],
      'heat2d-step',
    )
    flip = !flip
    stepCount++
    lastStepMs = prof.durationMs

    const data = await backend.readFloat32(dst)
    let minT = Infinity
    let maxT = -Infinity
    let sumT = 0
    for (let i = 0; i < data.length; i++) {
      const v = data[i]
      if (v < minT) minT = v
      if (v > maxT) maxT = v
      sumT += v
    }

    return {
      preset: 'heat2d',
      backend: backend.kind,
      stepCount,
      lastStepMs,
      summary: {
        minTemp: Number(minT.toFixed(4)),
        maxTemp: Number(maxT.toFixed(4)),
        avgTemp: Number((sumT / data.length).toFixed(4)),
        totalHeat: Number(sumT.toFixed(4)),
      },
    }
  }

  return {
    id: 'heat2d',
    name: '2D Heat Diffusion',
    wgsl: HEAT2D_WGSL,
    backend: backend.kind,
    init,
    step,
    async reset() {
      const initial = buildInitialGrid()
      if (gridA && gridB) {
        backend.writeBuffer(gridA, initial)
        backend.writeBuffer(gridB, initial)
      }
      flip = false
      stepCount = 0
    },
    setParams(next) {
      if (next.alpha !== undefined) params.alpha = Math.max(0.01, Math.min(0.24, next.alpha))
      if (next.dt !== undefined) params.dt = Math.max(0.1, Math.min(2.0, next.dt))
    },
    getParams: () => ({ ...params }),
    async getVisualData() {
      const active = flip ? gridB! : gridA!
      const data = await backend.readFloat32(active)
      return { kind: 'grid', width, height, data }
    },
    interact(nx: number, ny: number, strength = 1.0) {
      const active = flip ? gridB : gridA
      if (!active) return
      void backend.readFloat32(active).then((data) => {
        const cx = Math.floor(Math.max(0, Math.min(1, nx)) * (width - 1))
        const cy = Math.floor(Math.max(0, Math.min(1, ny)) * (height - 1))
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const x = cx + dx, y = cy + dy
            if (x >= 0 && x < width && y >= 0 && y < height && dx * dx + dy * dy <= 5) {
              data[y * width + x] = Math.min(1.5, data[y * width + x] + strength)
            }
          }
        }
        backend.writeBuffer(active, data)
      })
    },
    dispose() {
      if (uniformBuf) backend.disposeBuffer(uniformBuf)
      if (gridA) backend.disposeBuffer(gridA)
      if (gridB) backend.disposeBuffer(gridB)
    },
  }
}

// ---------------------------------------------------------------------------
// 3. 2D Wave Field / Shallow Water Simulation (WGSL + CPU Parity)
// ---------------------------------------------------------------------------

export const WAVE2D_WGSL = /* wgsl */ `
struct WaveParams {
  width: f32,
  height: f32,
  c2dt2: f32,
  damping: f32,
};

@group(0) @binding(0) var<uniform> params: WaveParams;
@group(0) @binding(1) var<storage, read> currGrid: array<f32>;
@group(0) @binding(2) var<storage, read> prevGrid: array<f32>;
@group(0) @binding(3) var<storage, read_write> nextGrid: array<f32>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = u32(params.width);
  let h = u32(params.height);
  if (gid.x >= w || gid.y >= h) { return; }

  let x = gid.x;
  let y = gid.y;
  let idx = y * w + x;
  if (x == 0u || y == 0u || x + 1u >= w || y + 1u >= h) {
    nextGrid[idx] = 0.0;
    return;
  }

  let c = currGrid[idx];
  let lap = currGrid[idx - 1u] + currGrid[idx + 1u] + currGrid[idx - w] + currGrid[idx + w] - 4.0 * c;
  let val = (2.0 * c - prevGrid[idx] + params.c2dt2 * lap) * params.damping;
  nextGrid[idx] = val;
}
`

export interface WaveSimOptions {
  width?: number
  height?: number
  speed?: number
  damping?: number
}

export function createWaveFieldSimulation(backend: ComputeBackend, opts: WaveSimOptions = {}): ScientificSimulation {
  const width = Math.max(8, Math.min(256, Math.floor(opts.width ?? 64)))
  const height = Math.max(8, Math.min(256, Math.floor(opts.height ?? 64)))
  const params: Record<string, number> = {
    width,
    height,
    speed: opts.speed ?? 0.45, // c * dt <= 0.707 for CFL stability
    damping: opts.damping ?? 0.992,
  }

  let pipeline: ComputePipelineHandle | null = null
  let uniformBuf: ComputeBufferHandle | null = null
  let ring: [ComputeBufferHandle, ComputeBufferHandle, ComputeBufferHandle] | null = null
  let ringIdx = 0
  let stepCount = 0
  let lastStepMs = 0

  const buildInitialWave = () => {
    const data = new Float32Array(width * height)
    const cx = Math.floor(width / 2)
    const cy = Math.floor(height / 2)
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2
        if (d2 <= 12) {
          data[y * width + x] = Math.exp(-d2 / 4.5)
        }
      }
    }
    return data
  }

  const init = async () => {
    const initial = buildInitialWave()
    const c2dt2 = Math.min(0.45, params.speed * params.speed)
    uniformBuf = backend.createBuffer({
      label: 'wave2d:uniform',
      size: 16,
      usage: 'uniform',
      initialData: new Float32Array([width, height, c2dt2, params.damping]),
    })
    ring = [
      backend.createBuffer({ label: 'wave2d:b0', size: initial.byteLength, usage: 'storage', initialData: initial }),
      backend.createBuffer({ label: 'wave2d:b1', size: initial.byteLength, usage: 'storage', initialData: initial }),
      backend.createBuffer({ label: 'wave2d:b2', size: initial.byteLength, usage: 'storage', initialData: new Float32Array(width * height) }),
    ]

    pipeline = await backend.createPipeline({
      label: 'wave2d:step',
      wgsl: WAVE2D_WGSL,
      cpuKernel: ({ buffers }) => {
        const u = buffers.get(0) as Float32Array
        const curr = buffers.get(1) as Float32Array
        const prev = buffers.get(2) as Float32Array
        const next = buffers.get(3) as Float32Array
        const w = Math.floor(u[0])
        const h = Math.floor(u[1])
        const c2dt2 = u[2]
        const damp = u[3]
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x
            if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
              next[idx] = 0
              continue
            }
            const c = curr[idx]
            const lap = curr[idx - 1] + curr[idx + 1] + curr[idx - w] + curr[idx + w] - 4 * c
            next[idx] = (2 * c - prev[idx] + c2dt2 * lap) * damp
          }
        }
      },
    })
    ringIdx = 0
    stepCount = 0
  }

  const step = async (): Promise<SimulationMetrics> => {
    if (!pipeline || !uniformBuf || !ring) await init()
    const c2dt2 = Math.min(0.45, params.speed * params.speed)
    backend.writeBuffer(uniformBuf!, new Float32Array([width, height, c2dt2, params.damping]))

    const currBuf = ring![ringIdx % 3]
    const prevBuf = ring![(ringIdx + 2) % 3]
    const nextBuf = ring![(ringIdx + 1) % 3]

    const prof = await backend.dispatchPasses(
      [
        {
          pipeline: pipeline!,
          bindings: [
            { binding: 0, buffer: uniformBuf! },
            { binding: 1, buffer: currBuf },
            { binding: 2, buffer: prevBuf },
            { binding: 3, buffer: nextBuf },
          ],
          workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
        },
      ],
      'wave2d-step',
    )
    ringIdx = (ringIdx + 1) % 3
    stepCount++
    lastStepMs = prof.durationMs

    const data = await backend.readFloat32(nextBuf)
    let maxAmp = 0
    let energy = 0
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i])
      if (a > maxAmp) maxAmp = a
      energy += data[i] * data[i]
    }

    return {
      preset: 'wave2d',
      backend: backend.kind,
      stepCount,
      lastStepMs,
      summary: {
        maxAmplitude: Number(maxAmp.toFixed(4)),
        waveEnergy: Number(energy.toFixed(4)),
      },
    }
  }

  return {
    id: 'wave2d',
    name: '2D Wave Field',
    wgsl: WAVE2D_WGSL,
    backend: backend.kind,
    init,
    step,
    async reset() {
      const initial = buildInitialWave()
      if (ring) {
        backend.writeBuffer(ring[0], initial)
        backend.writeBuffer(ring[1], initial)
        backend.writeBuffer(ring[2], new Float32Array(width * height))
      }
      ringIdx = 0
      stepCount = 0
    },
    setParams(next) {
      if (next.speed !== undefined) params.speed = Math.max(0.05, Math.min(0.65, next.speed))
      if (next.damping !== undefined) params.damping = Math.max(0.9, Math.min(1.0, next.damping))
    },
    getParams: () => ({ ...params }),
    async getVisualData() {
      const currBuf = ring![ringIdx % 3]
      const data = await backend.readFloat32(currBuf)
      return { kind: 'grid', width, height, data }
    },
    interact(nx: number, ny: number, strength = 1.0) {
      if (!ring) return
      const currBuf = ring[ringIdx % 3]
      void backend.readFloat32(currBuf).then((data) => {
        const cx = Math.floor(Math.max(0.05, Math.min(0.95, nx)) * (width - 1))
        const cy = Math.floor(Math.max(0.05, Math.min(0.95, ny)) * (height - 1))
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const x = cx + dx, y = cy + dy
            if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
              const d2 = dx * dx + dy * dy
              if (d2 <= 5) data[y * width + x] += strength * Math.exp(-d2 / 3)
            }
          }
        }
        backend.writeBuffer(currBuf, data)
      })
    },
    dispose() {
      if (uniformBuf) backend.disposeBuffer(uniformBuf)
      if (ring) {
        backend.disposeBuffer(ring[0])
        backend.disposeBuffer(ring[1])
        backend.disposeBuffer(ring[2])
      }
    },
  }
}
