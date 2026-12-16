import type { Project } from './index'

export const MINIFORGE_ENGINE_VERSION = '4.0.0'

export type PerformanceProfileId = 'low' | 'balanced' | 'high' | 'vr'
export type TrustLevel = 'trusted' | 'untrusted'
export type EditorMode = 'beginner' | 'advanced' | 'professional'

export type ScriptPermission =
  | 'scene.read'
  | 'scene.write'
  | 'physics'
  | 'compute'
  | 'network'
  | 'storage'
  | 'dom'
  | 'steam'
  | 'xr'
  | 'lab'
  | 'audio'
  | 'ui'

export interface SimulationSettings {
  /** Physics & simulation fixed step frequency in Hz (default 60). */
  fixedStepHz: number
  /** Maximum fixed substeps processed in a single render frame (prevents spiral-of-death). */
  maxSubSteps: number
  /** Simulation time multiplier (1 = realtime). */
  timeScale: number
  /** Prefer deterministic stepping for reproducible labs & benchmarks. */
  deterministic?: boolean
}

export interface PerformanceSettings {
  profile: PerformanceProfileId
  autoDetect?: boolean
  resolutionScale?: number
  shadowsEnabled?: boolean
  cullDistance?: number
  lightCullDistance?: number
  particleCullDistance?: number
  animationThrottle?: boolean
  anisotropy?: number
  maxActiveEntities?: number
}

export interface SecuritySettings {
  trustLevel: TrustLevel
  allowedPermissions?: ScriptPermission[]
  /** Max execution budget per script hook invocation in milliseconds (default 50). */
  maxHookMs?: number
  /** Max loop iterations injected into untrusted scripts (default 250_000). */
  maxLoopIterations?: number
  /** Whether untrusted projects may load third-party plugins in sandboxed mode. */
  allowUntrustedPlugins?: boolean
}

export interface ComputeSettings {
  preferredBackend: 'auto' | 'webgpu' | 'cpu-worker' | 'cpu-sync'
  enableProfiling?: boolean
}

export type XRLocomotionMode = 'teleport' | 'smooth' | 'both'

export interface XRSettings {
  enabled: boolean
  referenceSpace?: 'local-floor' | 'local' | 'bounded-floor' | 'viewer'
  emulateInEditor?: boolean
  allowDesktopEmulator?: boolean
  autoPromptVR?: boolean
  locomotion?: XRLocomotionMode
  snapTurnDegrees?: number
  comfortVignette?: boolean
  enableHandTracking?: boolean
  eyeHeight?: number
}

export const DEFAULT_XR_SETTINGS: Required<XRSettings> = {
  enabled: false,
  referenceSpace: 'local-floor',
  emulateInEditor: true,
  allowDesktopEmulator: true,
  autoPromptVR: false,
  locomotion: 'both',
  snapTurnDegrees: 45,
  comfortVignette: true,
  enableHandTracking: true,
  eyeHeight: 1.65,
}

export interface LabSettings {
  enabled: boolean
  autoRecord?: boolean
  autoRecordOnPlay?: boolean
  showOverlay?: boolean
  showOscilloscopeInPlay?: boolean
  defaultSampleRateHz?: number
  maxSamplesPerChannel?: number
  experimentTitle?: string
  activePreset?: string
  parameters?: Record<string, number>
}

export const DEFAULT_LAB_SETTINGS: Required<LabSettings> = {
  enabled: false,
  autoRecord: true,
  autoRecordOnPlay: true,
  showOverlay: true,
  showOscilloscopeInPlay: true,
  defaultSampleRateHz: 30,
  maxSamplesPerChannel: 2000,
  experimentTitle: 'Virtual Lab Experiment',
  activePreset: '',
  parameters: {},
}


export type EduDifficulty = 'beginner' | 'intermediate' | 'advanced'
export type EduOperator = '>=' | '<=' | '>' | '<' | '==' | '!=' | 'between'
export type EduCriterionType = 'variable' | 'event' | 'sensor' | 'entityPosition' | 'component' | 'manual'
export type EduSensorMetric = 'latest' | 'min' | 'max' | 'mean' | 'rms' | 'samples'

