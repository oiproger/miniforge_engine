import { useMemo, useState } from 'react'
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  DEFAULT_EDUCATION_SETTINGS,
  uid,
  type EduAssignment,
  type EduCriterionType,
  type EduDifficulty,
  type EduOperator,
  type EduSensorMetric,
  type EduTask,
  type EducationSettings,
  type Project,
} from '../../../packages/project-schema/src'
import {
  EDU_ASSIGNMENT_TEMPLATES,
  EducationRuntime,
  cloneEduTemplate,
  evaluateProjectAssignment,
} from '../../../packages/runtime/src/education'

type Props = {
  project: Project
  onPatchProject: (fn: (draft: Project) => void) => void
  onClose: () => void
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const CRITERION_LABELS: Record<EduCriterionType, string> = {
  component: 'Scene Component Exists',
  variable: 'Game Variable / Metric',
  event: 'Runtime Event Fired',
  sensor: 'Virtual Lab Sensor',
  entityPosition: '3D Entity Position',
  manual: 'Manual / Event Graph Step',
}

export function EducationStudio({ project, onPatchProject, onClose }: Props) {
  const [tab, setTab] = useState<'builder' | 'verify' | 'reports'>('builder')

  const edu: EducationSettings = useMemo(() => {
    const raw = (project.settings?.education || {}) as Partial<EducationSettings>
    return {
      ...DEFAULT_EDUCATION_SETTINGS,
      ...raw,
      assignments: Array.isArray(raw.assignments) ? raw.assignments : [],
    }
  }, [project.settings?.education])

  const [selectedId, setSelectedId] = useState<string>(
    edu.activeAssignmentId || edu.assignments[0]?.id || '',
  )

  const activeAssignment: EduAssignment | null = useMemo(() => {
    return (
      edu.assignments.find((a) => a.id === selectedId) ||
      edu.assignments.find((a) => a.id === edu.activeAssignmentId) ||
      edu.assignments[0] ||
      null
    )
  }, [edu.assignments, edu.activeAssignmentId, selectedId])

  const updateEdu = (mutator: (draftEdu: EducationSettings) => void) => {
    onPatchProject((draft) => {
      const cur = (draft.settings.education || {}) as Partial<EducationSettings>
      const next: EducationSettings = {
        ...DEFAULT_EDUCATION_SETTINGS,
        ...cur,
        assignments: Array.isArray(cur.assignments) ? [...cur.assignments] : [],
      }
      mutator(next)
      draft.settings.education = next
    })
  }

  const updateActiveAssignment = (mutator: (a: EduAssignment) => void) => {
    if (!activeAssignment) return
    updateEdu((d) => {
      const target = d.assignments.find((x) => x.id === activeAssignment.id)
      if (target) mutator(target)
    })
  }

  const createBlankAssignment = () => {
    const id = uid('edu')
    const item: EduAssignment = {
      id,
      title: 'New Interactive Assignment',
      subject: 'Physics / STEM',
      difficulty: 'beginner',
      description: 'Complete the interactive tasks in the scene and verify your results.',
      passingScorePercent: 70,
      timeLimitSec: 900,
      showOverlayInPlay: true,
      tasks: [
        {
          id: uid('task'),
          title: 'Add a 3D object or sensor',
          description: 'Place the required component in the scene.',
          points: 50,
          required: true,
          hint: 'Use the Add Entity button in the Scene Hierarchy.',
          criterion: { type: 'component', componentType: 'mesh', minEntities: 1 },
        },
        {
          id: uid('task'),
          title: 'Reach target variable value',
          description: 'Set variable "score" to at least 1 in Play mode.',
          points: 50,
          required: false,
          hint: 'Use Event Graph Set Variable or collect an item.',
          criterion: { type: 'variable', key: 'score', operator: '>=', target: 1 },
        },
      ],
    }
    updateEdu((d) => {
      d.enabled = true
      d.assignments.push(item)
      d.activeAssignmentId = id
    })
    setSelectedId(id)
  }

  const loadTemplate = (templateId: string) => {
    const cloned = cloneEduTemplate(templateId)
    if (!cloned) return
    cloned.id = `${templateId}-${Date.now().toString(36)}`
    updateEdu((d) => {
      d.enabled = true
      d.assignments.push(cloned)
      d.activeAssignmentId = cloned.id
    })
    setSelectedId(cloned.id)
  }

  const deleteAssignment = (id: string) => {
    updateEdu((d) => {
      d.assignments = d.assignments.filter((a) => a.id !== id)
      if (d.activeAssignmentId === id) {
        d.activeAssignmentId = d.assignments[0]?.id || ''
      }
    })
    if (selectedId === id) {
      setSelectedId(edu.assignments.find((a) => a.id !== id)?.id || '')
    }
  }

  const addTask = () => {
    updateActiveAssignment((a) => {
      a.tasks.push({
        id: uid('task'),
        title: `Task ${a.tasks.length + 1}`,
        description: 'Describe what the student must accomplish.',
        points: 25,
        required: false,
        hint: '',
        criterion: { type: 'variable', key: 'score', operator: '>=', target: 1 },
      })
    })
  }

  const updateTask = (taskId: string, mutator: (t: EduTask) => void) => {
    updateActiveAssignment((a) => {
      const t = a.tasks.find((x) => x.id === taskId)
      if (t) mutator(t)
    })
  }

  const removeTask = (taskId: string) => {
    updateActiveAssignment((a) => {
      a.tasks = a.tasks.filter((x) => x.id !== taskId)
    })
  }

  const staticReport = useMemo(() => {
    if (!activeAssignment) return null
    return evaluateProjectAssignment(project, activeAssignment, edu.studentName || 'Student')
  }, [project, activeAssignment, edu.studentName])

  const exportReport = (format: 'html' | 'json' | 'csv') => {
    if (!activeAssignment) return
    const rt = new EducationRuntime({
      getSceneEntities: () => project.scenes.find((s) => s.id === project.activeScene)?.entities ?? project.scenes[0]?.entities ?? [],
      getEntityPosition: (nameOrId) => {
        const sc = project.scenes.find((s) => s.id === project.activeScene) ?? project.scenes[0]
        const ent = sc?.entities.find((e) => e.id === nameOrId || e.name === nameOrId)
        return ent ? [...ent.transform.position] : undefined
      },
      getVariables: () => ({}),
    })
    rt.loadAssignment(activeAssignment, edu.studentName || 'Student')
    const slug = activeAssignment.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'report'
    if (format === 'html') downloadFile(`${slug}-report.html`, rt.exportReportHTML(), 'text/html')
    else if (format === 'json') downloadFile(`${slug}-report.json`, rt.exportReportJSON(), 'application/json')
    else downloadFile(`${slug}-report.csv`, rt.exportReportCSV(), 'text/csv')
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(6, 10, 18, 0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        style={{
          width: 'min(1140px, 96vw)',
          height: 'min(820px, 92vh)',
          background: '#0f172a',
          border: '1px solid #334155',
          borderRadius: 14,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#e2e8f0',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            borderBottom: '1px solid #1e293b',
            background: '#111827',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <GraduationCap size={18} color="#38bdf8" />
            <strong style={{ fontSize: 15 }}>Education Studio — Interactive Assignments &amp; Auto-Grading</strong>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 14, fontSize: 12, color: '#94a3b8' }}>
              <input
                type="checkbox"
                checked={edu.enabled}
                onChange={(e) => updateEdu((d) => { d.enabled = e.target.checked })}
              />
              Enable in Play / Export
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 8, fontSize: 12, color: '#94a3b8' }}>
              <input
                type="checkbox"
                checked={edu.showOverlayInPlay !== false}
                onChange={(e) => updateEdu((d) => { d.showOverlayInPlay = e.target.checked })}
              />
              Show Play HUD Checklist
            </label>
          </div>
          <button
            type="button"
            className="mf-secondary"
            onClick={onClose}
            style={{ padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            <X size={14} /> Close
          </button>
        </div>

        {/* Sub-toolbar: Tabs + Student Name */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 18px',
            borderBottom: '1px solid #1e293b',
            background: '#0b1120',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={tab === 'builder' ? 'mf-primary' : 'mf-secondary'}
              onClick={() => setTab('builder')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              <BookOpen size={13} /> Assignments &amp; Tasks ({edu.assignments.length})
            </button>
            <button
              type="button"
              className={tab === 'verify' ? 'mf-primary' : 'mf-secondary'}
              onClick={() => setTab('verify')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              <ClipboardCheck size={13} /> Scene Verification
            </button>
            <button
              type="button"
              className={tab === 'reports' ? 'mf-primary' : 'mf-secondary'}
              onClick={() => setTab('reports')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              <Award size={13} /> Reports &amp; Grading
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: '#94a3b8' }}>Student Name:</span>
            <input
              value={edu.studentName || ''}
              onChange={(e) => updateEdu((d) => { d.studentName = e.target.value })}
              placeholder="e.g. Alex Petrov"
              style={{
                width: 180,
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid #334155',
                background: '#0f172a',
                color: '#f8fafc',
                fontSize: 12,
              }}
            />
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
          {/* Left sidebar: Assignment list & templates */}
          <div
            style={{
              width: 270,
              borderRight: '1px solid #1e293b',
              background: '#0b1120',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
                Project Assignments
              </span>
              <button
                type="button"
                className="mf-secondary"
                onClick={createBlankAssignment}
                style={{ fontSize: 11, padding: '3px 7px', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <Plus size={12} /> New
              </button>
            </div>

            {edu.assignments.length === 0 ? (
              <div style={{ fontSize: 12, color: '#64748b', padding: 8, background: '#0f172a', borderRadius: 8 }}>
                No assignments yet. Create one or load a ready-made STEM/VR template below.
              </div>
            ) : (
              edu.assignments.map((a) => {
                const isSelected = activeAssignment?.id === a.id
                const isActiveInPlay = edu.activeAssignmentId === a.id
                return (
                  <div
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      border: `1px solid ${isSelected ? '#38bdf8' : '#1e293b'}`,
                      background: isSelected ? 'rgba(56,189,248,0.12)' : '#111827',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 12, color: '#f1f5f9' }}>{a.title}</strong>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          deleteAssignment(a.id)
                        }}
                        title="Delete assignment"
                        style={{ background: 'none', border: 0, color: '#64748b', cursor: 'pointer', padding: 2 }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>
                      {a.subject} · {a.tasks.length} tasks · Pass {a.passingScorePercent}%
                    </div>
                    <div style={{ marginTop: 6 }}>
                      {isActiveInPlay ? (
                        <span style={{ fontSize: 10, color: '#4ade80', fontWeight: 600 }}>● Active in Play</span>
                      ) : (
                        <button
                          type="button"
                          className="mf-secondary"
                          style={{ fontSize: 10, padding: '2px 6px' }}
                          onClick={(e) => {
                            e.stopPropagation()
                            updateEdu((d) => {
                              d.activeAssignmentId = a.id
                              d.enabled = true
                            })
                          }}
                        >
                          Set Active
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}

            <div style={{ marginTop: 10, borderTop: '1px solid #1e293b', paddingTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={12} color="#38bdf8" /> Built-in Templates
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {EDU_ASSIGNMENT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="mf-secondary"
                    onClick={() => loadTemplate(tpl.id)}
                    style={{ textAlign: 'left', padding: '7px 9px', fontSize: 11 }}
                  >
                    <div style={{ fontWeight: 600, color: '#e2e8f0' }}>{tpl.title}</div>
                    <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 2 }}>
                      {tpl.subject} · {tpl.difficulty} · {tpl.tasks.length} tasks
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right main content */}
          <div style={{ flex: 1, padding: 18, overflowY: 'auto' }}>
            {!activeAssignment ? (
              <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8' }}>
                <GraduationCap size={36} color="#38bdf8" style={{ marginBottom: 10 }} />
                <h3 style={{ margin: '0 0 6px', color: '#f8fafc' }}>Create or Load an Educational Assignment</h3>
                <p style={{ margin: '0 0 16px', fontSize: 13 }}>
                  Define interactive tasks with automatic verification (scene components, Virtual Lab sensors, variables, events, 3D positions) and exportable student reports.
                </p>
                <button type="button" className="mf-primary" onClick={createBlankAssignment}>
                  + Create Assignment
                </button>
              </div>
            ) : tab === 'builder' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94a3b8' }}>
                    Assignment Title
                    <input
                      value={activeAssignment.title}
                      onChange={(e) => updateActiveAssignment((a) => { a.title = e.target.value })}
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #334155', background: '#111827', color: '#f8fafc' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94a3b8' }}>
                    Subject
                    <input
                      value={activeAssignment.subject}
                      onChange={(e) => updateActiveAssignment((a) => { a.subject = e.target.value })}
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #334155', background: '#111827', color: '#f8fafc' }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94a3b8' }}>
                    Difficulty
                    <select
                      value={activeAssignment.difficulty}
                      onChange={(e) => updateActiveAssignment((a) => { a.difficulty = e.target.value as EduDifficulty })}
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #334155', background: '#111827', color: '#f8fafc' }}
                    >
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94a3b8' }}>
                    Pass Score (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={activeAssignment.passingScorePercent}
                      onChange={(e) => updateActiveAssignment((a) => { a.passingScorePercent = Number(e.target.value) || 0 })}
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #334155', background: '#111827', color: '#f8fafc' }}
                    />
                  </label>
                </div>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#94a3b8' }}>
                  Instructions / Description
                  <textarea
                    rows={2}
                    value={activeAssignment.description}
                    onChange={(e) => updateActiveAssignment((a) => { a.description = e.target.value })}
                    style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #334155', background: '#111827', color: '#f8fafc', resize: 'vertical' }}
                  />
                </label>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                  <strong style={{ fontSize: 13 }}>Tasks &amp; Auto-Verification Criteria ({activeAssignment.tasks.length})</strong>
                  <button
                    type="button"
                    className="mf-secondary"
                    onClick={addTask}
                    style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}
                  >
                    <Plus size={13} /> Add Task
                  </button>
                </div>

                {activeAssignment.tasks.map((task, idx) => (
                  <div
                    key={task.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid #1e293b',
                      background: '#111827',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 80px 90px auto', gap: 8, alignItems: 'center' }}>
                      <input
                        value={task.title}
                        onChange={(e) => updateTask(task.id, (t) => { t.title = e.target.value })}
                        placeholder={`Task ${idx + 1} title`}
                        style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontWeight: 600 }}
                      />
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={task.points}
                        onChange={(e) => updateTask(task.id, (t) => { t.points = Number(e.target.value) || 0 })}
                        title="Points"
                        style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc' }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#94a3b8' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(task.required)}
                          onChange={(e) => updateTask(task.id, (t) => { t.required = e.target.checked })}
                        />
                        Required
                      </label>
                      <button
                        type="button"
                        className="mf-secondary"
                        onClick={() => removeTask(task.id)}
                        style={{ padding: '4px 7px' }}
                        title="Remove task"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <input
                        value={task.description}
                        onChange={(e) => updateTask(task.id, (t) => { t.description = e.target.value })}
                        placeholder="Task description"
                        style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#cbd5e1', fontSize: 12 }}
                      />
                      <input
                        value={task.hint || ''}
                        onChange={(e) => updateTask(task.id, (t) => { t.hint = e.target.value })}
                        placeholder="Optional hint for student"
                        style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#fde68a', fontSize: 12 }}
                      />
                    </div>

                    {/* Criterion editor */}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: '#0b1120', padding: 8, borderRadius: 8 }}>
                      <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 600 }}>Criterion:</span>
                      <select
                        value={task.criterion.type}
                        onChange={(e) =>
                          updateTask(task.id, (t) => {
                            const nextType = e.target.value as EduCriterionType
                            t.criterion = { type: nextType }
                          })
                        }
                        style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                      >
                        {(Object.keys(CRITERION_LABELS) as EduCriterionType[]).map((ct) => (
                          <option key={ct} value={ct}>
                            {CRITERION_LABELS[ct]}
                          </option>
                        ))}
                      </select>

                      {task.criterion.type === 'component' && (
                        <>
                          <input
                            value={task.criterion.componentType || ''}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.componentType = e.target.value })}
                            placeholder="Component (e.g. labSensor, worldUI, light)"
                            style={{ width: 220, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                          <input
                            type="number"
                            min={1}
                            value={task.criterion.minEntities ?? 1}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.minEntities = Number(e.target.value) || 1 })}
                            style={{ width: 70, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                        </>
                      )}

                      {task.criterion.type === 'variable' && (
                        <>
                          <input
                            value={task.criterion.key || ''}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.key = e.target.value })}
                            placeholder="Variable key (e.g. score)"
                            style={{ width: 150, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                          <select
                            value={task.criterion.operator || '>='}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.operator = e.target.value as EduOperator })}
                            style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          >
                            {['>=', '<=', '>', '<', '==', '!=', 'between'].map((op) => (
                              <option key={op} value={op}>{op}</option>
                            ))}
                          </select>
                          <input
                            value={String(task.criterion.target ?? 1)}
                            onChange={(e) => {
                              const raw = e.target.value
                              const num = Number(raw)
                              updateTask(task.id, (t) => { t.criterion.target = raw !== '' && Number.isFinite(num) ? num : raw })
                            }}
                            placeholder="Target"
                            style={{ width: 90, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                        </>
                      )}

                      {task.criterion.type === 'event' && (
                        <>
                          <input
                            value={task.criterion.eventName || ''}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.eventName = e.target.value })}
                            placeholder="Event (e.g. lab.annotation, ui3d.click)"
                            style={{ width: 220, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                          <input
                            type="number"
                            min={1}
                            value={task.criterion.minCount ?? 1}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.minCount = Number(e.target.value) || 1 })}
                            style={{ width: 70, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                        </>
                      )}

                      {task.criterion.type === 'sensor' && (
                        <>
                          <input
                            value={task.criterion.channelId || ''}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.channelId = e.target.value })}
                            placeholder="Channel (e.g. angle)"
                            style={{ width: 130, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                          <select
                            value={task.criterion.sensorMetric || 'samples'}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.sensorMetric = e.target.value as EduSensorMetric })}
                            style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          >
                            {['samples', 'latest', 'min', 'max', 'mean', 'rms'].map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                          <select
                            value={task.criterion.operator || '>='}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.operator = e.target.value as EduOperator })}
                            style={{ padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          >
                            {['>=', '<=', '>', '<', '==', 'between'].map((op) => (
                              <option key={op} value={op}>{op}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            value={Number(task.criterion.target ?? 30)}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.target = Number(e.target.value) || 0 })}
                            style={{ width: 80, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                        </>
                      )}

                      {task.criterion.type === 'entityPosition' && (
                        <>
                          <input
                            value={task.criterion.entityName || ''}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.entityName = e.target.value })}
                            placeholder="Entity name"
                            style={{ width: 130, padding: '4px 7px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                          {[0, 1, 2].map((axis) => (
                            <input
                              key={axis}
                              type="number"
                              step={0.5}
                              value={(task.criterion.targetPosition ?? [0, 0, 0])[axis]}
                              onChange={(e) =>
                                updateTask(task.id, (t) => {
                                  const cur: [number, number, number] = [...(t.criterion.targetPosition ?? [0, 0, 0])] as [number, number, number]
                                  cur[axis] = Number(e.target.value) || 0
                                  t.criterion.targetPosition = cur
                                })
                              }
                              style={{ width: 60, padding: '4px 6px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                            />
                          ))}
                          <input
                            type="number"
                            step={0.1}
                            min={0.1}
                            value={task.criterion.radius ?? 1.0}
                            onChange={(e) => updateTask(task.id, (t) => { t.criterion.radius = Number(e.target.value) || 1 })}
                            placeholder="Radius"
                            title="Tolerance radius (m)"
                            style={{ width: 65, padding: '4px 6px', borderRadius: 6, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 12 }}
                          />
                        </>
                      )}

                      {task.criterion.type === 'manual' && (
                        <span style={{ fontSize: 11, color: '#94a3b8' }}>
                          Completed via Event Graph <code>edu.completeTask</code> or <code>api.edu.completeTask(&quot;{task.id}&quot;)</code>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : tab === 'verify' && staticReport ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 10, background: '#111827', border: '1px solid #1e293b' }}>
                  <div>
                    <strong style={{ fontSize: 15, color: '#38bdf8' }}>{staticReport.assignmentTitle}</strong>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                      Static Editor Scene Check (component &amp; initial transform checks; runtime sensor/event/variable tasks verify live during Play mode)
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: staticReport.passed ? '#4ade80' : '#fbbf24' }}>
                      {staticReport.earnedPoints} / {staticReport.maxPoints} pts ({staticReport.scorePercent}%)
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      Pass threshold: {staticReport.passingScorePercent}%
                    </div>
                  </div>
                </div>

                {staticReport.tasks.map((t) => (
                  <div
                    key={t.taskId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: `1px solid ${t.completed ? 'rgba(34,197,94,0.4)' : '#1e293b'}`,
                      background: t.completed ? 'rgba(34,197,94,0.08)' : '#111827',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <CheckCircle2 size={16} color={t.completed ? '#4ade80' : '#475569'} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>
                          {t.title} {t.required && <span style={{ color: '#f87171', fontSize: 11 }}>(Required)</span>}
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          {CRITERION_LABELS[t.criterion.type]} · Observed: {String(t.observedValue ?? 'pending Play mode')}
                        </div>
                      </div>
                    </div>
                    <strong style={{ color: t.completed ? '#4ade80' : '#94a3b8', fontSize: 13 }}>
                      {t.earnedPoints} / {t.points}
                    </strong>
                  </div>
                ))}
              </div>
            ) : staticReport ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: 15 }}>Student Performance Report Preview</strong>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      Student: {staticReport.studentName} · Subject: {staticReport.subject} · Grade: {staticReport.grade.toUpperCase()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="mf-primary"
                      onClick={() => exportReport('html')}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                    >
                      <FileText size={13} /> Export HTML Report
                    </button>
                    <button
                      type="button"
                      className="mf-secondary"
                      onClick={() => exportReport('json')}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                    >
                      <Download size={13} /> JSON
                    </button>
                    <button
                      type="button"
                      className="mf-secondary"
                      onClick={() => exportReport('csv')}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                    >
                      <FileSpreadsheet size={13} /> CSV
                    </button>
                  </div>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, background: '#111827', borderRadius: 8, overflow: 'hidden' }}>
                  <thead>
                    <tr style={{ background: '#1e293b', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px' }}>Task</th>
                      <th style={{ padding: '8px 10px' }}>Criterion</th>
                      <th style={{ padding: '8px 10px' }}>Status</th>
                      <th style={{ padding: '8px 10px' }}>Points</th>
                      <th style={{ padding: '8px 10px' }}>Observed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staticReport.tasks.map((t) => (
                      <tr key={t.taskId} style={{ borderBottom: '1px solid #1e293b' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 600 }}>{t.title}</td>
                        <td style={{ padding: '8px 10px', color: '#94a3b8' }}>{CRITERION_LABELS[t.criterion.type]}</td>
                        <td style={{ padding: '8px 10px', color: t.completed ? '#4ade80' : '#fbbf24', fontWeight: 600 }}>
                          {t.completed ? 'Completed' : 'Pending'}
                        </td>
                        <td style={{ padding: '8px 10px' }}>{t.earnedPoints} / {t.points}</td>
                        <td style={{ padding: '8px 10px', color: '#94a3b8' }}>{String(t.observedValue ?? '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
