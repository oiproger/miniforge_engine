import { describe, expect, it } from 'vitest'
import { makeProject, migrateProjectToV4 } from '../../project-schema/src'
import { cloneEduTemplate, evaluateProjectAssignment } from './education'
import {
  ClassroomHubStore,
  computeIntegrityHash,
  createMemoryStorage,
  createSubmissionBundle,
  generateJoinCode,
  verifyClassroomArchive,
  verifySubmissionBundle,
  verifyTemplateBundle,
} from './hub'

describe('Miniforge 4.0 Block VI — School & University Hub (Classrooms, Offline Templates, Submissions & Gradebook)', () => {
  it('migrates legacy projects with offline-first classroom defaults non-destructively', () => {
    const legacy = makeProject('Legacy Physics Project')
    const migrated = migrateProjectToV4(legacy)
    expect(migrated.settings.classroom).toBeDefined()
    expect(migrated.settings.classroom.enabled).toBe(false)
    expect(migrated.settings.classroom.role).toBe('teacher')
    expect(migrated.settings.classroom.offlineMode).toBe(true)
  })

  it('creates classrooms, manages rosters, exports/imports signed offline templates (.mfclass.json), and detects tampering', () => {
    const store = new ClassroomHubStore(createMemoryStorage())
    const cls = store.createClassroom({
      name: 'Physics 10A',
      institutionName: 'Polytechnic High School',
      courseCode: 'PHYS-10A',
      instructorName: 'Dr. Smirnov',
      offlineMode: true,
    })
    expect(cls.joinCode).toMatch(/^MF4-[2-9A-HJ-NP-Z]{4}$/)
    expect(generateJoinCode('seed-1')).toMatch(/^MF4-[2-9A-HJ-NP-Z]{4}$/)

    const s1 = store.addStudent(cls.id, { name: 'Alexey Petrov', group: '10A', email: 'alex@school.edu' })
    expect(s1?.name).toBe('Alexey Petrov')
    expect(store.getClassroom(cls.id)?.roster.length).toBe(1)

    const teacherProject = makeProject('Pendulum Lab')
    const tpl = cloneEduTemplate('tpl-pendulum-lab')!
    teacherProject.settings.education = {
      enabled: true,
      showOverlayInPlay: true,
      activeAssignmentId: tpl.id,
      assignments: [tpl],
    }

    const bundle = store.exportTemplateBundle(cls.id, teacherProject, {
      title: 'Lab 1: Pendulum Period',
      description: 'Complete all pendulum measurements offline.',
      dueDate: '2026-12-25',
      lockTemplateAssets: true,
      studentEditorMode: 'beginner',
    })
    expect(verifyTemplateBundle(bundle)).toBe(true)
    expect(bundle.project.settings.classroom.role).toBe('student')
    expect(bundle.project.settings.classroom.joinCode).toBe(cls.joinCode)
    expect(bundle.project.settings.editorMode).toBe('beginner')

    // Student imports template offline
    const imported = store.importTemplateBundle(JSON.stringify(bundle), {
      studentId: 'stu-001',
      studentName: 'Alexey Petrov',
      studentGroup: '10A',
    })
    expect(imported.valid).toBe(true)
    expect(imported.checksumMatch).toBe(true)
    expect(imported.studentProject?.settings.classroom.studentName).toBe('Alexey Petrov')
    expect(imported.studentProject?.settings.classroom.lockTemplateAssets).toBe(true)

    // Tamper detection
    const tampered = { ...bundle, title: 'Altered Title' }
    const tamperedRes = store.importTemplateBundle(tampered)
    expect(tamperedRes.valid).toBe(true)
    expect(tamperedRes.checksumMatch).toBe(false)
  })

  it('creates signed student submissions (.mfsub.json), collects & grades them, and exports CSV/HTML gradebooks', () => {
    const store = new ClassroomHubStore(createMemoryStorage())
    const cls = store.createClassroom({
      name: 'CS-201 3D Engineering',
      institutionName: 'State University',
      courseCode: 'CS-201',
      instructorName: 'Prof. Volkova',
    })

    const tpl = cloneEduTemplate('tpl-3d-scene-basics')!
    const studentProj = makeProject('Student 3D Scene')
    studentProj.settings.classroom = {
      enabled: true,
      role: 'student',
      institutionName: cls.institutionName,
      classroomId: cls.id,
      classroomName: cls.name,
      joinCode: cls.joinCode,
      studentId: 'u-101',
      studentName: 'Elena Sokolova',
      studentGroup: 'CS-21',
      offlineMode: true,
    }
    studentProj.scenes[0].entities.push(
      {
        id: 'ent-light',
        name: 'Key Light',
        parent: null,
        active: true,
        transform: { position: [0, 5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        components: [{ type: 'light', kind: 'directional', color: '#ffffff', intensity: 1.4 }],
        properties: {},
      },
      {
        id: 'ent-ui3d',
        name: 'HUD Display',
        parent: null,
        active: true,
        transform: { position: [0, 1.5, 0], rotation: [0, 0, 0], scale: [2, 1, 0.05] },
        components: [{ type: 'worldUI', sourceType: 'uiScreen', uiScreenId: 'playing' }],
        properties: {},
      },
    )

    const report = evaluateProjectAssignment(studentProj, tpl, 'Elena Sokolova')
    const subBundle = createSubmissionBundle(studentProj, report, {
      studentId: 'u-101',
      studentName: 'Elena Sokolova',
      studentGroup: 'CS-21',
      includeProjectSnapshot: true,
    })
    expect(verifySubmissionBundle(subBundle)).toBe(true)
    expect(subBundle.projectSnapshot?.scenes[0].entities.length).toBeGreaterThanOrEqual(2)

    const imp = store.importSubmissionBundle(cls.id, JSON.stringify(subBundle))
    expect(imp.ok).toBe(true)
    expect(imp.record?.checksumValid).toBe(true)
    // Auto-enrolled student in roster
    expect(store.getClassroom(cls.id)?.roster.some((s) => s.id === 'u-101')).toBe(true)

    // Teacher overrides grade & leaves feedback
    const graded = store.gradeSubmission(cls.id, subBundle.submissionId, {
      teacherGrade: 95,
      teacherComment: 'Great 3D UI setup and clean scene hierarchy.',
      status: 'graded',
    })
    expect(graded?.teacherGrade).toBe(95)
    expect(graded?.status).toBe('graded')

    const stats = store.getClassroomStats(cls.id)
    expect(stats.totalStudents).toBe(1)
    expect(stats.totalSubmissions).toBe(1)
    expect(stats.passedCount).toBe(1)
    expect(stats.avgScorePercent).toBe(95)

    const csv = store.exportGradebookCSV(cls.id)
    expect(csv).toContain('Elena Sokolova')
    expect(csv).toContain('CS-201')
    expect(csv).toContain('VALID')

    const html = store.exportGradebookHTML(cls.id)
    expect(html).toContain('CS-201 3D Engineering')
    expect(html).toContain('Elena Sokolova')
    expect(html).toContain('95%')
  })

  it('supports offline classroom archive backup/restore (.mfhub.json) and offline-first sync queue flushing', async () => {
    const storeA = new ClassroomHubStore(createMemoryStorage())
    const cls = storeA.createClassroom({ name: 'Robotics Lab', institutionName: 'Tech Lyceum' })
    storeA.addStudent(cls.id, { id: 'r-1', name: 'Dmitry Orlov', group: 'R1' })

    const archive = storeA.exportClassroomArchive(cls.id)
    expect(verifyClassroomArchive(archive)).toBe(true)
    expect(computeIntegrityHash({ a: 1, b: 2 })).toBe(computeIntegrityHash({ b: 2, a: 1 }))

    const storeB = new ClassroomHubStore(createMemoryStorage())
    const restored = storeB.importClassroomArchive(JSON.stringify(archive))
    expect(restored.ok).toBe(true)
    expect(restored.checksumMatch).toBe(true)
    expect(storeB.getClassroom(cls.id)?.roster.length).toBe(1)

    // Offline sync queue
    storeB.enqueueSync('https://lan-hub.local/api/sync', 'archive', archive)
    expect(storeB.getPendingSyncQueue().length).toBe(1)

    const calls: string[] = []
    const mockFetch = (async (url: string | URL | Request) => {
      calls.push(String(url))
      return { ok: true, status: 200 } as Response
    }) as typeof fetch

    const res = await storeB.flushSyncQueue(mockFetch)
    expect(res.sent).toBe(1)
    expect(res.failed).toBe(0)
    expect(res.remaining).toBe(0)
    expect(calls[0]).toBe('https://lan-hub.local/api/sync')
  })
})
