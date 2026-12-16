import {
  DEFAULT_LAB_SETTINGS,
  makeEntity,
  uid,
  type EventGraphData,
  type Project,
  type Vec3,
} from '../../../packages/project-schema/src'
import { getLabPresetMeta } from '../../../packages/runtime/src/lab'

export type LabBlueprintId =
  | 'pendulum-rig'
  | 'spring-mass-rig'
  | 'projectile-rig'
  | 'rc-circuit-rig'
  | 'free-fall-tower'
  | 'inclined-plane'
  | 'distance-sensor'
  | 'speed-sensor'
  | 'lab-3d-monitor'
  | 'lab-3d-terminal'

export interface LabBlueprintDef {
  id: LabBlueprintId
  title: string
  category: 'Mechanics' | 'Electromagnetism' | 'Sensors' | '3D UI'
  badge: string
  color: string
  description: string
  formula?: string
}

export const LAB_BLUEPRINTS: LabBlueprintDef[] = [
  {
    id: 'pendulum-rig',
    title: '3D Pendulum Rig',
    category: 'Mechanics',
    badge: 'RK4 3D',
    color: '#38bdf8',
    description: 'Swinging 3D pendulum stand with live Length, Gravity & Damping sliders + Oscilloscope.',
    formula: 'θ″ = -(g/L)·sin(θ) - b·θ′',
  },
  {
    id: 'spring-mass-rig',
    title: '3D Spring-Mass Rig',
    category: 'Mechanics',
    badge: 'RK4 3D',
    color: '#a855f7',
    description: 'Harmonic oscillator frame with stretching 3D spring, hanging mass, stiffness k & damping c.',
    formula: 'm·x″ + c·x′ + k·x = F₀·cos(ωt)',
  },
  {
    id: 'projectile-rig',
    title: '3D Ballistic Launcher',
    category: 'Mechanics',
    badge: 'RK4 3D',
    color: '#f97316',
    description: 'Adjustable angle launcher firing a 3D projectile with quadratic air drag & range logging.',
    formula: 'a = g - (c_d/m)·|v|·v',
  },
  {
    id: 'rc-circuit-rig',
    title: '3D RC Circuit Bench',
    category: 'Electromagnetism',
    badge: 'RK4 3D',
    color: '#22c55e',
    description: 'Breadboard bench with live 3D Voltmeter bar & glowing capacitor LED driven by R, C & V₀.',
    formula: 'RC·dVc/dt + Vc = Vin(t)',
  },
  {
    id: 'free-fall-tower',
    title: '3D Free-Fall Tower',
    category: 'Mechanics',
    badge: 'Rapier3D',
    color: '#eab308',
    description: 'Real Rapier3D physics drop tower with bouncy sphere, height & speed sensors + EventGraph.',
    formula: 'y(t) = y₀ - ½·g·t²',
  },
  {
    id: 'inclined-plane',
    title: '3D Inclined Plane',
    category: 'Mechanics',
    badge: 'Rapier3D',
    color: '#ec4899',
    description: 'Angled friction ramp with sliding Rapier3D block and live position/speed telemetry.',
    formula: 'a = g·(sin α - μ·cos α)',
  },
  {
    id: 'distance-sensor',
    title: 'Laser Distance Sensor',
    category: 'Sensors',
    badge: 'Sensor',
    color: '#14b8a6',
    description: 'Standalone 3D rangefinder pod measuring distance to any target entity in the scene.',
  },
  {
    id: 'speed-sensor',
    title: 'Speed / Motion Tracker',
    category: 'Sensors',
    badge: 'Sensor',
    color: '#06b6d4',
    description: 'Standalone 3D motion sensor pod logging real-time speed |v| to the Oscilloscope.',
  },
  {
    id: 'lab-3d-monitor',
    title: '3D Interactive Lab Monitor',
    category: '3D UI',
    badge: '3D UI',
    color: '#38bdf8',
    description: 'In-world 3D monitor with live Oscilloscope, sliders, buttons, keyboard input & wheel scroll.',
  },
  {
    id: 'lab-3d-terminal',
    title: '3D Interactive Control Terminal',
    category: '3D UI',
    badge: '3D UI',
    color: '#a855f7',
    description: 'Scrollable 3D workstation terminal with toggles, sliders, keyboard command input & log.',
  },
]

