import type { Entity, Project, SceneComment } from '../../../project-schema/src'

export type CollabRole = 'teacher' | 'student' | 'reviewer'

export interface CollabPeer {
  peerId: string
  name: string
  role: CollabRole
  color: string
  activeSceneId?: string
  selectedEntityId?: string | null
  lastSeenAt: number
}

export interface ProjectEntityChange {
  sceneId: string
  sceneName: string
  entityId: string
  entityName: string
  fields: string[]
}

export interface ProjectSnapshotDiff {
  addedEntities: Array<{ sceneId: string; sceneName: string; entityId: string; entityName: string }>
  removedEntities: Array<{ sceneId: string; sceneName: string; entityId: string; entityName: string }>
  modifiedEntities: ProjectEntityChange[]
  addedAssets: Array<{ id: string; name: string; type: string }>
  removedAssets: Array<{ id: string; name: string; type: string }>
  settingsChanged: string[]
  totalChanges: number
}

export interface CollabEntityDelta {
  sceneId: string
  upserted: Entity[]
  removedIds: string[]
}

export type CollabWireMessage =
  | { type: 'presence'; peer: CollabPeer }
  | { type: 'presence.query'; peerId: string }
  | { type: 'leave'; peerId: string }
  | { type: 'comment.add'; peerId: string; comment: SceneComment }
  | { type: 'comment.resolve'; peerId: string; commentId: string; resolved: boolean }
  | { type: 'entity.delta'; peerId: string; authorName: string; delta: CollabEntityDelta; sentAt: string }
  | { type: 'project.sync'; peerId: string; authorName: string; project: Project; sentAt: string }
