import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_COLLABORATION_SETTINGS,
  migrateProjectToV4,
  type Project,
  type SceneComment,
} from '../../../packages/project-schema/src'
import {
  CollabSession,
  addReplyToComment,
  createSceneComment,
  diffProjects,
  exportContentPackBundle,
  filterCurriculumLabs,
  getBuiltinContentPacks,
  importContentPackBundle,
  openLabFromPack,
  type CollabPeer,
  type CollabRole,
  type EduContentPack,
  type EduSubject,
  type ProjectSnapshotDiff,
  type SchoolGrade,
} from '../../../packages/runtime/src'

interface CollabPacksModalProps {
  project: Project
  selectedEntityId?: string | null
  initialTab?: ModalTab
  collabSession?: CollabSession | null
  collabConnected?: boolean
  collabPeers?: CollabPeer[]
  onConnectCollab?: (opts: { roomId: string; displayName: string; role: CollabRole; relayUrl: string }) => void
  onDisconnectCollab?: () => void
  onPatchProject: (fn: (draft: Project) => void, label?: string) => void
  onLoadProject: (nextProject: Project, notice: string) => void
  onClose: () => void
  onNotify?: (msg: string) => void
}

type ModalTab = 'packs' | 'collab' | 'diff'

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const CollabPacksModal: React.FC<CollabPacksModalProps> = ({
  project,
  selectedEntityId,
  initialTab,
  collabSession,
  collabConnected,
  collabPeers,
  onConnectCollab,
  onDisconnectCollab,
  onPatchProject,
  onLoadProject,
  onClose,
  onNotify,
}) => {
  const migrated = useMemo(() => migrateProjectToV4(project), [project])
  const collabCfg = {
    ...DEFAULT_COLLABORATION_SETTINGS,
    ...(migrated.settings.collaboration || {}),
  }
  const activeScene = migrated.scenes.find((s) => s.id === migrated.activeScene) || migrated.scenes[0]
  const selectedEntity = activeScene?.entities.find((e) => e.id === selectedEntityId) || null

  const [tab, setTab] = useState<ModalTab>(initialTab ?? 'packs')
  const [statusMsg, setStatusMsg] = useState('')

  // --- Content Packs state ---
  const [packs, setPacks] = useState<EduContentPack[]>(() => getBuiltinContentPacks())
  const [subjectFilter, setSubjectFilter] = useState<EduSubject | 'all'>('all')
  const [gradeFilter, setGradeFilter] = useState<SchoolGrade | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const packInputRef = useRef<HTMLInputElement | null>(null)

  const filteredLabs = useMemo(
    () => filterCurriculumLabs(packs, { subject: subjectFilter, grade: gradeFilter, query: searchQuery }),
    [packs, subjectFilter, gradeFilter, searchQuery],
  )

  // --- Live Collaboration & Comments state ---
  const [roomId, setRoomId] = useState(collabCfg.roomId || `lab-${project.id.slice(0, 6)}`)
  const [displayName, setDisplayName] = useState(collabCfg.displayName || 'Преподаватель')
  const [role, setRole] = useState<CollabRole>(collabCfg.role || 'teacher')
  const [relayUrl, setRelayUrl] = useState(collabCfg.relayUrl || '')
  const [localConnected, setLocalConnected] = useState(false)
  const [localPeers, setLocalPeers] = useState<CollabPeer[]>([])
  const [commentText, setCommentText] = useState('')
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const localSessionRef = useRef<CollabSession | null>(null)
  const managedExternally = Boolean(onConnectCollab && onDisconnectCollab)
  const connected = managedExternally ? Boolean(collabConnected) : localConnected
  const peers = managedExternally ? (collabPeers ?? []) : localPeers
  const activeSession = managedExternally ? (collabSession ?? null) : localSessionRef.current

  // --- Diff state ---
  const [baselineProject, setBaselineProject] = useState<Project | null>(null)
  const [baselineLabel, setBaselineLabel] = useState<string>('')
  const diffFileRef = useRef<HTMLInputElement | null>(null)

  const diffResult: ProjectSnapshotDiff | null = useMemo(
    () => (baselineProject ? diffProjects(baselineProject, project) : null),
    [baselineProject, project],
  )

  useEffect(() => {
    return () => {
      if (!managedExternally) {
        localSessionRef.current?.disconnect()
        localSessionRef.current = null
      }
    }
  }, [managedExternally])

  const flash = (msg: string) => {
    setStatusMsg(msg)
    onNotify?.(msg)
  }

  const handleToggleCollab = () => {
    if (managedExternally) {
      if (connected) {
        onDisconnectCollab?.()
        flash('Disconnected from collaboration room.')
      } else {
        onConnectCollab?.({ roomId, displayName, role, relayUrl })
        flash(`Joined room "${roomId}" (${relayUrl ? 'BroadcastChannel + WS' : 'Local Multi-Tab'}).`)
      }
      return
    }
    if (connected) {
      localSessionRef.current?.disconnect()
      localSessionRef.current = null
      setLocalConnected(false)
      setLocalPeers([])
      flash('Disconnected from collaboration room.')
      return
    }
    const session = new CollabSession({
      roomId,
      name: displayName,
      role,
      relayUrl: relayUrl.trim() || undefined,
      onPeersChange: (list) => setLocalPeers(list),
      onRemoteComment: (remoteCmt) => {
        onPatchProject((draft) => {
          const cur = draft.settings.collaboration || { ...DEFAULT_COLLABORATION_SETTINGS, comments: [] }
          if (!cur.comments.some((c: SceneComment) => c.id === remoteCmt.id)) {
            cur.comments = [remoteCmt, ...cur.comments]
          }
          draft.settings.collaboration = cur
        }, 'Receive Remote Comment')
      },
      onRemoteProjectSync: (remoteProj, author) => {
        onLoadProject(migrateProjectToV4(remoteProj), `Synced project update from ${author}`)
      },
    })
    session.connect()
    session.broadcastPresence(activeScene?.id, selectedEntityId)
    localSessionRef.current = session
    setLocalConnected(true)
    setLocalPeers(session.getPeers())
    onPatchProject((draft) => {
      draft.settings.collaboration = {
        ...DEFAULT_COLLABORATION_SETTINGS,
        ...(draft.settings.collaboration || {}),
        roomId,
        displayName,
        role,
        relayUrl,
      }
    }, 'Update Collaboration Room')
    flash(`Joined room "${roomId}" (${relayUrl ? 'BroadcastChannel + WS' : 'Local Multi-Tab'}).`)
  }

  const handleAddComment = () => {
    if (!commentText.trim() || !activeScene) return
    const cmt = createSceneComment({
      sceneId: activeScene.id,
      entityId: selectedEntity?.id,
      entityName: selectedEntity?.name,
      authorName: displayName,
      authorRole: role,
      text: commentText,
    })
    onPatchProject((draft) => {
      const cur = draft.settings.collaboration || { ...DEFAULT_COLLABORATION_SETTINGS, comments: [] }
      cur.comments = [cmt, ...(cur.comments || [])]
      draft.settings.collaboration = cur
    }, 'Add Scene Comment')
    activeSession?.broadcastComment(cmt)
    setCommentText('')
    flash('Comment added to scene.')
  }

  const handleToggleResolve = (commentId: string) => {
    onPatchProject((draft) => {
      const cur = draft.settings.collaboration
      if (!cur?.comments) return
      cur.comments = cur.comments.map((c: SceneComment) =>
        c.id === commentId
          ? { ...c, resolved: !c.resolved, resolvedAt: !c.resolved ? new Date().toISOString() : undefined }
          : c,
      )
    }, 'Resolve Comment')
  }

  const handleReply = (commentId: string) => {
    const txt = (replyDrafts[commentId] || '').trim()
    if (!txt) return
    onPatchProject((draft) => {
      const cur = draft.settings.collaboration
      if (!cur?.comments) return
      cur.comments = cur.comments.map((c: SceneComment) =>
        c.id === commentId ? addReplyToComment(c, displayName, txt) : c,
      )
    }, 'Reply to Comment')
    setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }))
  }

  const handleImportPack = async (file: File) => {
    const txt = await file.text()
    const res = importContentPackBundle(txt)
    if (!res.ok || !res.pack) {
      flash(res.error || 'Failed to import content pack.')
      return
    }
    setPacks((prev) => [res.pack!, ...prev.filter((p) => p.id !== res.pack!.id)])
    flash(`Imported pack "${res.pack.title}" (${res.pack.labs.length} labs · ${res.checksumMatch ? 'verified' : 'checksum warning'}).`)
  }

  const handleLoadDiffBaseline = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { project?: Project; scenes?: Project['scenes'] }
      const candidate = parsed.project && parsed.project.scenes ? parsed.project : (parsed as unknown as Project)
      if (!candidate?.scenes) {
        flash('File does not contain a valid Miniforge project.')
        return
      }
      setBaselineProject(candidate)
      setBaselineLabel(file.name)
      flash(`Comparing current project against ${file.name}.`)
    } catch {
      flash('Invalid JSON file for diff baseline.')
    }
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
          width: 'min(1120px, 96vw)',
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
            background: 'linear-gradient(90deg, rgba(14,165,233,0.16), rgba(168,85,247,0.12))',
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
              Collaboration &amp; Educational Content Packs — Miniforge 4.0
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>
              Физика и Химия 7–11 классы (10 готовых 3D/VR лабораторий) · .mfpack.json · Live Room · Scene Comments · Project Diff
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ padding: '5px 10px', borderRadius: 6 }}>
            Close
          </button>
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
            alignItems: 'center',
          }}
        >
          {(
            [
              ['packs', '1. Физика и Химия (7–11 кл.)'],
              ['collab', `2. Совместная работа и комментарии (${collabCfg.comments.length})`],
              ['diff', '3. Сравнение версий (Diff)'],
            ] as [ModalTab, string][]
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
                border: `1px solid ${tab === id ? '#38bdf8' : '#334155'}`,
                background: tab === id ? 'rgba(56,189,248,0.18)' : '#1e293b',
                color: tab === id ? '#bae6fd' : '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
          {statusMsg && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#38bdf8' }}>{statusMsg}</span>}
        </div>

        {/* Body */}
        <div style={{ padding: 18, overflowY: 'auto', flex: 1 }}>
          {/* TAB 1: PHYSICS & CHEMISTRY CONTENT PACKS (GRADES 7-11) */}
          {tab === 'packs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Filters & Pack Export/Import Bar */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value as EduSubject | 'all')}
                  style={{ padding: '6px 10px', borderRadius: 6 }}
                >
                  <option value="all">Все предметы (Физика + Химия)</option>
                  <option value="physics">Физика (7–11 класс)</option>
                  <option value="chemistry">Химия (7–11 класс)</option>
                </select>
                <select
                  value={String(gradeFilter)}
                  onChange={(e) => setGradeFilter(e.target.value === 'all' ? 'all' : (Number(e.target.value) as SchoolGrade))}
                  style={{ padding: '6px 10px', borderRadius: 6 }}
                >
                  <option value="all">Все классы (7–11)</option>
                  <option value="7">7 класс</option>
                  <option value="8">8 класс</option>
                  <option value="9">9 класс</option>
                  <option value="10">10 класс</option>
                  <option value="11">11 класс</option>
                </select>
                <input
                  placeholder="Поиск по теме, формуле или ключевому слову..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ flex: 1, minWidth: 220, padding: '6px 10px', borderRadius: 6 }}
                />
                <button
                  type="button"
                  onClick={() => packInputRef.current?.click()}
                  style={{ padding: '6px 10px', borderRadius: 6, background: '#1e293b', color: '#e2e8f0' }}
                >
                  Import .mfpack.json
                </button>
                <input
                  ref={packInputRef}
                  type="file"
                  accept=".json,.mfpack.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void handleImportPack(f)
                    e.target.value = ''
                  }}
                />
              </div>

              {/* Pack Summary Strip (Export offline .mfpack.json) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 10 }}>
                {packs.map((pk) => (
                  <div
                    key={pk.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: '#111c32',
                      border: '1px solid #1e293b',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{pk.title}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        {pk.curriculumStandard || 'Curriculum Pack'} · {pk.labs.length} лаб. работ · v{pk.version}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const bundled = exportContentPackBundle(pk)
                        downloadJson(`${pk.id}.mfpack.json`, bundled)
                        flash(`Exported offline pack "${pk.title}" (${bundled.checksum.slice(0, 8)}).`)
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 6,
                        fontSize: 11,
                        background: '#0284c7',
                        color: '#fff',
                        border: 'none',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Export .mfpack
                    </button>
                  </div>
                ))}
              </div>

              {/* Lab Cards Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
                {filteredLabs.map(({ lab }) => (
                  <div
                    key={lab.id}
                    style={{
                      background: '#111c32',
                      border: '1px solid #1e293b',
                      borderRadius: 10,
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: lab.subject === 'physics' ? 'rgba(56,189,248,0.18)' : 'rgba(16,185,129,0.18)',
                          color: lab.subject === 'physics' ? '#7dd3fc' : '#6ee7b7',
                        }}
                      >
                        {lab.subject === 'physics' ? 'ФИЗИКА' : 'ХИМИЯ'} · {lab.grades.join('–')} кл.
                      </span>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>{lab.durationMin} мин</span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc' }}>{lab.title}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>{lab.summary}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {lab.formulas.slice(0, 2).map((f, i) => (
                        <code
                          key={i}
                          style={{
                            fontSize: 11,
                            color: '#38bdf8',
                            background: '#0f172a',
                            padding: '3px 6px',
                            borderRadius: 5,
                            border: '1px solid #1e293b',
                          }}
                        >
                          {f}
                        </code>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextProj = openLabFromPack(lab)
                        if (!nextProj) return
                        onLoadProject(nextProj, `Loaded 3D lab "${lab.title}" — press Play to start experiment & auto-grading!`)
                        onClose()
                      }}
                      style={{
                        marginTop: 'auto',
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: '#059669',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 600,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Open 3D Lab in Editor
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: LIVE COLLABORATION & SCENE COMMENTS */}
          {tab === 'collab' && (
            <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Live Collaboration Room</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <input placeholder="Room ID" value={roomId} onChange={(e) => setRoomId(e.target.value)} disabled={connected} />
                    <input placeholder="Your Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} disabled={connected} />
                    <select value={role} onChange={(e) => setRole(e.target.value as CollabRole)} disabled={connected}>
                      <option value="teacher">Teacher (Преподаватель)</option>
                      <option value="student">Student (Студент)</option>
                      <option value="reviewer">Reviewer (Рецензент)</option>
                    </select>
                    <input
                      placeholder="Optional LAN WebSocket Relay URL (ws://...)"
                      value={relayUrl}
                      onChange={(e) => setRelayUrl(e.target.value)}
                      disabled={connected}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={handleToggleCollab}
                        style={{
                          flex: 1,
                          padding: '7px 10px',
                          borderRadius: 6,
                          background: connected ? '#dc2626' : '#0284c7',
                          color: '#fff',
                          border: 'none',
                          fontWeight: 600,
                        }}
                      >
                        {connected ? 'Leave Room' : 'Join Room'}
                      </button>
                      {connected && (
                        <button
                          type="button"
                          onClick={() => {
                            activeSession?.broadcastProjectSync(project)
                            flash('Broadcasted current project snapshot to room.')
                          }}
                          style={{ padding: '7px 10px', borderRadius: 6 }}
                        >
                          Push Sync
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Active Peers ({peers.length})</div>
                  {peers.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748b' }}>Join a room to see collaborators in real time.</div>
                  ) : (
                    peers.map((peer) => (
                      <div key={peer.peerId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 12 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: peer.color }} />
                        <strong>{peer.name}</strong>
                        <span style={{ color: '#94a3b8' }}>({peer.role})</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>
                  Scene &amp; Entity Review Comments ({collabCfg.comments.length})
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  Attaching to: <strong>{activeScene?.name || 'Scene'}</strong>
                  {selectedEntity ? ` → Entity "${selectedEntity.name}"` : ' (General scene comment)'}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    style={{ flex: 1 }}
                    placeholder="Leave a review comment or lab instruction..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleAddComment}
                    style={{ padding: '7px 12px', borderRadius: 6, background: '#059669', color: '#fff', border: 'none', fontWeight: 600 }}
                  >
                    Post
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                  {collabCfg.comments.length === 0 && (
                    <div style={{ fontSize: 12, color: '#64748b' }}>No comments yet. Comments are saved inside the project file.</div>
                  )}
                  {collabCfg.comments.map((c: SceneComment) => (
                    <div
                      key={c.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: '#0f172a',
                        border: `1px solid ${c.resolved ? 'rgba(34,197,94,0.35)' : '#1e293b'}`,
                        opacity: c.resolved ? 0.72 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                        <div>
                          <strong>{c.authorName}</strong>{' '}
                          <span style={{ color: '#94a3b8' }}>({c.authorRole})</span>
                          {c.entityName && <span style={{ color: '#38bdf8', marginLeft: 6 }}>@{c.entityName}</span>}
                        </div>
                        <button type="button" onClick={() => handleToggleResolve(c.id)} style={{ fontSize: 11, padding: '2px 7px' }}>
                          {c.resolved ? 'Reopen' : '✓ Resolve'}
                        </button>
                      </div>
                      <div style={{ fontSize: 13, marginTop: 4 }}>{c.text}</div>
                      {c.replies?.length > 0 && (
                        <div style={{ marginTop: 6, paddingLeft: 10, borderLeft: '2px solid #334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {c.replies.map((r) => (
                            <div key={r.id} style={{ fontSize: 11, color: '#cbd5e1' }}>
                              <strong>{r.authorName}:</strong> {r.text}
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        <input
                          style={{ flex: 1, fontSize: 11 }}
                          placeholder="Reply..."
                          value={replyDrafts[c.id] || ''}
                          onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        />
                        <button type="button" onClick={() => handleReply(c.id)} style={{ fontSize: 11, padding: '3px 8px' }}>
                          Reply
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PROJECT DIFF */}
          {tab === 'diff' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setBaselineProject(JSON.parse(JSON.stringify(project)) as Project)
                    setBaselineLabel(`Snapshot (${new Date().toLocaleTimeString()})`)
                    flash('Captured current project as diff baseline.')
                  }}
                  style={{ padding: '7px 12px', borderRadius: 6, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 600 }}
                >
                  Capture Current as Baseline
                </button>
                <button type="button" onClick={() => diffFileRef.current?.click()} style={{ padding: '7px 12px', borderRadius: 6 }}>
                  Compare Against File (.json / .mfclass.json)
                </button>
                <input
                  ref={diffFileRef}
                  type="file"
                  accept=".json,.mfclass.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void handleLoadDiffBaseline(f)
                    e.target.value = ''
                  }}
                />
                {baselineLabel && <span style={{ fontSize: 12, color: '#94a3b8' }}>Baseline: <strong>{baselineLabel}</strong></span>}
              </div>

              {!diffResult ? (
                <div style={{ fontSize: 13, color: '#64748b', padding: 14, background: '#111c32', borderRadius: 10 }}>
                  Capture a baseline snapshot or load a template/previous project file to inspect added, removed, and modified 3D entities, assets, and settings.
                </div>
              ) : (
                <div style={{ background: '#111c32', border: '1px solid #1e293b', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    Total structural changes: {diffResult.totalChanges}
                  </div>
                  {diffResult.totalChanges === 0 ? (
                    <div style={{ fontSize: 12, color: '#4ade80' }}>Projects are identical.</div>
                  ) : (
                    <>
                      {diffResult.addedEntities.map((e) => (
                        <div key={`add-${e.entityId}`} style={{ fontSize: 12, color: '#4ade80' }}>
                          + Entity &ldquo;{e.entityName}&rdquo; in {e.sceneName}
                        </div>
                      ))}
                      {diffResult.removedEntities.map((e) => (
                        <div key={`rem-${e.entityId}`} style={{ fontSize: 12, color: '#f87171' }}>
                          − Entity &ldquo;{e.entityName}&rdquo; in {e.sceneName}
                        </div>
                      ))}
                      {diffResult.modifiedEntities.map((e) => (
                        <div key={`mod-${e.entityId}`} style={{ fontSize: 12, color: '#fbbf24' }}>
                          ~ Entity &ldquo;{e.entityName}&rdquo; ({e.fields.join(', ')})
                        </div>
                      ))}
                      {diffResult.addedAssets.map((a) => (
                        <div key={`aa-${a.id}`} style={{ fontSize: 12, color: '#4ade80' }}>
                          + Asset &ldquo;{a.name}&rdquo; ({a.type})
                        </div>
                      ))}
                      {diffResult.removedAssets.map((a) => (
                        <div key={`ra-${a.id}`} style={{ fontSize: 12, color: '#f87171' }}>
                          − Asset &ldquo;{a.name}&rdquo; ({a.type})
                        </div>
                      ))}
                      {diffResult.settingsChanged.length > 0 && (
                        <div style={{ fontSize: 12, color: '#38bdf8' }}>
                          ~ Settings modified: {diffResult.settingsChanged.join(', ')}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
