import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Boxes,
  Download,
  FlaskConical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  SkipForward,
  Tag,
  X,
} from 'lucide-react'
import {
  DEFAULT_LAB_SETTINGS,
  type LabSettings,
  type Project,
} from '../../../packages/project-schema/src'
import {
  LAB_PRESETS,
  LabRuntime,
  createLabPresetSimulator,
  type LabChannelStats,
  type LabPresetId,
  type LabPresetSimulator,
} from '../../../packages/runtime/src/lab'
import { LAB_BLUEPRINTS, type LabBlueprintId } from './labBlueprints'

interface LabStudioProps {
  project: Project
  onPatchProject: (mutator: (draft: Project) => void) => void
  onSpawnBlueprint: (id: LabBlueprintId) => void
  onClose: () => void
  onNotify?: (msg: string) => void
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function LabStudio({
  project,
  onPatchProject,
  onSpawnBlueprint,
  onClose,
  onNotify,
}: LabStudioProps) {
  const [tab, setTab] = useState<'builder' | 'scope' | 'scene'>('builder')
  const [presetId, setPresetId] = useState<LabPresetId>('pendulum')
  const [running, setRunning] = useState(true)
  const [visibleChannels, setVisibleChannels] = useState<Record<string, boolean>>({})
  const [markerLabel, setMarkerLabel] = useState('Checkpoint')
  const [tickCount, setTickCount] = useState(0)

  const initialLabSettings: Required<LabSettings> = useMemo(
    () => ({ ...DEFAULT_LAB_SETTINGS, ...(project.settings.lab || {}) }),
    [project.settings.lab],
  )
  const [settings, setSettings] = useState<Required<LabSettings>>(initialLabSettings)

  const simRef = useRef<LabPresetSimulator | null>(null)
  const labRef = useRef<LabRuntime | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [paramValues, setParamValues] = useState<Record<string, number>>({})

  const presetMeta = useMemo(
    () => LAB_PRESETS.find((p) => p.id === presetId) ?? LAB_PRESETS[0],
    [presetId],
  )

  useEffect(() => {
    const sim = createLabPresetSimulator(presetId)
    const lab = new LabRuntime({
      settings: {
        enabled: true,
        autoRecord: true,
        maxSamplesPerChannel: 1200,
        experimentTitle: sim.getMeta().title,
      },
    })
    const vis: Record<string, boolean> = {}
    for (const ch of sim.getMeta().channels) {
      lab.registerChannel({ id: ch.id, label: ch.label, unit: ch.unit, color: ch.color })
      vis[ch.id] = true
    }
    const initVals = sim.readChannels()
    for (const [k, v] of Object.entries(initVals)) {
      lab.recordSample(k, v, 0)
    }
    simRef.current = sim
    labRef.current = lab
    setParamValues(sim.getParams())
    setVisibleChannels(vis)
    setTickCount((c) => c + 1)

    return () => {
      lab.dispose()
    }
  }, [presetId])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let uiTimer = 0

    const drawScope = () => {
      const canvas = canvasRef.current
      const lab = labRef.current
      if (!canvas || !lab) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cssW = canvas.clientWidth || 720
      const cssH = canvas.clientHeight || 280
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr)
        canvas.height = Math.round(cssH * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const w = cssW
      const h = cssH
      const padL = 48
      const padR = 14
      const padT = 14
      const padB = 26
      const plotW = Math.max(40, w - padL - padR)
      const plotH = Math.max(40, h - padT - padB)

      ctx.fillStyle = '#090d14'
      ctx.fillRect(0, 0, w, h)

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)'
      ctx.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        const y = padT + (plotH / 4) * i
        ctx.beginPath()
        ctx.moveTo(padL, y)
        ctx.lineTo(padL + plotW, y)
        ctx.stroke()
      }
      for (let i = 0; i <= 8; i++) {
        const x = padL + (plotW / 8) * i
        ctx.beginPath()
        ctx.moveTo(x, padT)
        ctx.lineTo(x, padT + plotH)
        ctx.stroke()
      }

