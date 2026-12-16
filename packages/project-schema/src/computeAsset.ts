import { uid, type Asset } from './index'

export type ComputeDimension = '1d' | '2d' | '3d'
export type ComputeInitMode = 'zeros' | 'particles3d' | 'volume3d' | 'heat2d' | 'wave2d' | 'ramp'

export interface ComputeAssetBufferDef {
  binding: number
  name: string
  usage: 'storage' | 'uniform'
  /** Number of float32 elements in the buffer (e.g., count * stride). */
  count: number
  /** Elements per item (e.g., 4 for vec4<f32>, 1 for scalar f32). */
  stride: number
  initMode: ComputeInitMode
}

export interface ComputeShaderAsset {
  version: 1
  template?: ComputeTemplateId
  dimension: ComputeDimension
  entryPoint: string
  workgroupSize: [number, number, number]
  dispatchSize: [number, number, number]
  gridSize?: [number, number, number]
  wgsl: string
  /** Sandboxed JS fallback kernel body: receives (buffers, uniforms, workgroups, gridSize). */
  cpuCode: string
  buffers: ComputeAssetBufferDef[]
  uniforms: Record<string, number>
  targetTag?: string
  positionScale?: number
}

export type ComputeTemplateId = 'particles3d' | 'volume3d' | 'heat2d' | 'wave2d' | 'custom'

