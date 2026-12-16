import { DEFAULT_LAB_SETTINGS, type LabSettings, type Vec3 } from '../../../project-schema/src'
import { createLabPresetSimulator, isLabPresetId, type LabPresetSimulator } from './presets'
import type {
  LabAnnotation,
  LabApparatusRuntimeInfo,
  LabChannelDef,
  LabChannelStats,
  LabEventName,
  LabExperimentReport,
  LabSamplePoint,
  LabSceneAdapter,
  LabSceneApparatusEntity,
  LabSceneSensorEntity,
} from './types'

export * from './types'
export * from './presets'
export { mountLabPlayOverlay, type LabPlayOverlayHandle } from './playOverlay'

const CHANNEL_PALETTE = [
  '#38bdf8',
  '#22c55e',
  '#f59e0b',
  '#a855f7',
  '#ef4444',
  '#14b8a6',
  '#ec4899',
  '#eab308',
]

function extractAxisValue(v: Vec3, axis: LabSceneSensorEntity['axis']): number {
  if (axis === 'x') return v[0]
  if (axis === 'y') return v[1]
  if (axis === 'z') return v[2]
  return Math.hypot(v[0], v[1], v[2])
}

interface ApparatusInstance {
  entityId: string
  entityName: string
  sim: LabPresetSimulator
  running: boolean
  channelPrefix: string
  sampleAccum: number
  lastSpec: LabSceneApparatusEntity
}

export interface LabRuntimeOptions {
  settings?: Partial<LabSettings>
  sceneAdapter?: LabSceneAdapter
}

/**
 * Miniforge 4.0 Virtual Labs Runtime:
 * Multi-channel sensor recorder, 3D scene-driven RK4 apparatus controller,
 * oscilloscope data store, live statistics, experiment annotations,
 * and CSV/JSON scientific data export.
 */
export class LabRuntime {
  private settings: Required<LabSettings>
  private sceneAdapter?: LabSceneAdapter
  private channels = new Map<string, LabChannelDef>()
  private series = new Map<string, LabSamplePoint[]>()
  private annotations: LabAnnotation[] = []
  private listeners = new Map<LabEventName, Set<(payload: any) => void>>()
  private recording: boolean
  private elapsedSec = 0
  private sensorAccum = new Map<string, number>()
  private prevPositions = new Map<string, Vec3>()
  private apparatuses = new Map<string, ApparatusInstance>()
  private annotationSeq = 0

  constructor(options: LabRuntimeOptions = {}) {
    this.settings = { ...DEFAULT_LAB_SETTINGS, ...(options.settings ?? {}) }
    this.sceneAdapter = options.sceneAdapter
    const autoRec =
      options.settings?.autoRecord !== undefined
        ? Boolean(options.settings.autoRecord)
        : options.settings?.autoRecordOnPlay !== undefined
          ? Boolean(options.settings.autoRecordOnPlay)
          : Boolean(this.settings.autoRecord)
    this.recording = autoRec
    this.syncApparatuses()
  }

  getSettings(): Required<LabSettings> {
    return { ...this.settings }
  }

  updateSettings(patch: Partial<LabSettings>): void {
    this.settings = { ...this.settings, ...patch }
  }

