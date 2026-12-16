import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_XR_SETTINGS,
  getScene,
  makeEntity,
  uid,
  type EventGraphData,
  type Project,
  type Vec3,
  type XRLocomotionMode,
  type XRSettings,
} from '../../../packages/project-schema/src'
import { computeTeleportArc, XRRuntime, type XRMode } from '../../../packages/runtime/src'
import { Glasses, Hand, Move3d, PanelTop, Play, RotateCw, Settings2, Sparkles, Square, X } from 'lucide-react'

type Props = {
  project: Project
  onPatchProject: (fn: (p: Project) => void) => void
  onClose: () => void
  onNotify?: (msg: string) => void
}

type StudioTab = 'emulator' | 'settings'
type CameraView = 'overview' | 'hmd'

function projectPoint(
  p: Vec3,
  camPos: Vec3,
  yaw: number,
  pitch: number,
  w: number,
  h: number,
): { sx: number; sy: number; depth: number; scale: number } | null {
  const dx = p[0] - camPos[0]
  const dy = p[1] - camPos[1]
  const dz = p[2] - camPos[2]
  const cy = Math.cos(-yaw)
  const sy = Math.sin(-yaw)
  const rx = dx * cy - dz * sy
  const rz1 = dx * sy + dz * cy
  const cp = Math.cos(-pitch)
  const sp = Math.sin(-pitch)
  const ry = dy * cp - rz1 * sp
  const rz = dy * sp + rz1 * cp
  // Camera looks along -Z
  const depth = -rz
  if (depth <= 0.12) return null
  const fov = Math.min(w, h) * 0.85
  const scale = fov / depth
  return { sx: w * 0.5 + rx * scale, sy: h * 0.5 - ry * scale, depth, scale }
}

