import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  I18nRegistry,
  migrateProjectToV4,
  type ComputeSettings,
  type Project,
} from '../../../packages/project-schema/src'
import {
  ComputeEngine,
  type ComputeBackendChoice,
  type ScientificSimulation,
  type SimulationMetrics,
  type SimulationPresetId,
} from '../../../packages/runtime/src'

interface ComputeStudioProps {
  p: Project
  onSave: (compute: ComputeSettings) => void
  onClose: () => void
}

const PRESETS: Array<{ id: SimulationPresetId; labelEn: string; labelRu: string }> = [
  { id: 'nbody', labelEn: 'N-Body Gravity', labelRu: 'Гравитация N тел' },
  { id: 'heat2d', labelEn: '2D Heat Diffusion', labelRu: 'Теплопроводность 2D' },
  { id: 'wave2d', labelEn: '2D Wave Field', labelRu: 'Волновое поле 2D' },
]

export function ComputeStudio({ p, onSave, onClose }: ComputeStudioProps) {
  const migrated = useMemo(() => migrateProjectToV4(p), [p])
  const lang = String(migrated.settings.language || 'en').startsWith('ru') ? 'ru' : 'en'
  const i18n = useMemo(() => new I18nRegistry(lang), [lang])

  const [settings, setSettings] = useState<ComputeSettings>(migrated.settings.compute)
  const [preset, setPreset] = useState<SimulationPresetId>('nbody')
  const [activeBackend, setActiveBackend] = useState<ComputeBackendChoice>('cpu-sync')
  const [running, setRunning] = useState(true)
  const [showWgsl, setShowWgsl] = useState(false)
  const [wgslCode, setWgslCode] = useState('')
  const [metrics, setMetrics] = useState<SimulationMetrics | null>(null)
  const [params, setParams] = useState<Record<string, number>>({})

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<ComputeEngine | null>(null)
  const simRef = useRef<ScientificSimulation | null>(null)
  const runningRef = useRef(running)
  runningRef.current = running

  const drawVisual = useCallback(async (sim: ScientificSimulation) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const vis = await sim.getVisualData()
    const cw = canvas.width
    const ch = canvas.height

    if (vis.kind === 'particles') {
      ctx.fillStyle = '#090e16'
      ctx.fillRect(0, 0, cw, ch)
      const n = vis.width
      for (let i = 0; i < n; i++) {
        const x = vis.data[i * 4]
        const y = vis.data[i * 4 + 1]
        const m = vis.data[i * 4 + 3]
        const px = cw * 0.5 + x * (cw * 0.42)
        const py = ch * 0.5 + y * (ch * 0.42)
        const r = i === 0 ? 5.5 : Math.max(1.5, Math.min(3.5, m * 3))
        ctx.fillStyle = i === 0 ? '#ffcf5c' : '#66d9ff'
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      const gw = vis.width
      const gh = vis.height
      const img = ctx.createImageData(gw, gh)
      for (let i = 0; i < vis.data.length; i++) {
        const v = vis.data[i]
        const o = i * 4
        if (sim.id === 'heat2d') {
          const t = Math.max(0, Math.min(1, v))
          img.data[o] = Math.round(255 * Math.min(1, t * 2.2))
          img.data[o + 1] = Math.round(255 * Math.max(0, Math.min(1, (t - 0.35) * 1.8)))
          img.data[o + 2] = Math.round(255 * Math.max(0, 0.25 - t * 0.4) + 255 * Math.max(0, (t - 0.75) * 3))
          img.data[o + 3] = 255
        } else {
          // Wave heightfield: blue (negative) -> dark (0) -> cyan/white (positive)
          const pos = Math.max(0, Math.min(1, v * 1.8))
          const neg = Math.max(0, Math.min(1, -v * 1.8))
          img.data[o] = Math.round(20 + pos * 210)
          img.data[o + 1] = Math.round(35 + pos * 220 + neg * 90)
          img.data[o + 2] = Math.round(60 + pos * 195 + neg * 195)
          img.data[o + 3] = 255
        }
      }
      const off = document.createElement('canvas')
      off.width = gw
      off.height = gh
      off.getContext('2d')?.putImageData(img, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(off, 0, 0, cw, ch)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let raf = 0

    const boot = async () => {
      simRef.current?.dispose()
      engineRef.current?.dispose()

      const engine = new ComputeEngine({
        preferredBackend: settings.preferredBackend,
        enableProfiling: true,
      })
      const kind = await engine.init()
      if (cancelled) {
        engine.dispose()
        return
      }
      engineRef.current = engine
      setActiveBackend(kind)

      const sim = await engine.createSimulation(preset)
      if (cancelled) {
        sim.dispose()
        engine.dispose()
        return
      }
      simRef.current = sim
      setWgslCode(sim.wgsl)
      setParams(sim.getParams())
      await drawVisual(sim)

      const tick = async () => {
        if (cancelled) return
        if (runningRef.current && simRef.current) {
          const m = await simRef.current.step()
          if (!cancelled) {
            setMetrics(m)
            await drawVisual(simRef.current)
          }
        }
        if (!cancelled) raf = requestAnimationFrame(() => void tick())
      }
      raf = requestAnimationFrame(() => void tick())
    }

    void boot()
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      simRef.current?.dispose()
      simRef.current = null
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [preset, settings.preferredBackend, drawVisual])

  const handleStep = async () => {
    if (!simRef.current) return
    const m = await simRef.current.step()
    setMetrics(m)
    await drawVisual(simRef.current)
  }

  const handleReset = async () => {
    if (!simRef.current) return
    await simRef.current.reset()
    await drawVisual(simRef.current)
  }

  const updateParam = (key: string, value: number) => {
    const next = { ...params, [key]: value }
    setParams(next)
    simRef.current?.setParams({ [key]: value })
  }

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!simRef.current?.interact) return
    if (e.buttons === 0 && e.type !== 'pointerdown') return
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width
    const ny = (e.clientY - rect.top) / rect.height
    simRef.current.interact(nx, ny, 1.0)
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="dialog"
        style={{ width: 820, maxWidth: '95vw', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              {lang === 'ru' ? 'Miniforge Compute Studio (Блок II)' : 'Miniforge Compute Studio (Block II)'}
            </h3>
            <small style={{ opacity: 0.75 }}>
              WebGPU WGSL + CPU Fallback · {lang === 'ru' ? 'Активный бэкенд' : 'Active Backend'}:{' '}
              <code style={{ color: activeBackend === 'webgpu' ? '#4ade80' : '#60a5fa' }}>{activeBackend}</code>
            </small>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select
              value={settings.preferredBackend}
              onChange={(e) =>
                setSettings({ ...settings, preferredBackend: e.target.value as ComputeSettings['preferredBackend'] })
              }
              style={{ fontSize: 12 }}
            >
              <option value="auto">Backend: Auto</option>
              <option value="webgpu">Backend: WebGPU (WGSL)</option>
              <option value="cpu-worker">Backend: CPU Worker</option>
              <option value="cpu-sync">Backend: CPU Sync</option>
            </select>
          </div>
        </div>

        {/* Simulation selector */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={preset === item.id ? 'primary' : ''}
              onClick={() => setPreset(item.id)}
            >
              {lang === 'ru' ? item.labelRu : item.labelEn}
            </button>
          ))}
        </div>

        {/* Live Canvas + Controls */}
        <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 14, marginBottom: 14 }}>
          <div>
            <canvas
              ref={canvasRef}
              width={320}
              height={320}
              onPointerDown={handleCanvasPointer}
              onPointerMove={handleCanvasPointer}
              style={{
                width: '100%',
                aspectRatio: '1 / 1',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.14)',
                background: '#090e16',
                cursor: preset === 'nbody' ? 'default' : 'crosshair',
              }}
            />
            {preset !== 'nbody' && (
              <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>
                {lang === 'ru'
                  ? 'Кликните или проведите по полю, чтобы добавить тепло / волну.'
                  : 'Click or drag on the field to inject heat or ripples.'}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="primary" onClick={() => setRunning((v) => !v)}>
                {running ? i18n.t('sim.pause') : i18n.t('sim.run')}
              </button>
              <button type="button" onClick={() => void handleStep()}>
                {i18n.t('sim.step')}
              </button>
              <button type="button" onClick={() => void handleReset()}>
                {i18n.t('sim.reset')}
              </button>
              <button type="button" onClick={() => setShowWgsl((v) => !v)}>
                {showWgsl ? 'Hide WGSL' : 'WGSL Shader'}
              </button>
            </div>

            {/* Dynamic Parameters */}
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 8 }}>{i18n.t('lab.parameters')}</div>
              {preset === 'nbody' && (
                <>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>
                    Gravity G: <b>{(params.G ?? 1.2).toFixed(2)}</b>
                    <input type="range" min={0.1} max={5} step={0.1} value={params.G ?? 1.2} onChange={(e) => updateParam('G', Number(e.target.value))} style={{ width: '100%' }} />
                  </label>
                  <label style={{ display: 'block', fontSize: 12 }}>
                    Timestep dt: <b>{(params.dt ?? 0.016).toFixed(3)}</b>
                    <input type="range" min={0.004} max={0.04} step={0.002} value={params.dt ?? 0.016} onChange={(e) => updateParam('dt', Number(e.target.value))} style={{ width: '100%' }} />
                  </label>
                </>
              )}
              {preset === 'heat2d' && (
                <label style={{ display: 'block', fontSize: 12 }}>
                  Diffusivity α: <b>{(params.alpha ?? 0.2).toFixed(2)}</b>
                  <input type="range" min={0.02} max={0.24} step={0.01} value={params.alpha ?? 0.2} onChange={(e) => updateParam('alpha', Number(e.target.value))} style={{ width: '100%' }} />
                </label>
              )}
              {preset === 'wave2d' && (
                <>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>
                    Wave Speed c: <b>{(params.speed ?? 0.45).toFixed(2)}</b>
                    <input type="range" min={0.1} max={0.62} step={0.02} value={params.speed ?? 0.45} onChange={(e) => updateParam('speed', Number(e.target.value))} style={{ width: '100%' }} />
                  </label>
                  <label style={{ display: 'block', fontSize: 12 }}>
                    Damping: <b>{(params.damping ?? 0.992).toFixed(3)}</b>
                    <input type="range" min={0.95} max={1.0} step={0.002} value={params.damping ?? 0.992} onChange={(e) => updateParam('damping', Number(e.target.value))} style={{ width: '100%' }} />
                  </label>
                </>
              )}
            </div>

            {/* Live Metrics */}
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 12 }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>{i18n.t('lab.measurements')}</div>
              {!metrics ? (
                <div style={{ opacity: 0.7 }}>Initializing compute buffers…</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <div>Steps: <b>{metrics.stepCount}</b></div>
                  <div>Step Time: <b>{metrics.lastStepMs.toFixed(2)} ms</b></div>
                  {Object.entries(metrics.summary).map(([k, v]) => (
                    <div key={k}>
                      {k}: <b>{v}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {showWgsl && (
          <pre
            style={{
              maxHeight: 220,
              overflow: 'auto',
              fontSize: 11,
              padding: 10,
              borderRadius: 8,
              background: '#0b1017',
              border: '1px solid rgba(255,255,255,0.1)',
              marginBottom: 12,
            }}
          >
            {wgslCode}
          </pre>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={Boolean(settings.enableProfiling)}
              onChange={(e) => setSettings({ ...settings, enableProfiling: e.target.checked })}
            />
            {lang === 'ru' ? 'Включить профилирование Compute в рантайме' : 'Enable Compute profiling at runtime'}
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose}>{i18n.t('ui.close')}</button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                onSave(settings)
                onClose()
              }}
            >
              {i18n.t('ui.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
