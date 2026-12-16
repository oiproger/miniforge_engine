import { describe, expect, it } from 'vitest'
import { makeProject, migrateProjectToV4, type EduAssignment } from '../../project-schema/src'
import { LabRuntime } from './lab'
import {
  EDU_ASSIGNMENT_TEMPLATES,
  EducationRuntime,
  cloneEduTemplate,
  computeRubricGrade,
  evaluateProjectAssignment,
} from './education'

function makeSampleAssignment(): EduAssignment {
  return {
    id: 'assign-1',
    title: 'Comprehensive Physics & Scene Lab',
    subject: 'Physics',
    difficulty: 'beginner',
    description: 'Verify all 6 criterion types',
    passingScorePercent: 70,
    timeLimitSec: 600,
    showOverlayInPlay: true,
    tasks: [
      {
        id: 't-comp',
        title: 'Has labSensor component',
        description: 'Scene must have a labSensor',
        points: 20,
        required: true,
        hint: 'Add labSensor',
        criterion: { type: 'component', componentType: 'labSensor', minEntities: 1 },
      },
      {
        id: 't-sensor',
        title: 'Record >= 5 angle samples',
        description: 'LabRuntime channel angle count >= 5',
        points: 20,
        required: true,
        criterion: { type: 'sensor', channelId: 'angle', sensorMetric: 'samples', operator: '>=', target: 5 },
      },
      {
        id: 't-var',
        title: 'Score between 10 and 20',
        description: 'Check between operator',
        points: 20,
        required: false,
        criterion: { type: 'variable', key: 'score', operator: 'between', target: 10, targetMax: 20 },
      },
      {
        id: 't-event',
        title: 'Emit lab.annotation twice',
        description: 'Event count >= 2',
        points: 15,
        required: false,
        criterion: { type: 'event', eventName: 'lab.annotation', minCount: 2 },
      },
      {
        id: 't-pos',
        title: 'Move Ball near [2, 1, 0]',
        description: 'Within 0.5m radius',
        points: 15,
        required: false,
        criterion: { type: 'entityPosition', entityName: 'Ball', targetPosition: [2, 1, 0], radius: 0.5 },
      },
      {
        id: 't-manual',
        title: 'Final teacher/script sign-off',
        description: 'Completed via completeTask',
        points: 10,
        required: false,
        criterion: { type: 'manual' },
      },
    ],
  }
}

