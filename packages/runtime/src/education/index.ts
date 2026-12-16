import {
  MINIFORGE_ENGINE_VERSION,
  getScene,
  type EduAssignment,
  type EduCriterion,
  type EduOperator,
  type Project,
} from '../../../project-schema/src'
import type {
  EduAssignmentReport,
  EduEventName,
  EduProgressSummary,
  EduRubricGrade,
  EduRuntimeAdapter,
  EduTaskProgress,
} from './types'

export * from './types'
export { EDU_ASSIGNMENT_TEMPLATES, cloneEduTemplate } from './templates'
export { mountEduPlayOverlay } from './overlay'

function compareValue(
  actual: unknown,
  operator: EduOperator = '>=',
  target: number | string | boolean = 1,
  targetMax?: number,
): boolean {
  if (operator === 'between') {
    const n = Number(actual)
    const lo = Number(target)
    const hi = Number(targetMax ?? target)
    return Number.isFinite(n) && Number.isFinite(lo) && Number.isFinite(hi) && n >= Math.min(lo, hi) && n <= Math.max(lo, hi)
  }
  if (typeof target === 'boolean') {
    const b = Boolean(actual)
    return operator === '!=' ? b !== target : b === target
  }
  if (typeof target === 'string' && !Number.isFinite(Number(target))) {
    const s = String(actual ?? '')
    return operator === '!=' ? s !== target : s === target
  }
  const a = Number(actual)
  const t = Number(target)
  if (!Number.isFinite(a) || !Number.isFinite(t)) return false
  switch (operator) {
    case '>=': return a >= t
    case '<=': return a <= t
    case '>': return a > t
    case '<': return a < t
    case '==': return Math.abs(a - t) <= 1e-6
    case '!=': return Math.abs(a - t) > 1e-6
    default: return a >= t
  }
}

