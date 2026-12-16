import React, { useMemo, useRef, useState } from 'react'
import {
  DEFAULT_CLASSROOM_SETTINGS,
  migrateProjectToV4,
  type ClassroomHubSettings,
  type EduAssignment,
  type EditorMode,
  type Project,
} from '../../../packages/project-schema/src'
import {
  ClassroomHubStore,
  createSubmissionBundle,
  evaluateProjectAssignment,
  type HubClassroom,
  type HubSubmissionRecord,
} from '../../../packages/runtime/src'

interface ClassroomHubModalProps {
  project: Project
  onPatchProject: (fn: (draft: Project) => void, label?: string) => void
  onLoadProject: (nextProject: Project, notice: string) => void
  onClose: () => void
  onNotify?: (msg: string) => void
}

type HubTab = 'classrooms' | 'templates' | 'submissions' | 'gradebook'

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const ClassroomHubModal: React.FC<ClassroomHubModalProps> = ({
  project,
  onPatchProject,
  onLoadProject,
  onClose,
  onNotify,
}) => {
  const storeRef = useRef<ClassroomHubStore | null>(null)
  if (!storeRef.current) storeRef.current = new ClassroomHubStore()
  const store = storeRef.current

  const migrated = useMemo(() => migrateProjectToV4(project), [project])
  const classroomCfg: ClassroomHubSettings = {
    ...DEFAULT_CLASSROOM_SETTINGS,
    ...(migrated.settings.classroom || {}),
  }
  const assignments: EduAssignment[] = migrated.settings.education?.assignments || []
  const activeAssignment =
    assignments.find((a) => a.id === migrated.settings.education?.activeAssignmentId) || assignments[0] || null

  const [tab, setTab] = useState<HubTab>('classrooms')
  const [classrooms, setClassrooms] = useState<HubClassroom[]>(() => store.listClassrooms())
  const [selectedId, setSelectedId] = useState<string>(() => {
    const existing = store.listClassrooms()
    if (classroomCfg.classroomId && existing.some((c) => c.id === classroomCfg.classroomId)) {
      return classroomCfg.classroomId
    }
    return existing[0]?.id || ''
  })
  const [statusMsg, setStatusMsg] = useState<string>('')

  // New classroom form
  const [newName, setNewName] = useState('')
  const [newInstitution, setNewInstitution] = useState(classroomCfg.institutionName || 'Miniforge Academy')
  const [newCourse, setNewCourse] = useState('')
  const [newInstructor, setNewInstructor] = useState(classroomCfg.instructorName || '')

  // Roster form
  const [stuName, setStuName] = useState('')
  const [stuGroup, setStuGroup] = useState('')
  const [stuEmail, setStuEmail] = useState('')

  // Template export form
  const [tplTitle, setTplTitle] = useState(project.name || 'Lab Template')
  const [tplDesc, setTplDesc] = useState('')
  const [tplDueDate, setTplDueDate] = useState('')
  const [tplLockAssets, setTplLockAssets] = useState(true)
  const [tplEditorMode, setTplEditorMode] = useState<EditorMode>('beginner')

  // Student submission form
  const [subStudentName, setSubStudentName] = useState(
    classroomCfg.studentName || migrated.settings.education?.studentName || '',
  )
  const [subStudentId, setSubStudentId] = useState(classroomCfg.studentId || '')
  const [subStudentGroup, setSubStudentGroup] = useState(classroomCfg.studentGroup || '')
  const [includeSnapshot, setIncludeSnapshot] = useState(true)

  // Grading selection
  const [selectedSubId, setSelectedSubId] = useState<string>('')
  const [gradeInput, setGradeInput] = useState<string>('')
  const [commentInput, setCommentInput] = useState<string>('')

  const tplFileRef = useRef<HTMLInputElement | null>(null)
  const subFilesRef = useRef<HTMLInputElement | null>(null)
  const archiveFileRef = useRef<HTMLInputElement | null>(null)

  const refresh = (preferId?: string) => {
    const list = store.listClassrooms()
    setClassrooms(list)
    if (preferId && list.some((c) => c.id === preferId)) {
      setSelectedId(preferId)
    } else if (!list.some((c) => c.id === selectedId)) {
      setSelectedId(list[0]?.id || '')
    }
  }

  const flash = (msg: string) => {
    setStatusMsg(msg)
    onNotify?.(msg)
  }

  const activeClassroom = classrooms.find((c) => c.id === selectedId) || null
  const stats = useMemo(
    () => (activeClassroom ? store.getClassroomStats(activeClassroom.id) : null),
    [activeClassroom, store],
  )
  const pendingQueue = store.getPendingSyncQueue()

  const selectedSubmission: HubSubmissionRecord | null =
    activeClassroom?.submissions.find((s) => s.submissionId === selectedSubId) ||
    activeClassroom?.submissions[0] ||
    null

  const handleCreateClassroom = () => {
    if (!newName.trim()) {
      flash('Enter a classroom name first.')
      return
    }
    const created = store.createClassroom({
      name: newName,
      institutionName: newInstitution,
      courseCode: newCourse,
      instructorName: newInstructor,
      offlineMode: true,
    })
    setNewName('')
    setNewCourse('')
    refresh(created.id)
    flash(`Classroom "${created.name}" created (Join Code: ${created.joinCode}).`)
  }

  const handleBindProjectToClassroom = (cls: HubClassroom, role: 'teacher' | 'student') => {
    onPatchProject((draft) => {
      draft.settings.classroom = {
        ...DEFAULT_CLASSROOM_SETTINGS,
        ...(draft.settings.classroom || {}),
        enabled: true,
        role,
        institutionName: cls.institutionName,
        classroomId: cls.id,
        classroomName: cls.name,
        courseCode: cls.courseCode || '',
        joinCode: cls.joinCode,
        instructorName: cls.instructorName || '',
        offlineMode: cls.offlineMode,
        syncEndpointUrl: cls.syncEndpointUrl || '',
      }
    }, 'Bind Project to Classroom Hub')
    flash(`Project bound to "${cls.name}" (${role} mode, ${cls.offlineMode ? 'Offline' : 'Online'}).`)
  }

  const handleAddStudent = () => {
    if (!activeClassroom || !stuName.trim()) return
    store.addStudent(activeClassroom.id, { name: stuName, group: stuGroup, email: stuEmail })
    setStuName('')
    setStuGroup('')
    setStuEmail('')
    refresh(activeClassroom.id)
    flash(`Added student "${stuName.trim()}" to ${activeClassroom.name}.`)
  }

  const handleExportTemplate = () => {
    if (!activeClassroom) {
      flash('Create or select a classroom first.')
      return
    }
    const bundle = store.exportTemplateBundle(activeClassroom.id, project, {
      title: tplTitle,
      description: tplDesc,
      dueDate: tplDueDate || undefined,
      lockTemplateAssets: tplLockAssets,
      studentEditorMode: tplEditorMode,
    })
    const safeName = (bundle.title || 'template').replace(/[^a-zA-Z0-9_-]+/g, '_')
    downloadText(`${safeName}-${activeClassroom.joinCode}.mfclass.json`, JSON.stringify(bundle, null, 2), 'application/json')
    refresh(activeClassroom.id)
    flash(`Exported offline template "${bundle.title}" (${bundle.checksum.slice(0, 8)}).`)
  }

  const handleImportTemplateFile = async (file: File) => {
    const text = await file.text()
    const res = store.importTemplateBundle(text, {
      studentId: subStudentId || undefined,
      studentName: subStudentName || undefined,
      studentGroup: subStudentGroup || undefined,
    })
    if (!res.valid || !res.studentProject || !res.bundle) {
      flash(res.error || 'Failed to import template.')
      return
    }
    onLoadProject(
      res.studentProject,
      `Loaded classroom template "${res.bundle.title}" (${res.bundle.classroom.name}) — integrity ${res.checksumMatch ? 'verified' : 'warning'}`,
    )
    onClose()
  }

  const handlePackageSubmission = () => {
    if (!activeAssignment) {
      flash('No active assignment found in project. Add one in Education Studio first.')
      return
    }
    const name = subStudentName.trim() || 'Student'
    onPatchProject((draft) => {
      draft.settings.classroom = {
        ...DEFAULT_CLASSROOM_SETTINGS,
        ...(draft.settings.classroom || {}),
        enabled: true,
        studentId: subStudentId.trim(),
        studentName: name,
        studentGroup: subStudentGroup.trim(),
      }
      if (draft.settings.education) {
        draft.settings.education.studentName = name
      }
    }, 'Update Student Profile')

    const report = evaluateProjectAssignment(project, activeAssignment, name)
    const bundle = createSubmissionBundle(project, report, {
      studentId: subStudentId.trim() || undefined,
      studentName: name,
      studentGroup: subStudentGroup.trim() || undefined,
      includeProjectSnapshot: includeSnapshot,
    })

    const safeStudent = name.replace(/[^a-zA-Z0-9_-]+/g, '_')
    downloadText(`${safeStudent}-${bundle.assignmentId}.mfsub.json`, JSON.stringify(bundle, null, 2), 'application/json')

    // Also queue for optional sync if an endpoint is configured
    const endpoint = classroomCfg.syncEndpointUrl || activeClassroom?.syncEndpointUrl
    if (endpoint && !classroomCfg.offlineMode) {
      store.enqueueSync(endpoint, 'submission', bundle)
    }
    flash(`Submission packaged (${report.scorePercent}% · ${bundle.checksum.slice(0, 8)}).`)
  }

  const handleImportSubmissions = async (files: FileList) => {
    if (!activeClassroom) {
      flash('Select a classroom before importing submissions.')
      return
    }
    let okCount = 0
    let failCount = 0
    for (const f of Array.from(files)) {
      const txt = await f.text()
      const res = store.importSubmissionBundle(activeClassroom.id, txt)
      if (res.ok) okCount++
      else failCount++
    }
    refresh(activeClassroom.id)
    flash(`Imported ${okCount} submission(s)${failCount > 0 ? `, ${failCount} failed` : ''}.`)
  }

  const handleSaveGrade = () => {
    if (!activeClassroom || !selectedSubmission) return
    const parsedGrade = gradeInput.trim() === '' ? undefined : Number(gradeInput)
    store.gradeSubmission(activeClassroom.id, selectedSubmission.submissionId, {
      teacherGrade: parsedGrade,
      teacherComment: commentInput,
      status: 'graded',
    })
    refresh(activeClassroom.id)
    flash(`Saved grade for ${selectedSubmission.studentName}.`)
  }

  const handleExportArchive = () => {
    if (!activeClassroom) return
    const archive = store.exportClassroomArchive(activeClassroom.id)
    const safe = activeClassroom.name.replace(/[^a-zA-Z0-9_-]+/g, '_')
    downloadText(`${safe}-${activeClassroom.joinCode}.mfhub.json`, JSON.stringify(archive, null, 2), 'application/json')
    flash(`Classroom backup exported (${archive.checksum.slice(0, 8)}).`)
  }

  const handleImportArchive = async (file: File) => {
    const txt = await file.text()
    const res = store.importClassroomArchive(txt)
    if (!res.ok || !res.classroom) {
      flash(res.error || 'Failed to restore classroom archive.')
      return
    }
    refresh(res.classroom.id)
    flash(`Restored classroom "${res.classroom.name}" (${res.checksumMatch ? 'verified' : 'checksum warning'}).`)
  }

  const handleFlushSync = async () => {
    const res = await store.flushSyncQueue()
    refresh()
    flash(`Sync finished: ${res.sent} sent, ${res.failed} failed, ${res.remaining} pending.`)
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 'min(1080px, 96vw)',
          maxHeight: '90vh',
          background: '#0f172a',
          color: '#e2e8f0',
          border: '1px solid #334155',
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: 'linear-gradient(90deg, rgba(16,185,129,0.14), rgba(56,189,248,0.1))',
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
              School &amp; University Hub — Miniforge 4.0
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              Classrooms · Offline Template Distribution (.mfclass.json) · Student Submissions (.mfsub.json) · Gradebooks
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                fontSize: 11,
                padding: '3px 8px',
                borderRadius: 999,
                background: classroomCfg.offlineMode ? 'rgba(16,185,129,0.18)' : 'rgba(56,189,248,0.18)',
                color: classroomCfg.offlineMode ? '#6ee7b7' : '#7dd3fc',
                border: `1px solid ${classroomCfg.offlineMode ? 'rgba(16,185,129,0.4)' : 'rgba(56,189,248,0.4)'}`,
              }}
            >
              {classroomCfg.offlineMode ? 'Offline-First Ready' : 'Online Sync Enabled'}
            </span>
            <button type="button" onClick={onClose} style={{ padding: '5px 10px', borderRadius: 6 }}>
              Close
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 18px',
            borderBottom: '1px solid #1e293b',
            background: '#0b1220',
            flexWrap: 'wrap',
          }}
        >
          {(
            [
              ['classrooms', '1. Classrooms & Roster'],
              ['templates', '2. Distribute Templates'],
              ['submissions', '3. Submissions & Grading'],
              ['gradebook', '4. Gradebook & Offline Sync'],
            ] as [HubTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                border: `1px solid ${tab === id ? '#10b981' : '#334155'}`,
                background: tab === id ? 'rgba(16,185,129,0.2)' : '#1e293b',
                color: tab === id ? '#a7f3d0' : '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
          {statusMsg && (
            <span style={{ marginLeft: 'auto', fontSize: 12, color: '#38bdf8', alignSelf: 'center' }}>
              {statusMsg}
            </span>
          )}
        </div>

        {/* Body */}
        <div style={{ padding: 18, overflowY: 'auto', flex: 1 }}>
          {/* TAB 1: CLASSROOMS & ROSTER */}
          {tab === 'classrooms' && (
            <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16 }}>
              {/* Left: classroom list + create */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Create Classroom</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <input
                      placeholder="Classroom Name (e.g. Physics 10A / CS-201)"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                    <input
                      placeholder="School / University Name"
                      value={newInstitution}
                      onChange={(e) => setNewInstitution(e.target.value)}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <input
                        placeholder="Course Code"
                        value={newCourse}
                        onChange={(e) => setNewCourse(e.target.value)}
                      />
                      <input
                        placeholder="Instructor"
                        value={newInstructor}
                        onChange={(e) => setNewInstructor(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateClassroom}
                      style={{
                        padding: '7px 10px',
                        borderRadius: 6,
                        background: '#059669',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      + Create Classroom
                    </button>
                  </div>
                </div>

                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Classrooms ({classrooms.length})</span>
                    <button
                      type="button"
                      onClick={() => archiveFileRef.current?.click()}
                      style={{ fontSize: 11, padding: '3px 7px', borderRadius: 5 }}
                    >
                      Restore .mfhub
                    </button>
                    <input
                      ref={archiveFileRef}
                      type="file"
                      accept=".json,.mfhub.json"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void handleImportArchive(f)
                        e.target.value = ''
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {classrooms.length === 0 && (
                      <div style={{ fontSize: 12, color: '#64748b' }}>No classrooms yet. Create one above.</div>
                    )}
                    {classrooms.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          border: `1px solid ${c.id === selectedId ? '#10b981' : '#1e293b'}`,
                          background: c.id === selectedId ? 'rgba(16,185,129,0.14)' : '#0f172a',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          {c.institutionName} · Code: <strong>{c.joinCode}</strong>
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          {c.roster.length} students · {c.submissions.length} submissions
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: active classroom details & roster */}
              <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14 }}>
                {!activeClassroom ? (
                  <div style={{ color: '#64748b', fontSize: 13 }}>
                    Select or create a classroom to manage students, bind the current project, or distribute templates.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 700 }}>{activeClassroom.name}</div>
                        <div style={{ fontSize: 12, color: '#94a3b8' }}>
                          {activeClassroom.institutionName}
                          {activeClassroom.courseCode ? ` · ${activeClassroom.courseCode}` : ''}
                          {activeClassroom.instructorName ? ` · ${activeClassroom.instructorName}` : ''} · Join Code:{' '}
                          <strong style={{ color: '#38bdf8' }}>{activeClassroom.joinCode}</strong>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => handleBindProjectToClassroom(activeClassroom, 'teacher')}
                          style={{ padding: '5px 9px', borderRadius: 6, fontSize: 11, background: '#0284c7', color: '#fff', border: 'none' }}
                        >
                          Bind Project (Teacher)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBindProjectToClassroom(activeClassroom, 'student')}
                          style={{ padding: '5px 9px', borderRadius: 6, fontSize: 11 }}
                        >
                          Bind (Student)
                        </button>
                        <button
                          type="button"
                          onClick={handleExportArchive}
                          style={{ padding: '5px 9px', borderRadius: 6, fontSize: 11 }}
                        >
                          Backup .mfhub
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            store.deleteClassroom(activeClassroom.id)
                            refresh()
                          }}
                          style={{ padding: '5px 9px', borderRadius: 6, fontSize: 11, color: '#f87171' }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* Offline & LAN sync settings */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr',
                        gap: 10,
                        alignItems: 'center',
                        padding: 10,
                        borderRadius: 8,
                        background: '#0f172a',
                        border: '1px solid #1e293b',
                      }}
                    >
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={activeClassroom.offlineMode}
                          onChange={(e) => {
                            store.updateClassroom(activeClassroom.id, { offlineMode: e.target.checked })
                            refresh(activeClassroom.id)
                          }}
                        />
                        Offline Mode (Local-First)
                      </label>
                      <input
                        placeholder="Optional LAN/LMS Sync Endpoint URL (used when Offline Mode is off)"
                        value={activeClassroom.syncEndpointUrl || ''}
                        onChange={(e) => {
                          store.updateClassroom(activeClassroom.id, { syncEndpointUrl: e.target.value })
                          refresh(activeClassroom.id)
                        }}
                      />
                    </div>

                    {/* Roster */}
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                        Student Roster ({activeClassroom.roster.length})
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1.2fr auto', gap: 6, marginBottom: 10 }}>
                        <input placeholder="Student Full Name" value={stuName} onChange={(e) => setStuName(e.target.value)} />
                        <input placeholder="Group (e.g. 10A / B22)" value={stuGroup} onChange={(e) => setStuGroup(e.target.value)} />
                        <input placeholder="Email (optional)" value={stuEmail} onChange={(e) => setStuEmail(e.target.value)} />
                        <button type="button" onClick={handleAddStudent} style={{ padding: '6px 10px', borderRadius: 6 }}>
                          + Add
                        </button>
                      </div>
                      <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid #1e293b', borderRadius: 8 }}>
                        {activeClassroom.roster.length === 0 ? (
                          <div style={{ padding: 12, fontSize: 12, color: '#64748b' }}>
                            No students enrolled yet. Add manually above or import .mfsub.json student submissions.
                          </div>
                        ) : (
                          activeClassroom.roster.map((st) => (
                            <div
                              key={st.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '7px 10px',
                                borderBottom: '1px solid #1e293b',
                                fontSize: 12,
                              }}
                            >
                              <div>
                                <strong>{st.name}</strong>
                                {st.group && <span style={{ color: '#38bdf8', marginLeft: 8 }}>{st.group}</span>}
                                <span style={{ color: '#64748b', marginLeft: 8 }}>{st.id}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  store.removeStudent(activeClassroom.id, st.id)
                                  refresh(activeClassroom.id)
                                }}
                                style={{ fontSize: 11, padding: '2px 7px', color: '#f87171' }}
                              >
                                Remove
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: DISTRIBUTE TEMPLATES */}
          {tab === 'templates' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
                  Teacher: Export Offline Template (.mfclass.json)
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                  Packages the current 3D scene, Virtual Lab rigs, scripts, and Education assignments into a signed
                  single-file bundle students can open offline on any lab PC.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    placeholder="Template Title"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                  />
                  <textarea
                    rows={3}
                    placeholder="Instructions for students..."
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <label style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      Due Date (optional)
                      <input type="date" value={tplDueDate} onChange={(e) => setTplDueDate(e.target.value)} />
                    </label>
                    <label style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      Student Editor Mode
                      <select
                        value={tplEditorMode}
                        onChange={(e) => setTplEditorMode(e.target.value as EditorMode)}
                      >
                        <option value="beginner">Beginner (Simplified)</option>
                        <option value="advanced">Advanced</option>
                        <option value="professional">Professional</option>
                      </select>
                    </label>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={tplLockAssets}
                      onChange={(e) => setTplLockAssets(e.target.checked)}
                    />
                    Lock base template assets in student mode
                  </label>
                  <button
                    type="button"
                    disabled={!activeClassroom}
                    onClick={handleExportTemplate}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: activeClassroom ? '#059669' : '#334155',
                      color: '#fff',
                      border: 'none',
                      fontWeight: 600,
                      cursor: activeClassroom ? 'pointer' : 'not-allowed',
                    }}
                  >
                    Export Template (.mfclass.json)
                  </button>
                </div>

                {activeClassroom && activeClassroom.templates.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                      Distributed Templates ({activeClassroom.templates.length})
                    </div>
                    {activeClassroom.templates.map((t) => (
                      <div
                        key={t.templateId}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: '#0f172a',
                          border: '1px solid #1e293b',
                          fontSize: 11,
                          marginBottom: 6,
                        }}
                      >
                        <strong>{t.title}</strong> · {t.assignmentCount} assignment(s) · hash {t.checksum.slice(0, 8)}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
                  Student: Open Classroom Template (.mfclass.json)
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>
                  Enter your student profile and open a template file distributed by your teacher (via USB, shared
                  folder, or LMS). Integrity checksum is verified automatically.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    placeholder="Your Full Name"
                    value={subStudentName}
                    onChange={(e) => setSubStudentName(e.target.value)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input
                      placeholder="Student ID (optional)"
                      value={subStudentId}
                      onChange={(e) => setSubStudentId(e.target.value)}
                    />
                    <input
                      placeholder="Class / Group"
                      value={subStudentGroup}
                      onChange={(e) => setSubStudentGroup(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => tplFileRef.current?.click()}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: '#0284c7',
                      color: '#fff',
                      border: 'none',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Import &amp; Open Template (.mfclass.json)
                  </button>
                  <input
                    ref={tplFileRef}
                    type="file"
                    accept=".json,.mfclass.json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handleImportTemplateFile(f)
                      e.target.value = ''
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SUBMISSIONS & GRADING */}
          {tab === 'submissions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Student submission bar */}
              <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
                  Student: Package &amp; Submit Completed Work (.mfsub.json)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                  <input
                    placeholder="Student Name"
                    value={subStudentName}
                    onChange={(e) => setSubStudentName(e.target.value)}
                  />
                  <input
                    placeholder="Student ID"
                    value={subStudentId}
                    onChange={(e) => setSubStudentId(e.target.value)}
                  />
                  <input
                    placeholder="Group"
                    value={subStudentGroup}
                    onChange={(e) => setSubStudentGroup(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handlePackageSubmission}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 7,
                      background: '#059669',
                      color: '#fff',
                      border: 'none',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Submit Work (.mfsub.json)
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, fontSize: 12 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={includeSnapshot}
                      onChange={(e) => setIncludeSnapshot(e.target.checked)}
                    />
                    Include full 3D project snapshot so teacher can inspect scene
                  </label>
                  <span style={{ color: '#94a3b8' }}>
                    Active assignment: <strong>{activeAssignment ? activeAssignment.title : 'None'}</strong>
                  </span>
                </div>
              </div>

              {/* Teacher grading workspace */}
              <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16 }}>
                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>
                      Collected ({activeClassroom?.submissions.length || 0})
                    </span>
                    <button
                      type="button"
                      disabled={!activeClassroom}
                      onClick={() => subFilesRef.current?.click()}
                      style={{ padding: '4px 8px', borderRadius: 6, fontSize: 11, background: '#0284c7', color: '#fff', border: 'none' }}
                    >
                      + Import .mfsub.json
                    </button>
                    <input
                      ref={subFilesRef}
                      type="file"
                      multiple
                      accept=".json,.mfsub.json"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) void handleImportSubmissions(e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
                    {(!activeClassroom || activeClassroom.submissions.length === 0) && (
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        No submissions imported yet. Click &ldquo;+ Import .mfsub.json&rdquo; to load one or multiple student files.
                      </div>
                    )}
                    {activeClassroom?.submissions.map((sub) => (
                      <div
                        key={sub.submissionId}
                        onClick={() => {
                          setSelectedSubId(sub.submissionId)
                          setGradeInput(sub.teacherGrade !== undefined ? String(sub.teacherGrade) : '')
                          setCommentInput(sub.teacherComment || '')
                        }}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          border: `1px solid ${selectedSubmission?.submissionId === sub.submissionId ? '#10b981' : '#1e293b'}`,
                          background: selectedSubmission?.submissionId === sub.submissionId ? 'rgba(16,185,129,0.14)' : '#0f172a',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                          <span>{sub.studentName}</span>
                          <span style={{ color: sub.report.passed ? '#4ade80' : '#f87171' }}>
                            {sub.teacherGrade ?? sub.report.scorePercent}%
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          {sub.assignmentTitle} · {sub.status} · {sub.checksumValid ? '✓ Verified' : '⚠ Checksum'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14 }}>
                  {!selectedSubmission ? (
                    <div style={{ fontSize: 12, color: '#64748b' }}>Select a student submission to inspect and grade.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700 }}>
                            {selectedSubmission.studentName}
                            {selectedSubmission.studentGroup ? ` (${selectedSubmission.studentGroup})` : ''}
                          </div>
                          <div style={{ fontSize: 12, color: '#94a3b8' }}>
                            {selectedSubmission.assignmentTitle} · Auto: {selectedSubmission.report.scorePercent}% (
                            {selectedSubmission.report.earnedPoints}/{selectedSubmission.report.maxPoints} pts) · Integrity:{' '}
                            <strong style={{ color: selectedSubmission.checksumValid ? '#4ade80' : '#f87171' }}>
                              {selectedSubmission.checksumValid ? 'Verified' : 'Tampered / Mismatch'}
                            </strong>
                          </div>
                        </div>
                        {selectedSubmission.projectSnapshot && (
                          <button
                            type="button"
                            onClick={() => {
                              onLoadProject(
                                migrateProjectToV4(selectedSubmission.projectSnapshot!),
                                `Opened student 3D scene snapshot from ${selectedSubmission.studentName}`,
                              )
                              onClose()
                            }}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 6,
                              background: '#0284c7',
                              color: '#fff',
                              border: 'none',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            Open Student 3D Scene
                          </button>
                        )}
                      </div>

                      {/* Task breakdown */}
                      <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {selectedSubmission.report.tasks.map((t) => (
                          <div
                            key={t.taskId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: '#0f172a',
                              fontSize: 12,
                            }}
                          >
                            <span style={{ color: t.completed ? '#4ade80' : '#cbd5e1' }}>
                              {t.completed ? '✓ ' : '○ '}
                              {t.title}
                            </span>
                            <span style={{ color: '#94a3b8' }}>
                              {t.earnedPoints}/{t.points} pts
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Teacher review controls */}
                      <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr auto', gap: 8, alignItems: 'center' }}>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="Override % (0-100)"
                          value={gradeInput}
                          onChange={(e) => setGradeInput(e.target.value)}
                        />
                        <input
                          placeholder="Teacher feedback / comment"
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={handleSaveGrade}
                          style={{
                            padding: '7px 12px',
                            borderRadius: 6,
                            background: '#059669',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600,
                          }}
                        >
                          Save Grade
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: GRADEBOOK & OFFLINE SYNC */}
          {tab === 'gradebook' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {!activeClassroom || !stats ? (
                <div style={{ fontSize: 13, color: '#64748b' }}>Create or select a classroom to view its gradebook.</div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                    {[
                      ['Enrolled Students', String(stats.totalStudents)],
                      ['Submissions', String(stats.totalSubmissions)],
                      ['Pass Rate', `${stats.passRatePercent}%`],
                      ['Average Score', `${stats.avgScorePercent}%`],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        style={{
                          background: '#111c32',
                          border: '1px solid #1e293b',
                          borderRadius: 10,
                          padding: 12,
                        }}
                      >
                        <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>{label}</div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>{val}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const csv = store.exportGradebookCSV(activeClassroom.id)
                        downloadText(`${activeClassroom.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}-gradebook.csv`, csv, 'text/csv')
                      }}
                      style={{ padding: '7px 12px', borderRadius: 6, background: '#059669', color: '#fff', border: 'none', fontWeight: 600 }}
                    >
                      Export Gradebook CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const html = store.exportGradebookHTML(activeClassroom.id)
                        downloadText(`${activeClassroom.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}-gradebook.html`, html, 'text/html')
                      }}
                      style={{ padding: '7px 12px', borderRadius: 6, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 600 }}
                    >
                      Export Printable Gradebook (HTML)
                    </button>
                    <button type="button" onClick={handleExportArchive} style={{ padding: '7px 12px', borderRadius: 6 }}>
                      Backup Classroom (.mfhub.json)
                    </button>
                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      <span style={{ color: '#94a3b8' }}>Offline Sync Queue: {pendingQueue.length}</span>
                      {pendingQueue.length > 0 && (
                        <button type="button" onClick={() => void handleFlushSync()} style={{ padding: '5px 10px', borderRadius: 6 }}>
                          Flush Queue Now
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: '#0b1220', color: '#94a3b8', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px' }}>Student</th>
                          <th style={{ padding: '8px 10px' }}>Assignment</th>
                          <th style={{ padding: '8px 10px' }}>Auto</th>
                          <th style={{ padding: '8px 10px' }}>Final</th>
                          <th style={{ padding: '8px 10px' }}>Status</th>
                          <th style={{ padding: '8px 10px' }}>Integrity</th>
                          <th style={{ padding: '8px 10px' }}>Comment</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeClassroom.submissions.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ padding: 14, textAlign: 'center', color: '#64748b' }}>
                              No submissions in this classroom yet.
                            </td>
                          </tr>
                        ) : (
                          activeClassroom.submissions.map((s) => {
                            const finalScore = s.teacherGrade ?? s.report.scorePercent
                            return (
                              <tr key={s.submissionId} style={{ borderTop: '1px solid #1e293b' }}>
                                <td style={{ padding: '8px 10px' }}>
                                  <strong>{s.studentName}</strong>
                                  {s.studentGroup ? ` · ${s.studentGroup}` : ''}
                                </td>
                                <td style={{ padding: '8px 10px' }}>{s.assignmentTitle}</td>
                                <td style={{ padding: '8px 10px' }}>{s.report.scorePercent}%</td>
                                <td style={{ padding: '8px 10px', fontWeight: 700 }}>{finalScore}%</td>
                                <td style={{ padding: '8px 10px' }}>{s.status}</td>
                                <td style={{ padding: '8px 10px', color: s.checksumValid ? '#4ade80' : '#f87171' }}>
                                  {s.checksumValid ? 'Verified' : 'Mismatch'}
                                </td>
                                <td style={{ padding: '8px 10px', color: '#94a3b8' }}>{s.teacherComment || '—'}</td>
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
