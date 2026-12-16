import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  COMPUTE_ASSET_TEMPLATES,
  getScene,
  makeEntity,
  parseComputeAsset,
  serializeComputeAsset,
  uid,
  type Asset,
  type ComputeAssetBufferDef,
  type ComputeDimension,
  type ComputeInitMode,
  type ComputeShaderAsset,
  type ComputeTemplateId,
  type EventGraphData,
  type Project,
} from '../../../packages/project-schema/src'
import { ComputeEngine, type ComputeBackend } from '../../../packages/runtime/src'
import { Cpu, Layers, Play, Pause, RotateCcw, Sparkles, StepForward, Sliders, Code2, Box } from 'lucide-react'

type Props = {
  a: Asset
  changeA: (fn: (a: Asset) => void) => void
  edit: (fn: (p: Project) => void) => void
}

type EditorTab = 'wgsl' | 'cpu' | 'config'
type VolumeViewMode = 'slice' | 'voxel3d'

function heatColor(v: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, v))
  const r = Math.round(Math.min(255, Math.max(0, 255 * Math.min(1, t * 2.2))))
  const g = Math.round(Math.min(255, Math.max(0, 255 * Math.max(0, Math.min(1, (t - 0.28) * 1.9)))))
  const b = Math.round(Math.min(255, Math.max(0, 255 * Math.max(0, 0.55 - t * 0.9) + (t > 0.8 ? (t - 0.8) * 1100 : 0))))
  return [r, g, b]
}

function project3D(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  zoom: number,
  w: number,
  h: number,
): { sx: number; sy: number; depth: number; scale: number } {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const rx = x * cy - z * sy
  const rz1 = x * sy + z * cy
  const ry = y * cp - rz1 * sp
  const rz = y * sp + rz1 * cp
  const dist = Math.max(0.5, 4.2 / Math.max(0.25, zoom) + rz)
  const fov = Math.min(w, h) * 0.65
  const scale = fov / dist
  return { sx: w * 0.5 + rx * scale, sy: h * 0.5 - ry * scale, depth: dist, scale }
}

