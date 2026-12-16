import type { Entity, Project, SceneComment, SceneCommentReply } from '../../../project-schema/src'
import type { CollabEntityDelta, CollabPeer, CollabRole, CollabWireMessage, ProjectSnapshotDiff } from './types'

export * from './types'

const PEER_COLORS = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6', '#fb7185']

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createSceneComment(input: {
  sceneId: string
  entityId?: string
  entityName?: string
  authorName: string
  authorRole?: CollabRole
  text: string
}): SceneComment {
  return {
    id: uid('cmt'),
    sceneId: input.sceneId,
    entityId: input.entityId,
    entityName: input.entityName,
    authorName: input.authorName.trim() || 'Reviewer',
    authorRole: input.authorRole ?? 'teacher',
    text: input.text.trim(),
    createdAt: new Date().toISOString(),
    resolved: false,
    replies: [],
  }
}

export function addReplyToComment(comment: SceneComment, authorName: string, text: string): SceneComment {
  const reply: SceneCommentReply = {
    id: uid('rep'),
    authorName: authorName.trim() || 'User',
    text: text.trim(),
    createdAt: new Date().toISOString(),
  }
  return {
    ...comment,
    replies: [...(comment.replies || []), reply],
  }
}

/**
 * Computes a structural diff between two Miniforge projects (entities, components, transforms, assets, settings).
 */
export function diffProjects(base: Project, current: Project): ProjectSnapshotDiff {
  const addedEntities: ProjectSnapshotDiff['addedEntities'] = []
  const removedEntities: ProjectSnapshotDiff['removedEntities'] = []
  const modifiedEntities: ProjectSnapshotDiff['modifiedEntities'] = []

  const baseScenes = new Map(base.scenes.map((s) => [s.id, s]))
  const currScenes = new Map(current.scenes.map((s) => [s.id, s]))

  for (const [sceneId, currScene] of currScenes) {
    const baseScene = baseScenes.get(sceneId)
    const baseEnts = new Map((baseScene?.entities || []).map((e) => [e.id, e]))
    const currEnts = new Map(currScene.entities.map((e) => [e.id, e]))

    for (const [entId, ent] of currEnts) {
      const prev = baseEnts.get(entId)
      if (!prev) {
        addedEntities.push({ sceneId, sceneName: currScene.name, entityId: entId, entityName: ent.name })
      } else {
        const fields: string[] = []
        if (prev.name !== ent.name) fields.push('name')
        if (prev.active !== ent.active) fields.push('active')
        if (JSON.stringify(prev.transform) !== JSON.stringify(ent.transform)) fields.push('transform')
        if (JSON.stringify(prev.components) !== JSON.stringify(ent.components)) fields.push('components')
        if (JSON.stringify(prev.properties) !== JSON.stringify(ent.properties)) fields.push('properties')
        if (fields.length > 0) {
          modifiedEntities.push({ sceneId, sceneName: currScene.name, entityId: entId, entityName: ent.name, fields })
        }
      }
    }

    for (const [entId, prev] of baseEnts) {
      if (!currEnts.has(entId)) {
        removedEntities.push({ sceneId, sceneName: baseScene?.name || sceneId, entityId: entId, entityName: prev.name })
      }
    }
  }

  for (const [sceneId, baseScene] of baseScenes) {
    if (!currScenes.has(sceneId)) {
      for (const prev of baseScene.entities) {
        removedEntities.push({ sceneId, sceneName: baseScene.name, entityId: prev.id, entityName: prev.name })
      }
    }
  }

  const baseAssets = new Map(base.assets.map((a) => [a.id, a]))
  const currAssets = new Map(current.assets.map((a) => [a.id, a]))
  const addedAssets = current.assets
    .filter((a) => !baseAssets.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, type: a.type }))
  const removedAssets = base.assets
    .filter((a) => !currAssets.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, type: a.type }))

  const settingsChanged: string[] = []
  const settingKeys = new Set([
    ...Object.keys(base.settings || {}),
    ...Object.keys(current.settings || {}),
  ])
  for (const k of settingKeys) {
    if (k === 'collaboration') continue
    if (JSON.stringify(base.settings?.[k]) !== JSON.stringify(current.settings?.[k])) {
      settingsChanged.push(k)
    }
  }

  return {
    addedEntities,
    removedEntities,
    modifiedEntities,
    addedAssets,
    removedAssets,
    settingsChanged,
    totalChanges:
      addedEntities.length +
      removedEntities.length +
      modifiedEntities.length +
      addedAssets.length +
      removedAssets.length +
      settingsChanged.length,
  }
}

