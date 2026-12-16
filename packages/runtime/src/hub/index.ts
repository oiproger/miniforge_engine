import {
  MINIFORGE_ENGINE_VERSION,
  migrateProjectToV4,
  type ClassroomHubSettings,
  type Project,
} from '../../../project-schema/src'
import type { EduAssignmentReport } from '../education/types'
import type {
  HubClassroom,
  HubClassroomArchive,
  HubClassroomStats,
  HubPendingSyncItem,
  HubStorageAdapter,
  HubStudent,
  HubSubmissionBundle,
  HubSubmissionRecord,
  HubSubmissionStatus,
  HubTemplateBundle,
} from './types'

export * from './types'

const STORAGE_KEY_CLASSROOMS = 'miniforge.v4.hub.classrooms.v1'
const STORAGE_KEY_SYNC_QUEUE = 'miniforge.v4.hub.syncQueue.v1'

/**
 * Deterministic 32-bit FNV-1a integrity hash over canonicalized JSON.
 * Works identically in browsers, Web Workers, and Node without async WebCrypto requirements.
 */
export function computeIntegrityHash(payload: unknown): string {
  const canonical = stableStringify(payload)
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= ch + ((i & 0xff) << 1)
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

export function generateJoinCode(seed?: string): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  const base = seed || `${Date.now()}-${Math.random()}`
  const hash = computeIntegrityHash(base)
  let out = ''
  for (let i = 0; i < 4; i++) {
    const byte = parseInt(hash.slice(i * 2, i * 2 + 2), 16)
    out += alphabet[byte % alphabet.length]
  }
  return `MF4-${out}`
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function createMemoryStorage(): HubStorageAdapter {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
  }
}

function getDefaultStorage(): HubStorageAdapter {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage
    }
  } catch {
    // Fallback to in-memory storage in restricted sandboxes / Node
  }
  return createMemoryStorage()
}

/**
 * Builds a signed, offline-ready student submission bundle (.mfsub.json).
 */
export function createSubmissionBundle(
  project: Project,
  report: EduAssignmentReport,
  options?: {
    studentId?: string
    studentName?: string
    studentGroup?: string
    includeProjectSnapshot?: boolean
    submissionId?: string
    submittedAt?: string
  },
): HubSubmissionBundle {
  const migrated = migrateProjectToV4(project)
  const cls = (migrated.settings.classroom || {}) as Partial<ClassroomHubSettings>
  const studentName = (options?.studentName ?? cls.studentName ?? report.studentName ?? 'Student').trim() || 'Student'
  const studentId =
    (options?.studentId ?? cls.studentId ?? '').trim() ||
    `stu-${computeIntegrityHash(studentName.toLowerCase()).slice(0, 8)}`
  const studentGroup = (options?.studentGroup ?? cls.studentGroup ?? '').trim() || undefined
  const submissionId = options?.submissionId || uid('sub')
  const submittedAt = options?.submittedAt || new Date().toISOString()

  const normalizedReport: EduAssignmentReport = {
    ...cloneJson(report),
    studentName,
  }

  const core = {
    format: 'miniforge-student-submission' as const,
    formatVersion: 1 as const,
    submissionId,
    submittedAt,
    engineVersion: MINIFORGE_ENGINE_VERSION,
    classroomId: cls.classroomId || 'unassigned',
    classroomName: cls.classroomName || undefined,
    joinCode: cls.joinCode || undefined,
    templateId: cls.templateId || undefined,
    assignmentId: normalizedReport.assignmentId,
    student: {
      id: studentId,
      name: studentName,
      ...(studentGroup ? { group: studentGroup } : {}),
    },
    report: normalizedReport,
  }

  const checksum = computeIntegrityHash(core)
  return {
    ...core,
    ...(options?.includeProjectSnapshot ? { projectSnapshot: cloneJson(migrated) } : {}),
    checksum,
  }
}

export function verifySubmissionBundle(bundle: HubSubmissionBundle): boolean {
  if (!bundle || bundle.format !== 'miniforge-student-submission' || bundle.formatVersion !== 1) return false
  const { checksum, projectSnapshot: _snap, ...core } = bundle
  void _snap
  return computeIntegrityHash(core) === checksum
}

