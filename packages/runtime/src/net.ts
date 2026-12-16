import type { Vec3 } from '../../project-schema/src'

import type { SteamManager } from './steam'

/** Wire-protocol version for multiplayer compatibility checks. Peers advertise it in join/welcome packets. */
export const PROTOCOL_VERSION = 3

export type MultiplayerMode = 'singleplayer' | 'local-splitscreen' | 'p2p-webrtc' | 'client-server-ws' | 'steam-p2p'

export interface NetPeer {
  id: string
  name: string
  isHost: boolean
  rttMs: number
  joinedAt: number
}

export interface NetEntitySnapshot {
  id: string
  pos: Vec3
  rot: Vec3
  scale?: Vec3
  animState?: string
  animClip?: string
  vars?: Record<string, any>
  /** Whether the entity is enabled in the authoritative scene. */
  active?: boolean
  /** Selected properties and declarative component fields, addressed by safe paths. */
  fields?: Record<string, unknown>
}

export interface LanServerInfo {
  started?: boolean
  localIp: string
  port: number
  url: string
  room: string
  gameName: string
}

export interface LanDiscoveredGame {
  hostIp: string
  port: number
  url: string
  room: string
  gameName: string
  players: number
}

export interface NetChatMessage {
  sender: string
  name: string
  text: string
  ts: number
}

async function invokeLanTauri<T = any>(cmd: string, args?: Record<string, any>): Promise<T | null> {
  const g = typeof window !== "undefined" ? (window as any) : null
  const inv = g?.__TAURI__?.core?.invoke || g?.__TAURI_INTERNALS__?.invoke
  if (typeof inv !== "function") return null
  try {
    const raw = await inv(cmd, args || {})
    return typeof raw === "string" ? (JSON.parse(raw) as T) : (raw as T)
  } catch {
    return null
  }
}

function isLanAddress(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  } catch { return false }
}

export interface NetPacket {
  type: 'join' | 'welcome' | 'leave' | 'peer-list' | 'snapshot' | 'rpc' | 'world-state' | 'chat' | 'ping' | 'pong' | 'signal' | 'list-rooms' | 'room-list' | 'join-denied'
  from: string
  to?: string
  room?: string
  ts: number
  payload?: any
}

export type WebRtcRouteType = 'host' | 'srflx' | 'prflx' | 'relay' | 'ws-fallback' | 'connecting' | 'unknown'

export interface PeerRouteInfo {
  peerId: string
  transport: 'webrtc' | 'ws-fallback' | 'connecting'
  route: WebRtcRouteType
  localCandidateType?: string
  remoteCandidateType?: string
  protocol?: string
  rttMs?: number
  dataChannelState?: string
  iceConnectionState?: string
  updatedAt: number
}

export interface NetStats {
  mode: MultiplayerMode
  connected: boolean
  room: string
  peerId: string
  isHost: boolean
  peerCount: number
  rttMs: number
  txPackets: number
  rxPackets: number
  droppedPackets: number
  lastError?: string
  /** Active WebRTC / fallback route per remote peer (populated in p2p-webrtc mode). */
  peerRoutes?: PeerRouteInfo[]
}

export interface NetConnectOptions {
  mode?: MultiplayerMode
  room?: string
  url?: string
  /** Optional private relay token for an access-controlled room (not game authentication). */
  token?: string
  name?: string
  simulatedLatencyMs?: number
  simulatedPacketLoss?: number
  /** v3.2 Lobby QoL: capacity / password / discovery metadata for the room. */
  lobby?: NetLobbyOptions
  /** Custom WebRTC ICE servers (STUN/TURN) overriding project defaults. */
  rtcIceServers?: RTCIceServer[]
  /** Optional WebRTC ICE transport policy ('all' or 'relay' for forced TURN). */
  rtcIceTransportPolicy?: RTCIceTransportPolicy
}

export interface NetLobbyOptions {
  /** Human-readable room name shown in the server browser. */
  name?: string
  /** Capacity, enforced by the relay (WebSocket) or by the host (other modes). */
  maxPlayers?: number
  /** Optional room password; relay-enforced for WebSocket rooms. */
  password?: string
  /** Hidden rooms never appear in the public server browser. */
  public?: boolean
  /** Game identifier so the browser can filter foreign rooms. */
  game?: string
}

export interface LobbyPlayer {
  id: string
  name: string
  ready: boolean
  isHost: boolean
}

export interface LobbyState {
  room: string
  name: string
  maxPlayers: number
  hasPassword: boolean
  players: LobbyPlayer[]
}

export interface LobbyRoomInfo {
  room: string
  name: string
  game: string
  players: number
  maxPlayers: number
  hasPassword: boolean
}

type RpcHandler = (payload: any, senderPeerId: string) => void
type PeerHandler = (peerId: string) => void

export class NetManager {
  mode: MultiplayerMode = 'singleplayer'
  peerId: string = 'peer-' + Date.now().toString(36).padStart(9, '0') + '-' + Math.random().toString(36).slice(2, 6)
  peerName: string = 'Player'
  room: string = 'lobby-1'
  isHost: boolean = true
  connected: boolean = false
  simulatedLatencyMs: number = 0
  simulatedPacketLoss: number = 0
  /** Wire-protocol version advertised in join/welcome packets (overridable for tests). */
  protocolVersion: number = PROTOCOL_VERSION
  /** Project identity advertised for host-side compatibility checks (set by the runtime). */
  clientInfo: { pid?: string; pn?: string } | null = null
  /** Default WebRTC ICE servers from project settings (overridable per connect()). */
  defaultRtcIceServers: RTCIceServer[] | null = null
  /** Default WebRTC ICE transport policy ('all' | 'relay') from project settings. */
  defaultRtcIceTransportPolicy: RTCIceTransportPolicy | undefined = undefined

  private peers = new Map<string, NetPeer>()
  private bc: BroadcastChannel | null = null
  private parentMsgHandler: ((ev: MessageEvent) => void) | null = null
  private useParentBridge = false
  private steam: SteamManager | null = null
  private unsubSteamP2P: (() => void) | null = null
  private unsubSteamLobby: (() => void) | null = null
  private ws: WebSocket | null = null
  private rtcPeers = new Map<string, { pc: RTCPeerConnection; dc?: RTCDataChannel; pendingIce?: RTCIceCandidateInit[] }>()
  private peerRoutes = new Map<string, PeerRouteInfo>()
  private activeRtcIceServers: RTCIceServer[] | null = null
  private activeRtcIceTransportPolicy: RTCIceTransportPolicy | undefined = undefined
  private routePollTimer: ReturnType<typeof setInterval> | null = null
  private rpcHandlers = new Map<string, Set<RpcHandler>>()
  private joinHandlers = new Set<PeerHandler>()
  private leaveHandlers = new Set<PeerHandler>()
  private snapshotHandlers = new Set<(snaps: NetEntitySnapshot[], from: string) => void>()
  private worldStateHandlers = new Set<(vars: Record<string, any>, from: string) => void>()
  private chatHandlers = new Set<(msg: NetChatMessage) => void>()
  private activeUrl = ""
  private authToken = ''
  private reconnectAttempts = 0
  private manualDisconnect = false
  private generation = 0
  private reconnectTimer: number | null = null
  private delayed = new Set<number>()
  // v3.2 Lobby QoL state: the host is authoritative, clients mirror its broadcasts.
  private lobbyOpts: NetLobbyOptions | null = null
  private lobbyReadyByPeer = new Map<string, boolean>()
  private lobbyAuthed = new Set<string>()
  private lobbySelfReady = false
  private lobbyBound = false
  private lobbyStateHandlers = new Set<(state: LobbyState) => void>()
  private lobbyStartHandlers = new Set<() => void>()
  private lobbyDeniedHandlers = new Set<(reason: string) => void>()
  private lobbyAuthPending = false
  private lastResyncRequest = 0
  private lobbyState: LobbyState | null = null
  /** Room-join timestamp used for deterministic earliest-joiner host election. */
  private selfSince = 0
  /** Room creator reported by the relay (authoritative lobby host). */
  private relayHostId = ''
  /** Host id tracked to detect host migration (host left / re-election). */
  private trackedHostId = ''
  private hostChangeHandlers = new Set<(newHostId: string, oldHostId: string) => void>()
  private resyncHandlers = new Set<() => void>()

