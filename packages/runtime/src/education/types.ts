import type {
  EduAssignment,
  EduCriterion,
  EduTask,
  Project,
  Vec3,
} from '../../../project-schema/src'
import type { LabChannelStats } from '../lab'

export type EduRubricGrade = 'excellent' | 'good' | 'satisfactory' | 'needsWork'

export interface EduTaskProgress {
  taskId: string
  title: string
  description: string
  points: number
  earnedPoints: number
  required: boolean
  completed: boolean
  completedAtMs?: number
  hintsUsed: number
  observedValue?: string | number | boolean
  note?: string
  criterion: EduCriterion
}

export interface EduProgressSummary {
  assignmentId: string
  assignmentTitle: string
  subject: string
  studentName: string
  completedCount: number
  totalTasks: number
  earnedPoints: number
  maxPoints: number
  scorePercent: number
  passingScorePercent: number
  passed: boolean
  grade: EduRubricGrade
  elapsedSec: number
  timeLimitSec?: number
  remainingSec?: number
  timeExpired?: boolean
  hintsUsedTotal: number
  tasks: EduTaskProgress[]
}

export interface EduAssignmentReport extends EduProgressSummary {
  generatedAt: string
  engineVersion: string
  metrics: Record<string, number | string | boolean>
}

export interface EduRuntimeAdapter {
  getVariables?: () => Record<string, unknown>
  getSensorStats?: (channelId: string) => LabChannelStats | undefined
  getEntityPosition?: (entityNameOrId: string) => Vec3 | undefined
  getSceneEntities?: () => Array<{ id: string; name: string; active: boolean; components: Array<{ type: string; enabled?: boolean }> }>
  onEvent?: (name: string, payload: unknown) => void
}

export interface EduStaticCheckContext {
  project: Project
  assignment: EduAssignment
  studentName?: string
}

export type EduEventName = 'taskCompleted' | 'assignmentPassed' | 'progressChanged' | 'metricReported' | 'timeExpired'

export type EduTaskRef = EduTask