export function verifyTemplateBundle(bundle: HubTemplateBundle): boolean {
  if (!bundle || bundle.format !== 'miniforge-classroom-template' || bundle.formatVersion !== 1) return false
  const { checksum, ...core } = bundle
  return computeIntegrityHash(core) === checksum
}

export function verifyClassroomArchive(archive: HubClassroomArchive): boolean {
  if (!archive || archive.format !== 'miniforge-classroom-archive' || archive.formatVersion !== 1) return false
  const { checksum, ...core } = archive
  return computeIntegrityHash(core) === checksum
}

/**
 * Local-first School & University Hub store.
 * Manages classrooms, rosters, offline template distribution (.mfclass.json),
 * student submission collection (.mfsub.json), teacher grading, gradebook exports,
 * full classroom backups (.mfhub.json), and an optional offline-first sync queue.
 */
export class ClassroomHubStore {
  private storage: HubStorageAdapter
  private classrooms: HubClassroom[] = []
  private syncQueue: HubPendingSyncItem[] = []

  constructor(storage?: HubStorageAdapter) {
    this.storage = storage ?? getDefaultStorage()
    this.load()
  }

  private load(): void {
    try {
      const raw = this.storage.getItem(STORAGE_KEY_CLASSROOMS)
      this.classrooms = raw ? (JSON.parse(raw) as HubClassroom[]) : []
      if (!Array.isArray(this.classrooms)) this.classrooms = []
    } catch {
      this.classrooms = []
    }
    try {
      const qRaw = this.storage.getItem(STORAGE_KEY_SYNC_QUEUE)
      this.syncQueue = qRaw ? (JSON.parse(qRaw) as HubPendingSyncItem[]) : []
      if (!Array.isArray(this.syncQueue)) this.syncQueue = []
    } catch {
      this.syncQueue = []
    }
  }

  private persist(): void {
    this.storage.setItem(STORAGE_KEY_CLASSROOMS, JSON.stringify(this.classrooms))
    this.storage.setItem(STORAGE_KEY_SYNC_QUEUE, JSON.stringify(this.syncQueue))
  }

  listClassrooms(): HubClassroom[] {
    return this.classrooms.map((c) => cloneJson(c))
  }

  getClassroom(id: string): HubClassroom | undefined {
    const found = this.classrooms.find((c) => c.id === id)
    return found ? cloneJson(found) : undefined
  }

  createClassroom(input: {
    name: string
    institutionName?: string
    courseCode?: string
    instructorName?: string
    offlineMode?: boolean
    syncEndpointUrl?: string
    joinCode?: string
  }): HubClassroom {
    const now = new Date().toISOString()
    const id = uid('cls')
    const classroom: HubClassroom = {
      id,
      name: input.name.trim() || 'Untitled Classroom',
      institutionName: (input.institutionName || '').trim() || 'Miniforge Academy',
      courseCode: (input.courseCode || '').trim() || undefined,
      joinCode: (input.joinCode || '').trim().toUpperCase() || generateJoinCode(id),
      instructorName: (input.instructorName || '').trim() || undefined,
      offlineMode: input.offlineMode !== false,
      syncEndpointUrl: (input.syncEndpointUrl || '').trim() || undefined,
      createdAt: now,
      updatedAt: now,
      roster: [],
      templates: [],
      submissions: [],
    }
    this.classrooms.unshift(classroom)
    this.persist()
    return cloneJson(classroom)
  }

