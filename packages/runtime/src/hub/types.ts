import type { Project } from '../../../project-schema/src'
import type { EduAssignmentReport } from '../education/types'

export type HubSubmissionStatus = 'submitted' | 'graded' | 'returned'

export interface HubStudent {
  id: string
  name: string
  group?: string
  email?: string
  enrolledAt: string
}

export interface HubTemplateRecord {
  templateId: string
  title: string
  description: string
  dueDate?: string
  exportedAt: string
  assignmentCount: number
  checksum: string
}

export interface HubSubmissionBundle {
  format: 'miniforge-student-submission'
  formatVersion: 1
  submissionId: string
  submittedAt: string
  engineVersion: string
  classroomId: string
  classroomName?: string
  joinCode?: string
  templateId?: string
  assignmentId: string
  student: {
    id: string
    name: string
    group?: string
  }
  report: EduAssignmentReport
  projectSnapshot?: Project
  checksum: string
}

export interface HubSubmissionRecord {
  submissionId: string
  submittedAt: string
  classroomId: string
  templateId?: string
  assignmentId: string
  assignmentTitle: string
  studentId: string
  studentName: string
  studentGroup?: string
  report: EduAssignmentReport
  projectSnapshot?: Project
  checksum: string
  checksumValid: boolean
  status: HubSubmissionStatus
  teacherGrade?: number
  teacherComment?: string
  gradedAt?: string
}

export interface HubTemplateBundle {
  format: 'miniforge-classroom-template'
  formatVersion: 1
  templateId: string
  title: string
  description: string
  dueDate?: string
  exportedAt: string
  engineVersion: string
  classroom: {
    id: string
    name: string
    institutionName: string
    courseCode?: string
    joinCode: string
    instructorName?: string
  }
  lockTemplateAssets?: boolean
  project: Project
  checksum: string
}

export interface HubClassroom {
  id: string
  name: string
  institutionName: string
  courseCode?: string
  joinCode: string
  instructorName?: string
  offlineMode: boolean
  syncEndpointUrl?: string
  createdAt: string
  updatedAt: string
  roster: HubStudent[]
  templates: HubTemplateRecord[]
  submissions: HubSubmissionRecord[]
}

export interface HubClassroomArchive {
  format: 'miniforge-classroom-archive'
  formatVersion: 1
  exportedAt: string
  engineVersion: string
  classroom: HubClassroom
  checksum: string
}

export interface HubClassroomStats {
  totalStudents: number
  totalSubmissions: number
  uniqueSubmitters: number
  passedCount: number
  gradedCount: number
  passRatePercent: number
  avgScorePercent: number
}

export interface HubPendingSyncItem {
  id: string
  createdAt: string
  endpointUrl: string
  kind: 'submission' | 'archive'
  payload: HubSubmissionBundle | HubClassroomArchive
  lastError?: string
}

export interface HubStorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}