/**
 * Computes an entity-level delta between two project snapshots for a single scene.
 * Returns null if no entities were added, modified, or removed.
 */
export function computeEntityDelta(
  prev: Project,
  next: Project,
  sceneId?: string,
): CollabEntityDelta | null {
  const targetSceneId = sceneId || next.activeScene || next.scenes[0]?.id
  if (!targetSceneId) return null
  const prevScene = prev.scenes.find((s) => s.id === targetSceneId)
  const nextScene = next.scenes.find((s) => s.id === targetSceneId)
  if (!nextScene) return null

  const prevMap = new Map<string, Entity>((prevScene?.entities ?? []).map((e) => [e.id, e]))
  const nextMap = new Map<string, Entity>(nextScene.entities.map((e) => [e.id, e]))

  const upserted: Entity[] = []
  for (const [id, ent] of nextMap) {
    const old = prevMap.get(id)
    if (!old || JSON.stringify(old) !== JSON.stringify(ent)) {
      upserted.push(structuredClone(ent))
    }
  }

  const removedIds: string[] = []
  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) removedIds.push(id)
  }

  if (upserted.length === 0 && removedIds.length === 0) return null
  return { sceneId: targetSceneId, upserted, removedIds }
}

/**
 * Applies a remote entity-level delta immutably onto a project snapshot.
 */
export function applyEntityDelta(project: Project, delta: CollabEntityDelta): Project {
  const next = structuredClone(project)
  const scene = next.scenes.find((s) => s.id === delta.sceneId)
  if (!scene) return next

  if (delta.removedIds.length > 0) {
    const removeSet = new Set(delta.removedIds)
    scene.entities = scene.entities.filter((e) => !removeSet.has(e.id))
  }

  for (const incoming of delta.upserted) {
    const idx = scene.entities.findIndex((e) => e.id === incoming.id)
    if (idx >= 0) {
      scene.entities[idx] = structuredClone(incoming)
    } else {
      scene.entities.push(structuredClone(incoming))
    }
  }
  return next
}

export interface CollabSessionOptions {
  roomId: string
  name: string
  role?: CollabRole
  relayUrl?: string
  onPeersChange?: (peers: CollabPeer[]) => void
  onRemoteComment?: (comment: SceneComment) => void
  onRemoteEntityDelta?: (delta: CollabEntityDelta, authorName: string) => void
  onRemoteProjectSync?: (project: Project, authorName: string) => void
}

/**
 * Local-first & LAN-ready collaborative editing session.
 * Uses BroadcastChannel for instant multi-tab / multi-window classroom sync and optional WebSocket relay for LAN rooms.
 */
export class CollabSession {
  readonly peerId: string
  readonly roomId: string
  private peer: CollabPeer
  private peers = new Map<string, CollabPeer>()
  private channel: BroadcastChannel | null = null
  private ws: WebSocket | null = null
  private opts: CollabSessionOptions
  private connected = false
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null

  constructor(opts: CollabSessionOptions) {
    this.opts = opts
    this.roomId = opts.roomId.trim() || 'default-room'
    this.peerId = uid('peer')
    const colorIdx = this.peerId.charCodeAt(this.peerId.length - 1) % PEER_COLORS.length
    this.peer = {
      peerId: this.peerId,
      name: opts.name.trim() || 'Collaborator',
      role: opts.role ?? 'teacher',
      color: PEER_COLORS[colorIdx],
      lastSeenAt: Date.now(),
    }
  }