export interface EduCriterion {
  type: EduCriterionType
  /** Variable key (for 'variable') or metric name. */
  key?: string
  /** Comparison operator for numeric/variable/sensor checks. */
  operator?: EduOperator
  /** Primary target value (number, string, or boolean). */
  target?: number | string | boolean
  /** Upper bound when operator === 'between'. */
  targetMax?: number
  /** Event name (for 'event'). */
  eventName?: string
  /** Minimum event count required (for 'event', default 1). */
  minCount?: number
  /** LabRuntime channel ID (for 'sensor'). */
  channelId?: string
  /** Metric extracted from LabRuntime channel stats (for 'sensor', default 'latest'). */
  sensorMetric?: EduSensorMetric
  /** Target entity ID or name (for 'entityPosition' or 'component'). */
  entityName?: string
  /** Target world-space 3D position (for 'entityPosition'). */
  targetPosition?: [number, number, number]
  /** Tolerance radius in meters (for 'entityPosition', default 1.0). */
  radius?: number
  /** Required component type on an entity in the scene (for 'component', e.g. 'labSensor', 'worldUI', 'eventGraph'). */
  componentType?: string
  /** Minimum count of matching entities (for 'component', default 1). */
  minEntities?: number
}

export interface EduTask {
  id: string
  title: string
  description: string
  points: number
  required?: boolean
  hint?: string
  criterion: EduCriterion
}

export interface EduAssignment {
  id: string
  title: string
  subject: string
  difficulty: EduDifficulty
  description: string
  author?: string
  passingScorePercent: number
  timeLimitSec?: number
  showOverlayInPlay?: boolean
  tasks: EduTask[]
}

export interface EducationSettings {
  enabled: boolean
  showOverlayInPlay?: boolean
  studentName?: string
  activeAssignmentId?: string
  assignments: EduAssignment[]
}

export const DEFAULT_EDUCATION_SETTINGS: Required<EducationSettings> = {
  enabled: false,
  showOverlayInPlay: true,
  studentName: '',
  activeAssignmentId: '',
  assignments: [],
}

export type ClassroomRole = 'teacher' | 'student'

export interface ClassroomHubSettings {
  enabled: boolean
  role: ClassroomRole
  institutionName: string
  classroomId: string
  classroomName: string
  courseCode?: string
  joinCode?: string
  instructorName?: string
  templateId?: string
  dueDate?: string
  studentId?: string
  studentName?: string
  studentGroup?: string
  offlineMode: boolean
  syncEndpointUrl?: string
  lockTemplateAssets?: boolean
}

export const DEFAULT_CLASSROOM_SETTINGS: ClassroomHubSettings = {
  enabled: false,
  role: 'teacher',
  institutionName: '',
  classroomId: '',
  classroomName: '',
  courseCode: '',
  joinCode: '',
  instructorName: '',
  templateId: '',
  dueDate: '',
  studentId: '',
  studentName: '',
  studentGroup: '',
  offlineMode: true,
  syncEndpointUrl: '',
  lockTemplateAssets: false,
}

export interface CrossPlatformExportSettings {
  pwaThemeColor: string
  pwaBackgroundColor: string
  pwaDisplay: 'standalone' | 'fullscreen' | 'minimal-ui'
  pwaOrientation: 'any' | 'landscape' | 'portrait'
  mobileCapacitorAppId?: string
  vrAutoPrompt: boolean
  vrAllowDesktopEmulator: boolean
  offlineCacheEnabled: boolean
}

export const DEFAULT_CROSS_PLATFORM_EXPORT_SETTINGS: CrossPlatformExportSettings = {
  pwaThemeColor: '#0ea5e9',
  pwaBackgroundColor: '#0f172a',
  pwaDisplay: 'standalone',
  pwaOrientation: 'any',
  mobileCapacitorAppId: '',
  vrAutoPrompt: true,
  vrAllowDesktopEmulator: true,
  offlineCacheEnabled: true,
}