export const COMPUTE_ASSET_TEMPLATES: Record<ComputeTemplateId, { label: string; spec: ComputeShaderAsset }> = {
  particles3d: {
    label: '3D Particle Vortex & Gravity',
    spec: {
      version: 1,
      template: 'particles3d',
      dimension: '3d',
      entryPoint: 'main',
      workgroupSize: [64, 1, 1],
      dispatchSize: [2, 1, 1],
      wgsl: /* wgsl */ `struct Params {
  count: f32,
  dt: f32,
  gravity: f32,
  vortex: f32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec4<f32>>;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let n = u32(params.count);
  if (i >= n) { return; }

  var p = pos[i];
  var v = vel[i];
  let r = p.xyz;
  let dist2 = dot(r, r) + 0.08;
  let invR = inverseSqrt(dist2);
  let invR3 = invR * invR * invR;

  // 3D central attraction + 3D toroidal vortex swirl around Y axis
  let gravAcc = -r * (params.gravity * invR3);
  let swirlAcc = vec3<f32>(-r.z, sin(r.x * 2.0) * 0.25, r.x) * (params.vortex * invR);
  v = vec4<f32>((v.xyz + (gravAcc + swirlAcc) * params.dt) * 0.996, v.w);
  p = vec4<f32>(p.xyz + v.xyz * params.dt, p.w);

  pos[i] = p;
  vel[i] = v;
}`,
      cpuCode: `const pos = buffers.get(1);
const vel = buffers.get(2);
if (!pos || !vel) return;
const n = Math.min(Math.floor(uniforms.count || 64), Math.floor(pos.length / 4));
const dt = uniforms.dt ?? 0.016;
const gravity = uniforms.gravity ?? 2.4;
const vortex = uniforms.vortex ?? 0.9;
for (let i = 0; i < n; i++) {
  const o = i * 4;
  const x = pos[o], y = pos[o + 1], z = pos[o + 2];
  const dist2 = x * x + y * y + z * z + 0.08;
  const invR = 1 / Math.sqrt(dist2);
  const invR3 = invR * invR * invR;
  const ax = -x * gravity * invR3 - z * vortex * invR;
  const ay = -y * gravity * invR3 + Math.sin(x * 2.0) * 0.25 * vortex * invR;
  const az = -z * gravity * invR3 + x * vortex * invR;
  vel[o] = (vel[o] + ax * dt) * 0.996;
  vel[o + 1] = (vel[o + 1] + ay * dt) * 0.996;
  vel[o + 2] = (vel[o + 2] + az * dt) * 0.996;
  pos[o] = x + vel[o] * dt;
  pos[o + 1] = y + vel[o + 1] * dt;
  pos[o + 2] = z + vel[o + 2] * dt;
}`,
      buffers: [
        { binding: 0, name: 'params', usage: 'uniform', count: 4, stride: 4, initMode: 'zeros' },
        { binding: 1, name: 'positions', usage: 'storage', count: 128, stride: 4, initMode: 'particles3d' },
        { binding: 2, name: 'velocities', usage: 'storage', count: 128, stride: 4, initMode: 'zeros' },
      ],
      uniforms: { count: 128, dt: 0.016, gravity: 2.4, vortex: 0.9 },
      targetTag: 'compute_particle',
      positionScale: 4.5,
    },
  },
  volume3d: {
    label: '3D Volume Heat Diffusion (16×16×16)',
    spec: {
      version: 1,
      template: 'volume3d',
      dimension: '3d',
      entryPoint: 'main',
      workgroupSize: [4, 4, 4],
      dispatchSize: [4, 4, 4],
      gridSize: [16, 16, 16],
      wgsl: /* wgsl */ `struct VolumeParams {
  width: f32,
  height: f32,
  depth: f32,
  alpha: f32,
};

@group(0) @binding(0) var<uniform> params: VolumeParams;
@group(0) @binding(1) var<storage, read> volIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> volOut: array<f32>;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = u32(params.width);
  let h = u32(params.height);
  let d = u32(params.depth);
  if (gid.x >= w || gid.y >= h || gid.z >= d) { return; }

  let x = gid.x; let y = gid.y; let z = gid.z;
  let xm = select(x - 1u, 0u, x == 0u);
  let xp = select(x + 1u, w - 1u, x + 1u >= w);
  let ym = select(y - 1u, 0u, y == 0u);
  let yp = select(y + 1u, h - 1u, y + 1u >= h);
  let zm = select(z - 1u, 0u, z == 0u);
  let zp = select(z + 1u, d - 1u, z + 1u >= d);

  let idx = (z * h + y) * w + x;
  let c = volIn[idx];
  let lap =
    volIn[(z * h + y) * w + xm] + volIn[(z * h + y) * w + xp] +
    volIn[(z * h + ym) * w + x] + volIn[(z * h + yp) * w + x] +
    volIn[(zm * h + y) * w + x] + volIn[(zp * h + y) * w + x] - 6.0 * c;
  let k = min(0.15, params.alpha);
  volOut[idx] = c + k * lap;
}`,
      cpuCode: `const src = buffers.get(1);
const dst = buffers.get(2);
if (!src || !dst) return;
const w = gridSize[0] || 16, h = gridSize[1] || 16, d = gridSize[2] || 16;
const k = Math.min(0.15, uniforms.alpha ?? 0.12);
for (let z = 0; z < d; z++) {
  const zm = z > 0 ? z - 1 : 0, zp = z + 1 < d ? z + 1 : d - 1;
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y + 1 < h ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x + 1 < w ? x + 1 : w - 1;
      const idx = (z * h + y) * w + x;
      const c = src[idx];
      const lap =
        src[(z * h + y) * w + xm] + src[(z * h + y) * w + xp] +
        src[(z * h + ym) * w + x] + src[(z * h + yp) * w + x] +
        src[(zm * h + y) * w + x] + src[(zp * h + y) * w + x] - 6 * c;
      dst[idx] = c + k * lap;
    }
  }
}
src.set(dst);`,
      buffers: [
        { binding: 0, name: 'params', usage: 'uniform', count: 4, stride: 4, initMode: 'zeros' },
        { binding: 1, name: 'volumeIn', usage: 'storage', count: 4096, stride: 1, initMode: 'volume3d' },
        { binding: 2, name: 'volumeOut', usage: 'storage', count: 4096, stride: 1, initMode: 'zeros' },
      ],
      uniforms: { width: 16, height: 16, depth: 16, alpha: 0.12 },
    },
  },
  heat2d: {
    label: '2D Heat Diffusion (48×48)',
    spec: {
      version: 1,
      template: 'heat2d',
      dimension: '2d',
      entryPoint: 'main',
      workgroupSize: [8, 8, 1],
      dispatchSize: [6, 6, 1],
      gridSize: [48, 48, 1],
      wgsl: /* wgsl */ `struct HeatParams {
  width: f32,
  height: f32,
  alpha: f32,
  dt: f32,
};

@group(0) @binding(0) var<uniform> params: HeatParams;
@group(0) @binding(1) var<storage, read> gridIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> gridOut: array<f32>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = u32(params.width);
  let h = u32(params.height);
  if (gid.x >= w || gid.y >= h) { return; }
  let x = gid.x; let y = gid.y;
  let xm = select(x - 1u, 0u, x == 0u);
  let xp = select(x + 1u, w - 1u, x + 1u >= w);
  let ym = select(y - 1u, 0u, y == 0u);
  let yp = select(y + 1u, h - 1u, y + 1u >= h);
  let c = gridIn[y * w + x];
  let lap = gridIn[y * w + xm] + gridIn[y * w + xp] + gridIn[ym * w + x] + gridIn[yp * w + x] - 4.0 * c;
  gridOut[y * w + x] = c + min(0.24, params.alpha * params.dt) * lap;
}`,
      cpuCode: `const src = buffers.get(1);
const dst = buffers.get(2);
if (!src || !dst) return;
const w = gridSize[0] || 48, h = gridSize[1] || 48;
const k = Math.min(0.24, (uniforms.alpha ?? 0.2) * (uniforms.dt ?? 1.0));
for (let y = 0; y < h; y++) {
  const ym = y > 0 ? y - 1 : 0, yp = y + 1 < h ? y + 1 : h - 1;
  for (let x = 0; x < w; x++) {
    const xm = x > 0 ? x - 1 : 0, xp = x + 1 < w ? x + 1 : w - 1;
    const idx = y * w + x;
    const c = src[idx];
    const lap = src[y * w + xm] + src[y * w + xp] + src[ym * w + x] + src[yp * w + x] - 4 * c;
    dst[idx] = c + k * lap;
  }
}
src.set(dst);`,
      buffers: [
        { binding: 0, name: 'params', usage: 'uniform', count: 4, stride: 4, initMode: 'zeros' },
        { binding: 1, name: 'gridIn', usage: 'storage', count: 2304, stride: 1, initMode: 'heat2d' },
        { binding: 2, name: 'gridOut', usage: 'storage', count: 2304, stride: 1, initMode: 'zeros' },
      ],
      uniforms: { width: 48, height: 48, alpha: 0.2, dt: 1.0 },
    },
  },
  wave2d: {
    label: '2D Wave Field (48×48)',
    spec: {
      version: 1,
      template: 'wave2d',
      dimension: '2d',
      entryPoint: 'main',
      workgroupSize: [8, 8, 1],
      dispatchSize: [6, 6, 1],
      gridSize: [48, 48, 1],
      wgsl: /* wgsl */ `struct WaveParams {
  width: f32,
  height: f32,
  speed: f32,
  damping: f32,
};

@group(0) @binding(0) var<uniform> params: WaveParams;
@group(0) @binding(1) var<storage, read_write> currGrid: array<f32>;
@group(0) @binding(2) var<storage, read_write> prevGrid: array<f32>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = u32(params.width);
  let h = u32(params.height);
  if (gid.x == 0u || gid.y == 0u || gid.x + 1u >= w || gid.y + 1u >= h) { return; }
  let idx = gid.y * w + gid.x;
  let c = currGrid[idx];
  let lap = currGrid[idx - 1u] + currGrid[idx + 1u] + currGrid[idx - w] + currGrid[idx + w] - 4.0 * c;
  let c2 = min(0.45, params.speed * params.speed);
  prevGrid[idx] = (2.0 * c - prevGrid[idx] + c2 * lap) * params.damping;
}`,
      cpuCode: `const curr = buffers.get(1);
const prev = buffers.get(2);
if (!curr || !prev) return;
const w = gridSize[0] || 48, h = gridSize[1] || 48;
const c2 = Math.min(0.45, (uniforms.speed ?? 0.45) ** 2);
const damp = uniforms.damping ?? 0.992;
const next = new Float32Array(curr.length);
for (let y = 1; y < h - 1; y++) {
  for (let x = 1; x < w - 1; x++) {
    const idx = y * w + x;
    const c = curr[idx];
    const lap = curr[idx - 1] + curr[idx + 1] + curr[idx - w] + curr[idx + w] - 4 * c;
    next[idx] = (2 * c - prev[idx] + c2 * lap) * damp;
  }
}
prev.set(curr);
curr.set(next);`,
      buffers: [
        { binding: 0, name: 'params', usage: 'uniform', count: 4, stride: 4, initMode: 'zeros' },
        { binding: 1, name: 'currGrid', usage: 'storage', count: 2304, stride: 1, initMode: 'wave2d' },
        { binding: 2, name: 'prevGrid', usage: 'storage', count: 2304, stride: 1, initMode: 'wave2d' },
      ],
      uniforms: { width: 48, height: 48, speed: 0.45, damping: 0.992 },
    },
  },
  custom: {
    label: 'Custom Compute Shader (1D)',
    spec: {
      version: 1,
      template: 'custom',
      dimension: '1d',
      entryPoint: 'main',
      workgroupSize: [64, 1, 1],
      dispatchSize: [1, 1, 1],
      wgsl: /* wgsl */ `struct Params {
  gain: f32,
  bias: f32,
  pad0: f32,
  pad1: f32,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> data: array<f32>;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= arrayLength(&data)) { return; }
  data[i] = data[i] * params.gain + params.bias;
}`,
      cpuCode: `const data = buffers.get(1);
if (!data) return;
const gain = uniforms.gain ?? 1.05;
const bias = uniforms.bias ?? 0.0;
for (let i = 0; i < data.length; i++) {
  data[i] = data[i] * gain + bias;
}`,
      buffers: [
        { binding: 0, name: 'params', usage: 'uniform', count: 4, stride: 4, initMode: 'zeros' },
        { binding: 1, name: 'data', usage: 'storage', count: 64, stride: 1, initMode: 'ramp' },
      ],
      uniforms: { gain: 1.05, bias: 0.0, pad0: 0, pad1: 0 },
    },
  },
}