function ensureLabMaterial(project: Project, id: string, name: string, color: string, roughness = 0.45, metalness = 0.25): string {
  const existing = project.assets.find((a) => a.id === id)
  if (existing) return existing.id
  project.assets.push({
    id,
    name,
    type: 'material',
    data: '',
    properties: { color, roughness, metalness },
  })
  return id
}

function makePart(
  name: string,
  shape: string,
  pos: Vec3,
  scale: Vec3,
  materialId: string,
  rot: Vec3 = [0, 0, 0],
) {
  const e = makeEntity(name, shape)
  e.transform.position = pos
  e.transform.rotation = rot
  e.transform.scale = scale
  const mesh = e.components.find((c) => c.type === 'mesh')
  if (mesh) mesh.material = materialId
  return e
}

/**
 * Spawns a complete, pre-wired 3D Virtual Lab apparatus or sensor directly into the active scene.
 * Automatically offsets position if previous lab rigs exist so multiple rigs form a clean laboratory bench row.
 * Returns the root entity ID (so the editor can immediately select it in Inspector).
 */
export function spawnLabBlueprint(
  draft: Project,
  blueprintId: LabBlueprintId,
  basePosition?: Vec3,
): string | null {
  draft.settings.lab = {
    ...DEFAULT_LAB_SETTINGS,
    ...(draft.settings.lab || {}),
    enabled: true,
    autoRecord: true,
    showOverlay: true,
  }

  const scene = draft.scenes.find((s) => s.id === draft.activeScene) ?? draft.scenes[0]
  if (!scene) return null

  // Count existing lab roots to auto-space rigs cleanly side-by-side
  const existingLabCount = scene.entities.filter((e) =>
    e.components.some((c) => c.type === 'labApparatus' || c.type === 'labSensor'),
  ).length
  const ox = basePosition ? basePosition[0] : existingLabCount * 3.6
  const oy = basePosition ? basePosition[1] : 0
  const oz = basePosition ? basePosition[2] : 0

  const matMetal = ensureLabMaterial(draft, 'lab-mat-metal', 'Lab Steel', '#475569', 0.35, 0.7)
  const matDark = ensureLabMaterial(draft, 'lab-mat-dark', 'Lab Base', '#1e293b', 0.65, 0.2)
  const matBlue = ensureLabMaterial(draft, 'lab-mat-blue', 'Lab Cyan', '#38bdf8', 0.3, 0.4)
  const matAmber = ensureLabMaterial(draft, 'lab-mat-amber', 'Lab Amber', '#f59e0b', 0.35, 0.45)
  const matGreen = ensureLabMaterial(draft, 'lab-mat-green', 'Lab Emerald', '#22c55e', 0.35, 0.3)
  const matPurple = ensureLabMaterial(draft, 'lab-mat-purple', 'Lab Purple', '#a855f7', 0.35, 0.35)
  const matOrange = ensureLabMaterial(draft, 'lab-mat-orange', 'Lab Orange', '#f97316', 0.35, 0.35)

  const suffix = existingLabCount > 0 ? ` #${existingLabCount + 1}` : ''
  const prefix = (base: string) => (existingLabCount > 0 ? `${base}${existingLabCount + 1}` : base)

  if (blueprintId === 'pendulum-rig') {
    const meta = getLabPresetMeta('pendulum')
    const defaultParams = Object.fromEntries(meta.params.map((p) => [p.key, p.defaultValue]))
    const L = defaultParams.length ?? 1.5
    const pivotY = oy + Math.max(2.6, L + 0.9)

    const root = makePart(`Pendulum Rig${suffix}`, 'box', [ox, oy + 0.08, oz], [1.6, 0.16, 1.0], matDark)
    const post = makePart(`Pendulum Stand${suffix}`, 'box', [ox - 0.65, oy + pivotY * 0.5, oz], [0.12, pivotY, 0.12], matMetal)
    const arm = makePart(`Pendulum Arm${suffix}`, 'box', [ox - 0.32, pivotY, oz], [0.78, 0.1, 0.1], matMetal)
    const pivot = makePart(`Pendulum Pivot${suffix}`, 'sphere', [ox, pivotY, oz], [0.16, 0.16, 0.16], matAmber)
    const rod = makePart(`Pendulum Rod${suffix}`, 'cylinder', [ox, pivotY - L * 0.5, oz], [0.06, L, 0.06], matMetal)
    const bob = makePart(`Pendulum Bob${suffix}`, 'sphere', [ox, pivotY - L, oz], [0.42, 0.42, 0.42], matBlue)

    root.components.push({
      type: 'labApparatus',
      preset: 'pendulum',
      channelPrefix: prefix('pend'),
      autoRun: true,
      sampleRateHz: 30,
      params: defaultParams,
      parts: { pivotId: pivot.id, rodId: rod.id, bobId: bob.id },
    })
    scene.entities.push(root, post, arm, pivot, rod, bob)
    return root.id
  }

  if (blueprintId === 'spring-mass-rig') {
    const meta = getLabPresetMeta('spring-mass')
    const defaultParams = Object.fromEntries(meta.params.map((p) => [p.key, p.defaultValue]))
    const topY = oy + 3.4

    const root = makePart(`Spring-Mass Rig${suffix}`, 'box', [ox, oy + 0.08, oz], [1.6, 0.16, 1.0], matDark)
    const post = makePart(`Spring Frame${suffix}`, 'box', [ox - 0.65, oy + 1.7, oz], [0.12, 3.4, 0.12], matMetal)
    const arm = makePart(`Spring Anchor${suffix}`, 'box', [ox - 0.32, topY, oz], [0.78, 0.1, 0.1], matMetal)
    const spring = makePart(`Spring Coil${suffix}`, 'cylinder', [ox, topY - 0.8, oz], [0.14, 1.6, 0.14], matAmber)
    const mass = makePart(`Oscillator Mass${suffix}`, 'box', [ox, topY - 1.6, oz], [0.55, 0.55, 0.55], matPurple)

    root.components.push({
      type: 'labApparatus',
      preset: 'spring-mass',
      channelPrefix: prefix('spring'),
      autoRun: true,
      sampleRateHz: 30,
      params: defaultParams,
      parts: { anchorId: arm.id, springId: spring.id, massId: mass.id },
    })
    scene.entities.push(root, post, arm, spring, mass)
    return root.id
  }

  if (blueprintId === 'projectile-rig') {
    const meta = getLabPresetMeta('projectile')
    const defaultParams = Object.fromEntries(meta.params.map((p) => [p.key, p.defaultValue]))

    const root = makePart(`Ballistic Launcher${suffix}`, 'box', [ox, oy + 0.15, oz], [1.1, 0.3, 0.9], matDark)
    const barrel = makePart(`Cannon Barrel${suffix}`, 'cylinder', [ox + 0.25, oy + 0.55, oz], [0.18, 0.95, 0.18], matMetal, [0, 0, -Math.PI * 0.25])
    const projectile = makePart(`Projectile Sphere${suffix}`, 'sphere', [ox, oy + 0.55, oz], [0.3, 0.3, 0.3], matOrange)
    const target = makePart(`Range Marker${suffix}`, 'cylinder', [ox + 5.5, oy + 0.04, oz], [1.2, 0.08, 1.2], matGreen)

    root.components.push({
      type: 'labApparatus',
      preset: 'projectile',
      channelPrefix: prefix('proj'),
      autoRun: true,
      sampleRateHz: 30,
      params: defaultParams,
      parts: { launcherId: barrel.id, projectileId: projectile.id },
    })
    scene.entities.push(root, barrel, projectile, target)
    return root.id
  }

  if (blueprintId === 'rc-circuit-rig') {
    const meta = getLabPresetMeta('rc-circuit')
    const defaultParams = Object.fromEntries(meta.params.map((p) => [p.key, p.defaultValue]))

    const root = makePart(`RC Circuit Bench${suffix}`, 'box', [ox, oy + 0.12, oz], [2.4, 0.24, 1.4], matDark)
    const resistor = makePart(`Resistor R${suffix}`, 'cylinder', [ox - 0.65, oy + 0.42, oz], [0.18, 0.65, 0.18], matAmber, [0, 0, Math.PI * 0.5])
    const capacitor = makePart(`Capacitor C${suffix}`, 'cylinder', [ox, oy + 0.6, oz], [0.34, 0.72, 0.34], matBlue)
    const meter = makePart(`Voltmeter Bar${suffix}`, 'box', [ox + 0.75, oy + 0.75, oz], [0.24, 1.0, 0.24], matGreen)
    const led = makePart(`Charge LED${suffix}`, 'sphere', [ox, oy + 1.15, oz + 0.4], [0.24, 0.24, 0.24], matBlue)

    root.components.push({
      type: 'labApparatus',
      preset: 'rc-circuit',
      channelPrefix: prefix('rc'),
      autoRun: true,
      sampleRateHz: 30,
      params: defaultParams,
      parts: { meterId: meter.id, ledId: led.id },
    })
    scene.entities.push(root, resistor, capacitor, meter, led)
    return root.id
  }

  if (blueprintId === 'free-fall-tower') {
    const floor = makePart(`Lab Floor${suffix}`, 'box', [ox, oy - 0.2, oz], [5, 0.4, 5], matDark)
    floor.components.push({ type: 'collider', shape: 'box', size: [5, 0.4, 5] })
    const ruler = makePart(`Height Ruler${suffix}`, 'box', [ox - 1.1, oy + 2.5, oz], [0.12, 5.0, 0.12], matMetal)

    const graphData: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        { id: 'n_start', type: 'event.start', x: 60, y: 100, inputs: {} },
        { id: 'n_rec', type: 'lab.startRecording', x: 300, y: 100, inputs: { resetTime: true } },
        { id: 'n_mark', type: 'lab.addAnnotation', x: 560, y: 100, inputs: { label: 'Sphere Dropped', channel: prefix('fall_y') } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_start', fromPin: 'exec', toNode: 'n_rec', toPin: 'exec' },
        { id: 'e2', fromNode: 'n_rec', fromPin: 'exec', toNode: 'n_mark', toPin: 'exec' },
      ],
    }
    const graphAssetId = uid('graph')
    draft.assets.push({
      id: graphAssetId,
      name: `Free-Fall Logger${suffix}`,
      type: 'graph',
      data: JSON.stringify(graphData, null, 2),
      properties: {},
    })

    const sphere = makePart(`Drop Sphere${suffix}`, 'sphere', [ox, oy + 4.8, oz], [0.65, 0.65, 0.65], matAmber)
    sphere.components.push(
      { type: 'body', kind: 'dynamic', mass: 1.5, restitution: 0.78, friction: 0.25, linearDamping: 0.02 },
      { type: 'collider', shape: 'sphere', radius: 0.325 },
      { type: 'labSensor', sensorType: 'height', channel: prefix('fall_y'), unit: 'm', axis: 'y', sampleRateHz: 30, color: '#38bdf8' },
      { type: 'labSensor', sensorType: 'speed', channel: prefix('fall_v'), unit: 'm/s', axis: 'magnitude', sampleRateHz: 30, color: '#f59e0b' },
      { type: 'eventGraph', asset: graphAssetId },
    )
    scene.entities.push(floor, ruler, sphere)
    return sphere.id
  }

  if (blueprintId === 'inclined-plane') {
    const floor = makePart(`Ramp Floor${suffix}`, 'box', [ox + 1.5, oy - 0.2, oz], [7, 0.4, 4], matDark)
    floor.components.push({ type: 'collider', shape: 'box', size: [7, 0.4, 4] })
    const ramp = makePart(`Inclined Ramp${suffix}`, 'box', [ox, oy + 1.0, oz], [4.4, 0.2, 1.4], matMetal, [0, 0, -0.42])
    ramp.components.push({ type: 'collider', shape: 'box', size: [4.4, 0.2, 1.4] })
    const block = makePart(`Sliding Block${suffix}`, 'box', [ox - 1.4, oy + 2.1, oz], [0.55, 0.4, 0.55], matPurple, [0, 0, -0.42])
    block.components.push(
      { type: 'body', kind: 'dynamic', mass: 1.0, restitution: 0.1, friction: 0.18, linearDamping: 0.02 },
      { type: 'collider', shape: 'box', size: [0.55, 0.4, 0.55] },
      { type: 'labSensor', sensorType: 'position', channel: prefix('ramp_x'), unit: 'm', axis: 'x', sampleRateHz: 30, color: '#a855f7' },
      { type: 'labSensor', sensorType: 'speed', channel: prefix('ramp_v'), unit: 'm/s', axis: 'magnitude', sampleRateHz: 30, color: '#22c55e' },
    )
    scene.entities.push(floor, ramp, block)
    return block.id
  }

  if (blueprintId === 'distance-sensor') {
    const pod = makePart(`Laser Distance Sensor${suffix}`, 'box', [ox, oy + 1.0, oz], [0.35, 0.22, 0.45], matGreen)
    pod.components.push({
      type: 'labSensor',
      sensorType: 'distance',
      channel: prefix('dist'),
      unit: 'm',
      axis: 'magnitude',
      targetEntity: '',
      sampleRateHz: 30,
      color: '#14b8a6',
    })
    scene.entities.push(pod)
    return pod.id
  }

  if (blueprintId === 'lab-3d-monitor') {
    const matScreen = ensureLabMaterial(draft, 'lab-mat-screen', 'Lab 3D Screen', '#ffffff', 0.9, 0.0)
    const screenMat = draft.assets.find((a) => a.id === matScreen)
    if (screenMat) screenMat.properties.unlit = true

    const stand = makePart(`3D Monitor Stand${suffix}`, 'box', [ox, oy + 0.55, oz - 0.08], [0.22, 1.1, 0.18], matDark)
    const base = makePart(`3D Monitor Base${suffix}`, 'box', [ox, oy + 0.06, oz], [1.2, 0.12, 0.7], matMetal)
    const screen = makePart(`3D Lab Monitor${suffix}`, 'box', [ox, oy + 1.75, oz], [2.4, 1.8, 0.08], matScreen)
    screen.components.push({
      type: 'worldUI',
      title: `Lab Monitor${suffix}`,
      width: 1,
      height: 1,
      resolutionW: 720,
      resolutionH: 540,
      background: '#0b111b',
      accentColor: '#38bdf8',
      interactive: true,
      billboard: false,
      widgets: [
        { id: 'scope', type: 'labScope' },
        { id: 'h_ctrl', type: 'heading', text: 'Live Apparatus Controls' },
        { id: 'sld_g', type: 'slider', label: 'Gravity (g)', value: 9.81, min: 1, max: 25, step: 0.1, unit: 'm/s²', action: 'setApparatusParam', paramKey: 'gravity' },
        { id: 'sld_l', type: 'slider', label: 'Pendulum Length (L)', value: 1.5, min: 0.3, max: 4.5, step: 0.1, unit: 'm', action: 'setApparatusParam', paramKey: 'length' },
        { id: 'btn_rec', type: 'button', label: 'Toggle Recording (Rec / Stop)', action: 'lab.toggleRecord' },
        { id: 'btn_reset', type: 'button', label: 'Reset Experiment', action: 'lab.reset' },
        { id: 'btn_csv', type: 'button', label: 'Export CSV Measurements', action: 'lab.exportCsv' },
        { id: 'inp_note', type: 'input', value: '', placeholder: 'Click & type marker note, press Enter...', action: 'lab.mark' },
        { id: 'log_1', type: 'log', lines: ['3D Monitor ready. Scroll with mouse wheel, click buttons/sliders, or type above!'] },
      ],
    })
    scene.entities.push(base, stand, screen)
    return screen.id
  }

  if (blueprintId === 'lab-3d-terminal') {
    const matScreen = ensureLabMaterial(draft, 'lab-mat-screen', 'Lab 3D Screen', '#ffffff', 0.9, 0.0)
    const screenMat = draft.assets.find((a) => a.id === matScreen)
    if (screenMat) screenMat.properties.unlit = true

    const desk = makePart(`Terminal Pedestal${suffix}`, 'box', [ox, oy + 0.55, oz], [1.6, 1.1, 0.8], matDark)
    const screen = makePart(`3D Control Terminal${suffix}`, 'box', [ox, oy + 1.85, oz], [2.2, 1.65, 0.08], matScreen)
    screen.components.push({
      type: 'worldUI',
      title: `Control Terminal${suffix}`,
      width: 1,
      height: 1,
      resolutionW: 680,
      resolutionH: 520,
      background: '#090d16',
      accentColor: '#a855f7',
      interactive: true,
      billboard: false,
      widgets: [
        { id: 'h_sys', type: 'heading', text: 'Interactive 3D Workstation' },
        { id: 'txt_help', type: 'text', text: 'Click any control, drag sliders, scroll with mouse wheel, press Tab to cycle focus, and press ESC to release keyboard.' },
        { id: 'tog_auto', type: 'toggle', label: 'Auto-Logging Enabled', value: true },
        { id: 'tog_grid', type: 'toggle', label: 'High-Precision RK4 Mode', value: true },
        { id: 'sld_damp', type: 'slider', label: 'Damping Coefficient (b)', value: 0.08, min: 0, max: 1.5, step: 0.02, unit: '1/s', action: 'setApparatusParam', paramKey: 'damping' },
        { id: 'sld_volt', type: 'slider', label: 'Source Voltage (V₀)', value: 5.0, min: 1, max: 24, step: 0.5, unit: 'V', action: 'setApparatusParam', paramKey: 'voltage' },
        { id: 'btn_mark', type: 'button', label: 'Drop Timestamped Marker', action: 'lab.mark' },
        { id: 'inp_cmd', type: 'input', value: '', placeholder: 'Enter command or lab observation...', action: 'lab.mark' },
        { id: 'log_term', type: 'log', lines: ['[0.00s] Terminal online.', '[0.00s] Ready for keyboard & mouse input.', '[0.00s] Scroll down to inspect full log history.'] },
      ],
    })
    scene.entities.push(desk, screen)
    return screen.id
  }

  // speed-sensor
  const pod = makePart(`Motion Speed Sensor${suffix}`, 'sphere', [ox, oy + 1.0, oz], [0.32, 0.32, 0.32], matBlue)
  pod.components.push({
    type: 'labSensor',
    sensorType: 'speed',
    channel: prefix('speed'),
    unit: 'm/s',
    axis: 'magnitude',
    sampleRateHz: 30,
    color: '#06b6d4',
  })
  scene.entities.push(pod)
  return pod.id
}
