import { describe, expect, it } from 'vitest'
import { makeProject, migrateProjectToV4, validateProject } from '../../project-schema/src'
import { evaluateProjectAssignment } from './education'
import { LabRuntime } from './lab'
import {
  CollabSession,
  applyEntityDelta,
  computeEntityDelta,
  addReplyToComment,
  createSceneComment,
  diffProjects,
} from './collab'
import {
  exportContentPackBundle,
  filterCurriculumLabs,
  getBuiltinContentPacks,
  importContentPackBundle,
  instantiateCurriculumLab,
  listCurriculumBlueprints,
  openLabFromPack,
  verifyContentPackBundle,
} from './contentPacks'

describe('Miniforge 4.0 Block VIII — Collaboration & Educational Content Packs (Physics & Chemistry 7-11)', () => {
  it('provides curated Physics & Chemistry 7-11 content packs covering every grade 7..11 with valid 3D projects', () => {
    const packs = getBuiltinContentPacks()
    expect(packs.length).toBe(2)
    expect(packs.every((p) => verifyContentPackBundle(p))).toBe(true)

    const allLabs = listCurriculumBlueprints()
    expect(allLabs.length).toBe(10)

    const physicsLabs = filterCurriculumLabs(packs, { subject: 'physics' })
    const chemLabs = filterCurriculumLabs(packs, { subject: 'chemistry' })
    expect(physicsLabs.length).toBe(5)
    expect(chemLabs.length).toBe(5)

    // Every grade 7..11 must be covered in both Physics and Chemistry
    for (const grade of [7, 8, 9, 10, 11] as const) {
      expect(filterCurriculumLabs(packs, { subject: 'physics', grade }).length).toBeGreaterThanOrEqual(1)
      expect(filterCurriculumLabs(packs, { subject: 'chemistry', grade }).length).toBeGreaterThanOrEqual(1)
    }

    // Instantiate every single lab and verify it passes full schema validation + has labSensor, worldUI, and active assignment
    for (const meta of allLabs) {
      const proj = instantiateCurriculumLab(meta.id)
      expect(proj).not.toBeNull()
      expect(() => validateProject(proj!)).not.toThrow()
      expect(proj!.settings.lab?.enabled).toBe(true)
      expect(proj!.settings.education?.enabled).toBe(true)
      expect(proj!.settings.education?.assignments.length).toBe(1)

      const entities = proj!.scenes[0].entities
      const sensorComp = entities.flatMap((e) => e.components).find((c) => c.type === 'labSensor')
      const worldUiComp = entities.flatMap((e) => e.components).find((c) => c.type === 'worldUI')
      expect(sensorComp).toBeDefined()
      expect(typeof sensorComp?.channel).toBe('string')
      expect(worldUiComp).toBeDefined()
      expect(worldUiComp?.sourceType).toBe('html')

      // Running LabRuntime with project.settings.lab must record real telemetry on every required sensor channel
      const lab = new LabRuntime({ settings: proj!.settings.lab })
      for (let i = 0; i < 600; i++) lab.stepFixed(1 / 60) // 10 seconds of experiment
      const assign0 = proj!.settings.education!.assignments[0]
      for (const t of assign0.tasks) {
        if (t.criterion.type === 'sensor' && t.criterion.channelId) {
          const stats = lab.getStats(t.criterion.channelId)
          expect(stats.count).toBeGreaterThanOrEqual(25)
          if (t.criterion.sensorMetric === 'max' && typeof t.criterion.target === 'number') {
            expect(stats.max!).toBeGreaterThanOrEqual(t.criterion.target)
          }
        }
      }
      lab.dispose()

      // Static component criteria in each lab's assignment must pass out of the box
      const assign = proj!.settings.education.assignments[0]
      const rep = evaluateProjectAssignment(proj!, assign, 'Test Student')
      const compTasks = rep.tasks.filter((t) => t.criterion.type === 'component')
      expect(compTasks.length).toBeGreaterThanOrEqual(1)
      expect(compTasks.every((t) => t.completed)).toBe(true)
    }
  })

  it('exports & imports signed .mfpack.json bundles with embedded 3D projects and detects tampering', () => {
    const [physPack] = getBuiltinContentPacks()
    const bundled = exportContentPackBundle(physPack)
    expect(verifyContentPackBundle(bundled)).toBe(true)
    expect(bundled.labs.every((l) => Boolean(l.projectTemplate))).toBe(true)

    const imported = importContentPackBundle(JSON.stringify(bundled))
    expect(imported.ok).toBe(true)
    expect(imported.checksumMatch).toBe(true)
    const opened = openLabFromPack(imported.pack!.labs[0])
    expect(opened?.name).toBe(bundled.labs[0].title)

    // Tamper detection
    const tampered = { ...bundled, title: 'Modified Pack' }
    const tamperedRes = importContentPackBundle(tampered)
    expect(tamperedRes.ok).toBe(true)
    expect(tamperedRes.checksumMatch).toBe(false)
  })

  it('supports scene comments, replies, structural project diff, and CollabSession lifecycle', () => {
    const base = migrateProjectToV4(makeProject('Base Lab'))
    const modified = migrateProjectToV4(makeProject('Base Lab'))
    modified.scenes[0].id = base.scenes[0].id
    modified.scenes[0].entities = JSON.parse(JSON.stringify(base.scenes[0].entities))
    modified.scenes[0].entities.push({
      id: 'ent-extra',
      name: 'New Sensor',
      parent: null,
      active: true,
      transform: { position: [1, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      components: [{ type: 'labSensor', enabled: true, sensorType: 'angle', channelId: 'angle', label: 'Angle', unit: 'rad' }],
      properties: {},
    })

    const diff = diffProjects(base, modified)
    expect(diff.addedEntities.length).toBe(1)
    expect(diff.addedEntities[0].entityName).toBe('New Sensor')
    expect(diff.totalChanges).toBeGreaterThanOrEqual(1)

    const cmt = createSceneComment({
      sceneId: base.scenes[0].id,
      entityId: 'ent-extra',
      entityName: 'New Sensor',
      authorName: 'Prof. Ivanov',
      authorRole: 'teacher',
      text: 'Check sensor placement on the pendulum bob.',
    })
    const replied = addReplyToComment(cmt, 'Student Anna', 'Fixed!')
    expect(replied.replies.length).toBe(1)
    expect(replied.replies[0].text).toBe('Fixed!')

    const session = new CollabSession({ roomId: 'test-room', name: 'Prof. Ivanov', role: 'teacher' })
    session.connect()
    expect(session.isConnected()).toBe(true)
    expect(session.getPeers().length).toBe(1)
    session.broadcastPresence(base.scenes[0].id, 'ent-extra')
    session.disconnect()
    expect(session.isConnected()).toBe(false)
  })

  it('computes and applies entity-level deltas and syncs them across CollabSession peers', () => {
    const base = migrateProjectToV4(makeProject('Delta Lab'))
    const sceneId = base.scenes[0].id
    base.scenes[0].entities.push(
      {
        id: 'ent-base-1',
        name: 'Table',
        parent: null,
        active: true,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        components: [],
        properties: {},
      },
      {
        id: 'ent-base-2',
        name: 'Temp Marker',
        parent: null,
        active: true,
        transform: { position: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        components: [],
        properties: {},
      },
    )
    const edited = structuredClone(base)
    expect(computeEntityDelta(base, edited, sceneId)).toBeNull()

    // Modify existing entity, add a new one, and remove another if present
    const first = edited.scenes[0].entities[0]
    first.transform.position = [4, 5, 6]
    edited.scenes[0].entities.push({
      id: 'ent-delta-new',
      name: 'Beaker',
      parent: null,
      active: true,
      transform: { position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      components: [],
      properties: {},
    })
    const removedId = edited.scenes[0].entities.length > 2 ? edited.scenes[0].entities.splice(1, 1)[0].id : null

    const delta = computeEntityDelta(base, edited, sceneId)
    expect(delta).not.toBeNull()
    expect(delta!.upserted.map((e) => e.id)).toContain(first.id)
    expect(delta!.upserted.map((e) => e.id)).toContain('ent-delta-new')
    if (removedId) expect(delta!.removedIds).toContain(removedId)

    // Test live two-peer sync via mock BroadcastChannel
    const channels = new Map<string, Set<{ onmessage: ((ev: { data: any }) => void) | null }>>()
    const OrigBC = (globalThis as any).BroadcastChannel
    class MockBC {
      onmessage: ((ev: { data: any }) => void) | null = null
      constructor(public name: string) {
        let set = channels.get(name)
        if (!set) {
          set = new Set()
          channels.set(name, set)
        }
        set.add(this)
      }
      postMessage(data: any) {
        for (const peer of channels.get(this.name) ?? []) {
          if (peer !== this) peer.onmessage?.({ data })
        }
      }
      close() {
        channels.get(this.name)?.delete(this)
      }
    }
    ;(globalThis as any).BroadcastChannel = MockBC

    try {
      let peerBProject = structuredClone(base)
      let peerASawPeers = 0
      const peerA = new CollabSession({
        roomId: 'delta-room',
        name: 'Teacher',
        role: 'teacher',
        onPeersChange: (list) => {
          peerASawPeers = list.length
        },
      })
      const peerB = new CollabSession({
        roomId: 'delta-room',
        name: 'Student',
        role: 'student',
        onRemoteEntityDelta: (incoming) => {
          peerBProject = applyEntityDelta(peerBProject, incoming)
        },
      })
      peerA.connect()
      peerB.connect()
      expect(peerASawPeers).toBe(2)
      expect(peerB.getPeers().length).toBe(2)

      peerA.broadcastEntityDelta(delta!)
      const syncedFirst = peerBProject.scenes[0].entities.find((e) => e.id === first.id)
      expect(syncedFirst?.transform.position).toEqual([4, 5, 6])
      expect(peerBProject.scenes[0].entities.some((e) => e.id === 'ent-delta-new')).toBe(true)
      if (removedId) {
        expect(peerBProject.scenes[0].entities.some((e) => e.id === removedId)).toBe(false)
      }

      peerA.disconnect()
      peerB.disconnect()
    } finally {
      ;(globalThis as any).BroadcastChannel = OrigBC
    }
  })
})
