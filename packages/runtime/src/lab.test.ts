import { describe, expect, it } from 'vitest'
import {
  LAB_PRESETS,
  LabRuntime,
  createLabPresetSimulator,
  type LabSceneSensorEntity,
} from './lab'
import { createEventGraphLifecycle } from './eventGraph'
import { migrateProjectToV4, type EventGraphData, type Project } from '../../project-schema/src'

describe('Miniforge 4.0 — Virtual Labs Framework (Block IV)', () => {
  it('migrates legacy 3.x projects with default lab settings and lab permission', () => {
    const legacy: Project = {
      version: 1,
      id: 'legacy-lab',
      name: 'Legacy Project',
      activeScene: 's1',
      scenes: [],
      assets: [],
      ui: [],
      locales: {},
      settings: { duration: 0, language: 'en' },
    }
    const migrated = migrateProjectToV4(legacy)
    expect(migrated.settings.lab?.enabled).toBe(false)
    expect(migrated.settings.lab?.defaultSampleRateHz).toBe(30)
    expect(migrated.settings.security?.allowedPermissions).toContain('lab')
  })

  it('runs all 4 RK4 scientific presets accurately', () => {
    expect(LAB_PRESETS.map((p) => p.id)).toEqual([
      'pendulum',
      'spring-mass',
      'rc-circuit',
      'projectile',
      'archimedes',
      'diffraction',
      'solution-evaporation',
      'acid-base-titration',
      'chemical-kinetics',
      'galvanic-cell',
    ])

    // 1. Undamped pendulum conserves total mechanical energy
    const pend = createLabPresetSimulator('pendulum', { damping: 0, initAngleDeg: 45, length: 1.5, mass: 1 })
    const e0 = pend.readChannels().energy
    for (let i = 0; i < 120; i++) pend.step(1 / 60)
    const e1 = pend.readChannels().energy
    expect(Math.abs(e1 - e0)).toBeLessThan(1e-3)

    // 2. Damped spring-mass loses energy over time
    const spring = createLabPresetSimulator('spring-mass', { damping: 0.8, driveAmp: 0, initX: 1.5 })
    const se0 = spring.readChannels().energy
    for (let i = 0; i < 120; i++) spring.step(1 / 60)
    expect(spring.readChannels().energy).toBeLessThan(se0 * 0.5)

    // 3. RC circuit approaches source voltage V0 on step input (tau = 1s for R=10k, C=100uF)
    const rc = createLabPresetSimulator('rc-circuit', { resistance: 10, capacitance: 100, voltage: 5, freqHz: 0.05, waveType: 0 })
    for (let i = 0; i < 60; i++) rc.step(1 / 60) // t = 1.0s = 1*tau => Vc ≈ 5 * (1 - e^-1) ≈ 3.1606V
    expect(rc.readChannels().v_cap).toBeCloseTo(5 * (1 - Math.exp(-1)), 2)

    // 4. Projectile moves forward and rises then falls
    const proj = createLabPresetSimulator('projectile', { speed: 20, angleDeg: 45, drag: 0.01 })
    for (let i = 0; i < 30; i++) proj.step(1 / 60)
    const pMid = proj.readChannels()
    expect(pMid.x).toBeGreaterThan(5)
    expect(pMid.y).toBeGreaterThan(3)
  })

  it('computes channel statistics (min, max, mean, rms, stdDev, peakToPeak) accurately', () => {
    const lab = new LabRuntime({ settings: { enabled: true, autoRecord: true } })
    lab.registerChannel({ id: 'volt', label: 'Voltage', unit: 'V', color: '#38bdf8' })
    const values = [2, 4, 4, 4, 5, 5, 7, 9]
    values.forEach((v, i) => lab.recordSample('volt', v, i * 0.1))

    const stats = lab.getStats('volt')
    expect(stats.count).toBe(8)
    expect(stats.current).toBe(9)
    expect(stats.min).toBe(2)
    expect(stats.max).toBe(9)
    expect(stats.mean).toBeCloseTo(5, 6)
    expect(stats.stdDev).toBeCloseTo(2, 6)
    expect(stats.peakToPeak).toBe(7)
    expect(stats.rms).toBeCloseTo(Math.sqrt(232 / 8), 6)
  })

  it('samples scene labSensor entities at fixed steps including finite-difference speed & distance', () => {
    let y = 10
    const sensors: LabSceneSensorEntity[] = [
      {
        entityId: 'e1',
        entityName: 'Ball',
        position: [0, y, 0],
        rotation: [0, 0, 0],
        sensorType: 'height',
        channel: 'ball_y',
        unit: 'm',
        axis: 'y',
        sampleRateHz: 60,
        color: '#38bdf8',
      },
      {
        entityId: 'e1',
        entityName: 'Ball',
        position: [0, y, 0],
        rotation: [0, 0, 0],
        sensorType: 'speed',
        channel: 'ball_speed',
        unit: 'm/s',
        axis: 'magnitude',
        sampleRateHz: 60,
        color: '#f59e0b',
      },
      {
        entityId: 'e1',
        entityName: 'Ball',
        position: [0, y, 0],
        rotation: [0, 0, 0],
        sensorType: 'distance',
        channel: 'dist_origin',
        unit: 'm',
        axis: 'magnitude',
        targetEntity: 'Target',
        sampleRateHz: 60,
        color: '#22c55e',
      },
    ]

    const lab = new LabRuntime({
      settings: { enabled: true, autoRecord: true },
      sceneAdapter: {
        getSensorEntities: () => sensors.map((s) => ({ ...s, position: [0, y, 0] })),
        getEntityPosition: (id) => (id === 'Target' ? [0, 0, 0] : null),
      },
    })

    for (let i = 0; i < 10; i++) {
      y -= 0.1 // 6 m/s downward at 60 Hz
      lab.stepFixed(1 / 60)
    }

    expect(lab.getSeries('ball_y').length).toBeGreaterThanOrEqual(9)
    expect(lab.getLatest('ball_y')).toBeCloseTo(9.0, 2)
    expect(lab.getLatest('dist_origin')).toBeCloseTo(9.0, 2)
    expect(lab.getLatest('ball_speed')).toBeCloseTo(6.0, 1)
  })

  it('exports valid CSV and JSON scientific experiment reports', () => {
    const lab = new LabRuntime({ settings: { enabled: true, autoRecord: true, experimentTitle: 'Pendulum Run #1' } })
    lab.registerChannel({ id: 'angle', label: 'Angle', unit: 'rad', color: '#38bdf8' })
    lab.registerChannel({ id: 'omega', label: 'Omega', unit: 'rad/s', color: '#a855f7' })
    lab.recordSample('angle', 0.785, 0.0)
    lab.recordSample('omega', 0.0, 0.0)
    lab.recordSample('angle', 0.72, 0.1)
    lab.recordSample('omega', -0.95, 0.1)
    lab.addAnnotation('Peak release', 'angle')

    const csv = lab.exportCSV()
    const lines = csv.trim().split('\n')
    expect(lines[0]).toBe('time_s,"angle (rad)","omega (rad/s)"')
    expect(lines.length).toBe(3)
    expect(lines[1]).toContain('0.0000,0.785,0')
    expect(lines[2]).toContain('0.1000,0.72,-0.95')

    const parsed = JSON.parse(lab.exportJSON())
    expect(parsed.title).toBe('Pendulum Run #1')
    expect(parsed.channels.length).toBe(2)
    expect(parsed.annotations.length).toBe(1)
    expect(parsed.stats.angle.count).toBe(2)
  })

  it('executes Virtual Lab Event Graph nodes cleanly at runtime', () => {
    const lab = new LabRuntime({ settings: { enabled: true, autoRecord: false } })
    const graph: EventGraphData = {
      version: 1,
      variables: [{ id: 'v1', name: 'lastVal', type: 'number', defaultValue: 0 }],
      functions: [],
      nodes: [
        { id: 'n1', type: 'event.start', x: 0, y: 0, inputs: {} },
        { id: 'n2', type: 'lab.startRecording', x: 100, y: 0, inputs: { resetTime: true } },
        { id: 'n3', type: 'lab.recordSample', x: 200, y: 0, inputs: { channel: 'temp_c', value: 36.6 } },
        { id: 'n4', type: 'lab.addAnnotation', x: 300, y: 0, inputs: { label: 'Measured', channel: 'temp_c' } },
        { id: 'n5', type: 'lab.getLatest', x: 300, y: 100, inputs: { channel: 'temp_c' } },
        { id: 'n6', type: 'var.set', x: 400, y: 0, inputs: { name: 'lastVal' } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n1', fromPin: 'exec', toNode: 'n2', toPin: 'exec' },
        { id: 'e2', fromNode: 'n2', fromPin: 'exec', toNode: 'n3', toPin: 'exec' },
        { id: 'e3', fromNode: 'n3', fromPin: 'exec', toNode: 'n4', toPin: 'exec' },
        { id: 'e4', fromNode: 'n4', fromPin: 'exec', toNode: 'n6', toPin: 'exec' },
        { id: 'e5', fromNode: 'n5', fromPin: 'value', toNode: 'n6', toPin: 'value' },
      ],
    }

    const vars: Record<string, any> = {}
    const fakeApi: any = {
      entity: { id: 'e1', name: 'Sensor', properties: {} },
      vars,
      events: { on: () => () => {}, emit: () => {} },
      lab: {
        startRecording: (r?: boolean) => lab.startRecording(r),
        stopRecording: () => lab.stopRecording(),
        recordSample: (c: string, v: number) => lab.recordSample(c, v),
        addAnnotation: (l: string, c?: string) => lab.addAnnotation(l, c),
        getStats: (c: string) => lab.getStats(c),
        isRecording: () => lab.isRecording(),
        getTime: () => lab.getTime(),
      },
    }

    const life = createEventGraphLifecycle(graph, fakeApi, {})
    life.onStart?.()
    expect(lab.isRecording()).toBe(true)
    expect(lab.getLatest('temp_c')).toBeCloseTo(36.6, 4)
    expect(lab.getAnnotations()[0]?.label).toBe('Measured')
  })

  it('animates 3D labApparatus rigs in fixed steps and responds to live parameter updates', () => {
    const transforms = new Map<string, { pos?: number[]; rot?: number[]; scale?: number[] }>()
    const lab = new LabRuntime({
      settings: { enabled: true, autoRecord: true },
      sceneAdapter: {
        getSensorEntities: () => [],
        getApparatusEntities: () => [
          {
            entityId: 'pend-root',
            entityName: 'Pendulum Rig',
            position: [0, 0, 0],
            preset: 'pendulum',
            channelPrefix: 'pend',
            autoRun: true,
            sampleRateHz: 60,
            params: { length: 1.5, gravity: 9.81, damping: 0.05, mass: 1, initAngleDeg: 45 },
            parts: { pivotId: 'p-piv', rodId: 'p-rod', bobId: 'p-bob' },
          },
        ],
        getEntityPosition: () => null,
        setEntityTransform: (id, pos, rot, scale) => {
          transforms.set(id, { pos: pos ? [...pos] : undefined, rot: rot ? [...rot] : undefined, scale: scale ? [...scale] : undefined })
        },
      },
    })

    for (let i = 0; i < 30; i++) lab.stepFixed(1 / 60)
    expect(lab.listApparatus().length).toBe(1)
    expect(lab.getSeries('pend_angle').length).toBeGreaterThan(10)
    expect(transforms.get('p-bob')?.pos).toBeDefined()
    expect(transforms.get('p-rod')?.scale?.[1]).toBeCloseTo(1.5, 4)

    // Live parameter change updates 3D rod scale immediately
    expect(lab.setApparatusParam('pend-root', 'length', 2.4)).toBe(true)
    expect(transforms.get('p-rod')?.scale?.[1]).toBeCloseTo(2.4, 4)
  })

  it('runs all 6 Physics & Chemistry 7-11 scientific solvers quantitatively accurately', () => {
    // 1. Archimedes buoyancy: 0.5 L aluminum (2700 kg/m3) in water (1000 kg/m3)
    const arch = createLabPresetSimulator('archimedes', {
      fluidDensity: 1000,
      bodyDensity: 2700,
      volumeL: 0.5,
      damping: 6.0,
      gravity: 9.81,
    })
    for (let i = 0; i < 300; i++) arch.step(1 / 60)
    const aCh = arch.readChannels()
    expect(aCh.buoyancy).toBeCloseTo(1000 * 9.81 * 0.0005, 1) // 4.905 N
    expect(aCh.apparentWeight).toBeCloseTo((2700 - 1000) * 9.81 * 0.0005, 1) // 8.3385 N

    // 2. Optical diffraction grating: sweeps through central maximum I = 1 at phi = 0 and |k| >= 1
    const diff = createLabPresetSimulator('diffraction', {
      wavelengthNm: 650,
      gratingUm: 10,
      slits: 6,
      scanSpeedDeg: 10,
      maxAngleDeg: 10,
    })
    let maxIntensity = 0
    let maxOrder = 0
    for (let i = 0; i < 180; i++) {
      const ch = diff.step(1 / 60)
      if (ch.intensity > maxIntensity) maxIntensity = ch.intensity
      if (Math.abs(ch.order) > maxOrder) maxOrder = Math.abs(ch.order)
    }
    expect(maxIntensity).toBeGreaterThan(0.95)
    expect(maxOrder).toBeGreaterThan(2.0)

    // 3. Solution evaporation: starts at 10% (20g / 200g), climbs to saturation ~26.47%, precipitates salt
    const evap = createLabPresetSimulator('solution-evaporation', {
      soluteMassG: 20,
      initWaterG: 180,
      evapRateGs: 10,
      solubility: 36,
    })
    expect(evap.readChannels().omega).toBeCloseTo(10.0, 2)
    for (let i = 0; i < 900; i++) evap.step(1 / 60) // 15s -> 150g evaporated -> 30g water left
    const eCh = evap.readChannels()
    expect(eCh.omega).toBeCloseTo((36 / 136) * 100, 1)
    expect(eCh.precipitate).toBeGreaterThan(5)

    // 4. Acid-base titration: 25mL 0.1M HCl + 0.1M NaOH -> pH 1 -> pH 7 at 25mL -> pH > 12
    const titr = createLabPresetSimulator('acid-base-titration', {
      acidConc: 0.1,
      acidVolMl: 25,
      baseConc: 0.1,
      dripRateMlS: 5.0,
    })
    expect(titr.readChannels().ph).toBeCloseTo(1.0, 2)
    for (let i = 0; i < 300; i++) titr.step(1 / 60) // 5s * 5mL/s = 25mL exact equivalence
    expect(titr.readChannels().ph).toBeCloseTo(7.0, 1)
    for (let i = 0; i < 300; i++) titr.step(1 / 60) // 50mL total base
    expect(titr.readChannels().ph).toBeGreaterThan(12.0)
    expect(titr.readChannels().indicator).toBeGreaterThan(0.99)

    // 5. Chemical kinetics: A + B <-> C conserves [A] + [C] = [A]0 and speeds up with temperature
    const kinCool = createLabPresetSimulator('chemical-kinetics', { initA: 1, initB: 1, tempC: 20, gamma: 2, catalyst: 0 })
    const kinHot = createLabPresetSimulator('chemical-kinetics', { initA: 1, initB: 1, tempC: 40, gamma: 2, catalyst: 1 })
    for (let i = 0; i < 60; i++) {
      kinCool.step(1 / 60)
      kinHot.step(1 / 60)
    }
    const cCool = kinCool.readChannels()
    const cHot = kinHot.readChannels()
    expect(cCool.reactantA + cCool.productC).toBeCloseTo(1.0, 5)
    expect(cHot.productC).toBeGreaterThan(cCool.productC * 1.5)

    // 6. Galvanic cell (Daniell-Jacobi): E0 = 1.10V at standard conditions, drops as Cu2+ depletes
    const cell = createLabPresetSimulator('galvanic-cell', {
      cuConcInit: 1.0,
      znConcInit: 1.0,
      tempC: 25,
      loadOhm: 50,
    })
    const c0 = cell.readChannels()
    expect(c0.emf).toBeCloseTo(1.1, 4)
    expect(c0.current).toBeCloseTo((1.1 / 52) * 1000, 1)
    for (let i = 0; i < 600; i++) cell.step(1 / 60)
    const c1 = cell.readChannels()
    expect(c1.cuConc).toBeLessThan(1.0)
    expect(c1.emf).toBeLessThan(c0.emf)
    expect(c1.emf).toBeGreaterThan(0.95)
  })

  it('auto-runs standalone project.settings.lab.activePreset with autoRecordOnPlay', () => {
    const lab = new LabRuntime({
      settings: {
        enabled: true,
        autoRecordOnPlay: true,
        activePreset: 'acid-base-titration',
        parameters: { acidConc: 0.1, acidVolMl: 25, baseConc: 0.1, dripRateMlS: 5.0 },
      },
    })
    expect(lab.isRecording()).toBe(true)
    expect(lab.listApparatus().length).toBe(1)
    expect(lab.listApparatus()[0].preset).toBe('acid-base-titration')

    for (let i = 0; i < 420; i++) lab.stepFixed(1 / 60) // 7s -> 35mL NaOH -> past equivalence
    const phStats = lab.getStats('ph')
    expect(phStats.count).toBeGreaterThan(30)
    expect(phStats.min!).toBeLessThan(2)
    expect(phStats.max!).toBeGreaterThan(10)
  })

  it('supports high-level loadPreset, setParameter, and resetExperiment helpers', () => {
    const lab = new LabRuntime({ settings: { enabled: true, autoRecord: true, activePreset: 'pendulum' } })
    expect(lab.loadPreset('archimedes', { fluidDensity: 1000, bodyDensity: 2700, volumeL: 0.5 })).toBe(true)
    expect(lab.loadPreset('non-existent-preset')).toBe(false)
    for (let i = 0; i < 10; i++) lab.stepFixed(1 / 60)
    expect(lab.getSeries('buoyancy').length).toBeGreaterThan(0)
    expect(lab.setParameter('fluidDensity', 1200)).toBe(true)
    expect(lab.listApparatus()[0]?.params.fluidDensity).toBe(1200)
    lab.resetExperiment()
    expect(lab.getSeries('buoyancy').length).toBe(0)
  })

  it('fires event.onLabThreshold on rising edge and respects once flag', () => {
    const listeners = new Map<string, Set<(p: any) => void>>()
    const emitted: Array<{ name: string; payload: any }> = []
    const graph: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        {
          id: 't1',
          type: 'event.onLabThreshold',
          x: 0,
          y: 0,
          inputs: { channel: 'ph', operator: '>=', threshold: 7, once: true },
        },
        {
          id: 'e1',
          type: 'flow.emitEvent',
          x: 240,
          y: 0,
          inputs: { eventName: 'neutral_reached' },
        },
      ],
      edges: [
        { id: 'ed1', fromNode: 't1', fromPin: 'exec', toNode: 'e1', toPin: 'exec' },
        { id: 'ed2', fromNode: 't1', fromPin: 'value', toNode: 'e1', toPin: 'payload' },
      ],
    }
    const fakeApi: any = {
      entity: { id: 'e-lab', name: 'Lab' },
      params: {},
      vars: {},
      worldState: { get: () => undefined, set: () => {} },
      events: {
        on: (name: string, fn: (p: any) => void) => {
          let s = listeners.get(name)
          if (!s) {
            s = new Set()
            listeners.set(name, s)
          }
          s.add(fn)
          return () => s?.delete(fn)
        },
        emit: (name: string, payload: any) => {
          emitted.push({ name, payload })
        },
      },
    }
    const life = createEventGraphLifecycle(graph, fakeApi, {})
    life.onCreate?.()
    const send = (ch: string, v: number, t: number) => {
      for (const fn of listeners.get('lab.sample') ?? []) fn({ channelId: ch, v, t })
    }
    send('temp', 99, 0.1) // wrong channel
    send('ph', 6.5, 0.2) // below threshold
    send('ph', 7.2, 0.3) // crosses -> fires!
    send('ph', 8.0, 0.4) // still above -> no fire
    send('ph', 6.0, 0.5) // drops below
    send('ph', 7.5, 0.6) // crosses again, but once=true -> no fire
    expect(emitted).toEqual([{ name: 'neutral_reached', payload: 7.2 }])
  })
})