export interface SceneCommentReply {
  id: string
  authorName: string
  text: string
  createdAt: string
}

export interface SceneComment {
  id: string
  sceneId: string
  entityId?: string
  entityName?: string
  authorName: string
  authorRole: 'teacher' | 'student' | 'reviewer'
  text: string
  createdAt: string
  resolved: boolean
  resolvedAt?: string
  replies: SceneCommentReply[]
}

export interface CollaborationSettings {
  roomId: string
  displayName: string
  role: 'teacher' | 'student' | 'reviewer'
  relayUrl?: string
  comments: SceneComment[]
}

export const DEFAULT_COLLABORATION_SETTINGS: CollaborationSettings = {
  roomId: '',
  displayName: '',
  role: 'teacher',
  relayUrl: '',
  comments: [],
}

export const DEFAULT_SIMULATION_SETTINGS: SimulationSettings = {
  fixedStepHz: 60,
  maxSubSteps: 4,
  timeScale: 1,
  deterministic: false,
}

export const DEFAULT_PERFORMANCE_SETTINGS: PerformanceSettings = {
  profile: 'balanced',
  autoDetect: false,
}

export const DEFAULT_UNTRUSTED_PERMISSIONS: ScriptPermission[] = [
  'scene.read',
  'scene.write',
  'physics',
  'compute',
  'lab',
  'audio',
  'ui',
]

export const ALL_SCRIPT_PERMISSIONS: ScriptPermission[] = [
  'scene.read',
  'scene.write',
  'physics',
  'compute',
  'network',
  'storage',
  'dom',
  'steam',
  'xr',
  'lab',
  'audio',
  'ui',
]

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  trustLevel: 'trusted',
  maxHookMs: 50,
  maxLoopIterations: 250_000,
  allowUntrustedPlugins: false,
}

export const DEFAULT_COMPUTE_SETTINGS: ComputeSettings = {
  preferredBackend: 'auto',
  enableProfiling: false,
}


/**
 * Non-destructive migration from Miniforge 3.x projects to Miniforge 4.0 settings.
 * Preserves project.version = 1 and all existing scenes/assets/scripts/multiplayer/steam fields.
 */
