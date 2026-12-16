import type { Vec3 } from '../../../project-schema/src'

export type LabSensorType =
  | 'position'
  | 'velocity'
  | 'speed'
  | 'height'
  | 'distance'
  | 'rotation'
  | 'custom'

export type LabAxis = 'x' | 'y' | 'z' | 'magnitude'

export interface LabChannelDef {
  id: string
  label: string
  unit: string
  color: string
  min?: number
  max?: number
  entityId?: string
  sensorType?: LabSensorType
  axis?: LabAxis
  targetEntity?: string
  sampleRateHz?: number
}

export interface LabSamplePoint {
  t: number
  v: number
}

export interface LabChannelStats {
  channelId: string
  count: number
  current: number | null
  min: number | null
  max: number | null
  mean: number | null
  rms: number | null
  stdDev: number | null
  peakToPeak: number | null
}

export interface LabAnnotation {
  id: string
  t: number
  label: string
  channelId?: string
}

export interface LabExperimentReport {
  title: string
  exportedAt: string
  durationSec: number
  channels: LabChannelDef[]
  stats: Record<string, LabChannelStats>
  annotations: LabAnnotation[]
  series: Record<string, LabSamplePoint[]>
}

export type LabPresetId =
  | 'pendulum'
  | 'spring-mass'
  | 'rc-circuit'
  | 'projectile'
  | 'archimedes'
  | 'diffraction'
  | 'solution-evaporation'
  | 'acid-base-titration'
  | 'chemical-kinetics'
  | 'galvanic-cell'

export interface LabPresetParamDef {
  key: string
  label: string
  unit: string
  min: number
  max: number
  step: number
  defaultValue: number
}

export interface LabPresetMeta {
  id: LabPresetId
  title: string
  category: string
  description: string
  formula: string
  params: LabPresetParamDef[]
  channels: Array<{ id: string; label: string; unit: string; color: string }>
}

export interface LabSceneSensorEntity {
  entityId: string
  entityName: string
  position: Vec3
  rotation: Vec3
  velocity?: Vec3
  sensorType: LabSensorType
  channel: string
  unit: string
  axis: LabAxis
  targetEntity?: string
  sampleRateHz: number
  color: string
  minValue?: number
  maxValue?: number
}

export interface LabApparatusParts {
  pivotId?: string
  rodId?: string
  bobId?: string
  anchorId?: string
  springId?: string
  massId?: string
  launcherId?: string
  projectileId?: string
  meterId?: string
  ledId?: string
}

export interface LabSceneApparatusEntity {
  entityId: string
  entityName: string
  position: Vec3
  preset: LabPresetId
  channelPrefix: string
  autoRun: boolean
  sampleRateHz: number
  params: Record<string, number>
  parts: LabApparatusParts
}

export interface LabApparatusRuntimeInfo {
  entityId: string
  entityName: string
  preset: LabPresetId
  meta: LabPresetMeta
  running: boolean
  time: number
  params: Record<string, number>
  channelPrefix: string
}

export interface LabSceneAdapter {
  getSensorEntities(): LabSceneSensorEntity[]
  getApparatusEntities?(): LabSceneApparatusEntity[]
  getEntityPosition(idOrName: string): Vec3 | null
  setEntityTransform?(entityId: string, position?: Vec3, rotation?: Vec3, scale?: Vec3): void
  setEntityEmissive?(entityId: string, hex: string, intensity: number): void
}

export type LabEventName =
  | 'sample'
  | 'recordingStart'
  | 'recordingStop'
  | 'annotation'
  | 'clear'
  | 'channelAdded'
  | 'apparatusParamChanged'