export function parseComputeAsset(data: string): ComputeShaderAsset {
  const parsed = JSON.parse(data)
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid compute shader asset JSON')
  }
  const tpl = COMPUTE_ASSET_TEMPLATES.particles3d.spec
  return {
    version: 1,
    template: parsed.template,
    dimension: parsed.dimension === '1d' || parsed.dimension === '2d' || parsed.dimension === '3d' ? parsed.dimension : '3d',
    entryPoint: typeof parsed.entryPoint === 'string' && parsed.entryPoint ? parsed.entryPoint : 'main',
    workgroupSize: Array.isArray(parsed.workgroupSize) && parsed.workgroupSize.length === 3
      ? [Number(parsed.workgroupSize[0]) || 1, Number(parsed.workgroupSize[1]) || 1, Number(parsed.workgroupSize[2]) || 1]
      : [...tpl.workgroupSize],
    dispatchSize: Array.isArray(parsed.dispatchSize) && parsed.dispatchSize.length === 3
      ? [Number(parsed.dispatchSize[0]) || 1, Number(parsed.dispatchSize[1]) || 1, Number(parsed.dispatchSize[2]) || 1]
      : [...tpl.dispatchSize],
    gridSize: Array.isArray(parsed.gridSize) && parsed.gridSize.length === 3
      ? [Number(parsed.gridSize[0]) || 1, Number(parsed.gridSize[1]) || 1, Number(parsed.gridSize[2]) || 1]
      : undefined,
    wgsl: typeof parsed.wgsl === 'string' ? parsed.wgsl : tpl.wgsl,
    cpuCode: typeof parsed.cpuCode === 'string' ? parsed.cpuCode : tpl.cpuCode,
    buffers: Array.isArray(parsed.buffers) ? parsed.buffers : structuredClone(tpl.buffers),
    uniforms: parsed.uniforms && typeof parsed.uniforms === 'object' ? { ...parsed.uniforms } : {},
    targetTag: typeof parsed.targetTag === 'string' ? parsed.targetTag : undefined,
    positionScale: typeof parsed.positionScale === 'number' ? parsed.positionScale : undefined,
  }
}

export function serializeComputeAsset(spec: ComputeShaderAsset): string {
  return JSON.stringify(spec, null, 2)
}

export function makeComputeAsset(
  name = '3D Particles.wgsl',
  template: ComputeTemplateId = 'particles3d',
  id = uid('cmp'),
): Asset {
  const tpl = COMPUTE_ASSET_TEMPLATES[template] || COMPUTE_ASSET_TEMPLATES.particles3d
  return {
    id,
    name,
    type: 'compute',
    data: serializeComputeAsset(structuredClone(tpl.spec)),
    properties: { template, dimension: tpl.spec.dimension },
  }
}