export function migrateProjectToV4(project: Project): Project {
  const settings = project.settings || { duration: 0, language: 'en' }
  const simRaw = (settings.simulation || {}) as Partial<SimulationSettings>
  const perfRaw = (settings.performance || {}) as Partial<PerformanceSettings>
  const secRaw = (settings.security || {}) as Partial<SecuritySettings>
  const compRaw = (settings.compute || {}) as Partial<ComputeSettings>
  const xrRaw = (settings.xr || {}) as Partial<XRSettings>
  const labRaw = (settings.lab || {}) as Partial<LabSettings>
  const eduRaw = (settings.education || {}) as Partial<EducationSettings>
  const classroomRaw = (settings.classroom || {}) as Partial<ClassroomHubSettings>
  const xpRaw = (settings.crossPlatformExport || {}) as Partial<CrossPlatformExportSettings>
  const collabRaw = (settings.collaboration || {}) as Partial<CollaborationSettings>

  const validProfiles: PerformanceProfileId[] = ['low', 'balanced', 'high', 'vr']
  const profile: PerformanceProfileId = validProfiles.includes(perfRaw.profile as PerformanceProfileId)
    ? (perfRaw.profile as PerformanceProfileId)
    : DEFAULT_PERFORMANCE_SETTINGS.profile

  const trustLevel: TrustLevel = secRaw.trustLevel === 'untrusted' ? 'untrusted' : 'trusted'
  const editorMode: EditorMode =
    settings.editorMode === 'beginner' || settings.editorMode === 'advanced' || settings.editorMode === 'professional'
      ? settings.editorMode
      : 'professional'

  return {
    ...project,
    settings: {
      ...settings,
      engineVersion: typeof settings.engineVersion === 'string' && settings.engineVersion ? settings.engineVersion : MINIFORGE_ENGINE_VERSION,
      editorMode,
      simulation: {
        fixedStepHz: Math.max(15, Math.min(240, Number(simRaw.fixedStepHz) || DEFAULT_SIMULATION_SETTINGS.fixedStepHz)),
        maxSubSteps: Math.max(1, Math.min(16, Math.round(Number(simRaw.maxSubSteps) || DEFAULT_SIMULATION_SETTINGS.maxSubSteps))),
        timeScale: Number.isFinite(Number(simRaw.timeScale)) ? Math.max(0, Math.min(8, Number(simRaw.timeScale))) : 1,
        deterministic: Boolean(simRaw.deterministic),
      },
      performance: {
        ...DEFAULT_PERFORMANCE_SETTINGS,
        ...perfRaw,
        profile,
      },
      security: {
        ...DEFAULT_SECURITY_SETTINGS,
        ...secRaw,
        trustLevel,
        allowedPermissions: Array.isArray(secRaw.allowedPermissions)
          ? secRaw.allowedPermissions.filter((p): p is ScriptPermission => ALL_SCRIPT_PERMISSIONS.includes(p as ScriptPermission))
          : (trustLevel === 'untrusted' ? [...DEFAULT_UNTRUSTED_PERMISSIONS] : [...ALL_SCRIPT_PERMISSIONS]),
        maxHookMs: Math.max(5, Math.min(2000, Number(secRaw.maxHookMs) || DEFAULT_SECURITY_SETTINGS.maxHookMs!)),
        maxLoopIterations: Math.max(1000, Math.min(10_000_000, Number(secRaw.maxLoopIterations) || DEFAULT_SECURITY_SETTINGS.maxLoopIterations!)),
      },
      compute: {
        ...DEFAULT_COMPUTE_SETTINGS,
        ...compRaw,
      },
      xr: {
        ...DEFAULT_XR_SETTINGS,
        ...xrRaw,
      },
      lab: {
        ...DEFAULT_LAB_SETTINGS,
        ...labRaw,
      },
      education: {
        ...DEFAULT_EDUCATION_SETTINGS,
        ...eduRaw,
        assignments: Array.isArray(eduRaw.assignments) ? eduRaw.assignments : [],
      },
      classroom: {
        ...DEFAULT_CLASSROOM_SETTINGS,
        ...classroomRaw,
        role: classroomRaw.role === 'student' ? 'student' : 'teacher',
        offlineMode: classroomRaw.offlineMode !== false,
      },
      crossPlatformExport: {
        ...DEFAULT_CROSS_PLATFORM_EXPORT_SETTINGS,
        ...xpRaw,
        vrAutoPrompt: xpRaw.vrAutoPrompt !== false,
        vrAllowDesktopEmulator: xpRaw.vrAllowDesktopEmulator !== false,
        offlineCacheEnabled: xpRaw.offlineCacheEnabled !== false,
      },
      collaboration: {
        ...DEFAULT_COLLABORATION_SETTINGS,
        ...collabRaw,
        role:
          collabRaw.role === 'student' || collabRaw.role === 'reviewer'
            ? collabRaw.role
            : 'teacher',
        comments: Array.isArray(collabRaw.comments) ? collabRaw.comments : [],
      },
    },
  }
}

// ============================================================================
// Typed Miniforge 4.0 Component Interfaces & Validation
// ============================================================================

export interface WorldUIComponent {
  type: 'worldUI'
  enabled?: boolean
  sourceType?: 'html' | 'htmlAsset' | 'uiScreen' | 'uiElement' | 'widgets'
  htmlAssetId?: string
  html?: string
  uiScreenId?: string
  uiElementId?: string
  width?: number
  height?: number
  pixelWidth?: number
  pixelHeight?: number
  interactive?: boolean
  billboard?: boolean
  widgets?: Array<Record<string, any>>
}