  updateClassroom(
    id: string,
    patch: Partial<
      Pick<
        HubClassroom,
        'name' | 'institutionName' | 'courseCode' | 'instructorName' | 'offlineMode' | 'syncEndpointUrl' | 'joinCode'
      >
    >,
  ): HubClassroom | null {
    const cls = this.classrooms.find((c) => c.id === id)
    if (!cls) return null
    if (patch.name !== undefined) cls.name = patch.name.trim() || cls.name
    if (patch.institutionName !== undefined) cls.institutionName = patch.institutionName.trim()
    if (patch.courseCode !== undefined) cls.courseCode = patch.courseCode.trim() || undefined
    if (patch.instructorName !== undefined) cls.instructorName = patch.instructorName.trim() || undefined
    if (patch.offlineMode !== undefined) cls.offlineMode = Boolean(patch.offlineMode)
    if (patch.syncEndpointUrl !== undefined) cls.syncEndpointUrl = patch.syncEndpointUrl.trim() || undefined
    if (patch.joinCode !== undefined && patch.joinCode.trim()) cls.joinCode = patch.joinCode.trim().toUpperCase()
    cls.updatedAt = new Date().toISOString()
    this.persist()
    return cloneJson(cls)
  }

  deleteClassroom(id: string): boolean {
    const prev = this.classrooms.length
    this.classrooms = this.classrooms.filter((c) => c.id !== id)
    if (this.classrooms.length !== prev) {
      this.persist()
      return true
    }
    return false
  }

  addStudent(
    classroomId: string,
    input: { id?: string; name: string; group?: string; email?: string },
  ): HubStudent | null {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return null
    const name = input.name.trim()
    if (!name) return null
    const id = (input.id || '').trim() || uid('stu')
    const existing = cls.roster.find((s) => s.id === id)
    if (existing) {
      existing.name = name
      existing.group = (input.group || '').trim() || existing.group
      existing.email = (input.email || '').trim() || existing.email
      cls.updatedAt = new Date().toISOString()
      this.persist()
      return cloneJson(existing)
    }
    const student: HubStudent = {
      id,
      name,
      group: (input.group || '').trim() || undefined,
      email: (input.email || '').trim() || undefined,
      enrolledAt: new Date().toISOString(),
    }
    cls.roster.push(student)
    cls.updatedAt = new Date().toISOString()
    this.persist()
    return cloneJson(student)
  }

  removeStudent(classroomId: string, studentId: string): boolean {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return false
    const prev = cls.roster.length
    cls.roster = cls.roster.filter((s) => s.id !== studentId)
    if (cls.roster.length !== prev) {
      cls.updatedAt = new Date().toISOString()
      this.persist()
      return true
    }
    return false
  }

  /**
   * Produces a self-contained offline template bundle (.mfclass.json) from a project
   * and binds student classroom settings so students can open it directly without internet.
   */
  exportTemplateBundle(
    classroomId: string,
    project: Project,
    options?: {
      title?: string
      description?: string
      dueDate?: string
      lockTemplateAssets?: boolean
      studentEditorMode?: 'beginner' | 'advanced' | 'professional'
    },
  ): HubTemplateBundle {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) throw new Error(`Classroom not found: ${classroomId}`)

    const templateId = uid('tpl')
    const exportedAt = new Date().toISOString()
    const studentProject = migrateProjectToV4(cloneJson(project))
    if (options?.studentEditorMode) {
      studentProject.settings.editorMode = options.studentEditorMode
    }
    if (studentProject.settings.education) {
      studentProject.settings.education.enabled = true
      studentProject.settings.education.showOverlayInPlay = true
    }
    studentProject.settings.classroom = {
      ...(studentProject.settings.classroom || {}),
      enabled: true,
      role: 'student',
      institutionName: cls.institutionName,
      classroomId: cls.id,
      classroomName: cls.name,
      courseCode: cls.courseCode || '',
      joinCode: cls.joinCode,
      instructorName: cls.instructorName || '',
      templateId,
      dueDate: options?.dueDate || '',
      studentId: '',
      studentName: '',
      studentGroup: '',
      offlineMode: cls.offlineMode,
      syncEndpointUrl: cls.syncEndpointUrl || '',
      lockTemplateAssets: Boolean(options?.lockTemplateAssets),
    }

    const title = (options?.title || '').trim() || studentProject.name || 'Classroom Template'
    const description = (options?.description || '').trim()