export function computeRubricGrade(scorePercent: number, passingScorePercent: number): EduRubricGrade {
  if (scorePercent >= 90) return 'excellent'
  if (scorePercent >= Math.max(75, passingScorePercent)) return 'good'
  if (scorePercent >= passingScorePercent) return 'satisfactory'
  return 'needsWork'
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Miniforge 4.0 Education Platform Runtime:
 * Tracks interactive assignments, evaluates 6 criterion types automatically
 * (variables, runtime events, Virtual Lab sensors, 3D entity positions,
 * scene components, and manual/Event Graph checkpoints), calculates grades,
 * and exports structured student reports in JSON, CSV, and printable HTML.
 */
export class EducationRuntime {
  private assignment: EduAssignment | null = null
  private studentName = ''
  private startedAtMs = Date.now()
  private elapsedSimSec = 0
  private timeExpired = false
  private taskStates = new Map<string, EduTaskProgress>()
  private eventCounts = new Map<string, number>()
  private customMetrics: Record<string, number | string | boolean> = {}
  private listeners = new Map<EduEventName, Set<(payload: unknown) => void>>()
  private wasPassed = false

  constructor(private adapter: EduRuntimeAdapter = {}) {}

  loadAssignment(assignment: EduAssignment | null, studentName = ''): void {
    this.assignment = assignment ? JSON.parse(JSON.stringify(assignment)) : null
    this.studentName = studentName
    this.startedAtMs = Date.now()
    this.elapsedSimSec = 0
    this.timeExpired = false
    this.taskStates.clear()
    this.eventCounts.clear()
    this.customMetrics = {}
    this.wasPassed = false

    if (this.assignment) {
      for (const task of this.assignment.tasks) {
        this.taskStates.set(task.id, {
          taskId: task.id,
          title: task.title,
          description: task.description,
          points: Math.max(0, Number(task.points) || 0),
          earnedPoints: 0,
          required: Boolean(task.required),
          completed: false,
          hintsUsed: 0,
          criterion: task.criterion,
        })
      }
      this.evaluate()
    }
  }

  getAssignment(): EduAssignment | null {
    return this.assignment
  }

  setStudentName(name: string): void {
    this.studentName = name
  }

  on(event: EduEventName, fn: (payload: unknown) => void): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(fn)
    return () => set?.delete(fn)
  }

  private emitInternal(event: EduEventName, payload: unknown): void {
    const set = this.listeners.get(event)
    if (set) {
      for (const fn of set) {
        try {
          fn(payload)
        } catch {
          // ignore listener errors
        }
      }
    }
    this.adapter.onEvent?.(`edu.${event}`, payload)
  }

  recordEvent(eventName: string): void {
    if (!eventName || !this.assignment) return
    this.eventCounts.set(eventName, (this.eventCounts.get(eventName) ?? 0) + 1)
    this.evaluate()
  }

  reportMetric(key: string, value: number | string | boolean): void {
    if (!key) return
    this.customMetrics[key] = value
    this.emitInternal('metricReported', { key, value })
    this.evaluate()
  }

  getMetrics(): Record<string, number | string | boolean> {
    return { ...this.customMetrics }
  }

  isTimeExpired(): boolean {
    return this.timeExpired
  }

  getRemainingTimeSec(): number | null {
    const limit = this.assignment?.timeLimitSec
    if (!limit || limit <= 0) return null
    const wallSec = (Date.now() - this.startedAtMs) / 1000
    const elapsed = Math.max(this.elapsedSimSec, wallSec)
    return Math.max(0, Math.round((limit - elapsed) * 10) / 10)
  }

  step(dt: number): void {
    if (!this.assignment || dt <= 0 || !Number.isFinite(dt)) return
    if (this.wasPassed || this.timeExpired) return
    this.elapsedSimSec += dt
    const limit = this.assignment.timeLimitSec
    if (limit && limit > 0) {
      const wallSec = (Date.now() - this.startedAtMs) / 1000
      const elapsed = Math.max(this.elapsedSimSec, wallSec)
      if (elapsed >= limit) {
        this.timeExpired = true
        const prog = this.getProgress()
        this.emitInternal('timeExpired', prog)
        this.emitInternal('progressChanged', prog)
      }
    }
  }

  completeTask(taskId: string, note?: string): boolean {
    if (this.timeExpired) return false
    const st = this.taskStates.get(taskId)
    if (!st) return false
    if (!st.completed) {
      st.completed = true
      st.earnedPoints = st.points
      st.completedAtMs = Date.now()
      st.observedValue = note ?? 'completed'
      if (note) st.note = note
      this.emitInternal('taskCompleted', { taskId, title: st.title, points: st.points, note })
      this.checkPassTransition()
      this.emitInternal('progressChanged', this.getProgress())
    } else if (note) {
      st.note = note
    }
    return true
  }

  useHint(taskId: string): string | null {
    const task = this.assignment?.tasks.find((t) => t.id === taskId)
    const st = this.taskStates.get(taskId)
    if (!task || !st) return null
    st.hintsUsed += 1
    this.emitInternal('progressChanged', this.getProgress())
    return task.hint || null
  }

  reset(): void {
    if (this.assignment) {
      this.loadAssignment(this.assignment, this.studentName)
    }
  }

  evaluate(): EduProgressSummary | null {
    if (!this.assignment) return null
    if (this.timeExpired) return this.getProgress()
    let changed = false

    for (const st of this.taskStates.values()) {
      if (st.completed) continue
      const res = this.evaluateCriterion(st.criterion)
      if (res.observed !== undefined) st.observedValue = res.observed
      if (res.passed) {
        st.completed = true
        st.earnedPoints = st.points
        st.completedAtMs = Date.now()
        changed = true
        this.emitInternal('taskCompleted', {
          taskId: st.taskId,
          title: st.title,
          points: st.points,
          observedValue: st.observedValue,
        })
      }
    }

    if (changed) {
      this.checkPassTransition()
      this.emitInternal('progressChanged', this.getProgress())
    }
    return this.getProgress()
  }

  private evaluateCriterion(c: EduCriterion): { passed: boolean; observed?: string | number | boolean } {
    switch (c.type) {
      case 'variable': {
        const key = c.key || ''
        if (!key) return { passed: false }
        const vars = this.adapter.getVariables?.() ?? {}
        const raw = key in this.customMetrics ? this.customMetrics[key] : vars[key]
        const observed =
          typeof raw === 'number' || typeof raw === 'string' || typeof raw === 'boolean' ? raw : undefined
        if (raw === undefined) return { passed: false, observed: undefined }
        return {
          passed: compareValue(raw, c.operator ?? '>=', c.target ?? 1, c.targetMax),
          observed,
        }
      }
      case 'event': {
        const ev = c.eventName || ''
        const count = ev ? this.eventCounts.get(ev) ?? 0 : 0
        const minCount = Math.max(1, Number(c.minCount) || 1)
        return { passed: count >= minCount, observed: count }
      }
      case 'sensor': {
        const ch = c.channelId || ''
        if (!ch) return { passed: false }
        const stats = this.adapter.getSensorStats?.(ch)
        if (!stats) return { passed: false, observed: 0 }
        const metric = c.sensorMetric || 'latest'
        const val =
          metric === 'samples'
            ? stats.count
            : metric === 'min'
              ? stats.min
              : metric === 'max'
                ? stats.max
                : metric === 'mean'
                  ? stats.mean
                  : metric === 'rms'
                    ? stats.rms
                    : stats.current
        if (val === null || val === undefined) return { passed: false, observed: 0 }
        const rounded = Math.round(val * 1000) / 1000
        return {
          passed: stats.count > 0 && compareValue(val, c.operator ?? '>=', c.target ?? 1, c.targetMax),
          observed: rounded,
        }
      }
      case 'entityPosition': {
        const target = c.targetPosition
        if (!c.entityName || !target) return { passed: false }
        const pos = this.adapter.getEntityPosition?.(c.entityName)
        if (!pos) return { passed: false }
        const dist = Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2])
        const radius = Math.max(0.05, Number(c.radius) || 1)
        return {
          passed: dist <= radius,
          observed: Math.round(dist * 100) / 100,
        }
      }
      case 'component': {
        const compType = c.componentType || ''
        if (!compType) return { passed: false }
        const entities = this.adapter.getSceneEntities?.() ?? []
        const matches = entities.filter(
          (e) =>
            e.active !== false &&
            (!c.entityName || e.name === c.entityName || e.id === c.entityName) &&
            e.components.some((comp) => comp.type === compType && comp.enabled !== false),
        ).length
        const minEntities = Math.max(1, Number(c.minEntities) || 1)
        return { passed: matches >= minEntities, observed: matches }
      }
      case 'manual':
      default:
        return { passed: false }
    }
  }

  private checkPassTransition(): void {
    const progress = this.getProgress()
    if (!progress) return
    if (progress.passed && !this.wasPassed) {
      this.wasPassed = true
      this.emitInternal('assignmentPassed', progress)
    }
  }

  getProgress(): EduProgressSummary | null {
    if (!this.assignment) return null
    const tasks = [...this.taskStates.values()]
    const maxPoints = tasks.reduce((s, t) => s + t.points, 0)
    const earnedPoints = tasks.reduce((s, t) => s + t.earnedPoints, 0)
    const completedCount = tasks.filter((t) => t.completed).length
    const scorePercent = maxPoints > 0 ? Math.round((earnedPoints / maxPoints) * 100) : completedCount === tasks.length ? 100 : 0
    const allRequiredDone = tasks.filter((t) => t.required).every((t) => t.completed)
    const passing = Math.max(0, Math.min(100, Number(this.assignment.passingScorePercent) || 70))
    const passed = allRequiredDone && scorePercent >= passing
    const wallSec = (Date.now() - this.startedAtMs) / 1000
    const elapsedSec = Math.round(Math.max(this.elapsedSimSec, wallSec) * 10) / 10
    const limit = this.assignment.timeLimitSec
    const remainingSec = limit && limit > 0 ? Math.max(0, Math.round((limit - elapsedSec) * 10) / 10) : undefined
    const hintsUsedTotal = tasks.reduce((s, t) => s + t.hintsUsed, 0)

    return {
      assignmentId: this.assignment.id,
      assignmentTitle: this.assignment.title,
      subject: this.assignment.subject,
      studentName: this.studentName || 'Student',
      completedCount,
      totalTasks: tasks.length,
      earnedPoints,
      maxPoints,
      scorePercent,
      passingScorePercent: passing,
      passed,
      grade: computeRubricGrade(scorePercent, passing),
      elapsedSec,
      timeLimitSec: limit,
      remainingSec,
      timeExpired: this.timeExpired,
      hintsUsedTotal,
      tasks: tasks.map((t) => ({ ...t })),
    }
  }

  generateReport(): EduAssignmentReport | null {
    const summary = this.getProgress()
    if (!summary) return null
    return {
      ...summary,
      generatedAt: new Date().toISOString(),
      engineVersion: MINIFORGE_ENGINE_VERSION,
      metrics: { ...this.customMetrics },
    }
  }

  exportReportJSON(): string {
    return JSON.stringify(this.generateReport(), null, 2)
  }

  exportReportCSV(): string {
    const report = this.generateReport()
    if (!report) return ''
    const header = 'task_id,title,required,completed,earned_points,max_points,hints_used,observed_value,note'
    const esc = (v: unknown) => {
      const s = String(v ?? '')
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
    }
    const rows = report.tasks.map((t) =>
      [
        t.taskId,
        t.title,
        t.required ? 'yes' : 'no',
        t.completed ? 'yes' : 'no',
        t.earnedPoints,
        t.points,
        t.hintsUsed,
        t.observedValue ?? '',
        t.note ?? '',
      ]
        .map(esc)
        .join(','),
    )
    return [header, ...rows].join('\n')
  }

  exportReportHTML(): string {
    const report = this.generateReport()
    if (!report) return ''
    const gradeLabels: Record<EduRubricGrade, string> = {
      excellent: 'Excellent (A)',
      good: 'Good (B)',
      satisfactory: 'Satisfactory (C)',
      needsWork: 'Needs Work',
    }
    const rows = report.tasks
      .map(
        (t) => `<tr>
          <td>${escapeHtml(t.title)}${t.required ? ' <span class="req">*</span>' : ''}</td>
          <td class="${t.completed ? 'ok' : 'pending'}">${t.completed ? 'Completed' : 'Pending'}</td>
          <td>${t.earnedPoints} / ${t.points}</td>
          <td>${escapeHtml(String(t.observedValue ?? '—'))}</td>
          <td>${t.hintsUsed}</td>
        </tr>`,
      )
      .join('')
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Miniforge Edu Report — ${escapeHtml(report.assignmentTitle)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 32px; }
  .card { max-width: 820px; margin: 0 auto; background: #111827; border: 1px solid #334155; border-radius: 12px; padding: 28px; }
  h1 { margin: 0 0 6px; font-size: 22px; color: #38bdf8; }
  .meta { color: #94a3b8; font-size: 13px; margin-bottom: 20px; }
  .kpi { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
  .kpi > div { background: #1e293b; border-radius: 8px; padding: 12px; }
  .kpi label { display: block; font-size: 11px; color: #94a3b8; text-transform: uppercase; }
  .kpi strong { font-size: 18px; color: #f8fafc; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
  .badge.pass { background: rgba(34,197,94,0.2); color: #4ade80; border: 1px solid rgba(34,197,94,0.45); }
  .badge.fail { background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.45); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 8px; border-bottom: 1px solid #1e293b; text-align: left; }
  th { color: #94a3b8; font-weight: 600; }
  .ok { color: #4ade80; font-weight: 600; }
  .pending { color: #fbbf24; }
  .req { color: #f87171; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(report.assignmentTitle)}</h1>
    <div class="meta">Student: <strong>${escapeHtml(report.studentName)}</strong> · Subject: ${escapeHtml(report.subject)} · Generated: ${escapeHtml(report.generatedAt)} · Miniforge Engine ${escapeHtml(report.engineVersion)}</div>
    <div class="kpi">
      <div><label>Status</label><span class="badge ${report.passed ? 'pass' : 'fail'}">${report.passed ? 'PASSED' : 'IN PROGRESS'}</span></div>
      <div><label>Score</label><strong>${report.earnedPoints} / ${report.maxPoints} (${report.scorePercent}%)</strong></div>
      <div><label>Grade</label><strong>${gradeLabels[report.grade]}</strong></div>
      <div><label>Time / Hints</label><strong>${report.elapsedSec}s · ${report.hintsUsedTotal}</strong></div>
    </div>
    <table>
      <thead><tr><th>Task</th><th>Status</th><th>Points</th><th>Observed</th><th>Hints</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
</body>
</html>`
  }
}

/**
 * Evaluates an assignment statically against a Project's active scene in the Editor
 * (verifying component existence, entity positions, and initial variables).
 */
export function evaluateProjectAssignment(
  project: Project,
  assignment: EduAssignment,
  studentName = '',
): EduAssignmentReport {
  const scene = getScene(project)
  const edu = new EducationRuntime({
    getSceneEntities: () => scene.entities,
    getEntityPosition: (nameOrId) => {
      const ent = scene.entities.find((e) => e.id === nameOrId || e.name === nameOrId)
      return ent ? [...ent.transform.position] : undefined
    },
    getVariables: () => ({}),
  })
  edu.loadAssignment(assignment, studentName)
  return edu.generateReport()!
}