  on(event: LabEventName, handler: (payload: any) => void): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(handler)
    return () => set?.delete(handler)
  }

  private emit(event: LabEventName, payload: any): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const fn of set) {
      try {
        fn(payload)
      } catch {
        // Ignore subscriber errors inside lab bus
      }
    }
  }

  registerChannel(def: Partial<LabChannelDef> & { id: string }): LabChannelDef {
    const existing = this.channels.get(def.id)
    const color =
      def.color ||
      existing?.color ||
      CHANNEL_PALETTE[this.channels.size % CHANNEL_PALETTE.length]
    const merged: LabChannelDef = {
      id: def.id,
      label: def.label || existing?.label || def.id,
      unit: def.unit ?? existing?.unit ?? '',
      color,
      min: def.min ?? existing?.min,
      max: def.max ?? existing?.max,
      entityId: def.entityId ?? existing?.entityId,
      sensorType: def.sensorType ?? existing?.sensorType,
      axis: def.axis ?? existing?.axis,
      targetEntity: def.targetEntity ?? existing?.targetEntity,
      sampleRateHz: def.sampleRateHz ?? existing?.sampleRateHz,
    }
    this.channels.set(merged.id, merged)
    if (!this.series.has(merged.id)) {
      this.series.set(merged.id, [])
      this.emit('channelAdded', merged)
    }
    return merged
  }

  removeChannel(channelId: string): boolean {
    const deleted = this.channels.delete(channelId)
    this.series.delete(channelId)
    return deleted
  }

  listChannels(): LabChannelDef[] {
    return [...this.channels.values()].map((c) => ({ ...c }))
  }

  isRecording(): boolean {
    return this.recording
  }

  getTime(): number {
    return this.elapsedSec
  }

  startRecording(resetTime = false): void {
    if (resetTime) this.elapsedSec = 0
    if (!this.recording) {
      this.recording = true
      this.emit('recordingStart', { t: this.elapsedSec })
    }
  }

  stopRecording(): void {
    if (this.recording) {
      this.recording = false
      this.emit('recordingStop', { t: this.elapsedSec })
    }
  }

  clearData(): void {
    for (const key of this.series.keys()) {
      this.series.set(key, [])
    }
    this.annotations = []
    this.elapsedSec = 0
    this.sensorAccum.clear()
    this.prevPositions.clear()
    this.emit('clear', { t: 0 })
  }

  recordSample(channelId: string, value: number, timeSec?: number): LabSamplePoint | null {
    if (!Number.isFinite(value)) return null
    if (!this.channels.has(channelId)) {
      this.registerChannel({ id: channelId })
    }
    const t = typeof timeSec === 'number' && Number.isFinite(timeSec) ? timeSec : this.elapsedSec
    const point: LabSamplePoint = { t, v: value }
    const arr = this.series.get(channelId)!
    arr.push(point)
    const cap = Math.max(50, this.settings.maxSamplesPerChannel || 2000)
    if (arr.length > cap) {
      arr.splice(0, arr.length - cap)
    }
    this.emit('sample', { channelId, t, v: value })
    return point
  }

  addAnnotation(label: string, channelId?: string, timeSec?: number): LabAnnotation {
    const ann: LabAnnotation = {
      id: `ann-${++this.annotationSeq}`,
      t: typeof timeSec === 'number' && Number.isFinite(timeSec) ? timeSec : this.elapsedSec,
      label: label.trim() || `Marker #${this.annotationSeq}`,
      channelId,
    }
    this.annotations.push(ann)
    this.emit('annotation', ann)
    return ann
  }

  getAnnotations(): LabAnnotation[] {
    return this.annotations.map((a) => ({ ...a }))
  }

  getSeries(channelId: string, maxPoints?: number): LabSamplePoint[] {
    const arr = this.series.get(channelId)
    if (!arr) return []
    if (!maxPoints || arr.length <= maxPoints) return arr.slice()
    return arr.slice(arr.length - maxPoints)
  }

  getLatest(channelId: string): number | null {
    const arr = this.series.get(channelId)
    if (!arr || !arr.length) return null
    return arr[arr.length - 1].v
  }

  getStats(channelId: string): LabChannelStats {
    const arr = this.series.get(channelId) ?? []
    const count = arr.length
    if (!count) {
      return {
        channelId,
        count: 0,
        current: null,
        min: null,
        max: null,
        mean: null,
        rms: null,
        stdDev: null,
        peakToPeak: null,
      }
    }
    let min = Infinity
    let max = -Infinity
    let sum = 0
    let sumSq = 0
    for (let i = 0; i < count; i++) {
      const v = arr[i].v
      if (v < min) min = v
      if (v > max) max = v
      sum += v
      sumSq += v * v
    }
    const mean = sum / count
    const rms = Math.sqrt(sumSq / count)
    let varianceSum = 0
    for (let i = 0; i < count; i++) {
      const d = arr[i].v - mean
      varianceSum += d * d
    }
    const stdDev = Math.sqrt(varianceSum / count)
    return {
      channelId,
      count,
      current: arr[count - 1].v,
      min,
      max,
      mean,
      rms,
      stdDev,
      peakToPeak: max - min,
    }
  }

  getAllStats(): Record<string, LabChannelStats> {
    const out: Record<string, LabChannelStats> = {}
    for (const id of this.channels.keys()) {
      out[id] = this.getStats(id)
    }
    return out
  }

  // --- 3D Scene-Driven Apparatus Control ---

  listApparatus(): LabApparatusRuntimeInfo[] {
    this.syncApparatuses()
    return [...this.apparatuses.values()].map((inst) => ({
      entityId: inst.entityId,
      entityName: inst.entityName,
      preset: inst.sim.id,
      meta: inst.sim.getMeta(),
      running: inst.running,
      time: inst.sim.getTime(),
      params: inst.sim.getParams(),
      channelPrefix: inst.channelPrefix,
    }))
  }

  setApparatusParam(entityId: string, key: string, value: number): boolean {
    const inst = this.apparatuses.get(entityId)
    if (!inst || !Number.isFinite(value)) return false
    inst.sim.setParam(key, value)
    if (
      key === 'initAngleDeg' ||
      key === 'initX' ||
      key === 'initWaterG' ||
      key === 'acidVolMl' ||
      key === 'initA' ||
      key === 'initB' ||
      key === 'cuConcInit' ||
      key === 'znConcInit'
    ) {
      inst.sim.reset()
    }
    this.applyApparatusVisuals(inst)
    this.emit('apparatusParamChanged', { entityId, key, value })
    return true
  }

  setApparatusRunning(entityId: string, running: boolean): boolean {
    const inst = this.apparatuses.get(entityId)
    if (!inst) return false
    inst.running = running
    return true
  }

  resetApparatus(entityId?: string): void {
    for (const inst of this.apparatuses.values()) {
      if (entityId && inst.entityId !== entityId) continue
      inst.sim.reset()
      this.applyApparatusVisuals(inst)
    }
  }

  /**
   * High-level experiment parameter setter: updates the specified apparatus (or the first active
   * apparatus / standalone project preset) and persists the parameter in lab settings.
   */
  setParameter(key: string, value: number, entityId?: string): boolean {
    if (!key || !Number.isFinite(value)) return false
    this.syncApparatuses()
    if (entityId) {
      return this.setApparatusParam(entityId, key, value)
    }
    const nextParams = { ...(this.settings.parameters ?? {}), [key]: value }
    this.settings.parameters = nextParams
    const first = this.apparatuses.values().next().value as ApparatusInstance | undefined
    if (first) {
      return this.setApparatusParam(first.entityId, key, value)
    }
    return false
  }

  /**
   * Resets apparatus physics/chemistry state and clears recorded sensor telemetry.
   */
  resetExperiment(entityId?: string): void {
    this.resetApparatus(entityId)
    this.clearData()
  }

  /**
   * Loads a built-in scientific lab preset (physics or chemistry) for standalone/active experiments.
   */
  loadPreset(presetId: string, params?: Record<string, number>): boolean {
    if (!isLabPresetId(presetId)) return false
    this.settings.activePreset = presetId
    if (params && typeof params === 'object') {
      this.settings.parameters = { ...params }
    }
    this.apparatuses.delete('__project_lab_preset__')
    this.clearData()
    this.syncApparatuses()
    return true
  }

  private syncApparatuses(): void {
    const sceneSpecs = this.sceneAdapter?.getApparatusEntities?.() ?? []
    const specs: LabSceneApparatusEntity[] = [...sceneSpecs]
    if (specs.length === 0 && isLabPresetId(this.settings.activePreset)) {
      specs.push({
        entityId: '__project_lab_preset__',
        entityName: this.settings.experimentTitle || this.settings.activePreset,
        position: [0, 0, 0],
        preset: this.settings.activePreset,
        channelPrefix: '',
        autoRun: true,
        sampleRateHz: this.settings.defaultSampleRateHz || 30,
        params: this.settings.parameters ? { ...this.settings.parameters } : {},
        parts: {},
      })
    }
    const activeIds = new Set<string>()
    for (const spec of specs) {
      activeIds.add(spec.entityId)
      let inst = this.apparatuses.get(spec.entityId)
      if (!inst || inst.sim.id !== spec.preset) {
        const sim = createLabPresetSimulator(spec.preset, spec.params)
        const prefix =
          spec.entityId === '__project_lab_preset__'
            ? ''
            : spec.channelPrefix || spec.preset
        inst = {
          entityId: spec.entityId,
          entityName: spec.entityName,
          sim,
          running: spec.autoRun,
          channelPrefix: prefix,
          sampleAccum: 1,
          lastSpec: spec,
        }
        this.apparatuses.set(spec.entityId, inst)
        for (const ch of sim.getMeta().channels) {
          const chId = inst.channelPrefix ? `${inst.channelPrefix}_${ch.id}` : ch.id
          this.registerChannel({
            id: chId,
            label: inst.channelPrefix ? `${spec.entityName}: ${ch.label}` : ch.label,
            unit: ch.unit,
            color: ch.color,
            entityId: spec.entityId,
          })
        }
        this.applyApparatusVisuals(inst)
      } else {
        inst.lastSpec = spec
      }
    }
    for (const id of [...this.apparatuses.keys()]) {
      if (!activeIds.has(id)) this.apparatuses.delete(id)
    }
  }

  private applyApparatusVisuals(inst: ApparatusInstance): void {
    if (!this.sceneAdapter?.setEntityTransform) return
    const { parts, position: base } = inst.lastSpec
    const params = inst.sim.getParams()
    const vals = inst.sim.readChannels()

    if (inst.sim.id === 'pendulum') {
      const L = Math.max(0.4, Math.min(4.5, params.length ?? 1.5))
      const theta = vals.angle ?? 0
      const pivotY = base[1] + Math.max(2.6, L + 0.9)
      const bobX = base[0] + Math.sin(theta) * L
      const bobY = pivotY - Math.cos(theta) * L
      const bobZ = base[2]
      if (parts.pivotId) {
        this.sceneAdapter.setEntityTransform(parts.pivotId, [base[0], pivotY, base[2]])
      }
      if (parts.bobId) {
        this.sceneAdapter.setEntityTransform(parts.bobId, [bobX, bobY, bobZ])
      }
      if (parts.rodId) {
        const midX = (base[0] + bobX) * 0.5
        const midY = (pivotY + bobY) * 0.5
        this.sceneAdapter.setEntityTransform(
          parts.rodId,
          [midX, midY, bobZ],
          [0, 0, theta],
          [0.06, L, 0.06],
        )
      }
    } else if (inst.sim.id === 'spring-mass') {
      const x = Math.max(-1.6, Math.min(1.6, vals.displacement ?? 0))
      const anchorY = base[1] + 3.4
      const restLen = 1.6
      const currLen = Math.max(0.35, restLen - x * 0.65)
      const massY = anchorY - currLen
      if (parts.massId) {
        this.sceneAdapter.setEntityTransform(parts.massId, [base[0], massY, base[2]])
      }
      if (parts.springId) {
        this.sceneAdapter.setEntityTransform(
          parts.springId,
          [base[0], anchorY - currLen * 0.5, base[2]],
          [0, 0, 0],
          [0.14, currLen, 0.14],
        )
      }
    } else if (inst.sim.id === 'projectile') {
      // Scale 2D ballistic range smoothly into 3D lab bench space
      const scale = 0.22
      const px = base[0] + (vals.x ?? 0) * scale
      const py = base[1] + 0.55 + (vals.y ?? 0) * scale
      if (parts.projectileId) {
        this.sceneAdapter.setEntityTransform(parts.projectileId, [px, py, base[2]])
      }
      if (parts.launcherId) {
        const rad = ((params.angleDeg ?? 45) * Math.PI) / 180
        this.sceneAdapter.setEntityTransform(parts.launcherId, undefined, [0, 0, rad - Math.PI * 0.5])
      }
    } else if (inst.sim.id === 'rc-circuit') {
      const v0 = Math.max(0.5, params.voltage ?? 5)
      const vc = vals.v_cap ?? 0
      const ratio = Math.max(0.05, Math.min(1.2, Math.abs(vc) / v0))
      const barH = 0.15 + ratio * 1.4
      if (parts.meterId) {
        this.sceneAdapter.setEntityTransform(
          parts.meterId,
          [base[0] + 0.75, base[1] + 0.25 + barH * 0.5, base[2]],
          [0, 0, 0],
          [0.24, barH, 0.24],
        )
      }
      if (parts.ledId && this.sceneAdapter.setEntityEmissive) {
        this.sceneAdapter.setEntityEmissive(parts.ledId, vc >= 0 ? '#38bdf8' : '#f97316', ratio * 2.5)
      }
    }
  }

  buildReport(title?: string): LabExperimentReport {
    const seriesObj: Record<string, LabSamplePoint[]> = {}
    for (const [id, arr] of this.series.entries()) {
      seriesObj[id] = arr.slice()
    }
    return {
      title: title || this.settings.experimentTitle || 'Virtual Lab Experiment',
      exportedAt: new Date().toISOString(),
      durationSec: this.elapsedSec,
      channels: this.listChannels(),
      stats: this.getAllStats(),
      annotations: this.getAnnotations(),
      series: seriesObj,
    }
  }

  exportJSON(title?: string): string {
    return JSON.stringify(this.buildReport(title), null, 2)
  }

  exportCSV(channelIds?: string[]): string {
    const ids =
      channelIds && channelIds.length
        ? channelIds.filter((id) => this.channels.has(id))
        : [...this.channels.keys()]

    if (!ids.length) return 'time_s\n'

    const timeKeyMap = new Map<number, Record<string, number>>()
    for (const id of ids) {
      const pts = this.series.get(id) ?? []
      for (const p of pts) {
        const key = Math.round(p.t * 10000) / 10000
        let row = timeKeyMap.get(key)
        if (!row) {
          row = {}
          timeKeyMap.set(key, row)
        }
        row[id] = p.v
      }
    }

    const sortedTimes = [...timeKeyMap.keys()].sort((a, b) => a - b)
    const header = [
      'time_s',
      ...ids.map((id) => {
        const ch = this.channels.get(id)
        const label = ch?.unit ? `${id} (${ch.unit})` : id
        return `"${label.replace(/"/g, '""')}"`
      }),
    ].join(',')

    const lines = [header]
    for (const t of sortedTimes) {
      const row = timeKeyMap.get(t)!
      const cols = [
        t.toFixed(4),
        ...ids.map((id) => (row[id] !== undefined ? String(Number(row[id].toFixed(6))) : '')),
      ]
      lines.push(cols.join(','))
    }
    return lines.join('\n') + '\n'
  }

  /**
   * Fixed-step update invoked by EngineKernel:
   * 1) Advances all 3D `labApparatus` RK4 rigs, animates their 3D meshes, and logs their channels.
   * 2) Samples all active `labSensor` components according to each sensor's sampleRateHz.
   */
  stepFixed(dt: number): void {
    if (dt <= 0 || !Number.isFinite(dt)) return
    if (this.recording) {
      this.elapsedSec += dt
    }
    // 1. Step 3D Lab Apparatuses & Standalone Project Preset
    this.syncApparatuses()
    for (const inst of this.apparatuses.values()) {
      if (inst.running) {
        const vals = inst.sim.step(dt)
        this.applyApparatusVisuals(inst)
        if (this.recording) {
          const hz = Math.max(1, Math.min(120, inst.lastSpec.sampleRateHz || 30))
          const period = 1 / hz
          inst.sampleAccum += dt
          if (inst.sampleAccum >= period) {
            inst.sampleAccum -= period
            for (const [k, v] of Object.entries(vals)) {
              const chId = inst.channelPrefix ? `${inst.channelPrefix}_${k}` : k
              this.recordSample(chId, v, this.elapsedSec)
            }
          }
        }
      }
    }

    // 2. Sample 3D Scene Lab Sensors
    if (!this.sceneAdapter) return
    const sensors = this.sceneAdapter.getSensorEntities()
    const nextPositions = new Map<string, Vec3>()
    for (const s of sensors) {
      const channelId = s.channel || `${s.entityName}_${s.sensorType}`
      if (!this.channels.has(channelId)) {
        this.registerChannel({
          id: channelId,
          label: s.channel || `${s.entityName} (${s.sensorType})`,
          unit: s.unit,
          color: s.color,
          min: s.minValue,
          max: s.maxValue,
          entityId: s.entityId,
          sensorType: s.sensorType,
          axis: s.axis,
          targetEntity: s.targetEntity,
          sampleRateHz: s.sampleRateHz,
        })
      }

      const prevPos = this.prevPositions.get(s.entityId)
      const computedVel: Vec3 = s.velocity
        ? s.velocity
        : prevPos
          ? [
              (s.position[0] - prevPos[0]) / dt,
              (s.position[1] - prevPos[1]) / dt,
              (s.position[2] - prevPos[2]) / dt,
            ]
          : [0, 0, 0]
      nextPositions.set(s.entityId, [s.position[0], s.position[1], s.position[2]])

      if (!this.recording || s.sensorType === 'custom') continue

      const hz = Math.max(1, Math.min(240, s.sampleRateHz || this.settings.defaultSampleRateHz || 30))
      const period = 1 / hz
      const accKey = `${s.entityId}:${channelId}`
      const acc = (this.sensorAccum.get(accKey) ?? period) + dt
      if (acc < period) {
        this.sensorAccum.set(accKey, acc)
        continue
      }
      this.sensorAccum.set(accKey, acc - period)

      let value = 0
      if (s.sensorType === 'position') {
        value = extractAxisValue(s.position, s.axis)
      } else if (s.sensorType === 'height') {
        value = s.position[1]
      } else if (s.sensorType === 'velocity') {
        value = extractAxisValue(computedVel, s.axis)
      } else if (s.sensorType === 'speed') {
        value = Math.hypot(computedVel[0], computedVel[1], computedVel[2])
      } else if (s.sensorType === 'rotation') {
        value = extractAxisValue(s.rotation, s.axis)
      } else if (s.sensorType === 'distance') {
        const target = s.targetEntity ? this.sceneAdapter.getEntityPosition(s.targetEntity) : null
        if (target) {
          value = Math.hypot(
            s.position[0] - target[0],
            s.position[1] - target[1],
            s.position[2] - target[2],
          )
        } else {
          value = Math.hypot(s.position[0], s.position[1], s.position[2])
        }
      }

      this.recordSample(channelId, value, this.elapsedSec)
    }
    for (const [id, pos] of nextPositions.entries()) {
      this.prevPositions.set(id, pos)
    }
  }

  dispose(): void {
    this.listeners.clear()
    this.sensorAccum.clear()
    this.prevPositions.clear()
    this.apparatuses.clear()
  }
}