    const core = {
      format: 'miniforge-classroom-template' as const,
      formatVersion: 1 as const,
      templateId,
      title,
      description,
      ...(options?.dueDate ? { dueDate: options.dueDate } : {}),
      exportedAt,
      engineVersion: MINIFORGE_ENGINE_VERSION,
      classroom: {
        id: cls.id,
        name: cls.name,
        institutionName: cls.institutionName,
        ...(cls.courseCode ? { courseCode: cls.courseCode } : {}),
        joinCode: cls.joinCode,
        ...(cls.instructorName ? { instructorName: cls.instructorName } : {}),
      },
      lockTemplateAssets: Boolean(options?.lockTemplateAssets),
      project: studentProject,
    }

    const checksum = computeIntegrityHash(core)
    const bundle: HubTemplateBundle = { ...core, checksum }

    cls.templates.unshift({
      templateId,
      title,
      description,
      dueDate: options?.dueDate || undefined,
      exportedAt,
      assignmentCount: studentProject.settings.education?.assignments?.length ?? 0,
      checksum,
    })
    cls.updatedAt = exportedAt
    this.persist()
    return bundle
  }

  /**
   * Validates and unpacks a distributed template bundle (.mfclass.json) for a student.
   */
  importTemplateBundle(
    raw: string | HubTemplateBundle,
    studentInfo?: { studentId?: string; studentName?: string; studentGroup?: string },
  ): {
    valid: boolean
    checksumMatch: boolean
    error?: string
    bundle?: HubTemplateBundle
    studentProject?: Project
  } {
    let parsed: HubTemplateBundle
    try {
      parsed = typeof raw === 'string' ? (JSON.parse(raw) as HubTemplateBundle) : cloneJson(raw)
    } catch {
      return { valid: false, checksumMatch: false, error: 'Invalid JSON in template bundle.' }
    }
    if (!parsed || parsed.format !== 'miniforge-classroom-template' || parsed.formatVersion !== 1 || !parsed.project) {
      return { valid: false, checksumMatch: false, error: 'Not a valid Miniforge classroom template (.mfclass.json).' }
    }
    const checksumMatch = verifyTemplateBundle(parsed)
    const studentProject = migrateProjectToV4(cloneJson(parsed.project))
    const cls = (studentProject.settings.classroom || {}) as ClassroomHubSettings
    studentProject.settings.classroom = {
      ...cls,
      enabled: true,
      role: 'student',
      classroomId: parsed.classroom.id,
      classroomName: parsed.classroom.name,
      institutionName: parsed.classroom.institutionName,
      courseCode: parsed.classroom.courseCode || '',
      joinCode: parsed.classroom.joinCode,
      instructorName: parsed.classroom.instructorName || '',
      templateId: parsed.templateId,
      dueDate: parsed.dueDate || '',
      studentId: studentInfo?.studentId ?? cls.studentId ?? '',
      studentName: studentInfo?.studentName ?? cls.studentName ?? '',
      studentGroup: studentInfo?.studentGroup ?? cls.studentGroup ?? '',
      lockTemplateAssets: Boolean(parsed.lockTemplateAssets),
    }
    if (studentInfo?.studentName && studentProject.settings.education) {
      studentProject.settings.education.studentName = studentInfo.studentName
    }
    return {
      valid: true,
      checksumMatch,
      bundle: parsed,
      studentProject,
    }
  }

  /**
   * Imports a student submission bundle (.mfsub.json) into a classroom, verifying its checksum
   * and auto-enrolling the student into the roster if not yet listed.
   */
  importSubmissionBundle(
    classroomId: string,
    raw: string | HubSubmissionBundle,
  ): { ok: boolean; error?: string; record?: HubSubmissionRecord } {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return { ok: false, error: `Classroom not found: ${classroomId}` }

    let parsed: HubSubmissionBundle
    try {
      parsed = typeof raw === 'string' ? (JSON.parse(raw) as HubSubmissionBundle) : cloneJson(raw)
    } catch {
      return { ok: false, error: 'Invalid JSON in submission bundle.' }
    }
    if (!parsed || parsed.format !== 'miniforge-student-submission' || parsed.formatVersion !== 1 || !parsed.report) {
      return { ok: false, error: 'Not a valid Miniforge student submission (.mfsub.json).' }
    }

    const checksumValid = verifySubmissionBundle(parsed)
    const studentId = parsed.student?.id || uid('stu')
    const studentName = parsed.student?.name || parsed.report.studentName || 'Student'
    const studentGroup = parsed.student?.group

    if (!cls.roster.some((s) => s.id === studentId)) {
      cls.roster.push({
        id: studentId,
        name: studentName,
        group: studentGroup,
        enrolledAt: parsed.submittedAt || new Date().toISOString(),
      })
    }

    const record: HubSubmissionRecord = {
      submissionId: parsed.submissionId || uid('sub'),
      submittedAt: parsed.submittedAt || new Date().toISOString(),
      classroomId: cls.id,
      templateId: parsed.templateId,
      assignmentId: parsed.assignmentId || parsed.report.assignmentId,
      assignmentTitle: parsed.report.assignmentTitle || parsed.assignmentId,
      studentId,
      studentName,
      studentGroup,
      report: cloneJson(parsed.report),
      projectSnapshot: parsed.projectSnapshot ? cloneJson(parsed.projectSnapshot) : undefined,
      checksum: parsed.checksum || '',
      checksumValid,
      status: 'submitted',
    }

    const existingIdx = cls.submissions.findIndex((s) => s.submissionId === record.submissionId)
    if (existingIdx >= 0) {
      cls.submissions[existingIdx] = {
        ...cls.submissions[existingIdx],
        ...record,
      }
    } else {
      cls.submissions.unshift(record)
    }
    cls.updatedAt = new Date().toISOString()
    this.persist()
    return { ok: true, record: cloneJson(record) }
  }

  gradeSubmission(
    classroomId: string,
    submissionId: string,
    review: { teacherGrade?: number; teacherComment?: string; status?: HubSubmissionStatus },
  ): HubSubmissionRecord | null {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return null
    const sub = cls.submissions.find((s) => s.submissionId === submissionId)
    if (!sub) return null
    if (review.teacherGrade !== undefined) {
      sub.teacherGrade = Number.isFinite(review.teacherGrade)
        ? Math.max(0, Math.min(100, Math.round(review.teacherGrade)))
        : undefined
    }
    if (review.teacherComment !== undefined) {
      sub.teacherComment = review.teacherComment.trim() || undefined
    }
    sub.status = review.status ?? 'graded'
    sub.gradedAt = new Date().toISOString()
    cls.updatedAt = sub.gradedAt
    this.persist()
    return cloneJson(sub)
  }

  deleteSubmission(classroomId: string, submissionId: string): boolean {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return false
    const prev = cls.submissions.length
    cls.submissions = cls.submissions.filter((s) => s.submissionId !== submissionId)
    if (cls.submissions.length !== prev) {
      cls.updatedAt = new Date().toISOString()
      this.persist()
      return true
    }
    return false
  }

  getClassroomStats(classroomId: string): HubClassroomStats {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) {
      return {
        totalStudents: 0,
        totalSubmissions: 0,
        uniqueSubmitters: 0,
        passedCount: 0,
        gradedCount: 0,
        passRatePercent: 0,
        avgScorePercent: 0,
      }
    }
    const totalSubmissions = cls.submissions.length
    const uniqueSubmitters = new Set(cls.submissions.map((s) => s.studentId)).size
    let passedCount = 0
    let gradedCount = 0
    let scoreSum = 0
    for (const s of cls.submissions) {
      const effectiveScore = s.teacherGrade !== undefined ? s.teacherGrade : s.report.scorePercent
      scoreSum += effectiveScore
      const passed = s.teacherGrade !== undefined ? s.teacherGrade >= s.report.passingScorePercent : s.report.passed
      if (passed) passedCount++
      if (s.status === 'graded' || s.status === 'returned') gradedCount++
    }
    return {
      totalStudents: cls.roster.length,
      totalSubmissions,
      uniqueSubmitters,
      passedCount,
      gradedCount,
      passRatePercent: totalSubmissions > 0 ? Math.round((passedCount / totalSubmissions) * 100) : 0,
      avgScorePercent: totalSubmissions > 0 ? Math.round(scoreSum / totalSubmissions) : 0,
    }
  }

  exportGradebookCSV(classroomId: string): string {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return ''
    const header = [
      'Classroom',
      'CourseCode',
      'StudentId',
      'StudentName',
      'Group',
      'Assignment',
      'AutoScorePercent',
      'TeacherGrade',
      'EffectiveScorePercent',
      'RubricGrade',
      'Passed',
      'Status',
      'IntegrityValid',
      'SubmittedAt',
      'TeacherComment',
    ]
    const rows = [header.join(',')]
    for (const s of cls.submissions) {
      const effective = s.teacherGrade !== undefined ? s.teacherGrade : s.report.scorePercent
      const passed = s.teacherGrade !== undefined ? s.teacherGrade >= s.report.passingScorePercent : s.report.passed
      rows.push(
        [
          cls.name,
          cls.courseCode || '',
          s.studentId,
          s.studentName,
          s.studentGroup || '',
          s.assignmentTitle,
          s.report.scorePercent,
          s.teacherGrade ?? '',
          effective,
          s.report.grade,
          passed ? 'YES' : 'NO',
          s.status,
          s.checksumValid ? 'VALID' : 'TAMPERED',
          s.submittedAt,
          s.teacherComment || '',
        ]
          .map(csvCell)
          .join(','),
      )
    }
    return rows.join('\n')
  }

  exportGradebookHTML(classroomId: string): string {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) return ''
    const stats = this.getClassroomStats(classroomId)
    const rowsHtml = cls.submissions
      .map((s) => {
        const effective = s.teacherGrade !== undefined ? s.teacherGrade : s.report.scorePercent
        const passed = s.teacherGrade !== undefined ? s.teacherGrade >= s.report.passingScorePercent : s.report.passed
        return `<tr>
          <td>${escapeHtml(s.studentName)}<div style="font-size:11px;color:#64748b">${escapeHtml(s.studentId)}${s.studentGroup ? ` · ${escapeHtml(s.studentGroup)}` : ''}</div></td>
          <td>${escapeHtml(s.assignmentTitle)}</td>
          <td>${s.report.scorePercent}%</td>
          <td>${s.teacherGrade !== undefined ? `${s.teacherGrade}%` : '—'}</td>
          <td><strong>${effective}%</strong></td>
          <td style="color:${passed ? '#16a34a' : '#dc2626'};font-weight:600">${passed ? 'PASSED' : 'INCOMPLETE'}</td>
          <td>${escapeHtml(s.status)}</td>
          <td style="color:${s.checksumValid ? '#16a34a' : '#dc2626'}">${s.checksumValid ? 'Verified' : 'Mismatch'}</td>
          <td>${escapeHtml(s.teacherComment || '')}</td>
        </tr>`
      })
      .join('\n')

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Gradebook — ${escapeHtml(cls.name)}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 24px; }
  .card { max-width: 1080px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
  .kpi { background: #f1f5f9; border-radius: 8px; padding: 12px; }
  .kpi .v { font-size: 20px; font-weight: 700; }
  .kpi .l { font-size: 11px; color: #64748b; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(cls.name)} ${cls.courseCode ? `(${escapeHtml(cls.courseCode)})` : ''}</h1>
    <div class="meta">${escapeHtml(cls.institutionName)}${cls.instructorName ? ` · Instructor: ${escapeHtml(cls.instructorName)}` : ''} · Join Code: <strong>${escapeHtml(cls.joinCode)}</strong> · Generated: ${escapeHtml(new Date().toISOString())}</div>
    <div class="kpis">
      <div class="kpi"><div class="v">${stats.totalStudents}</div><div class="l">Students</div></div>
      <div class="kpi"><div class="v">${stats.totalSubmissions}</div><div class="l">Submissions</div></div>
      <div class="kpi"><div class="v">${stats.passRatePercent}%</div><div class="l">Pass Rate</div></div>
      <div class="kpi"><div class="v">${stats.avgScorePercent}%</div><div class="l">Avg Score</div></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Student</th><th>Assignment</th><th>Auto</th><th>Override</th><th>Final</th><th>Result</th><th>Status</th><th>Integrity</th><th>Comment</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="9" style="text-align:center;color:#64748b">No submissions yet.</td></tr>'}</tbody>
    </table>
  </div>
</body>
</html>`
  }

  /**
   * Exports a complete classroom archive (.mfhub.json) for offline backup or USB transfer.
   */
  exportClassroomArchive(classroomId: string): HubClassroomArchive {
    const cls = this.classrooms.find((c) => c.id === classroomId)
    if (!cls) throw new Error(`Classroom not found: ${classroomId}`)
    const core = {
      format: 'miniforge-classroom-archive' as const,
      formatVersion: 1 as const,
      exportedAt: new Date().toISOString(),
      engineVersion: MINIFORGE_ENGINE_VERSION,
      classroom: cloneJson(cls),
    }
    return {
      ...core,
      checksum: computeIntegrityHash(core),
    }
  }

  importClassroomArchive(
    raw: string | HubClassroomArchive,
  ): { ok: boolean; checksumMatch: boolean; error?: string; classroom?: HubClassroom } {
    let parsed: HubClassroomArchive
    try {
      parsed = typeof raw === 'string' ? (JSON.parse(raw) as HubClassroomArchive) : cloneJson(raw)
    } catch {
      return { ok: false, checksumMatch: false, error: 'Invalid JSON in classroom archive.' }
    }
    if (!parsed || parsed.format !== 'miniforge-classroom-archive' || parsed.formatVersion !== 1 || !parsed.classroom) {
      return { ok: false, checksumMatch: false, error: 'Not a valid Miniforge classroom archive (.mfhub.json).' }
    }
    const checksumMatch = verifyClassroomArchive(parsed)
    const incoming = cloneJson(parsed.classroom)
    const idx = this.classrooms.findIndex((c) => c.id === incoming.id)
    if (idx >= 0) this.classrooms[idx] = incoming
    else this.classrooms.unshift(incoming)
    this.persist()
    return { ok: true, checksumMatch, classroom: cloneJson(incoming) }
  }

  /**
   * Offline-first sync queue: queues a submission/archive for optional LAN/LMS HTTP POST,
   * and flushes only when explicitly requested and online.
   */
  enqueueSync(
    endpointUrl: string,
    kind: 'submission' | 'archive',
    payload: HubSubmissionBundle | HubClassroomArchive,
  ): HubPendingSyncItem {
    const item: HubPendingSyncItem = {
      id: uid('sync'),
      createdAt: new Date().toISOString(),
      endpointUrl: endpointUrl.trim(),
      kind,
      payload: cloneJson(payload),
    }
    this.syncQueue.push(item)
    this.persist()
    return cloneJson(item)
  }

  getPendingSyncQueue(): HubPendingSyncItem[] {
    return this.syncQueue.map((item) => cloneJson(item))
  }

  clearSyncQueue(): void {
    this.syncQueue = []
    this.persist()
  }

  async flushSyncQueue(
    fetchImpl?: typeof fetch,
  ): Promise<{ sent: number; failed: number; remaining: number }> {
    const fn = fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined)
    if (!fn) return { sent: 0, failed: this.syncQueue.length, remaining: this.syncQueue.length }
    let sent = 0
    let failed = 0
    const nextQueue: HubPendingSyncItem[] = []
    for (const item of this.syncQueue) {
      if (!item.endpointUrl) {
        failed++
        nextQueue.push({ ...item, lastError: 'Missing endpoint URL' })
        continue
      }
      try {
        const res = await fn(item.endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.payload),
        })
        if (res.ok) {
          sent++
        } else {
          failed++
          nextQueue.push({ ...item, lastError: `HTTP ${res.status}` })
        }
      } catch (err) {
        failed++
        nextQueue.push({ ...item, lastError: err instanceof Error ? err.message : String(err) })
      }
    }
    this.syncQueue = nextQueue
    this.persist()
    return { sent, failed, remaining: this.syncQueue.length }
  }
}