      const channels = lab.listChannels().filter((c) => visibleChannels[c.id] !== false)
      let minV = Infinity
      let maxV = -Infinity
      let minT = Infinity
      let maxT = -Infinity
      const datasets = channels.map((ch) => {
        const pts = lab.getSeries(ch.id, 420)
        for (const p of pts) {
          if (p.v < minV) minV = p.v
          if (p.v > maxV) maxV = p.v
          if (p.t < minT) minT = p.t
          if (p.t > maxT) maxT = p.t
        }
        return { ch, pts }
      })

      if (!Number.isFinite(minV)) {
        minV = -1
        maxV = 1
        minT = 0
        maxT = 1
      }
      if (Math.abs(maxV - minV) < 1e-4) {
        minV -= 1
        maxV += 1
      }
      const padV = (maxV - minV) * 0.1
      minV -= padV
      maxV += padV
      const spanT = Math.max(0.01, maxT - minT)

      if (minV < 0 && maxV > 0) {
        const y0 = padT + plotH - ((0 - minV) / (maxV - minV)) * plotH
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.moveTo(padL, y0)
        ctx.lineTo(padL + plotW, y0)
        ctx.stroke()
        ctx.setLineDash([])
      }

      const anns = lab.getAnnotations()
      for (const ann of anns) {
        if (ann.t < minT || ann.t > maxT) continue
        const x = padL + ((ann.t - minT) / spanT) * plotW
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)'
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(x, padT)
        ctx.lineTo(x, padT + plotH)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#fde047'
        ctx.font = '10px system-ui, sans-serif'
        ctx.fillText(ann.label, Math.min(x + 4, padL + plotW - 60), padT + 12)
      }

      for (const { ch, pts } of datasets) {
        if (pts.length < 2) continue
        ctx.strokeStyle = ch.color || '#38bdf8'
        ctx.lineWidth = 2
        ctx.beginPath()
        for (let i = 0; i < pts.length; i++) {
          const x = padL + ((pts[i].t - minT) / spanT) * plotW
          const y = padT + plotH - ((pts[i].v - minV) / (maxV - minV)) * plotH
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }

      ctx.fillStyle = '#94a3b8'
      ctx.font = '10px monospace'
      for (let i = 0; i <= 4; i++) {
        const val = maxV - ((maxV - minV) / 4) * i
        const y = padT + (plotH / 4) * i + 3
        ctx.fillText(val.toFixed(2), 4, y)
      }
      ctx.fillText(`${minT.toFixed(2)}s`, padL, h - 8)
      ctx.fillText(`${((minT + maxT) * 0.5).toFixed(2)}s`, padL + plotW * 0.5 - 16, h - 8)
      ctx.fillText(`${maxT.toFixed(2)}s`, padL + plotW - 36, h - 8)
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
      last = now
      if (running && simRef.current && labRef.current && tab === 'scope') {
        const vals = simRef.current.step(dt)
        const t = simRef.current.getTime()
        for (const [k, v] of Object.entries(vals)) {
          labRef.current.recordSample(k, v, t)
        }
      }
      if (tab === 'scope') drawScope()
      uiTimer += dt
      if (uiTimer >= 0.12) {
        uiTimer = 0
        setTickCount((c) => c + 1)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [running, tab, visibleChannels])

  const stepOnce = () => {
    const sim = simRef.current
    const lab = labRef.current
    if (!sim || !lab) return
    const vals = sim.step(1 / 30)
    const t = sim.getTime()
    for (const [k, v] of Object.entries(vals)) lab.recordSample(k, v, t)
    setTickCount((c) => c + 1)
  }

  const resetSim = () => {
    const sim = simRef.current
    const lab = labRef.current
    if (!sim || !lab) return
    sim.reset()
    lab.clearData()
    const vals = sim.readChannels()
    for (const [k, v] of Object.entries(vals)) lab.recordSample(k, v, 0)
    setTickCount((c) => c + 1)
  }

  const handleParamChange = (key: string, val: number) => {
    simRef.current?.setParam(key, val)
    setParamValues((prev) => ({ ...prev, [key]: val }))
  }

  const handleAddMarker = () => {
    const lab = labRef.current
    const sim = simRef.current
    if (!lab || !sim) return
    lab.addAnnotation(markerLabel || 'Marker', undefined, sim.getTime())
    setTickCount((c) => c + 1)
  }

  const handleExportCSV = () => {
    const lab = labRef.current
    if (!lab) return
    const csv = lab.exportCSV()
    downloadFile(`miniforge-lab-${presetId}.csv`, csv, 'text/csv;charset=utf-8')
    onNotify?.(`Exported miniforge-lab-${presetId}.csv`)
  }

  const handleExportJSON = () => {
    const lab = labRef.current
    if (!lab) return
    const json = lab.exportJSON(presetMeta.title)
    downloadFile(`miniforge-lab-${presetId}.json`, json, 'application/json;charset=utf-8')
    onNotify?.(`Exported miniforge-lab-${presetId}.json`)
  }

  const saveProjectSettings = () => {
    onPatchProject((draft) => {
      draft.settings.lab = { ...settings }
    })
    onNotify?.('Virtual Lab project settings saved')
  }

  const activeScene = project.scenes.find((s) => s.id === project.activeScene) ?? project.scenes[0]
  const sceneApparatus = (activeScene?.entities ?? []).flatMap((e) =>
    e.components
      .filter((c) => c.type === 'labApparatus')
      .map((c, idx) => ({
        key: `${e.id}-app-${idx}`,
        entityName: e.name,
        preset: String(c.preset || 'pendulum'),
        prefix: String(c.channelPrefix || c.preset || 'lab'),
      })),
  )
  const sceneSensors = (activeScene?.entities ?? []).flatMap((e) =>
    e.components
      .filter((c) => c.type === 'labSensor')
      .map((c, idx) => ({
        key: `${e.id}-sen-${idx}`,
        entityName: e.name,
        channel: String(c.channel || `${e.name}_${c.sensorType || 'position'}`),
        sensorType: String(c.sensorType || 'position'),
        axis: String(c.axis || 'y'),
        unit: String(c.unit || 'm'),
        hz: Number(c.sampleRateHz ?? 30),
        color: String(c.color || '#38bdf8'),
      })),
  )

  const statsMap: Record<string, LabChannelStats> = useMemo(() => {
    void tickCount
    return labRef.current?.getAllStats() ?? {}
  }, [tickCount])

  const channels = useMemo(() => {
    void tickCount
    return labRef.current?.listChannels() ?? []
  }, [tickCount])

  return (
    <div
      className="mf-backdrop"
      style={{ zIndex: 1140 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="mf-dialog mf-hud-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Virtual Lab Studio"
      >
        <header>
          <FlaskConical size={17} color="#38bdf8" />
          <h3>Virtual Lab Studio &amp; 3D Lab Constructor (Miniforge 4.0)</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', marginRight: 8 }}>
            <button
              type="button"
              className={tab === 'builder' ? 'mf-primary' : ''}
              onClick={() => setTab('builder')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 12 }}
            >
              <Boxes size={13} />
              3D Lab Kit Builder
            </button>
            <button
              type="button"
              className={tab === 'scope' ? 'mf-primary' : ''}
              onClick={() => setTab('scope')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 12 }}
            >
              <Activity size={13} />
              Oscilloscope Sandbox
            </button>
            <button
              type="button"
              className={tab === 'scene' ? 'mf-primary' : ''}
              onClick={() => setTab('scene')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 12 }}
            >
              <Settings2 size={13} />
              Scene ({sceneApparatus.length + sceneSensors.length})
            </button>
          </div>
          <button type="button" className="mf-close" style={{ marginLeft: 0 }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="mf-dialog-body" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', padding: 0 }}>
          {tab === 'builder' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 18, flex: 1, overflowY: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Build a 3D Virtual Laboratory in Seconds</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Click <strong>+ Add to Scene</strong> (or drag any card from the bottom <strong>Lab Kit</strong> dock tab directly onto the 3D Viewport). Every rig comes pre-wired with 3D geometry, Inspector parameters, live Play sliders, and Oscilloscope telemetry.
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
                {LAB_BLUEPRINTS.map((bp) => (
                  <div
                    key={bp.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: 13,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'rgba(255,255,255,0.03)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: bp.color }} />
                          <strong style={{ fontSize: 13 }}>{bp.title}</strong>
                        </div>
                        <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, background: 'rgba(56,189,248,0.16)', color: '#7dd3fc' }}>
                          {bp.badge}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6, lineHeight: 1.4 }}>
                        {bp.description}
                      </div>
                      {bp.formula && (
                        <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#7dd3fc', marginTop: 6 }}>
                          {bp.formula}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{bp.category}</span>
                      <button
                        type="button"
                        className="mf-primary"
                        onClick={() => onSpawnBlueprint(bp.id)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px' }}
                      >
                        <Plus size={13} />
                        Add to Scene
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'scope' && (
            <div style={{ display: 'grid', gridTemplateColumns: '310px 1fr', gap: 16, padding: 16, flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', paddingRight: 4 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginBottom: 6, textTransform: 'uppercase' }}>
                    Scientific Preset
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {LAB_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPresetId(p.id)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: presetId === p.id ? '1px solid #38bdf8' : '1px solid var(--border)',
                          background: presetId === p.id ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255,255,255,0.03)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>{p.title}</div>
                        <div style={{ fontSize: 11, color: '#7dd3fc', fontFamily: 'monospace', marginTop: 2 }}>{p.formula}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginBottom: 8, textTransform: 'uppercase' }}>
                    Parameters ({presetMeta.category})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {presetMeta.params.map((param) => {
                      const val = paramValues[param.key] ?? param.defaultValue
                      return (
                        <label key={param.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>{param.label}</span>
                            <span style={{ fontFamily: 'monospace', color: '#7dd3fc' }}>
                              {val.toFixed(param.step < 0.05 ? 3 : param.step < 1 ? 2 : 0)} {param.unit}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={param.min}
                            max={param.max}
                            step={param.step}
                            value={val}
                            onChange={(e) => handleParamChange(param.key, Number(e.target.value))}
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>

                <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginBottom: 6, textTransform: 'uppercase' }}>
                    Experiment Marker
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      value={markerLabel}
                      onChange={(e) => setMarkerLabel(e.target.value)}
                      placeholder="Marker label"
                      style={{ flex: 1 }}
                    />
                    <button type="button" onClick={handleAddMarker} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Tag size={13} />
                      Mark
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, overflowY: 'auto' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="mf-primary"
                      onClick={() => setRunning((r) => !r)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      {running ? <Pause size={14} /> : <Play size={14} />}
                      {running ? 'Pause' : 'Run'}
                    </button>
                    <button type="button" onClick={stepOnce} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <SkipForward size={14} />
                      Step
                    </button>
                    <button type="button" onClick={resetSim} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <RotateCcw size={14} />
                      Reset
                    </button>
                    <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--muted)', marginLeft: 6 }}>
                      t = {(simRef.current?.getTime() ?? 0).toFixed(2)} s
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button type="button" onClick={handleExportCSV} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Download size={14} />
                      Export CSV
                    </button>
                    <button type="button" onClick={handleExportJSON} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Download size={14} />
                      Export JSON
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {channels.map((ch) => {
                    const active = visibleChannels[ch.id] !== false
                    const st = statsMap[ch.id]
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setVisibleChannels((prev) => ({ ...prev, [ch.id]: !active }))}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 999,
                          border: `1px solid ${active ? ch.color : 'var(--border)'}`,
                          opacity: active ? 1 : 0.45,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: ch.color }} />
                        <span>{ch.label}</span>
                        <strong style={{ fontFamily: 'monospace' }}>
                          {st?.current !== null && st?.current !== undefined ? st.current.toFixed(3) : '—'} {ch.unit}
                        </strong>
                      </button>
                    )
                  })}
                </div>

                <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: '#090d14' }}>
                  <canvas ref={canvasRef} style={{ width: '100%', height: 280, display: 'block' }} />
                </div>

                <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.04)', textAlign: 'left' }}>
                        <th style={{ padding: '7px 10px' }}>Channel</th>
                        <th style={{ padding: '7px 8px' }}>Current</th>
                        <th style={{ padding: '7px 8px' }}>Min</th>
                        <th style={{ padding: '7px 8px' }}>Max</th>
                        <th style={{ padding: '7px 8px' }}>Mean</th>
                        <th style={{ padding: '7px 8px' }}>RMS</th>
                        <th style={{ padding: '7px 8px' }}>StdDev</th>
                        <th style={{ padding: '7px 8px' }}>Samples</th>
                      </tr>
                    </thead>
                    <tbody>
                      {channels.map((ch) => {
                        const st = statsMap[ch.id]
                        const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toFixed(3))
                        return (
                          <tr key={ch.id} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ width: 8, height: 8, borderRadius: '50%', background: ch.color }} />
                              <span>{ch.label} ({ch.unit})</span>
                            </td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.current)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.min)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.max)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.mean)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.rms)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{fmt(st?.stdDev)}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{st?.count ?? 0}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'scene' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, padding: 18, flex: 1, overflowY: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Project Virtual Lab Settings</div>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>Enable Virtual Lab Runtime</span>
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>Auto-Start Recording on Play</span>
                  <input
                    type="checkbox"
                    checked={settings.autoRecord}
                    onChange={(e) => setSettings((s) => ({ ...s, autoRecord: e.target.checked }))}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>Show Live Oscilloscope &amp; Controls in Play / Export</span>
                  <input
                    type="checkbox"
                    checked={settings.showOverlay}
                    onChange={(e) => setSettings((s) => ({ ...s, showOverlay: e.target.checked }))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
                  <span>Experiment Title</span>
                  <input
                    value={settings.experimentTitle}
                    onChange={(e) => setSettings((s) => ({ ...s, experimentTitle: e.target.value }))}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
                    <span>Default Sample Rate (Hz)</span>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={settings.defaultSampleRateHz}
                      onChange={(e) => setSettings((s) => ({ ...s, defaultSampleRateHz: Math.max(1, Number(e.target.value) || 30) }))}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
                    <span>Max Samples / Channel</span>
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      step={100}
                      value={settings.maxSamplesPerChannel}
                      onChange={(e) => setSettings((s) => ({ ...s, maxSamplesPerChannel: Math.max(100, Number(e.target.value) || 2000) }))}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button type="button" className="mf-primary" onClick={saveProjectSettings}>
                    Save Lab Settings
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  Active Scene Lab Rigs ({sceneApparatus.length}) &amp; Sensors ({sceneSensors.length})
                </div>
                {sceneApparatus.length === 0 && sceneSensors.length === 0 ? (
                  <div style={{ padding: 16, borderRadius: 8, border: '1px dashed var(--border)', color: 'var(--muted)', fontSize: 12 }}>
                    No lab apparatuses or sensors in the active scene yet. Switch to <strong>3D Lab Kit Builder</strong> or drag items from the bottom <strong>Lab Kit</strong> dock tab into the 3D Viewport.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {sceneApparatus.map((a) => (
                      <div
                        key={a.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid rgba(56, 189, 248, 0.3)',
                          background: 'rgba(56, 189, 248, 0.08)',
                          fontSize: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600 }}>{a.entityName}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            3D Apparatus · preset: {a.preset} · channel prefix: {a.prefix}
                          </div>
                        </div>
                        <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, background: 'rgba(56,189,248,0.2)', color: '#7dd3fc' }}>
                          RK4 3D
                        </span>
                      </div>
                    ))}
                    {sceneSensors.map((s) => (
                      <div
                        key={s.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border)',
                          background: 'rgba(255,255,255,0.03)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: s.color }} />
                          <div>
                            <div style={{ fontWeight: 600 }}>{s.channel}</div>
                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                              Entity: {s.entityName} · {s.sensorType} ({s.axis}) · {s.unit}
                            </div>
                          </div>
                        </div>
                        <span style={{ fontFamily: 'monospace', color: '#7dd3fc' }}>{s.hz} Hz</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