  constructor() {
    // Incoming resync requests (guest → host) fire the resync handlers;
    // the runtime subscribes via onResyncRequest to rebuild full state.
    this.onRpc('resync:request', () => {
      if (this.isHost) for (const fn of this.resyncHandlers) fn()
    })
  }

  /** window timers when available; globalThis keeps Node-side tests working. */
  private timers(): Pick<typeof window, 'setTimeout' | 'clearTimeout' | 'setInterval' | 'clearInterval'> {
    return typeof window !== 'undefined' ? window : (globalThis as unknown as typeof window)
  }

  private defer(fn: () => void, ms: number) {
    const timer = this.timers().setTimeout(() => {
      this.delayed.delete(timer)
      fn()
    }, ms)
    this.delayed.add(timer)
  }

  private cancelDelayed() {
    for (const timer of this.delayed) this.timers().clearTimeout(timer)
    this.delayed.clear()
  }

  lastError = ''

  private txPackets = 0
  private rxPackets = 0
  private droppedPackets = 0
  private rttMs = 0
  private pingTimer: number | null = null

  attachSteam(steamMgr: SteamManager) {
    this.steam = steamMgr
  }

  getLobbyState(): LobbyState | null {
    return this.lobbyState
  }

  onLobbyState(handler: (state: LobbyState) => void): () => void {
    this.lobbyStateHandlers.add(handler)
    return () => this.lobbyStateHandlers.delete(handler)
  }

  onLobbyStart(handler: () => void): () => void {
    this.lobbyStartHandlers.add(handler)
    return () => this.lobbyStartHandlers.delete(handler)
  }

  onLobbyDenied(handler: (reason: string) => void): () => void {
    this.lobbyDeniedHandlers.add(handler)
    return () => this.lobbyDeniedHandlers.delete(handler)
  }

  /** Subscribe to host migration (fired on every surviving peer when the host id changes). */
  onHostChange(handler: (newHostId: string, oldHostId: string) => void): () => void {
    this.hostChangeHandlers.add(handler)
    return () => this.hostChangeHandlers.delete(handler)
  }

  /** Subscribe to full-resync requests (fired on the authoritative host). */
  onResyncRequest(handler: () => void): () => void {
    this.resyncHandlers.add(handler)
    return () => this.resyncHandlers.delete(handler)
  }

  /** Ask the authoritative host for a full state resync (rate-limited to 1/s). */
  requestResync() {
    if (!this.connected) return
    if (this.lastResyncRequest && Date.now() - this.lastResyncRequest < 1000) return
    this.lastResyncRequest = Date.now()
    if (this.isHost) {
      for (const fn of this.resyncHandlers) fn()
    } else {
      this.rpc('resync:request', {}, 'host')
    }
  }

  /** Toggle this peer's Ready flag; the host rebroadcasts authoritative lobby state. */
  setLobbyReady(ready: boolean) {
    this.lobbySelfReady = Boolean(ready)
    if (this.isHost) this.publishLobbyState()
    else this.rpc('lobby:ready', this.lobbySelfReady, 'host')
  }

  /** Host-only: broadcast the start signal; the local handler fires via the 'all' RPC path. */
  startLobbyGame(): boolean {
    if (!this.connected || !this.isHost) return false
    this.rpc('lobby:start', { room: this.room }, 'all')
    return true
  }

  private handleLobbyStart() {
    for (const fn of this.lobbyStartHandlers) fn()
  }

  private lobbyMeta() {
    return this.lobbyOpts ? {
      name: String(this.lobbyOpts.name || this.room).slice(0, 60),
      maxPlayers: Math.max(2, Math.min(128, Number(this.lobbyOpts.maxPlayers) || 4)),
      password: this.lobbyOpts.password || undefined,
      public: this.lobbyOpts.public !== false,
      game: String(this.lobbyOpts.game || '').slice(0, 60),
    } : undefined
  }

  private buildLobbyState(): LobbyState {
    const max = Math.max(2, Math.min(128, Number(this.lobbyOpts?.maxPlayers) || 4))
    const players: LobbyPlayer[] = []
    for (const p of this.peers.values()) {
      players.push({ id: p.id, name: p.name, ready: p.id === this.peerId ? this.lobbySelfReady : Boolean(this.lobbyReadyByPeer.get(p.id)), isHost: p.isHost })
    }
    return {
      room: this.room,
      name: String(this.lobbyOpts?.name || this.room).slice(0, 60),
      maxPlayers: max,
      hasPassword: Boolean(this.lobbyOpts?.password),
      players,
    }
  }

  /** Host: publish authoritative lobby state to every peer (and locally). */
  private publishLobbyState() {
    if (!this.connected) return
    this.lobbyState = this.buildLobbyState()
    for (const fn of this.lobbyStateHandlers) fn(this.lobbyState)
    this.rpc('lobby:state', this.lobbyState, 'others')
  }

  /** Wire lobby RPCs once per manager instance; safe across reconnects. */
  private bindLobby() {
    if (this.lobbyBound) return
    this.lobbyBound = true
    this.onPeerJoin((pid) => {
      this.lobbyReadyByPeer.delete(pid)
      if (this.isHost && this.connected) {
        const capacity = Math.max(2, Math.min(128, Number(this.lobbyOpts?.maxPlayers) || 4))
        // Relay already enforces both for WebSocket rooms; these guards cover
        // BroadcastChannel, LAN and Steam rooms where the host is the gate.
        const rosterFull = this.peers.size > capacity
        const needsAuth = Boolean(this.lobbyOpts?.password) && !this.lobbyAuthed.has(pid)
        if (rosterFull) {
          this.rpc('lobby:denied', { reason: 'full' }, pid)
          return
        }
        if (needsAuth) {
          this.rpc('lobby:auth-request', { room: this.room }, pid)
          return
        }
        this.publishLobbyState()
      }
    })
    this.onPeerLeave((pid) => {
      this.lobbyReadyByPeer.delete(pid)
      this.lobbyAuthed.delete(pid)
      if (this.isHost && this.connected && this.lobbyOpts) this.publishLobbyState()
    })
    this.onRpc('lobby:state', (state, sender) => {
      if (this.isHost || !state || typeof state !== 'object' || !Array.isArray(state.players)) return
      if (sender !== this.hostPeerId()) return
      const clean: LobbyState = {
        room: String(state.room || this.room),
        name: String(state.name || this.room).slice(0, 60),
        maxPlayers: Math.max(2, Math.min(128, Number(state.maxPlayers) || 4)),
        hasPassword: Boolean(state.hasPassword),
        players: state.players.slice(0, 64).map((p: any) => ({
          id: String(p?.id || '').slice(0, 100),
          name: String(p?.name || p?.id || '').slice(0, 60),
          ready: Boolean(p?.ready),
          isHost: Boolean(p?.isHost),
        })).filter((p: LobbyPlayer) => p.id),
      }
      this.lobbyState = clean
      for (const fn of this.lobbyStateHandlers) fn(clean)
    })
    this.onRpc('lobby:ready', (ready, sender) => {
      if (!this.isHost || !sender) return
      this.lobbyReadyByPeer.set(sender, Boolean(ready))
      this.publishLobbyState()
    })
    this.onRpc('lobby:start', () => this.handleLobbyStart())
    this.onRpc('lobby:auth-request', () => {
      // Only answer when we carry the password the room was joined with.
      if (!this.lobbyAuthPending && this.lobbyOpts?.password) {
        this.lobbyAuthPending = true
        this.rpc('lobby:auth', { password: this.lobbyOpts.password }, 'host')
      }
    })
    this.onRpc('lobby:auth', (data, sender) => {
      if (!this.isHost || !sender || this.lobbyAuthed.has(sender)) return
      const supplied = typeof data?.password === 'string' ? data.password : ''
      if (this.lobbyOpts?.password && supplied === this.lobbyOpts.password) {
        this.lobbyAuthed.add(sender)
        this.publishLobbyState()
      } else {
        this.rpc('lobby:denied', { reason: 'password' }, sender)
      }
    })
    this.onRpc('lobby:denied', (data) => {
      const reason = data?.reason === 'full' ? 'full' : data?.reason === 'version' ? 'version' : data?.reason === 'project' ? 'project' : 'password'
      this.lastError = reason === 'full' ? `Room "${this.room}" is full`
        : reason === 'version' ? 'Protocol version mismatch — update the game'
        : reason === 'project' ? 'Project mismatch — this room hosts a different game'
        : 'Wrong room password'
      for (const fn of this.lobbyDeniedHandlers) fn(reason)
      this.disconnect()
    })
  }