export interface XRPanelComponent {
  type: 'xrPanel'
  enabled?: boolean
  title?: string
  text?: string
  width?: number
  height?: number
  interactive?: boolean
  billboard?: boolean
}

export interface XRGrabbableComponent {
  type: 'xrGrabbable'
  enabled?: boolean
  grabMode?: 'free' | 'snap' | 'two-hand'
  throwVelocityScale?: number
  throwScale?: number
  returnOnDrop?: boolean
}

export interface LabSensorComponent {
  type: 'labSensor'
  enabled?: boolean
  sensorType?: string
  channel?: string
  channelId?: string
  label?: string
  unit?: string
  axis?: 'x' | 'y' | 'z' | 'magnitude'
  targetEntity?: string
  sampleRateHz?: number
  color?: string
  minValue?: number
  maxValue?: number
}

export interface LabApparatusComponent {
  type: 'labApparatus'
  enabled?: boolean
  preset?: string
  channelPrefix?: string
  autoRun?: boolean
  sampleRateHz?: number
  params?: Record<string, number>
  parts?: Record<string, string>
}

export type V4Component =
  | WorldUIComponent
  | XRPanelComponent
  | XRGrabbableComponent
  | LabSensorComponent
  | LabApparatusComponent

const VALID_WORLD_UI_SOURCES = new Set(['html', 'htmlAsset', 'uiScreen', 'uiElement', 'widgets'])
const VALID_XR_GRAB_MODES = new Set(['free', 'snap', 'two-hand'])

export function validateV4Component(comp: { type: string; [key: string]: any }, entityName: string): void {
  if (comp.type === 'worldUI') {
    if (comp.sourceType !== undefined && !VALID_WORLD_UI_SOURCES.has(String(comp.sourceType))) {
      throw new Error(`Invalid worldUI.sourceType "${String(comp.sourceType)}" on entity "${entityName}"`)
    }
    if (comp.width !== undefined && (!Number.isFinite(Number(comp.width)) || Number(comp.width) <= 0)) {
      throw new Error(`Invalid worldUI.width on entity "${entityName}"`)
    }
    if (comp.height !== undefined && (!Number.isFinite(Number(comp.height)) || Number(comp.height) <= 0)) {
      throw new Error(`Invalid worldUI.height on entity "${entityName}"`)
    }
  } else if (comp.type === 'xrPanel') {
    if (comp.width !== undefined && (!Number.isFinite(Number(comp.width)) || Number(comp.width) <= 0)) {
      throw new Error(`Invalid xrPanel.width on entity "${entityName}"`)
    }
    if (comp.height !== undefined && (!Number.isFinite(Number(comp.height)) || Number(comp.height) <= 0)) {
      throw new Error(`Invalid xrPanel.height on entity "${entityName}"`)
    }
  } else if (comp.type === 'xrGrabbable') {
    if (comp.grabMode !== undefined && !VALID_XR_GRAB_MODES.has(String(comp.grabMode))) {
      throw new Error(`Invalid xrGrabbable.grabMode "${String(comp.grabMode)}" on entity "${entityName}"`)
    }
    if (
      comp.throwVelocityScale !== undefined &&
      (!Number.isFinite(Number(comp.throwVelocityScale)) || Number(comp.throwVelocityScale) < 0)
    ) {
      throw new Error(`Invalid xrGrabbable.throwVelocityScale on entity "${entityName}"`)
    }
  } else if (comp.type === 'labSensor' || comp.type === 'labApparatus') {
    if (
      comp.sampleRateHz !== undefined &&
      (!Number.isFinite(Number(comp.sampleRateHz)) || Number(comp.sampleRateHz) <= 0 || Number(comp.sampleRateHz) > 240)
    ) {
      throw new Error(`Invalid ${comp.type}.sampleRateHz on entity "${entityName}"`)
    }
    if (comp.type === 'labApparatus' && comp.preset !== undefined && (typeof comp.preset !== 'string' || !comp.preset.trim())) {
      throw new Error(`Invalid labApparatus.preset on entity "${entityName}"`)
    }
  }
}