export function XRStudio({ project, onPatchProject, onClose, onNotify }: Props) {
  const xrSettings = useMemo<Required<XRSettings>>(
    () => ({ ...DEFAULT_XR_SETTINGS, ...(project.settings.xr ?? {}) }),
    [project.settings.xr],
  )
  const [tab, setTab] = useState<StudioTab>('emulator')
  const [camView, setCamView] = useState<CameraView>('overview')
  const [xrSupported, setXrSupported] = useState(false)
  const [mode, setMode] = useState<XRMode>('none')
  const [headYaw, setHeadYaw] = useState(0)
  const [headPitch, setHeadPitch] = useState(-0.1)
  const [rightPos, setRightPos] = useState<Vec3>([0.32, 1.25, -0.55])
  const [rightPitch, setRightPitch] = useState(-0.22)
  const [aimTeleport, setAimTeleport] = useState(false)
  const [eventsLog, setEventsLog] = useState<string[]>([])
  const [statusMsg, setStatusMsg] = useState('')

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const runtimeRef = useRef<XRRuntime | null>(null)
  const simEntitiesRef = useRef<
    Array<{
      id: string
      name: string
      position: Vec3
      rotation: Vec3
      grabbable?: { enabled: boolean; grabMode: 'free' | 'snap' | 'two-hand'; throwVelocityScale: number; returnOnDrop: boolean }
      panel?: { title: string; text: string; width: number; height: number; interactive: boolean; billboard: boolean }
    }>
  >([])

  const pushLog = useCallback((msg: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' })
    setEventsLog((prev) => [`[${time}] ${msg}`, ...prev].slice(0, 10))
  }, [])

  // Mirror current scene XR entities into local simulation snapshot for interactive testing
  useEffect(() => {
    const scene = getScene(project)
    simEntitiesRef.current = scene.entities
      .filter((e) => e.active)
      .map((e) => {
        const g = e.components.find((c) => c.type === 'xrGrabbable')
        const pn = e.components.find((c) => c.type === 'xrPanel')
        return {
          id: e.id,
          name: e.name,
          position: [...e.transform.position] as Vec3,
          rotation: [...e.transform.rotation] as Vec3,
          grabbable: g
            ? {
                enabled: g.enabled !== false,
                grabMode: (g.grabMode as 'free' | 'snap' | 'two-hand') ?? 'free',
                throwVelocityScale: Number(g.throwVelocityScale ?? 1.15) || 1.15,
                returnOnDrop: Boolean(g.returnOnDrop),
              }
            : undefined,
          panel: pn
            ? {
                title: String(pn.title ?? e.name),
                text: String(pn.text ?? 'VR Interactive Panel'),
                width: Number(pn.width ?? 1.6) || 1.6,
                height: Number(pn.height ?? 1.0) || 1.0,
                interactive: pn.interactive !== false,
                billboard: Boolean(pn.billboard),
              }
            : undefined,
        }
      })
  }, [project])

  // Initialize XRRuntime instance for studio preview & emulator
  useEffect(() => {
    const rt = new XRRuntime({
      settings: xrSettings,
      sceneAdapter: {
        listGrabbables: () =>
          simEntitiesRef.current
            .filter((e) => e.grabbable)
            .map((e) => ({
              id: e.id,
              position: [...e.position] as Vec3,
              rotation: [...e.rotation] as Vec3,
              ...e.grabbable!,
            })),
        listPanels: () =>
          simEntitiesRef.current
            .filter((e) => e.panel)
            .map((e) => ({
              id: e.id,
              position: [...e.position] as Vec3,
              rotation: [...e.rotation] as Vec3,
              ...e.panel!,
            })),
        setEntityTransform: (id, pos, rot) => {
          const item = simEntitiesRef.current.find((e) => e.id === id)
          if (item) {
            item.position = [...pos] as Vec3
            if (rot) item.rotation = [...rot] as Vec3
          }
        },
        setPanelText: (id, text) => {
          const item = simEntitiesRef.current.find((e) => e.id === id)
          if (item?.panel) item.panel.text = text
        },
      },
    })
    runtimeRef.current = rt
    void rt.isSupported().then(setXrSupported)
    rt.on('sessionStart', ({ mode: m }) => {
      setMode(m)
      pushLog(`Session started (${m})`)
    })
    rt.on('sessionEnd', ({ previousMode }) => {
      setMode('none')
      pushLog(`Session ended (${previousMode})`)
    })
    rt.on('teleport', ({ to }) => pushLog(`Teleported to [${to.map((n) => n.toFixed(1)).join(', ')}]`))
    rt.on('snapTurn', ({ degrees }) => pushLog(`Snap turn ${degrees > 0 ? '+' : ''}${degrees}°`))
    rt.on('grab', ({ hand, entityId }) => pushLog(`Grabbed "${entityId}" (${hand})`))
    rt.on('release', ({ hand, entityId, throwVelocity }) =>
      pushLog(`Released "${entityId}" (${hand}) v=[${throwVelocity.map((n) => n.toFixed(1)).join(', ')}]`),
    )
    rt.on('panelClick', ({ entityId, uv }) => pushLog(`Clicked 3D panel "${entityId}" at UV(${uv[0].toFixed(2)}, ${uv[1].toFixed(2)})`))

    void rt.enterVR({ emulator: true })
    return () => {
      rt.dispose()
      runtimeRef.current = null
    }
  }, [])

  // Sync emulator inputs to XRRuntime
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    rt.updateSettings(xrSettings)
    rt.setEmulatorInput({
      headYaw,
      headPitch,
      eyeHeight: xrSettings.eyeHeight,
      right: {
        position: rightPos,
        rotation: [rightPitch, 0, 0],
        b: aimTeleport,
      },
    })
  }, [xrSettings, headYaw, headPitch, rightPos, rightPitch, aimTeleport])

  // Render live 3D VR emulator preview loop
  useEffect(() => {
    let alive = true
    let raf = 0
    const draw = () => {
      if (!alive) return
      const rt = runtimeRef.current
      const canvas = canvasRef.current
      if (rt && canvas) {
        rt.update(1 / 60)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const w = canvas.width
          const h = canvas.height
          ctx.fillStyle = '#090d16'
          ctx.fillRect(0, 0, w, h)

          const rig = rt.getRigPosition()
          const head = rt.getHeadPose()
          const left = rt.getController('left')
          const right = rt.getController('right')
          const camPos: Vec3 = camView === 'hmd' ? head.position : [rig[0] + 0, rig[1] + 4.4, rig[2] + 5.6]
          const camYaw = camView === 'hmd' ? head.rotation[1] : 0
          const camPitch = camView === 'hmd' ? head.rotation[0] : -0.58

          // Floor grid
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)'
          ctx.lineWidth = 1
          for (let i = -8; i <= 8; i++) {
            const a1 = projectPoint([i, 0, -8], camPos, camYaw, camPitch, w, h)
            const a2 = projectPoint([i, 0, 8], camPos, camYaw, camPitch, w, h)
            if (a1 && a2) {
              ctx.beginPath()
              ctx.moveTo(a1.sx, a1.sy)
              ctx.lineTo(a2.sx, a2.sy)
              ctx.stroke()
            }
            const b1 = projectPoint([-8, 0, i], camPos, camYaw, camPitch, w, h)
            const b2 = projectPoint([8, 0, i], camPos, camYaw, camPitch, w, h)
            if (b1 && b2) {
              ctx.beginPath()
              ctx.moveTo(b1.sx, b1.sy)
              ctx.lineTo(b2.sx, b2.sy)
              ctx.stroke()
            }
          }

          // Draw scene entities (grabbables & 3D panels)
          for (const ent of simEntitiesRef.current) {
            const proj = projectPoint(ent.position, camPos, camYaw, camPitch, w, h)
            if (!proj) continue
            if (ent.panel) {
              const pw = Math.max(48, ent.panel.width * proj.scale * 0.65)
              const ph = Math.max(30, ent.panel.height * proj.scale * 0.65)
              const hovered = right.hoveredPanelId === ent.id || left.hoveredPanelId === ent.id
              ctx.fillStyle = hovered ? 'rgba(124, 58, 237, 0.35)' : 'rgba(30, 41, 59, 0.82)'
              ctx.strokeStyle = hovered ? '#a78bfa' : '#38bdf8'
              ctx.lineWidth = hovered ? 2 : 1.2
              ctx.fillRect(proj.sx - pw * 0.5, proj.sy - ph * 0.5, pw, ph)
              ctx.strokeRect(proj.sx - pw * 0.5, proj.sy - ph * 0.5, pw, ph)
              ctx.fillStyle = '#e2e8f0'
              ctx.font = 'bold 11px sans-serif'
              ctx.fillText(ent.panel.title.slice(0, 22), proj.sx - pw * 0.45, proj.sy - ph * 0.15)
              ctx.font = '10px monospace'
              ctx.fillStyle = '#94a3b8'
              ctx.fillText(ent.panel.text.slice(0, 26), proj.sx - pw * 0.45, proj.sy + ph * 0.18)
            } else {
              const grabbed = right.grabbedEntityId === ent.id || left.grabbedEntityId === ent.id
              const hovered = right.hoveredEntityId === ent.id || left.hoveredEntityId === ent.id
              const rad = Math.max(5, Math.min(26, proj.scale * 0.24))
              ctx.fillStyle = grabbed ? '#f59e0b' : ent.grabbable ? (hovered ? '#34d399' : '#10b981') : '#64748b'
              ctx.beginPath()
              ctx.arc(proj.sx, proj.sy, rad, 0, Math.PI * 2)
              ctx.fill()
              ctx.fillStyle = '#f8fafc'
              ctx.font = '10px sans-serif'
              ctx.fillText(ent.name, proj.sx + rad + 4, proj.sy + 3)
            }
          }

          // Draw VR Rig head & controllers
          if (camView === 'overview') {
            const hp = projectPoint(head.position, camPos, camYaw, camPitch, w, h)
            if (hp) {
              ctx.fillStyle = '#a855f7'
              ctx.beginPath()
              ctx.arc(hp.sx, hp.sy, 8, 0, Math.PI * 2)
              ctx.fill()
              ctx.fillStyle = '#e9d5ff'
              ctx.font = 'bold 10px sans-serif'
              ctx.fillText('HMD', hp.sx + 10, hp.sy + 3)
            }
          }

          for (const [ctrl, color] of [
            [left, '#60a5fa'],
            [right, '#f472b6'],
          ] as const) {
            const cp = projectPoint(ctrl.pose.position, camPos, camYaw, camPitch, w, h)
            const rayEnd: Vec3 = [
              ctrl.rayOrigin[0] + ctrl.rayDirection[0] * 3.5,
              ctrl.rayOrigin[1] + ctrl.rayDirection[1] * 3.5,
              ctrl.rayOrigin[2] + ctrl.rayDirection[2] * 3.5,
            ]
            const ep = projectPoint(rayEnd, camPos, camYaw, camPitch, w, h)
            if (cp && ep) {
              ctx.strokeStyle = color
              ctx.lineWidth = 1.6
              ctx.beginPath()
              ctx.moveTo(cp.sx, cp.sy)
              ctx.lineTo(ep.sx, ep.sy)
              ctx.stroke()
            }
            if (cp) {
              ctx.fillStyle = color
              ctx.beginPath()
              ctx.arc(cp.sx, cp.sy, 5, 0, Math.PI * 2)
              ctx.fill()
            }
          }

          // Draw parabolic teleportation arc when aiming
          const arc = aimTeleport
            ? computeTeleportArc(right.rayOrigin, right.rayDirection, 'right', { floorY: rig[1] })
            : rt.getTeleportArc()
          if (arc.active && arc.points.length > 1) {
            ctx.strokeStyle = arc.valid ? '#22d3ee' : '#f87171'
            ctx.lineWidth = 2.2
            ctx.beginPath()
            let started = false
            for (const pt of arc.points) {
              const p2 = projectPoint(pt, camPos, camYaw, camPitch, w, h)
              if (!p2) continue
              if (!started) {
                ctx.moveTo(p2.sx, p2.sy)
                started = true
              } else {
                ctx.lineTo(p2.sx, p2.sy)
              }
            }
            ctx.stroke()
            if (arc.target) {
              const tp = projectPoint(arc.target, camPos, camYaw, camPitch, w, h)
              if (tp) {
                ctx.strokeStyle = '#22d3ee'
                ctx.beginPath()
                ctx.arc(tp.sx, tp.sy, 9, 0, Math.PI * 2)
                ctx.stroke()
              }
            }
          }

          // HUD overlay
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          ctx.font = '11px monospace'
          ctx.fillText(
            `Mode: ${rt.getMode()} | Rig: [${rig.map((n) => n.toFixed(1)).join(', ')}] | View: ${camView.toUpperCase()}`,
            10,
            18,
          )
        }
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
    }
  }, [camView, aimTeleport])

  const patchXR = (patch: Partial<XRSettings>) => {
    onPatchProject((p) => {
      p.settings.xr = { ...DEFAULT_XR_SETTINGS, ...(p.settings.xr ?? {}), ...patch }
    })
  }

  const handleSpawnVRStarter = () => {
    onPatchProject((p) => {
      p.settings.xr = { ...DEFAULT_XR_SETTINGS, ...(p.settings.xr ?? {}), enabled: true, emulateInEditor: true }
      const scene = getScene(p)

      let grabEnt = scene.entities.find((e) => e.components.some((c) => c.type === 'xrGrabbable'))
      if (!grabEnt) {
        grabEnt = makeEntity('VR Lab Cube', 'box')
        grabEnt.transform.position = [0.35, 1.15, -1.6]
        grabEnt.transform.scale = [0.45, 0.45, 0.45]
        grabEnt.components.push({
          type: 'xrGrabbable',
          enabled: true,
          grabMode: 'free',
          throwVelocityScale: 1.2,
          returnOnDrop: false,
        })
        scene.entities.push(grabEnt)
      }

      let panelEnt = scene.entities.find((e) => e.components.some((c) => c.type === 'xrPanel'))
      if (!panelEnt) {
        panelEnt = makeEntity('VR Info Panel', 'box')
        panelEnt.transform.position = [-0.4, 1.55, -2.4]
        panelEnt.transform.scale = [1.6, 0.9, 0.05]
        panelEnt.components.push({
          type: 'xrPanel',
          enabled: true,
          title: 'VR Lab Control',
          text: 'Point right laser & pull trigger',
          width: 1.6,
          height: 0.9,
          interactive: true,
          billboard: false,
        })
        scene.entities.push(panelEnt)
      }

      const driverName = 'VR Session Bootstrap'
      let graphAsset = p.assets.find((a) => a.type === 'graph' && a.name === driverName)
      const nStart = uid('n')
      const nEnter = uid('n')
      const nText = uid('n')
      const graphData: EventGraphData = {
        version: 1,
        variables: [],
        functions: [],
        nodes: [
          { id: nStart, type: 'event.start', x: 60, y: 120 },
          { id: nEnter, type: 'xr.enterVR', x: 300, y: 120, inputs: { emulator: true } },
          {
            id: nText,
            type: 'xr.setPanelText',
            x: 600,
            y: 120,
            inputs: { entity: panelEnt.id, text: 'VR Session Active — Grab Cube!' },
          },
        ],
        edges: [
          { id: uid('e'), fromNode: nStart, fromPin: 'exec', toNode: nEnter, toPin: 'exec' },
          { id: uid('e'), fromNode: nEnter, fromPin: 'completed', toNode: nText, toPin: 'exec' },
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
          properties: {},
        }
        p.assets.push(graphAsset)
      }

      let rigCtrl = scene.entities.find((e) => e.name === 'VR Rig Controller')
      if (!rigCtrl) {
        rigCtrl = makeEntity('VR Rig Controller', 'empty')
        rigCtrl.components.push({ type: 'eventGraph', asset: graphAsset.id })
        scene.entities.push(rigCtrl)
      } else if (!rigCtrl.components.some((c) => c.type === 'eventGraph' && c.asset === graphAsset!.id)) {
        rigCtrl.components.push({ type: 'eventGraph', asset: graphAsset.id })
      }
    })
    const msg = 'Spawned VR Lab Cube (xrGrabbable), VR Info Panel (xrPanel) & Event Graph bootstrap!'
    setStatusMsg(msg)
    onNotify?.(msg)
  }

  return (
    <div
      className="mf-backdrop"
      style={{ zIndex: 1140 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="mf-dialog mf-hud-dialog" role="dialog" aria-modal="true" aria-label="VR / WebXR Studio">
        <header>
          <Glasses size={17} />
          <h3>VR / WebXR Studio &amp; Desktop Emulator (Miniforge 4.0)</h3>
          <button type="button" className="mf-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div
          className="mf-dialog-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(480px, 1.35fr) minmax(340px, 1fr)',
            gap: 18,
            padding: '16px 18px',
            overflow: 'auto',
          }}
        >
          {/* Left: Live Desktop VR Emulator Viewport & Event Log */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span
                  style={{
                    fontSize: 11,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: mode === 'immersive-vr' ? 'rgba(34,197,94,0.2)' : mode === 'desktop-emulator' ? 'rgba(124,58,237,0.22)' : 'rgba(148,163,184,0.18)',
                    border: '1px solid rgba(167,139,250,0.4)',
                  }}
                >
                  {mode === 'immersive-vr' ? 'WebXR Headset Active' : mode === 'desktop-emulator' ? 'Desktop VR Emulator' : 'Idle'}
                </span>
                <span style={{ fontSize: 11, opacity: 0.75 }}>
                  Hardware WebXR: {xrSupported ? 'Available' : 'Not detected (Emulator ready)'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className={camView === 'overview' ? 'primary' : ''} onClick={() => setCamView('overview')}>
                  3D Overview
                </button>
                <button type="button" className={camView === 'hmd' ? 'primary' : ''} onClick={() => setCamView('hmd')}>
                  HMD View
                </button>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={660}
              height={430}
              style={{
                width: '100%',
                height: 430,
                borderRadius: 10,
                border: '1px solid var(--border, rgba(255,255,255,0.12))',
                background: '#090d16',
              }}
            />

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {mode === 'none' ? (
                <button type="button" className="mf-primary" onClick={() => void runtimeRef.current?.enterVR({ emulator: !xrSupported })}>
                  <Play size={13} /> Enter VR / Emulator
                </button>
              ) : (
                <button type="button" onClick={() => void runtimeRef.current?.exitVR()}>
                  <Square size={13} /> Exit VR
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const rt = runtimeRef.current
                  if (!rt) return
                  const right = rt.getController('right')
                  if (right.grabbedEntityId) rt.release('right')
                  else rt.grab('right')
                }}
              >
                <Hand size={13} /> Grab / Release (Right)
              </button>
              <button
                type="button"
                onClick={() => {
                  const rt = runtimeRef.current
                  if (!rt) return
                  const right = rt.getController('right')
                  const arc = computeTeleportArc(right.rayOrigin, right.rayDirection, 'right', { floorY: rt.getRigPosition()[1] })
                  if (arc.valid && arc.target) rt.teleportTo(arc.target)
                }}
              >
                <Move3d size={13} /> Teleport
              </button>
              <button type="button" onClick={() => runtimeRef.current?.snapTurn(-xrSettings.snapTurnDegrees)}>
                <RotateCw size={13} /> -{xrSettings.snapTurnDegrees}°
              </button>
              <button type="button" onClick={() => runtimeRef.current?.snapTurn(xrSettings.snapTurnDegrees)}>
                <RotateCw size={13} /> +{xrSettings.snapTurnDegrees}°
              </button>
              <button type="button" onClick={() => runtimeRef.current?.clickPanel('right')}>
                <PanelTop size={13} /> Click 3D Panel
              </button>
            </div>

            <div
              style={{
                padding: 10,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid var(--border, rgba(255,255,255,0.1))',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 11,
                minHeight: 110,
                maxHeight: 140,
                overflowY: 'auto',
              }}
            >
              {eventsLog.length === 0 ? (
                <div style={{ opacity: 0.6 }}>VR interaction events will appear here…</div>
              ) : (
                eventsLog.map((line, idx) => <div key={idx}>{line}</div>)
              )}
            </div>
          </div>

          {/* Right: Emulator Controls / Project XR Settings */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className={tab === 'emulator' ? 'primary' : ''} onClick={() => setTab('emulator')}>
                <Glasses size={13} /> Emulator Controls
              </button>
              <button type="button" className={tab === 'settings' ? 'primary' : ''} onClick={() => setTab('settings')}>
                <Settings2 size={13} /> Project XR Settings
              </button>
            </div>

            {tab === 'emulator' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Head Yaw ({((headYaw * 180) / Math.PI).toFixed(0)}°)
                  <input type="range" min={-3.14} max={3.14} step={0.05} value={headYaw} onChange={(e) => setHeadYaw(Number(e.target.value))} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Head Pitch ({((headPitch * 180) / Math.PI).toFixed(0)}°)
                  <input type="range" min={-1.2} max={1.2} step={0.05} value={headPitch} onChange={(e) => setHeadPitch(Number(e.target.value))} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Right Hand X ({rightPos[0].toFixed(2)} m)
                  <input type="range" min={-1.2} max={1.2} step={0.04} value={rightPos[0]} onChange={(e) => setRightPos([Number(e.target.value), rightPos[1], rightPos[2]])} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Right Hand Y ({rightPos[1].toFixed(2)} m)
                  <input type="range" min={0.5} max={2.0} step={0.04} value={rightPos[1]} onChange={(e) => setRightPos([rightPos[0], Number(e.target.value), rightPos[2]])} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Right Hand Z ({rightPos[2].toFixed(2)} m)
                  <input type="range" min={-1.5} max={0.2} step={0.04} value={rightPos[2]} onChange={(e) => setRightPos([rightPos[0], rightPos[1], Number(e.target.value)])} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Right Hand Ray Pitch ({((rightPitch * 180) / Math.PI).toFixed(0)}°)
                  <input type="range" min={-1.0} max={0.9} step={0.04} value={rightPitch} onChange={(e) => setRightPitch(Number(e.target.value))} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={aimTeleport} onChange={(e) => setAimTeleport(e.target.checked)} />
                  Show Parabolic Teleport Arc
                </label>
              </div>
            )}

            {tab === 'settings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={xrSettings.enabled} onChange={(e) => patchXR({ enabled: e.target.checked })} />
                  Enable WebXR / VR in Project
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={xrSettings.emulateInEditor} onChange={(e) => patchXR({ emulateInEditor: e.target.checked })} />
                  Allow Desktop VR Emulator Fallback
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Reference Space
                  <select
                    value={xrSettings.referenceSpace}
                    onChange={(e) => patchXR({ referenceSpace: e.target.value as XRSettings['referenceSpace'] })}
                  >
                    <option value="local-floor">local-floor (Standing / Roomscale)</option>
                    <option value="bounded-floor">bounded-floor (Guardian Bounds)</option>
                    <option value="local">local (Seated)</option>
                    <option value="viewer">viewer (3DOF)</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Locomotion Mode
                  <select
                    value={xrSettings.locomotion}
                    onChange={(e) => patchXR({ locomotion: e.target.value as XRLocomotionMode })}
                  >
                    <option value="both">Teleport + Smooth Locomotion</option>
                    <option value="teleport">Parabolic Teleport Only</option>
                    <option value="smooth">Smooth Thumbstick Only</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Snap Turn Angle (°)
                  <input
                    type="number"
                    min={15}
                    max={90}
                    step={15}
                    value={xrSettings.snapTurnDegrees}
                    onChange={(e) => patchXR({ snapTurnDegrees: Math.max(15, Math.min(90, Number(e.target.value) || 45)) })}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  Default Eye Height (m)
                  <input
                    type="number"
                    min={0.8}
                    max={2.2}
                    step={0.05}
                    value={xrSettings.eyeHeight}
                    onChange={(e) => patchXR({ eyeHeight: Number(e.target.value) || 1.65 })}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={xrSettings.comfortVignette} onChange={(e) => patchXR({ comfortVignette: e.target.checked })} />
                  Comfort Vignette During Motion
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={xrSettings.enableHandTracking} onChange={(e) => patchXR({ enableHandTracking: e.target.checked })} />
                  Request WebXR Hand Tracking
                </label>
              </div>
            )}

            {/* 1-Click Scene Starter */}
            <div
              style={{
                marginTop: 'auto',
                padding: 12,
                borderRadius: 8,
                border: '1px solid rgba(167, 139, 250, 0.35)',
                background: 'rgba(124, 58, 237, 0.12)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 12 }}>Quick Scene Integration</strong>
              <div style={{ fontSize: 11, opacity: 0.85 }}>
                Adds an interactive <code>xrGrabbable</code> object, a 3D <code>xrPanel</code>, and an Event Graph VR bootstrap to the active scene.
              </div>
              <button type="button" onClick={handleSpawnVRStarter} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Sparkles size={14} /> Spawn VR Starter Kit in Scene
              </button>
              {statusMsg && <div style={{ fontSize: 11, color: '#c4b5fd' }}>{statusMsg}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