  private hostPeerId(): string {
    return [...this.peers.values()].find((p) => p.isHost)?.id || this.peerId
  }

  private initLobby() {
    this.bindLobby()
    this.lobbyAuthed.clear()
    this.lobbyReadyByPeer.clear()
    this.lobbyAuthPending = false
    if (this.lobbyOpts) this.publishLobbyState()
  }

  /** Query a relay's public room list without joining (v3.2 server browser). */
  async listRooms(url: string, timeoutMs = 1800): Promise<LobbyRoomInfo[]> {
    const clean = String(url || '').trim()
    if (!clean || typeof WebSocket === 'undefined') return []
    return await new Promise((resolve) => {
      let ws: WebSocket | null = null
      let settled = false
      const finish = (rooms: LobbyRoomInfo[]) => {
        if (settled) return
        settled = true
        try { ws?.close() } catch {}
        resolve(rooms)
      }
      const timer = this.timers().setTimeout(() => finish([]), Math.max(200, timeoutMs))
      try {
        ws = new WebSocket(clean)
      } catch {
        this.timers().clearTimeout(timer)
        finish([])
        return
      }
      ws.onopen = () => {
        try { ws!.send(JSON.stringify({ type: 'list-rooms', from: 'browser-' + Math.random().toString(36).slice(2, 8), room: '', ts: Date.now() })) } catch { this.timers().clearTimeout(timer); finish([]) }
      }
      ws.onmessage = (ev) => {
        try {
          const pkt = JSON.parse(String(ev.data)) as NetPacket
          if (pkt?.type !== 'room-list' || pkt.from !== 'server' || !Array.isArray(pkt.payload?.rooms)) return
          this.timers().clearTimeout(timer)
          finish(pkt.payload.rooms.slice(0, 128).map((r: any) => ({
            room: String(r?.room || '').slice(0, 80),
            name: String(r?.name || r?.room || '').slice(0, 60),
            game: String(r?.game || '').slice(0, 60),
            players: Math.max(0, Math.min(512, Number(r?.players) || 0)),
            maxPlayers: Math.max(1, Math.min(512, Number(r?.maxPlayers) || 32)),
            hasPassword: Boolean(r?.hasPassword),
          })).filter((r: LobbyRoomInfo) => r.room))
        } catch {}
      }
      ws.onerror = () => { this.timers().clearTimeout(timer); finish([]) }
    })
  }

  getPeers(): NetPeer[] {
    return [...this.peers.values()]
  }

  getPeerRoutes(): PeerRouteInfo[] {
    return [...this.peerRoutes.values()].map((r) => ({ ...r }))
  }

  getStats(): NetStats {
    const routes = this.mode === 'p2p-webrtc' || this.peerRoutes.size > 0 ? this.getPeerRoutes() : undefined
    return {
      mode: this.mode,
      connected: this.connected,
      room: this.room,
      peerId: this.peerId,
      isHost: this.isHost,
      peerCount: this.connected ? Math.max(1, this.peers.size) : 0,
      rttMs: Math.round(this.rttMs),
      txPackets: this.txPackets,
      rxPackets: this.rxPackets,
      droppedPackets: this.droppedPackets,
      lastError: this.lastError || undefined,
      ...(routes ? { peerRoutes: routes } : {}),
    }
  }

  setSimulation(latencyMs: number, packetLossPct: number) {
    this.simulatedLatencyMs = Math.max(0, Math.min(2000, Number(latencyMs) || 0))
    this.simulatedPacketLoss = Math.max(0, Math.min(90, Number(packetLossPct) || 0))
  }

  onRpc(name: string, handler: RpcHandler): () => void {
    let set = this.rpcHandlers.get(name)
    if (!set) {
      set = new Set()
      this.rpcHandlers.set(name, set)
    }
    set.add(handler)
    return () => set!.delete(handler)
  }

  onPeerJoin(handler: PeerHandler): () => void {
    this.joinHandlers.add(handler)
    return () => this.joinHandlers.delete(handler)
  }

  onPeerLeave(handler: PeerHandler): () => void {
    this.leaveHandlers.add(handler)
    return () => this.leaveHandlers.delete(handler)
  }

  onSnapshot(handler: (snaps: NetEntitySnapshot[], from: string) => void): () => void {
    this.snapshotHandlers.add(handler)
    return () => this.snapshotHandlers.delete(handler)
  }

  onChat(handler: (msg: NetChatMessage) => void): () => void {
    this.chatHandlers.add(handler)
    return () => this.chatHandlers.delete(handler)
  }

  sendChat(text: string) {
    const clean = String(text || "").trim().slice(0, 2000)
    if (!clean) return
    const msg: NetChatMessage = { sender: this.peerId, name: this.peerName, text: clean, ts: Date.now() }
    for (const fn of this.chatHandlers) fn(msg)
    if (this.connected) {
      this.sendRaw({ type: 'chat', from: this.peerId, room: this.room, ts: msg.ts, payload: msg })
    }
  }

  async hostLan(opts: { port?: number; room?: string; gameName?: string; mode?: MultiplayerMode } = {}): Promise<LanServerInfo | null> {
    const port = opts.port || 8765
    const room = (opts.room || this.room || "lobby-1").trim()
    const gameName = (opts.gameName || "Miniforge Game").trim()
    const res = await invokeLanTauri<LanServerInfo>("lan_start_server", { port, room, gameName })
    if (res && res.url) {
      if (await this.connect({ mode: opts.mode || "client-server-ws", room, url: res.url })) return res
      if (res.started) await invokeLanTauri("lan_stop_server")
      return null
    }
    // A local BroadcastChannel is not a LAN server. Report failure instead of a fake IP.
    this.lastError = "Desktop LAN server is unavailable (requires native Tauri player)"
    return null
  }

  async stopLan(): Promise<boolean> {
    this.disconnect()
    const res = await invokeLanTauri<boolean>("lan_stop_server")
    return Boolean(res)
  }