  connect(): void {
    if (this.connected) return
    this.connected = true
    this.peers.set(this.peerId, { ...this.peer, lastSeenAt: Date.now() })

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(`miniforge-collab:${this.roomId}`)
        this.channel.onmessage = (ev: MessageEvent) => {
          this.handleWireMessage(ev.data as CollabWireMessage)
        }
      } catch {
        this.channel = null
      }
    }

    if (this.opts.relayUrl && typeof WebSocket !== 'undefined') {
      try {
        const ws = new WebSocket(this.opts.relayUrl)
        ws.onopen = () => this.broadcastPresence()
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as CollabWireMessage
            this.handleWireMessage(msg)
          } catch {
            // ignore non-JSON frames
          }
        }
        this.ws = ws
      } catch {
        this.ws = null
      }
    }

    this.broadcastPresence()
    this.send({ type: 'presence.query', peerId: this.peerId })
    if (typeof setInterval === 'function') {
      this.heartbeatTimer = setInterval(() => {
        if (this.connected) this.broadcastPresence()
      }, 20_000)
    }
    this.opts.onPeersChange?.(this.getPeers())
  }

  private send(msg: CollabWireMessage): void {
    if (!this.connected) return
    try {
      this.channel?.postMessage(msg)
    } catch {
      // channel closed
    }
    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify(msg))
      } catch {
        // socket closed
      }
    }
  }

  private handleWireMessage(msg: CollabWireMessage): void {
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'presence' && msg.peer && msg.peer.peerId !== this.peerId) {
      this.peers.set(msg.peer.peerId, { ...msg.peer, lastSeenAt: Date.now() })
      this.opts.onPeersChange?.(this.getPeers())
    } else if (msg.type === 'leave' && msg.peerId !== this.peerId) {
      this.peers.delete(msg.peerId)
      this.opts.onPeersChange?.(this.getPeers())
    } else if (msg.type === 'comment.add' && msg.peerId !== this.peerId) {
      this.opts.onRemoteComment?.(msg.comment)
    } else if (msg.type === 'presence.query' && msg.peerId !== this.peerId) {
      this.broadcastPresence()
    } else if (msg.type === 'entity.delta' && msg.peerId !== this.peerId) {
      this.opts.onRemoteEntityDelta?.(msg.delta, msg.authorName)
    } else if (msg.type === 'project.sync' && msg.peerId !== this.peerId) {
      this.opts.onRemoteProjectSync?.(msg.project, msg.authorName)
    }
  }

  broadcastPresence(activeSceneId?: string, selectedEntityId?: string | null): void {
    this.peer = {
      ...this.peer,
      ...(activeSceneId !== undefined ? { activeSceneId } : {}),
      ...(selectedEntityId !== undefined ? { selectedEntityId } : {}),
      lastSeenAt: Date.now(),
    }
    this.peers.set(this.peerId, { ...this.peer })
    this.send({ type: 'presence', peer: this.peer })
  }

  broadcastComment(comment: SceneComment): void {
    this.send({ type: 'comment.add', peerId: this.peerId, comment })
  }

  broadcastEntityDelta(delta: CollabEntityDelta): void {
    this.send({
      type: 'entity.delta',
      peerId: this.peerId,
      authorName: this.peer.name,
      delta,
      sentAt: new Date().toISOString(),
    })
  }

  broadcastProjectSync(project: Project): void {
    this.send({
      type: 'project.sync',
      peerId: this.peerId,
      authorName: this.peer.name,
      project,
      sentAt: new Date().toISOString(),
    })
  }

  getPeers(): CollabPeer[] {
    const cutoff = Date.now() - 60_000
    for (const [id, p] of this.peers) {
      if (id !== this.peerId && p.lastSeenAt < cutoff) this.peers.delete(id)
    }
    return [...this.peers.values()]
  }

  isConnected(): boolean {
    return this.connected
  }

  disconnect(): void {
    if (!this.connected) return
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.send({ type: 'leave', peerId: this.peerId })
    this.connected = false
    try {
      this.channel?.close()
    } catch {
      // ignore
    }
    try {
      this.ws?.close()
    } catch {
      // ignore
    }
    this.channel = null
    this.ws = null
    this.peers.clear()
  }
}