describe('Miniforge 4.0 Block V — Education Platform (EducationRuntime, Auto-Grading & Reports)', () => {
  it('migrates legacy projects with default education settings non-destructively', () => {
    const p = makeProject('Edu Legacy Test')
    const migrated = migrateProjectToV4(p)
    expect(migrated.settings.education.enabled).toBe(false)
    expect(migrated.settings.education.showOverlayInPlay).toBe(true)
    expect(Array.isArray(migrated.settings.education.assignments)).toBe(true)
  })

  it('evaluates all 6 criterion types live, tracks hints/events, and computes rubric grades', () => {
    const lab = new LabRuntime()
    lab.startRecording(true)
    const vars: Record<string, unknown> = { score: 0 }
    let ballPos: [number, number, number] = [0, 0, 0]
    const emitted: string[] = []

    const edu = new EducationRuntime({
      getVariables: () => vars,
      getSensorStats: (ch) => lab.getStats(ch),
      getEntityPosition: (name) => (name === 'Ball' ? ballPos : undefined),
      getSceneEntities: () => [
        { id: 'e1', name: 'SensorRig', active: true, components: [{ type: 'labSensor', enabled: true }] },
      ],
      onEvent: (name) => emitted.push(name),
    })

    edu.loadAssignment(makeSampleAssignment(), 'Maria Ivanova')

    // Component criterion passes immediately upon load
    let p = edu.getProgress()!
    expect(p.completedCount).toBe(1)
    expect(p.earnedPoints).toBe(20)
    expect(p.passed).toBe(false)

    // Use a hint
    expect(edu.useHint('t-comp')).toBe('Add labSensor')
    expect(edu.getProgress()!.hintsUsedTotal).toBe(1)

    // Record 5 samples in LabRuntime -> completes sensor task
    for (let i = 0; i < 5; i++) lab.recordSample('angle', 0.2 * i, i * 0.1)
    edu.evaluate()
    expect(edu.getProgress()!.earnedPoints).toBe(40)

    // Variable between [10, 20]
    vars.score = 15
    edu.evaluate()
    expect(edu.getProgress()!.earnedPoints).toBe(60)

    // Event count >= 2
    edu.recordEvent('lab.annotation')
    expect(edu.getProgress()!.earnedPoints).toBe(60)
    edu.recordEvent('lab.annotation')
    expect(edu.getProgress()!.earnedPoints).toBe(75)
    expect(edu.getProgress()!.passed).toBe(true)
    expect(emitted).toContain('edu.assignmentPassed')

    // 3D entity position within radius
    ballPos = [2.1, 1.0, 0.2]
    edu.evaluate()
    expect(edu.getProgress()!.earnedPoints).toBe(90)
    expect(edu.getProgress()!.grade).toBe('excellent')

    // Manual task & custom metric
    edu.reportMetric('confidence', 0.98)
    expect(edu.completeTask('t-manual', 'Verified by script')).toBe(true)
    p = edu.getProgress()!
    expect(p.completedCount).toBe(6)
    expect(p.scorePercent).toBe(100)

    // Export JSON, CSV, and HTML reports
    const json = JSON.parse(edu.exportReportJSON())
    expect(json.studentName).toBe('Maria Ivanova')
    expect(json.scorePercent).toBe(100)
    expect(json.metrics.confidence).toBe(0.98)

    const csv = edu.exportReportCSV()
    expect(csv.split('\n').length).toBe(7)
    expect(csv).toContain('t-manual')

    const html = edu.exportReportHTML()
    expect(html).toContain('Maria Ivanova')
    expect(html).toContain('PASSED')
    expect(html).toContain('Excellent (A)')
  })

  it('statically verifies scene components in Editor via evaluateProjectAssignment and clones templates', () => {
    expect(EDU_ASSIGNMENT_TEMPLATES.length).toBeGreaterThanOrEqual(3)
    const tpl = cloneEduTemplate('tpl-3d-scene-basics')!
    expect(tpl.tasks.length).toBe(4)

    const project = makeProject('Student 3D Scene')
    project.scenes[0].entities.push({
      id: 'ent-light',
      name: 'Sun Light',
      parent: null,
      active: true,
      transform: { position: [0, 5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      components: [{ type: 'light', kind: 'directional', color: '#ffffff', intensity: 1.5 }],
      properties: {},
    })
    project.scenes[0].entities.push({
      id: 'ent-ui',
      name: 'HUD Panel',
      parent: null,
      active: true,
      transform: { position: [0, 1.5, 0], rotation: [0, 0, 0], scale: [2, 1, 0.05] },
      components: [{ type: 'worldUI', sourceType: 'uiScreen', uiScreenId: 'playing' }],
      properties: {},
    })

    const report = evaluateProjectAssignment(project, tpl, 'Ivan')
    expect(report.studentName).toBe('Ivan')
    // Both 'light' (present in default project) and 'worldUI' (added above) should pass statically
    const compTasks = report.tasks.filter((t) => t.criterion.type === 'component')
    expect(compTasks.every((t) => t.completed)).toBe(true)
    expect(computeRubricGrade(92, 70)).toBe('excellent')
    expect(computeRubricGrade(78, 70)).toBe('good')
    expect(computeRubricGrade(70, 70)).toBe('satisfactory')
    expect(computeRubricGrade(50, 70)).toBe('needsWork')
  })

  it('enforces EduAssignment.timeLimitSec countdown, emits timeExpired, and freezes task completion', () => {
    const timed: EduAssignment = {
      id: 'timed-lab',
      title: 'Timed Lab',
      subject: 'Physics',
      difficulty: 'beginner',
      description: 'Complete before the timer runs out.',
      passingScorePercent: 100,
      timeLimitSec: 10,
      tasks: [
        {
          id: 't1',
          title: 'Record reading',
          description: 'Complete manually',
          points: 10,
          criterion: { type: 'manual' },
        },
      ],
    }

    const edu = new EducationRuntime()
    edu.loadAssignment(timed)

    let expiredPayload: unknown = null
    edu.on('timeExpired', (p) => {
      expiredPayload = p
    })

    expect(edu.isTimeExpired()).toBe(false)
    expect(edu.getRemainingTimeSec()).toBe(10)

    edu.step(4)
    expect(edu.getRemainingTimeSec()).toBeCloseTo(6, 5)
    expect(edu.isTimeExpired()).toBe(false)
    expect(edu.getProgress()!.remainingSec).toBeCloseTo(6, 5)

    edu.step(6.5)
    expect(edu.isTimeExpired()).toBe(true)
    expect(edu.getRemainingTimeSec()).toBe(0)
    expect(expiredPayload).not.toBeNull()
    expect(edu.getProgress()!.timeExpired).toBe(true)

    // Once expired, completing tasks is frozen
    expect(edu.completeTask('t1')).toBe(false)
    expect(edu.getProgress()!.completedCount).toBe(0)

    // Reset restores timer
    edu.reset()
    expect(edu.isTimeExpired()).toBe(false)
    expect(edu.getRemainingTimeSec()).toBe(10)
    expect(edu.completeTask('t1')).toBe(true)
  })
})