  async discoverLan(timeoutMs = 1400): Promise<LanDiscoveredGame[]> {
    const res = await invokeLanTauri<LanDiscoveredGame[]>("lan_discover", { timeoutMs })
    return Array.isArray(res) ? res : []
  }

  onWorldState(handler: (vars: Record<string, any>, from: string) => void): () => void {
    this.worldStateHandlers.add(handler)
    return () => this.worldStateHandlers.delete(handler)
  }

  connect(opts: NetConnectOptions = {}): Promise<boolean> {
    this.disconnect()
    this.lastError = ''
    this.mode = opts.mode || this.mode || 'client-server-ws'
    this.room = (opts.room || this.room || 'lobby-1').trim()
    this.peerName = opts.name || `Player-${this.peerId.slice(-4)}`
    this.lobbyOpts = opts.lobby || null
    this.activeRtcIceServers = Array.isArray(opts.rtcIceServers) && opts.rtcIceServers.length > 0
      ? opts.rtcIceServers
      : (Array.isArray(this.defaultRtcIceServers) && this.defaultRtcIceServers.length > 0 ? this.defaultRtcIceServers : null)
    this.activeRtcIceTransportPolicy = opts.rtcIceTransportPolicy ?? this.defaultRtcIceTransportPolicy
    this.lobbySelfReady = false
    // Microsecond room-join stamp: two peers may connect within the same
    // millisecond, and the earliest-joiner host election must stay deterministic.
    this.selfSince = Math.round((performance.timeOrigin + performance.now()) * 1000)
    if (opts.simulatedLatencyMs !== undefined) this.simulatedLatencyMs = opts.simulatedLatencyMs
    if (opts.simulatedPacketLoss !== undefined) this.simulatedPacketLoss = opts.simulatedPacketLoss

    this.peers.clear()
    this.peers.set(this.peerId, {
      id: this.peerId,
      name: this.peerName,
      isHost: true,
      rttMs: 0,
      joinedAt: this.selfSince,
    })

    if (this.mode === 'steam-p2p') {
      if (!this.steam) { this.lastError = 'Steam transport is not configured'; return Promise.resolve(false) }
      return this.connectSteamP2P(this.room)
    }

    if (this.mode === 'singleplayer' || this.mode === 'local-splitscreen') {
      this.connected = true
      this.isHost = true
      return Promise.resolve(true)
    }

    this.manualDisconnect = false
    this.reconnectAttempts = 0
    this.relayHostId = ''
    this.trackedHostId = this.peerId
    const url = (opts.url || '').trim()
    this.activeUrl = url
    this.authToken = opts.token || ''
    // Local preview must be explicit. A missing remote server is a connection error.
    if (!url || url === 'local' || url.startsWith('broadcast://')) {
      if (!url) {
        this.lastError = 'Missing multiplayer server URL. Use local explicitly for editor preview.'
        return Promise.resolve(false)
      }
      return this.connectBroadcastChannel()
    }

    if (this.mode === 'p2p-webrtc') {
      return this.connectWebSocket(url, true)
    }
    return this.connectWebSocket(url, false)
  }

  private async connectSteamP2P(lobbyIdOrName: string): Promise<boolean> {
    const steam = this.steam
    if (!steam) return false
    const generation = this.generation
    try {
      const user = await steam.init(steam.appId)
      if (generation !== this.generation) return false
      if (!user.steamId) throw new Error('Steam identity unavailable')
      let lobby = steam.currentLobby
      if (!lobby || (lobby.id !== lobbyIdOrName && lobby.name !== lobbyIdOrName)) {
        if (steam.isNative() && /^\d{16,20}$/.test(lobbyIdOrName)) {
          lobby = await steam.joinLobby(lobbyIdOrName)
        } else {
          const lobbies = await steam.listLobbies()
          if (generation !== this.generation) return false
          const existing = lobbies.find(l => l.id === lobbyIdOrName || l.name === lobbyIdOrName)
          // v3.2 Lobby QoL: carry capacity + discovery metadata into the Steam lobby data.
          lobby = existing ? await steam.joinLobby(existing.id) : await steam.createLobby({
            name: lobbyIdOrName,
            maxMembers: this.lobbyOpts?.maxPlayers,
            data: {
              game: this.lobbyOpts?.game || '',
              public: this.lobbyOpts?.public !== false ? '1' : '0',
              ...(this.lobbyOpts?.password ? { pwProtected: '1' } : {}),
            },
          })
        }
      }
      if (generation !== this.generation) return false
      if (!lobby) throw new Error('Could not join Steam lobby')
      this.peerId = user.steamId
      this.peerName = user.name
      this.trackedHostId = this.peerId
      this.room = lobby.id
      this.peers.clear()
      this.peers.set(this.peerId, { id: this.peerId, name: this.peerName, isHost: true, rttMs: 0, joinedAt: this.selfSince })
      this.connected = true
      this.recomputeHost()
      this.unsubSteamLobby = steam.onLobbyChanged((updated) => {
        if (!updated || updated.id !== this.room) {
          this.disconnect()
          return
        }
        for (const id of this.peers.keys()) {
          if (updated.members.includes(id)) continue
          this.peers.delete(id)
          for (const handler of this.leaveHandlers) handler(id)
        }
        this.recomputeHost()
        for (const id of updated.members) {
          if (this.peers.has(id)) continue
          this.sendRaw({ type: 'join', from: this.peerId, to: id, room: this.room,
            ts: Date.now(), payload: { name: this.peerName } })
        }
      })
      this.unsubSteamP2P = steam.onP2PPacket((pkt, fromSteamId) => {
        if (!this.connected || fromSteamId === this.peerId) return
        // Native IPC already validates the sender against current Steam membership.
        // Its lobby snapshot can arrive after an otherwise valid initial packet.
        if (!steam.isNative() && !steam.currentLobby?.members.includes(fromSteamId)) return
        if (!pkt || typeof pkt !== 'object') return
        this.deliverIncoming({ ...pkt, from: fromSteamId } as NetPacket)
      })
      this.sendRaw({ type: 'join', from: this.peerId, room: this.room, ts: Date.now(), payload: { name: this.peerName, since: this.selfSince, v: this.protocolVersion, pid: this.clientInfo?.pid || undefined } })
      this.startPingLoop()
      this.initLobby()
      return true
    } catch (err) {
      if (generation !== this.generation) return false
      this.lastError = `Steam lobby connection failed: ${String(err)}`
      this.connected = false
      return false
    }
  }