export function ComputeAssetEditor({ a, changeA, edit }: Props) {
  const spec = useMemo(() => parseComputeAsset(a.data), [a.data])
  const [tab, setTab] = useState<EditorTab>('wgsl')
  const [running, setRunning] = useState(true)
  const [backend, setBackend] = useState<ComputeBackend['kind']>('cpu-sync')
  const [durationMs, setDurationMs] = useState(0)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [spawnCount, setSpawnCount] = useState(64)
  const [sceneScale, setSceneScale] = useState(4)
  const [zSlice, setZSlice] = useState(Math.floor((spec.gridSize?.[2] ?? 16) / 2))
  const [volumeMode, setVolumeMode] = useState<VolumeViewMode>('voxel3d')
  const [newUniformKey, setNewUniformKey] = useState('')
  const [newUniformVal, setNewUniformVal] = useState('1')

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<ComputeEngine | null>(null)
  const cameraRef = useRef({ yaw: 0.65, pitch: 0.35, zoom: 1.05, dragging: false, lx: 0, ly: 0 })
  const specRef = useRef<ComputeShaderAsset>(spec)
  specRef.current = spec

  const commitSpec = useCallback(
    (updater: (next: ComputeShaderAsset) => void) => {
      const next = structuredClone(specRef.current)
      updater(next)
      changeA((asset) => {
        asset.data = serializeComputeAsset(next)
        asset.properties = {
          ...(asset.properties ?? {}),
          dimension: next.dimension,
          template: next.template,
          targetTag: next.targetTag ?? 'compute_particle',
        }
      })
    },
    [changeA],
  )

  const syncEngine = useCallback(async () => {
    setError('')
    try {
      engineRef.current?.dispose()
      const engine = new ComputeEngine({
        assets: [a],
        security: { trustLevel: 'trusted', maxHookMs: 250 },
      })
      await engine.init()
      engineRef.current = engine
      setBackend(engine.getBackendKind())
    } catch (e) {
      setError(String(e))
    }
  }, [a])

  useEffect(() => {
    void syncEngine()
    return () => {
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [a.id, spec.wgsl, spec.cpuCode, spec.dimension, spec.buffers.length, spec.template, syncEngine])

  const renderPreview = useCallback(
    (data: Float32Array, currentSpec: ComputeShaderAsset) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const w = canvas.width
      const h = canvas.height
      ctx.fillStyle = '#090d16'
      ctx.fillRect(0, 0, w, h)

      const cam = cameraRef.current
      const outBuf = currentSpec.buffers.find((b) => b.binding === (1)) ?? currentSpec.buffers[0]
      const stride = outBuf?.stride ?? 1

      if (currentSpec.dimension === '3d' && stride >= 3) {
        // Draw subtle 3D axes
        const origin = project3D(0, 0, 0, cam.yaw, cam.pitch, cam.zoom, w, h)
        const axes: Array<[number, number, number, string]> = [
          [1.6, 0, 0, 'rgba(248,113,113,0.45)'],
          [0, 1.6, 0, 'rgba(74,222,128,0.45)'],
          [0, 0, 1.6, 'rgba(96,165,250,0.45)'],
        ]
        ctx.lineWidth = 1
        for (const [ax, ay, az, color] of axes) {
          const end = project3D(ax, ay, az, cam.yaw, cam.pitch, cam.zoom, w, h)
          ctx.strokeStyle = color
          ctx.beginPath()
          ctx.moveTo(origin.sx, origin.sy)
          ctx.lineTo(end.sx, end.sy)
          ctx.stroke()
        }

        const count = Math.min(Math.floor(data.length / stride), 2048)
        const pts: Array<{ sx: number; sy: number; depth: number; r: number; color: string }> = []
        for (let i = 0; i < count; i++) {
          const off = i * stride
          const x = data[off] ?? 0
          const y = data[off + 1] ?? 0
          const z = data[off + 2] ?? 0
          const p3 = project3D(x, y, z, cam.yaw, cam.pitch, cam.zoom, w, h)
          const rad = Math.max(1.4, Math.min(5.5, p3.scale * 0.045))
          const energy = Math.min(1, Math.hypot(x, y, z) * 0.45)
          const [cr, cg, cb] = heatColor(0.25 + energy * 0.75)
          pts.push({ sx: p3.sx, sy: p3.sy, depth: p3.depth, r: rad, color: `rgb(${cr},${cg},${cb})` })
        }
        pts.sort((u, v) => v.depth - u.depth)
        for (const pt of pts) {
          ctx.fillStyle = pt.color
          ctx.beginPath()
          ctx.arc(pt.sx, pt.sy, pt.r, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (currentSpec.dimension === '3d' && stride === 1) {
        const [gx, gy, gz] = currentSpec.gridSize ?? [16, 16, 16]
        if (volumeMode === 'slice') {
          const z = Math.max(0, Math.min(gz - 1, zSlice))
          const cellW = w / gx
          const cellH = h / gy
          for (let y = 0; y < gy; y++) {
            for (let x = 0; x < gx; x++) {
              const v = data[z * gx * gy + y * gx + x] ?? 0
              const [r, g, b] = heatColor(v)
              ctx.fillStyle = `rgb(${r},${g},${b})`
              ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH))
            }
          }
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          ctx.font = '11px monospace'
          ctx.fillText(`3D Volume Slice Z=${z}/${gz - 1} (${gx}×${gy}×${gz})`, 8, 16)
        } else {
          // 3D volumetric point cloud projection
          const pts: Array<{ sx: number; sy: number; depth: number; r: number; color: string }> = []
          for (let z = 0; z < gz; z++) {
            for (let y = 0; y < gy; y++) {
              for (let x = 0; x < gx; x++) {
                const v = data[z * gx * gy + y * gx + x] ?? 0
                if (v < 0.04) continue
                const nx = (x / Math.max(1, gx - 1)) * 2 - 1
                const ny = (y / Math.max(1, gy - 1)) * 2 - 1
                const nz = (z / Math.max(1, gz - 1)) * 2 - 1
                const p3 = project3D(nx * 1.4, ny * 1.4, nz * 1.4, cam.yaw, cam.pitch, cam.zoom, w, h)
                const [r, g, b] = heatColor(v)
                pts.push({
                  sx: p3.sx,
                  sy: p3.sy,
                  depth: p3.depth,
                  r: Math.max(1.5, Math.min(7, v * 5.5 + 1.5)),
                  color: `rgba(${r},${g},${b},${Math.min(0.95, 0.25 + v * 0.75).toFixed(2)})`,
                })
              }
            }
          }
          pts.sort((u, v) => v.depth - u.depth)
          for (const pt of pts) {
            ctx.fillStyle = pt.color
            ctx.beginPath()
            ctx.arc(pt.sx, pt.sy, pt.r, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      } else if (currentSpec.dimension === '2d') {
        const [gx, gy] = currentSpec.gridSize ?? [32, 32]
        const cellW = w / gx
        const cellH = h / gy
        for (let y = 0; y < gy; y++) {
          for (let x = 0; x < gx; x++) {
            const raw = data[y * gx + x] ?? 0
            const norm = currentSpec.template === 'wave2d' ? raw * 0.5 + 0.5 : raw
            const [r, g, b] = heatColor(norm)
            ctx.fillStyle = `rgb(${r},${g},${b})`
            ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH))
          }
        }
      } else {
        // 1D bar / waveform plot
        const count = Math.min(data.length, 256)
        const bw = w / Math.max(1, count)
        let maxAbs = 0.001
        for (let i = 0; i < count; i++) maxAbs = Math.max(maxAbs, Math.abs(data[i] ?? 0))
        for (let i = 0; i < count; i++) {
          const val = (data[i] ?? 0) / maxAbs
          const bh = Math.abs(val) * (h * 0.42)
          const [r, g, b] = heatColor(Math.abs(val))
          ctx.fillStyle = `rgb(${r},${g},${b})`
          const y0 = val >= 0 ? h * 0.5 - bh : h * 0.5
          ctx.fillRect(i * bw, y0, Math.max(1, bw - 1), bh)
        }
      }
    },
    [volumeMode, zSlice],
  )

  const stepOnce = useCallback(async () => {
    const engine = engineRef.current
    if (!engine) return
    try {
      const currentSpec = specRef.current
      for (const [k, v] of Object.entries(currentSpec.uniforms)) {
        await engine.setAssetUniform(a.id, k, v)
      }
      const res = await engine.runAsset(a.id, undefined, 1)
      setDurationMs(res.durationMs)
      setBackend(res.backend)
      const buf = await engine.readAssetBuffer(a.id, 1)
      if (buf) renderPreview(buf, currentSpec)
      setError('')
    } catch (e) {
      setError(String(e))
      setRunning(false)
    }
  }, [a.id, renderPreview])

  useEffect(() => {
    if (!running) return
    let alive = true
    let raf = 0
    const loop = async () => {
      if (!alive) return
      await stepOnce()
      if (alive) raf = requestAnimationFrame(() => void loop())
    }
    raf = requestAnimationFrame(() => void loop())
    return () => {
      alive = false
      cancelAnimationFrame(raf)
    }
  }, [running, stepOnce])

  const handleReset = () => {
    void engineRef.current?.resetAsset(a.id)
    void stepOnce()
  }

  const handleTemplateChange = (templateId: string) => {
    const tpl = COMPUTE_ASSET_TEMPLATES[templateId as ComputeTemplateId]
    if (!tpl) return
    const nextSpec = structuredClone(tpl.spec)
    commitSpec((draft) => {
      Object.assign(draft, nextSpec)
    })
    setZSlice(Math.floor((nextSpec.gridSize?.[2] ?? 16) / 2))
    setStatus(`Loaded template: ${tpl.label}`)
  }

  const handleApplyToScene = () => {
    const tag = (spec.targetTag || 'compute_particle').trim() || 'compute_particle'
    const binding = 1
    const count = Math.max(1, Math.min(256, Math.round(spawnCount) || 64))
    const scale = Number.isFinite(sceneScale) && sceneScale > 0 ? sceneScale : 4

    edit((proj) => {
      const scene = getScene(proj)
      const existingTagged = scene.entities.filter((e) => {
        const raw = (e.properties as Record<string, unknown>)?.tags
        const tags = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? raw.split(',').map((s) => s.trim()) : []
        return tags.includes(tag) || e.name.toLowerCase().includes(tag.toLowerCase())
      })

      if (existingTagged.length === 0) {
        for (let i = 0; i < count; i++) {
          const ent = makeEntity(`${tag}_${i + 1}`, 'sphere')
          const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
          const theta = Math.PI * (1 + Math.sqrt(5)) * i
          const r = 1.2 * scale
          ent.transform.position = [
            Number((r * Math.sin(phi) * Math.cos(theta)).toFixed(3)),
            Number((r * Math.cos(phi)).toFixed(3)),
            Number((r * Math.sin(phi) * Math.sin(theta)).toFixed(3)),
          ]
          ent.transform.scale = [0.22, 0.22, 0.22]
          ent.properties = { ...(ent.properties ?? {}), tags: [tag] }
          scene.entities.push(ent)
        }
      }

      // Create or update Event Graph driver asset
      const driverName = `Compute Driver: ${a.name}`
      let graphAsset = proj.assets.find((item) => item.type === 'graph' && item.name === driverName)
      const nUpdate = uid('n')
      const nRun = uid('n')
      const nApply = uid('n')
      const graphData: EventGraphData = {
        version: 1,
        variables: [],
        functions: [],
        nodes: [
          { id: nUpdate, type: 'event.update', x: 60, y: 120 },
          { id: nRun, type: 'compute.run', x: 320, y: 120, inputs: { asset: a.id, passes: 1 } },
          {
            id: nApply,
            type: 'compute.applyToScene',
            x: 620,
            y: 120,
            inputs: { asset: a.id, tag, binding, scale },
          },
        ],
        edges: [
          { id: uid('e'), fromNode: nUpdate, fromPin: 'exec', toNode: nRun, toPin: 'exec' },
          { id: uid('e'), fromNode: nRun, fromPin: 'completed', toNode: nApply, toPin: 'exec' },
        ],
      }

      if (graphAsset) {
        graphAsset.data = JSON.stringify(graphData)
      } else {
        graphAsset = {
          id: uid('asset'),
          name: driverName,
          type: 'graph',
          data: JSON.stringify(graphData),
          properties: { computeAssetId: a.id },
        }
        proj.assets.push(graphAsset)
      }

      // Attach controller entity if missing
      const ctrlName = `Compute Controller (${a.name})`
      let ctrl = scene.entities.find((e) => e.name === ctrlName)
      if (!ctrl) {
        ctrl = makeEntity(ctrlName, 'empty')
        ctrl.components.push({ type: 'eventGraph', asset: graphAsset.id })
        scene.entities.push(ctrl)
      } else if (!ctrl.components.some((c) => c.type === 'eventGraph' && c.asset === graphAsset!.id)) {
        ctrl.components.push({ type: 'eventGraph', asset: graphAsset.id })
      }
    })

    setStatus(`Wired ${count} tagged 3D entities ("${tag}") + Event Graph driver! Press Play to run in scene.`)
  }

  const updateBuffer = (index: number, patch: Partial<ComputeAssetBufferDef>) => {
    commitSpec((draft) => {
      const target = draft.buffers[index]
      if (target) Object.assign(target, patch)
    })
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(380px, 460px) minmax(0, 1fr)', gap: 18, padding: '14px 18px 18px', minHeight: 620, width: '100%', boxSizing: 'border-box' }}>
      {/* Left: Live 3D/2D Preview + Scene Binding */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--bg-subtle, rgba(255,255,255,0.04))',
            border: '1px solid var(--border, rgba(255,255,255,0.1))',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
            <Cpu size={14} />
            {backend === 'webgpu' ? 'WebGPU Active' : 'CPU Fallback'}
          </span>
          <span style={{ fontSize: 11, opacity: 0.8 }}>
            {spec.dimension.toUpperCase()} • {durationMs.toFixed(2)} ms/pass
          </span>
        </div>

        <canvas
          ref={canvasRef}
          width={440}
          height={340}
          style={{
            width: '100%',
            height: 340,
            borderRadius: 8,
            border: '1px solid var(--border, rgba(255,255,255,0.12))',
            cursor: spec.dimension === '3d' ? 'grab' : 'default',
            background: '#090d16',
          }}
          onMouseDown={(e) => {
            cameraRef.current.dragging = true
            cameraRef.current.lx = e.clientX
            cameraRef.current.ly = e.clientY
          }}
          onMouseMove={(e) => {
            if (!cameraRef.current.dragging) return
            const dx = e.clientX - cameraRef.current.lx
            const dy = e.clientY - cameraRef.current.ly
            cameraRef.current.lx = e.clientX
            cameraRef.current.ly = e.clientY
            cameraRef.current.yaw += dx * 0.01
            cameraRef.current.pitch = Math.max(-1.4, Math.min(1.4, cameraRef.current.pitch + dy * 0.01))
          }}
          onMouseUp={() => {
            cameraRef.current.dragging = false
          }}
          onMouseLeave={() => {
            cameraRef.current.dragging = false
          }}
          onWheel={(e) => {
            e.preventDefault()
            cameraRef.current.zoom = Math.max(0.4, Math.min(3, cameraRef.current.zoom * (e.deltaY > 0 ? 0.92 : 1.08)))
          }}
        />

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setRunning((r) => !r)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {running ? <Pause size={13} /> : <Play size={13} />}
            {running ? 'Pause' : 'Run'}
          </button>
          <button type="button" onClick={() => void stepOnce()} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <StepForward size={13} /> Step
          </button>
          <button type="button" onClick={handleReset} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <RotateCcw size={13} /> Reset
          </button>
          {spec.dimension === '3d' && (spec.buffers.find((b) => b.binding === (1))?.stride ?? 1) === 1 && (
            <button
              type="button"
              onClick={() => setVolumeMode((m) => (m === 'voxel3d' ? 'slice' : 'voxel3d'))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Layers size={13} /> {volumeMode === 'voxel3d' ? 'Z-Slice' : '3D Voxels'}
            </button>
          )}
        </div>

        {spec.dimension === '3d' &&
          volumeMode === 'slice' &&
          (spec.buffers.find((b) => b.binding === (1))?.stride ?? 1) === 1 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              Z Slice: {zSlice}
              <input
                type="range"
                min={0}
                max={Math.max(0, (spec.gridSize?.[2] ?? 16) - 1)}
                value={zSlice}
                onChange={(e) => setZSlice(Number(e.target.value))}
                style={{ flex: 1 }}
              />
            </label>
          )}

        {/* Quick Live Uniforms */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            border: '1px solid var(--border, rgba(255,255,255,0.1))',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sliders size={13} /> Live Uniforms
          </div>
          {Object.entries(spec.uniforms).map(([key, val]) => (
            <label key={key} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <span style={{ opacity: 0.85 }}>{key}</span>
              <input
                type="number"
                step="0.01"
                value={val}
                onChange={(e) => {
                  const num = Number(e.target.value)
                  if (!Number.isNaN(num)) {
                    commitSpec((draft) => {
                      draft.uniforms[key] = num
                    })
                  }
                }}
              />
            </label>
          ))}
        </div>

        {/* Apply to 3D Scene */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            border: '1px solid rgba(45, 212, 191, 0.3)',
            background: 'rgba(15, 118, 110, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Box size={13} /> Apply 3D Compute to Scene
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              Entities
              <input type="number" min={1} max={256} value={spawnCount} onChange={(e) => setSpawnCount(Number(e.target.value))} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              3D Scale
              <input type="number" step="0.5" min={0.2} value={sceneScale} onChange={(e) => setSceneScale(Number(e.target.value))} />
            </label>
          </div>
          <button type="button" onClick={handleApplyToScene} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Sparkles size={14} /> Spawn 3D Entities &amp; Event Graph Driver
          </button>
          {status && <div style={{ fontSize: 11, color: '#5eead4' }}>{status}</div>}
          {error && <div style={{ fontSize: 11, color: '#f87171', wordBreak: 'break-word' }}>{error}</div>}
        </div>
      </div>

      {/* Right: Template Bar + WGSL / CPU / Buffers & Dispatch Editor */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={tab === 'wgsl' ? 'primary' : ''}
              onClick={() => setTab('wgsl')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Code2 size={13} /> WGSL Shader
            </button>
            <button
              type="button"
              className={tab === 'cpu' ? 'primary' : ''}
              onClick={() => setTab('cpu')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Cpu size={13} /> CPU Kernel (JS)
            </button>
            <button
              type="button"
              className={tab === 'config' ? 'primary' : ''}
              onClick={() => setTab('config')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Sliders size={13} /> Buffers &amp; 3D Dispatch
            </button>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            Template:
            <select value={spec.template} onChange={(e) => handleTemplateChange(e.target.value)}>
              {(Object.entries(COMPUTE_ASSET_TEMPLATES) as Array<[ComputeTemplateId, { label: string; spec: ComputeShaderAsset }]>).map(([id, tpl]) => (
                <option key={id} value={id}>
                  {tpl.label} ({tpl.spec.dimension.toUpperCase()})
                </option>
              ))}
            </select>
          </label>
        </div>

        {tab === 'wgsl' && (
          <textarea
            value={spec.wgsl}
            onChange={(e) => {
              const code = e.target.value
              commitSpec((draft) => {
                draft.wgsl = code
              })
            }}
            spellCheck={false}
            style={{
              flex: 1,
              minHeight: 540,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontSize: 12.5,
              lineHeight: 1.5,
              padding: 12,
              borderRadius: 8,
              background: '#0d1117',
              color: '#e6edf3',
              border: '1px solid var(--border, rgba(255,255,255,0.12))',
              resize: 'vertical',
            }}
          />
        )}

        {tab === 'cpu' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
            <div style={{ fontSize: 11, opacity: 0.78 }}>
              Executed inside the Miniforge 4.0 sandbox when WebGPU is unavailable. Arguments:{' '}
              <code>buffers</code> (by binding), <code>uniforms</code>, <code>gridSize</code>, <code>dispatchSize</code>, <code>workgroupSize</code>.
            </div>
            <textarea
              value={spec.cpuCode}
              onChange={(e) => {
                const code = e.target.value
                commitSpec((draft) => {
                  draft.cpuCode = code
                })
              }}
              spellCheck={false}
              style={{
                flex: 1,
                minHeight: 510,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: 12.5,
                lineHeight: 1.5,
                padding: 12,
                borderRadius: 8,
                background: '#0d1117',
                color: '#d2f4ea',
                border: '1px solid var(--border, rgba(255,255,255,0.12))',
                resize: 'vertical',
              }}
            />
          </div>
        )}

        {tab === 'config' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', maxHeight: 540, paddingRight: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                Dimension
                <select
                  value={spec.dimension}
                  onChange={(e) => {
                    const dim = e.target.value as ComputeDimension
                    commitSpec((draft) => {
                      draft.dimension = dim
                    })
                  }}
                >
                  <option value="1d">1D Buffer</option>
                  <option value="2d">2D Grid</option>
                  <option value="3d">3D Particles / Volume</option>
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                Target Scene Tag
                <input
                  type="text"
                  value={spec.targetTag ?? 'compute_particle'}
                  onChange={(e) => {
                    const val = e.target.value
                    commitSpec((draft) => {
                      draft.targetTag = val
                    })
                  }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                3D Position Scale
                <input
                  type="number"
                  step="0.5"
                  min={0.1}
                  value={spec.positionScale ?? 4.5}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    if (Number.isFinite(val) && val > 0) {
                      commitSpec((draft) => {
                        draft.positionScale = val
                      })
                    }
                  }}
                />
              </label>
            </div>

            {(['workgroupSize', 'dispatchSize', 'gridSize'] as const).map((vecKey) => {
              const vec = spec[vecKey] ?? [1, 1, 1]
              return (
                <div key={vecKey} style={{ display: 'grid', gridTemplateColumns: '120px repeat(3, 1fr)', gap: 8, alignItems: 'center', fontSize: 12 }}>
                  <span style={{ fontWeight: 600 }}>{vecKey}</span>
                  {[0, 1, 2].map((axis) => (
                    <input
                      key={axis}
                      type="number"
                      min={1}
                      value={vec[axis]}
                      onChange={(e) => {
                        const n = Math.max(1, Math.round(Number(e.target.value) || 1))
                        commitSpec((draft) => {
                          const cur = draft[vecKey] ?? [1, 1, 1]
                          cur[axis] = n
                          draft[vecKey] = [cur[0], cur[1], cur[2]]
                        })
                      }}
                    />
                  ))}
                </div>
              )
            })}

            {/* Buffers */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 12 }}>Storage Buffers</strong>
                <button
                  type="button"
                  onClick={() => {
                    commitSpec((draft) => {
                      const nextBinding = draft.buffers.reduce((m, b) => Math.max(m, b.binding), 0) + 1
                      draft.buffers.push({
                        binding: nextBinding,
                        name: `buf_${nextBinding}`,
                        count: 256,
                        stride: 1,
                        usage: 'storage',
                        initMode: 'zeros',
                      })
                    })
                  }}
                >
                  + Add Buffer
                </button>
              </div>
              {spec.buffers.map((buf, idx) => (
                <div
                  key={`${buf.binding}-${idx}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '55px 1fr 85px 60px 115px auto',
                    gap: 6,
                    alignItems: 'center',
                    fontSize: 12,
                  }}
                >
                  <input
                    type="number"
                    min={0}
                    title="Binding"
                    value={buf.binding}
                    onChange={(e) => updateBuffer(idx, { binding: Number(e.target.value) || 0 })}
                  />
                  <input
                    type="text"
                    title="Name"
                    value={buf.name}
                    onChange={(e) => updateBuffer(idx, { name: e.target.value })}
                  />
                  <input
                    type="number"
                    min={1}
                    title="Element count"
                    value={buf.count}
                    onChange={(e) => updateBuffer(idx, { count: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <input
                    type="number"
                    min={1}
                    title="Stride"
                    value={buf.stride}
                    onChange={(e) => updateBuffer(idx, { stride: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <select
                    value={buf.initMode ?? 'zeros'}
                    onChange={(e) => updateBuffer(idx, { initMode: e.target.value as ComputeInitMode })}
                  >
                    <option value="zeros">zeros</option>
                    <option value="particles3d">particles3d</option>
                    <option value="volume3d">volume3d</option>
                    <option value="heat2d">heat2d</option>
                    <option value="wave2d">wave2d</option>
                    <option value="ramp">ramp</option>
                  </select>
                  <button
                    type="button"
                    disabled={spec.buffers.length <= 1}
                    onClick={() => {
                      commitSpec((draft) => {
                        draft.buffers.splice(idx, 1)
                      })
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {/* Add Uniform */}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
              <input
                type="text"
                placeholder="New uniform name"
                value={newUniformKey}
                onChange={(e) => setNewUniformKey(e.target.value)}
              />
              <input
                type="number"
                step="0.01"
                value={newUniformVal}
                onChange={(e) => setNewUniformVal(e.target.value)}
                style={{ width: 90 }}
              />
              <button
                type="button"
                onClick={() => {
                  const k = newUniformKey.trim()
                  const v = Number(newUniformVal)
                  if (!k || Number.isNaN(v)) return
                  commitSpec((draft) => {
                    draft.uniforms[k] = v
                  })
                  setNewUniformKey('')
                }}
              >
                + Uniform
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