  private connectBroadcastChannel(): Promise<boolean> {
    const chName = `miniforge-net:${this.room}`
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel(chName)
        this.bc = bc
        bc.onmessage = (ev) => {
          const pkt = ev.data as NetPacket
          if (!pkt || pkt.from === this.peerId) return
          this.deliverIncoming(pkt)
        }
      } catch {
        this.bc = null
      }
    }
    // Bridge via window.parent.postMessage for sandboxed Dual Preview iframes (Host + Client)
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      this.useParentBridge = true
      this.parentMsgHandler = (ev: MessageEvent) => {
        const d = ev.data
        if (!d || !d.__miniforgeNet || d.room !== this.room) return
        const pkt = d.pkt as NetPacket
        if (!pkt || pkt.from === this.peerId) return
        this.deliverIncoming(pkt)
      }
      window.addEventListener('message', this.parentMsgHandler)
    }
    this.connected = Boolean(this.bc || this.useParentBridge)
    if (!this.connected) { this.lastError = 'BroadcastChannel is not supported'; return Promise.resolve(false) }
    this.isHost = true
    this.sendRaw({ type: 'join', from: this.peerId, room: this.room, ts: Date.now(), payload: { name: this.peerName, since: this.selfSince, v: this.protocolVersion, pid: this.clientInfo?.pid || undefined } })
    // Re-announce join once after 350ms so a slightly slower second iframe/tab always sees us
    if (typeof window !== 'undefined') {
      this.defer(() => {
        if (this.connected && !this.ws) {
          this.sendRaw({ type: 'join', from: this.peerId, room: this.room, ts: Date.now(), payload: { name: this.peerName, since: this.selfSince, v: this.protocolVersion, pid: this.clientInfo?.pid || undefined } })
        }
      }, 350)
    }
    this.startPingLoop()
    this.initLobby()
    return Promise.resolve(true)
  }

  private connectWebSocket(url: string, enableWebRTC: boolean): Promise<boolean> {
    const generation = this.generation
    return new Promise((resolve) => {
      let ws: WebSocket
      let settled = false
      let opened = false
      let accepted = false
      const done = (ok: boolean) => { if (!settled) { settled = true; resolve(ok) } }
      try {
        ws = new WebSocket(url)
      } catch (err) {
        this.lastError = `Invalid WebSocket URL: ${String(err)}`
        done(false)
        return
      }
      this.ws = ws
      const timeout = this.timers().setTimeout(() => {
        if (!accepted && this.ws === ws) {
          this.lastError = `WebSocket room join timed out: ${url}`
          try { ws.close() } catch {}
          done(false)
        }
      }, 5000)
      ws.onopen = () => {
        if (generation !== this.generation || this.manualDisconnect) { ws.close(); done(false); return }
        opened = true
        // A WebSocket TCP upgrade is not a successful room join. Wait for the
        // server's authoritative roster, so invalid rooms/tokens return false.
        const pkt: NetPacket = { type: 'join', from: this.peerId, room: this.room, ts: Date.now(), payload: { name: this.peerName, webrtc: enableWebRTC, token: this.authToken, password: this.lobbyOpts?.password || undefined, lobby: this.lobbyMeta(), v: this.protocolVersion, pid: this.clientInfo?.pid || undefined } }
        try { ws.send(JSON.stringify(pkt)); this.txPackets++ }
        catch (err) { this.lastError = `Failed to send room join: ${String(err)}`; ws.close(); done(false) }
      }
      ws.onmessage = ev => {
        if (this.ws !== ws || this.generation !== generation) return
        try {
          const pkt = JSON.parse(String(ev.data)) as NetPacket
          if (!accepted) {
            // The relay denies lobby joins for capacity/password before any roster.
            if (pkt?.type === 'join-denied' && pkt.from === 'server') {
              this.lastError = pkt.payload?.reason === 'full'
                ? `Room "${this.room}" is full`
                : pkt.payload?.reason === 'password'
                  ? 'Wrong room password'
                  : 'Room join denied'
              this.timers().clearTimeout(timeout)
              try { ws.close() } catch {}
              done(false)
              return
            }
            const ids = pkt?.payload?.peers
            if (pkt?.type !== 'peer-list' || pkt.from !== 'server' || pkt.room !== this.room || !Array.isArray(ids) || !ids.includes(this.peerId)) return
            accepted = true
            this.connected = true
            this.lastError = ''
            this.reconnectAttempts = 0
            this.peers.clear()
            this.peers.set(this.peerId, { id: this.peerId, name: this.peerName, isHost: true, rttMs: 0, joinedAt: Date.now() })
            this.timers().clearTimeout(timeout)
            this.startPingLoop()
            this.initLobby()
            done(true)
          }
          if (pkt && pkt.from !== this.peerId) this.deliverIncoming(pkt)
        } catch { this.droppedPackets++ }
      }
      ws.onerror = () => {
        if (this.ws !== ws) { this.timers().clearTimeout(timeout); done(false); return }
        if (!accepted) {
          this.lastError = `WebSocket connection or room join failed: ${url}`
          this.timers().clearTimeout(timeout)
          if (this.ws === ws) this.ws = null
          done(false)
          try { ws.close() } catch {}
        }
        // onclose handles retries only for previously established connections.
      }
      ws.onclose = () => {
        this.timers().clearTimeout(timeout)
        if (this.ws !== ws) { done(false); return }
        this.ws = null
        this.cancelDelayed()
        this.connected = false
        if (this.pingTimer !== null) { this.timers().clearInterval(this.pingTimer); this.pingTimer = null }
        for (const entry of this.rtcPeers.values()) { try { entry.dc?.close(); entry.pc.close() } catch {} }
        this.rtcPeers.clear()
        this.peerRoutes.clear()
        for (const pid of [...this.peers.keys()]) if (pid !== this.peerId) {
          this.peers.delete(pid)
          for (const fn of this.leaveHandlers) fn(pid)
        }
        this.recomputeHost()
        if (!accepted && !this.lastError) this.lastError = opened ? `Server rejected room join: ${url}` : `WebSocket closed before connection: ${url}`
        done(false)
        if (accepted && !this.manualDisconnect && generation === this.generation) this.scheduleReconnect(enableWebRTC)
      }
    })
  }

  private scheduleReconnect(enableWebRTC: boolean) {
    if (this.reconnectAttempts >= 5 || this.reconnectTimer !== null || this.manualDisconnect) return
    const attempt = ++this.reconnectAttempts
    const delay = Math.min(8000, 450 * 2 ** (attempt - 1))
    const generation = this.generation
    this.reconnectTimer = this.timers().setTimeout(() => {
      this.reconnectTimer = null
      if (generation !== this.generation || this.manualDisconnect || this.connected) return
      void this.connectWebSocket(this.activeUrl, enableWebRTC).then(ok => {
        if (!ok && generation === this.generation && !this.manualDisconnect) this.scheduleReconnect(enableWebRTC)
      })
    }, delay)
  }

  private startPingLoop() {
    if (this.pingTimer) this.timers().clearInterval(this.pingTimer)
    this.pingTimer = this.timers().setInterval(() => {
      if (!this.connected) return
      this.sendRaw({ type: 'ping', from: this.peerId, room: this.room, ts: performance.now() })
    }, 2000)
  }

  private sendRaw(pkt: NetPacket) {
    if (this.simulatedPacketLoss > 0 && Math.random() * 100 < this.simulatedPacketLoss) {
      this.droppedPackets++
      return
    }
    const generation = this.generation
    const dispatch = () => {
      if (generation !== this.generation || (!this.connected && pkt.type !== 'leave')) return
      this.txPackets++
      if (this.mode === 'steam-p2p' && this.steam) {
        this.steam.sendP2P(pkt, pkt.to)
        return
      }
      if (this.mode === 'p2p-webrtc' && pkt.type !== 'signal' && pkt.type !== 'join') {
        const serialized = JSON.stringify(pkt)
        const targets = pkt.to ? [pkt.to] : [...this.peers.keys()].filter(p => p !== this.peerId)
        for (const pid of targets) {
          const dc = this.rtcPeers.get(pid)?.dc
          if (dc?.readyState === 'open') {
            try { dc.send(serialized); continue } catch {}
          }
          // Use the relay only for peers without an established data channel.
          if (this.ws?.readyState === WebSocket.OPEN) {
            try { this.ws.send(JSON.stringify({ ...pkt, to: pid })) } catch { this.droppedPackets++ }
          }
        }
        return
      }
      if (this.ws?.readyState === WebSocket.OPEN) {
        try { this.ws.send(JSON.stringify(pkt)) } catch { this.droppedPackets++ }
      } else {
        if (this.bc) { try { this.bc.postMessage(pkt) } catch { this.droppedPackets++ } }
        if (this.useParentBridge && typeof window !== 'undefined' && window.parent && window.parent !== window) {
          try { window.parent.postMessage({ __miniforgeNet: true, room: this.room, pkt }, '*') } catch { this.droppedPackets++ }
        }
      }
    }
    if (pkt.type !== 'leave' && this.simulatedLatencyMs > 0) {
      const jitter = (Math.random() - 0.5) * this.simulatedLatencyMs * 0.2
      this.defer(dispatch, Math.max(1, this.simulatedLatencyMs * 0.5 + jitter))
    } else dispatch()
  }

  private deliverIncoming(pkt: NetPacket) {
    if (!pkt || typeof pkt !== 'object' || pkt.room !== this.room || !pkt.from || typeof pkt.type !== 'string') {
      this.droppedPackets++
      return
    }
    if (this.simulatedPacketLoss > 0 && Math.random() * 100 < this.simulatedPacketLoss) {
      this.droppedPackets++
      return
    }
    const handle = () => {
      if (pkt.to && pkt.to !== this.peerId) return
      this.rxPackets++
      switch (pkt.type) {
        case 'join': {
          // v3.2 networking: the host validates advertised protocol version and
          // project identity before admitting a peer (mirrors lobby enforcement).
          if (this.isHost && this.connected && pkt.payload?.v && pkt.payload.v !== this.protocolVersion) {
            this.rpc('lobby:denied', { reason: 'version' }, pkt.from)
            return
          }
          if (this.isHost && this.connected && pkt.payload?.pid && this.clientInfo?.pid && pkt.payload.pid !== this.clientInfo.pid) {
            this.rpc('lobby:denied', { reason: 'project' }, pkt.from)
            return
          }
          const isNew = !this.peers.has(pkt.from)
          this.peers.set(pkt.from, {
            id: pkt.from,
            name: pkt.payload?.name || pkt.from,
            isHost: false,
            rttMs: 0,
            joinedAt: Number.isFinite(pkt.payload?.since) ? Number(pkt.payload.since) : Date.now(),
          })
          // Deterministic host election: lexicographically smallest peerId is host
          this.recomputeHost()
          // The WebSocket relay supplies a roster. Only local channels need welcome packets.
          if (!this.ws) this.sendRaw({
            type: 'welcome',
            from: this.peerId,
            to: pkt.from,
            room: this.room,
            ts: Date.now(),
            payload: { name: this.peerName, isHost: this.isHost, since: this.selfSince, v: this.protocolVersion, pid: this.clientInfo?.pid || undefined },
          })
          if (this.mode === 'p2p-webrtc' && this.peerId < pkt.from) {
            void this.initiateWebRTC(pkt.from).catch(error => this.rtcError(pkt.from, error))
          }
          if (isNew) for (const fn of this.joinHandlers) fn(pkt.from)
          break
        }
        case 'welcome': {
          if (pkt.payload?.v && pkt.payload.v !== this.protocolVersion) {
            this.lastError = 'Protocol version mismatch — update the game'
            for (const fn of this.lobbyDeniedHandlers) fn('version')
            this.disconnect()
            return
          }
          const isNew = !this.peers.has(pkt.from)
          this.peers.set(pkt.from, {
            id: pkt.from,
            name: pkt.payload?.name || pkt.from,
            isHost: Boolean(pkt.payload?.isHost),
            rttMs: 0,
            joinedAt: Number.isFinite(pkt.payload?.since) ? Number(pkt.payload.since) : Date.now(),
          })
          this.recomputeHost()
          if (isNew) for (const fn of this.joinHandlers) fn(pkt.from)
          break
        }
        case 'leave': {
          if (this.peers.delete(pkt.from)) {
            const entry = this.rtcPeers.get(pkt.from)
            if (entry) { try { entry.dc?.close(); entry.pc.close() } catch {}; this.rtcPeers.delete(pkt.from) }
            this.peerRoutes.delete(pkt.from)
            this.recomputeHost()
            for (const fn of this.leaveHandlers) fn(pkt.from)
          }
          break
        }
        case 'peer-list': {
          // Only the trusted relay can publish authoritative room membership.
          if (pkt.from !== 'server' || !this.ws) break
          // The relay reports the room creator; it stays the lobby host.
          if (typeof pkt.payload?.hostId === 'string' && pkt.payload.hostId) this.relayHostId = pkt.payload.hostId.slice(0, 100)
          const ids: string[] = Array.isArray(pkt.payload?.peers) ? pkt.payload.peers.filter((id: unknown) => typeof id === 'string') : []
          const members: { id: string; name: string; since?: number }[] = Array.isArray(pkt.payload?.members) ? pkt.payload.members : []
          const joined: string[] = []
          for (const id of ids) {
            if (id === this.peerId) continue
            const member = members.find(m => m?.id === id)
            const name = member?.name || id
            const isNew = !this.peers.has(id)
            this.peers.set(id, { id, name, isHost: false, rttMs: 0, joinedAt: Number.isFinite(member?.since) ? Number(member!.since) : (this.peers.get(id)?.joinedAt || Date.now()) })
            if (isNew) joined.push(id)
            if (isNew && this.mode === 'p2p-webrtc' && this.peerId < id) void this.initiateWebRTC(id).catch(error => this.rtcError(id, error))
          }
          for (const existing of [...this.peers.keys()]) {
            if (existing !== this.peerId && !ids.includes(existing)) {
              this.peers.delete(existing)
              const entry = this.rtcPeers.get(existing)
              if (entry) { try { entry.dc?.close(); entry.pc.close() } catch {}; this.rtcPeers.delete(existing) }
              this.peerRoutes.delete(existing)
              for (const fn of this.leaveHandlers) fn(existing)
            }
          }
          this.recomputeHost()
          for (const id of joined) for (const fn of this.joinHandlers) fn(id)
          break
        }
        case 'signal': {
          if (this.mode === 'p2p-webrtc') void this.handleWebRTCSignal(pkt.from, pkt.payload).catch(error => this.rtcError(pkt.from, error))
          break
        }
        case 'ping': {
          this.sendRaw({ type: 'pong', from: this.peerId, to: pkt.from, room: this.room, ts: pkt.ts })
          break
        }
        case 'pong': {
          if (typeof pkt.ts !== 'number' || !Number.isFinite(pkt.ts)) break
          const elapsed = Math.max(0, performance.now() - pkt.ts)
          this.rttMs = this.rttMs ? this.rttMs * 0.7 + elapsed * 0.3 : elapsed
          break
        }
        case 'snapshot': {
          const snaps = Array.isArray(pkt.payload) ? (pkt.payload as NetEntitySnapshot[]) : []
          for (const fn of this.snapshotHandlers) fn(snaps, pkt.from)
          break
        }
        case 'chat': {
          const text = typeof pkt.payload?.text === 'string' ? pkt.payload.text.slice(0, 2000) : ''
          if (!text) break
          const msg: NetChatMessage = {
            sender: pkt.from,
            name: this.peers.get(pkt.from)?.name || pkt.from,
            text,
            ts: Number.isFinite(pkt.ts) ? pkt.ts : Date.now(),
          }
          for (const fn of this.chatHandlers) fn(msg)
          break
        }
        case 'world-state': {
          if (pkt.payload && typeof pkt.payload === 'object' && !Array.isArray(pkt.payload)) {
            for (const fn of this.worldStateHandlers) fn(pkt.payload, pkt.from)
          }
          break
        }
        case 'rpc': {
          const { name, payload } = pkt.payload || {}
          if (typeof name !== 'string' || !name || name.length > 128) break
          const set = this.rpcHandlers.get(name)
          if (set) for (const fn of set) fn(payload, pkt.from)
          const anySet = this.rpcHandlers.get('*')
          if (anySet) for (const fn of anySet) fn({ name, payload }, pkt.from)
          break
        }
      }
    }
    if (pkt.type !== 'peer-list' && this.simulatedLatencyMs > 0) {
      this.defer(handle, Math.max(1, this.simulatedLatencyMs * 0.5))
    } else {
      handle()
    }
  }

  private recomputeHost() {
    const lobbyOwner = this.mode === 'steam-p2p' ? this.steam?.currentLobby?.ownerId : undefined
    // Earliest joiner wins the lobby; the relay-reported room creator always
    // outranks election so the host keeps capacity/password authority.
    const ordered = [...this.peers.values()].sort((a, b) => (a.joinedAt - b.joinedAt) || (a.id < b.id ? -1 : 1))
    const creator = this.relayHostId && this.peers.has(this.relayHostId) ? this.relayHostId : ''
    const hostId = lobbyOwner || creator || ordered[0]?.id || this.peerId
    this.isHost = hostId === this.peerId
    for (const p of this.peers.values()) p.isHost = p.id === hostId
    if (this.trackedHostId && hostId !== this.trackedHostId) {
      const previous = this.trackedHostId
      this.trackedHostId = hostId
      for (const fn of this.hostChangeHandlers) fn(hostId, previous)
    } else {
      this.trackedHostId = hostId
    }
  }

  private resolveRtcConfiguration(): RTCConfiguration {
    const custom = this.activeRtcIceServers
    const iceServers: RTCIceServer[] = custom && custom.length > 0
      ? custom
          .filter((s) => s && (typeof s.urls === 'string' ? s.urls.trim() : Array.isArray(s.urls) && s.urls.length > 0))
          .map((s) => ({
            urls: s.urls,
            ...(s.username ? { username: s.username } : {}),
            ...(s.credential ? { credential: s.credential } : {}),
          }))
      : (isLanAddress(this.activeUrl) ? [] : [{ urls: 'stun:stun.l.google.com:19302' }])
    const config: RTCConfiguration = { iceServers }
    if (this.activeRtcIceTransportPolicy === 'relay' || this.activeRtcIceTransportPolicy === 'all') {
      config.iceTransportPolicy = this.activeRtcIceTransportPolicy
    }
    return config
  }

  private ensureRoutePolling() {
    if (this.routePollTimer || this.mode !== 'p2p-webrtc') return
    this.routePollTimer = globalThis.setInterval(() => {
      if (!this.connected || this.mode !== 'p2p-webrtc') return
      void this.refreshWebRtcRoutes()
    }, 2000)
  }

  private classifyRoute(localType?: string, remoteType?: string): WebRtcRouteType {
    const l = (localType || '').toLowerCase()
    const r = (remoteType || '').toLowerCase()
    if (l === 'relay' || r === 'relay') return 'relay'
    if (l === 'srflx' || r === 'srflx') return 'srflx'
    if (l === 'prflx' || r === 'prflx') return 'prflx'
    if (l === 'host' || r === 'host') return 'host'
    return 'unknown'
  }

  async refreshWebRtcRoutes(): Promise<PeerRouteInfo[]> {
    const now = Date.now()
    const peerIds = new Set<string>([...this.rtcPeers.keys()])
    for (const pid of this.peers.keys()) {
      if (pid !== this.peerId) peerIds.add(pid)
    }
    for (const stale of [...this.peerRoutes.keys()]) {
      if (!peerIds.has(stale)) this.peerRoutes.delete(stale)
    }
    for (const pid of peerIds) {
      const entry = this.rtcPeers.get(pid)
      const dcState = entry?.dc?.readyState
      const iceState = entry?.pc?.iceConnectionState
      if (!entry) {
        this.peerRoutes.set(pid, {
          peerId: pid,
          transport: this.mode === 'p2p-webrtc' ? 'ws-fallback' : 'connecting',
          route: this.mode === 'p2p-webrtc' ? 'ws-fallback' : 'connecting',
          updatedAt: now,
        })
        continue
      }
      const isFailed = iceState === 'failed' || iceState === 'disconnected' || iceState === 'closed'
      const dcOpen = dcState === 'open'
      let info: PeerRouteInfo = {
        peerId: pid,
        transport: dcOpen ? 'webrtc' : isFailed ? 'ws-fallback' : 'connecting',
        route: dcOpen ? 'unknown' : isFailed ? 'ws-fallback' : 'connecting',
        dataChannelState: dcState,
        iceConnectionState: iceState,
        updatedAt: now,
      }
      if (typeof entry.pc.getStats === 'function') {
        try {
          const stats = await entry.pc.getStats()
          let selectedPairId: string | undefined
          let selectedPair: any = null
          const candidates = new Map<string, any>()
          stats.forEach((report: any) => {
            if (!report || typeof report !== 'object') return
            if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
              candidates.set(report.id, report)
            } else if (report.type === 'transport' && report.selectedCandidatePairId) {
              selectedPairId = report.selectedCandidatePairId
            }
          })
          stats.forEach((report: any) => {
            if (!report || report.type !== 'candidate-pair') return
            if (selectedPairId && report.id === selectedPairId) {
              selectedPair = report
            } else if (!selectedPair && (report.selected === true || (report.nominated === true && report.state === 'succeeded'))) {
              selectedPair = report
            }
          })
          if (selectedPair) {
            const localCand = candidates.get(selectedPair.localCandidateId)
            const remoteCand = candidates.get(selectedPair.remoteCandidateId)
            const localType = localCand?.candidateType
            const remoteType = remoteCand?.candidateType
            const route = dcOpen || !isFailed ? this.classifyRoute(localType, remoteType) : 'ws-fallback'
            info = {
              peerId: pid,
              transport: dcOpen ? 'webrtc' : isFailed ? 'ws-fallback' : 'connecting',
              route: dcOpen ? route : isFailed ? 'ws-fallback' : (route !== 'unknown' ? route : 'connecting'),
              localCandidateType: localType,
              remoteCandidateType: remoteType,
              protocol: localCand?.protocol || remoteCand?.protocol,
              rttMs: typeof selectedPair.currentRoundTripTime === 'number'
                ? Math.round(selectedPair.currentRoundTripTime * 1000)
                : undefined,
              dataChannelState: dcState,
              iceConnectionState: iceState,
              updatedAt: now,
            }
          }
        } catch {
          /* ignore stats read errors on closing connections */
        }
      }
      this.peerRoutes.set(pid, info)
    }
    return this.getPeerRoutes()
  }

  private bindRtcDiagnostics(remotePeerId: string, pc: RTCPeerConnection, dc?: RTCDataChannel) {
    this.peerRoutes.set(remotePeerId, {
      peerId: remotePeerId,
      transport: dc?.readyState === 'open' ? 'webrtc' : 'connecting',
      route: dc?.readyState === 'open' ? 'unknown' : 'connecting',
      dataChannelState: dc?.readyState,
      iceConnectionState: pc.iceConnectionState,
      updatedAt: Date.now(),
    })
    pc.oniceconnectionstatechange = () => {
      if (this.rtcPeers.get(remotePeerId)?.pc !== pc) return
      void this.refreshWebRtcRoutes()
    }
    if (dc) {
      dc.onopen = () => {
        if (this.rtcPeers.get(remotePeerId)?.pc !== pc) return
        void this.refreshWebRtcRoutes()
      }
      dc.onclose = () => {
        if (this.rtcPeers.get(remotePeerId)?.pc !== pc) return
        void this.refreshWebRtcRoutes()
      }
    }
    this.ensureRoutePolling()
  }

  private rtcError(id: string, error: unknown) {
    if (!this.connected || !this.rtcPeers.has(id)) return
    this.lastError = 'WebRTC negotiation failed, using relay: ' + String(error)
    this.peerRoutes.set(id, {
      peerId: id,
      transport: 'ws-fallback',
      route: 'ws-fallback',
      updatedAt: Date.now(),
    })
  }

  private async initiateWebRTC(remotePeerId: string) {
    if (typeof RTCPeerConnection === 'undefined' || this.rtcPeers.has(remotePeerId)) return
    const pc = new RTCPeerConnection(this.resolveRtcConfiguration())
    const dc = pc.createDataChannel('miniforge-net', { ordered: true })
    this.rtcPeers.set(remotePeerId, { pc, dc })
    this.bindRtcDiagnostics(remotePeerId, pc, dc)
    dc.onmessage = (ev) => {
      if (this.rtcPeers.get(remotePeerId)?.pc !== pc) return
      try {
        const pkt = JSON.parse(String(ev.data)) as NetPacket
        if (pkt && pkt.from !== this.peerId) this.deliverIncoming({ ...pkt, from: remotePeerId })
      } catch {}
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.rtcPeers.get(remotePeerId)?.pc === pc) {
        this.sendRaw({ type: 'signal', from: this.peerId, to: remotePeerId, room: this.room, ts: Date.now(), payload: { candidate: ev.candidate } })
      }
    }
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    if (this.rtcPeers.get(remotePeerId)?.pc !== pc) return
    this.sendRaw({ type: 'signal', from: this.peerId, to: remotePeerId, room: this.room, ts: Date.now(), payload: { sdp: offer } })
  }

  private async handleWebRTCSignal(remotePeerId: string, signal: any) {
    if (typeof RTCPeerConnection === 'undefined' || !signal) return
    let entry = this.rtcPeers.get(remotePeerId)
    if (!entry) {
      const pc = new RTCPeerConnection(this.resolveRtcConfiguration())
      entry = { pc }
      this.rtcPeers.set(remotePeerId, entry)
      this.bindRtcDiagnostics(remotePeerId, pc)
      pc.ondatachannel = (ev) => {
        entry!.dc = ev.channel
        this.bindRtcDiagnostics(remotePeerId, pc, ev.channel)
        ev.channel.onmessage = (m) => {
          if (this.rtcPeers.get(remotePeerId) !== entry) return
          try {
            const pkt = JSON.parse(String(m.data)) as NetPacket
            if (pkt && pkt.from !== this.peerId) this.deliverIncoming({ ...pkt, from: remotePeerId })
          } catch {}
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate && this.rtcPeers.get(remotePeerId)?.pc === pc) {
          this.sendRaw({ type: 'signal', from: this.peerId, to: remotePeerId, room: this.room, ts: Date.now(), payload: { candidate: ev.candidate } })
        }
      }
    }
    if (signal.sdp) {
      await entry.pc.setRemoteDescription(signal.sdp)
      for (const candidate of entry.pendingIce || []) {
        try { await entry.pc.addIceCandidate(candidate) } catch {}
      }
      entry.pendingIce = []
      if (signal.sdp.type === 'offer') {
        const answer = await entry.pc.createAnswer()
        await entry.pc.setLocalDescription(answer)
        if (this.rtcPeers.get(remotePeerId) !== entry) return
        this.sendRaw({ type: 'signal', from: this.peerId, to: remotePeerId, room: this.room, ts: Date.now(), payload: { sdp: answer } })
      }
    } else if (signal.candidate) {
      if (!entry.pc.remoteDescription) (entry.pendingIce ||= []).push(signal.candidate)
      else try { await entry.pc.addIceCandidate(signal.candidate) } catch {}
    }
  }

  sendSnapshot(snaps: NetEntitySnapshot[]) {
    if (!this.connected || !snaps.length) return
    // Keep packets comfortably below the relay's maximum, even in scenes with
    // hundreds of synchronized entities. A single oversized entity is skipped.
    let batch: NetEntitySnapshot[] = []
    let bytes = 0
    const flush = () => {
      if (batch.length) this.sendRaw({ type: 'snapshot', from: this.peerId, room: this.room, ts: Date.now(), payload: batch })
      batch = []
      bytes = 0
    }
    for (const snap of snaps) {
      let size = 0
      try { size = new TextEncoder().encode(JSON.stringify(snap)).length } catch { continue }
      if (size > 64 * 1024) { this.droppedPackets++; continue }
      if (batch.length >= 128 || bytes + size > 128 * 1024) flush()
      batch.push(snap)
      bytes += size
    }
    flush()
  }

  sendWorldState(vars: Record<string, any>) {
    if (!this.connected) return
    this.sendRaw({ type: 'world-state', from: this.peerId, room: this.room, ts: Date.now(), payload: vars })
  }

  rpc(name: string, payload?: any, target: 'all' | 'others' | 'host' | string = 'all') {
    if (!name) return
    if (target === 'all' || target === this.peerId || (target === 'host' && this.isHost)) {
      const set = this.rpcHandlers.get(name)
      if (set) for (const fn of set) fn(payload, this.peerId)
      const anySet = this.rpcHandlers.get('*')
      if (anySet) for (const fn of anySet) fn({ name, payload }, this.peerId)
      if (target === this.peerId || (target === 'host' && this.isHost)) return
    }
    if (!this.connected) return
    const hostPeer = [...this.peers.values()].find((p) => p.isHost)?.id
    if (target === 'host' && !hostPeer) return
    const to = target === 'all' || target === 'others' ? undefined : target === 'host' ? hostPeer : target
    this.sendRaw({ type: 'rpc', from: this.peerId, to, room: this.room, ts: Date.now(), payload: { name, payload } })
  }

  disconnect() {
    ++this.generation
    this.cancelDelayed()
    if (this.reconnectTimer !== null) { this.timers().clearTimeout(this.reconnectTimer); this.reconnectTimer = null }
    if (this.connected) {
      try { this.sendRaw({ type: 'leave', from: this.peerId, room: this.room, ts: Date.now() }) } catch {}
    }
    this.manualDisconnect = true
    if (this.parentMsgHandler && typeof window !== 'undefined') {
      window.removeEventListener('message', this.parentMsgHandler)
      this.parentMsgHandler = null
    }
    this.useParentBridge = false
    if (this.pingTimer) {
      this.timers().clearInterval(this.pingTimer)
      this.pingTimer = null
    }
    this.unsubSteamLobby?.()
    this.unsubSteamLobby = null
    if (this.unsubSteamP2P) {
      this.unsubSteamP2P()
      this.unsubSteamP2P = null
    }
    if (this.bc) {
      try { this.bc.close() } catch {}
      this.bc = null
    }
    if (this.ws) {
      try { this.ws.close() } catch {}
      this.ws = null
    }
    for (const entry of this.rtcPeers.values()) {
      try { entry.dc?.close() } catch {}
      try { entry.pc.close() } catch {}
    }
    if (this.routePollTimer) {
      globalThis.clearInterval(this.routePollTimer)
      this.routePollTimer = null
    }
    this.rtcPeers.clear()
    this.peerRoutes.clear()
    this.peers.clear()
    this.trackedHostId = ''
    this.lobbyState = null
    this.lobbyReadyByPeer.clear()
    this.lobbyAuthed.clear()
    this.lobbySelfReady = false
    this.lobbyAuthPending = false
    this.connected = false
    this.reconnectAttempts = 0
  }
}
