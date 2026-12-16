import { afterEach, describe, expect, it } from 'vitest'
import { NetManager } from './net'

interface MockStatsSpec {
  localType: string
  remoteType: string
  protocol?: string
  rttSec?: number
}

function installMockRtc(statsSpec: () => MockStatsSpec) {
  const createdConfigs: RTCConfiguration[] = []
  const instances: any[] = []

  class MockDataChannel {
    readyState: RTCDataChannelState = 'open'
    onmessage: ((ev: any) => void) | null = null
    onopen: (() => void) | null = null
    onclose: (() => void) | null = null
    send() {}
    close() {
      this.readyState = 'closed'
      this.onclose?.()
    }
  }

  class MockRTCPeerConnection {
    config: RTCConfiguration
    iceConnectionState: RTCIceConnectionState = 'connected'
    remoteDescription: any = null
    onicecandidate: ((ev: any) => void) | null = null
    ondatachannel: ((ev: any) => void) | null = null
    oniceconnectionstatechange: (() => void) | null = null
    dc: MockDataChannel | null = null

    constructor(config: RTCConfiguration = {}) {
      this.config = config
      createdConfigs.push(config)
      instances.push(this)
    }

    createDataChannel() {
      this.dc = new MockDataChannel()
      return this.dc
    }

    async createOffer() { return { type: 'offer', sdp: 'v=0' } }
    async createAnswer() { return { type: 'answer', sdp: 'v=0' } }
    async setLocalDescription() {}
    async setRemoteDescription(desc: any) { this.remoteDescription = desc }
    async addIceCandidate() {}

    async getStats() {
      const spec = statsSpec()
      const entries = new Map<string, any>([
        ['transport-1', { id: 'transport-1', type: 'transport', selectedCandidatePairId: 'pair-1' }],
        ['pair-1', {
          id: 'pair-1',
          type: 'candidate-pair',
          selected: true,
          nominated: true,
          state: 'succeeded',
          localCandidateId: 'cand-local',
          remoteCandidateId: 'cand-remote',
          currentRoundTripTime: spec.rttSec ?? 0.028,
        }],
        ['cand-local', { id: 'cand-local', type: 'local-candidate', candidateType: spec.localType, protocol: spec.protocol ?? 'udp' }],
        ['cand-remote', { id: 'cand-remote', type: 'remote-candidate', candidateType: spec.remoteType, protocol: spec.protocol ?? 'udp' }],
      ])
      return {
        forEach: (cb: (val: any, key: string) => void) => entries.forEach((v, k) => cb(v, k)),
      }
    }

    close() {
      this.iceConnectionState = 'closed'
    }
  }

  const prev = (globalThis as any).RTCPeerConnection
  ;(globalThis as any).RTCPeerConnection = MockRTCPeerConnection
  return {
    createdConfigs,
    instances,
    restore: () => {
      ;(globalThis as any).RTCPeerConnection = prev
    },
  }
}

describe('NetManager WebRTC ICE configuration and per-peer route diagnostics', () => {
  let restoreRtc: (() => void) | null = null
  const managers: NetManager[] = []

  afterEach(() => {
    for (const m of managers) m.disconnect()
    managers.length = 0
    restoreRtc?.()
    restoreRtc = null
  })

  it('passes custom STUN/TURN rtcIceServers and rtcIceTransportPolicy to RTCPeerConnection', async () => {
    const spec: MockStatsSpec = { localType: 'relay', remoteType: 'srflx', protocol: 'udp', rttSec: 0.064 }
    const mock = installMockRtc(() => spec)
    restoreRtc = mock.restore

    const net = new NetManager()
    managers.push(net)
    net.mode = 'p2p-webrtc'
    net.connected = true
    net.defaultRtcIceServers = [
      { urls: 'stun:stun.example.com:3478' },
      { urls: 'turn:turn.example.com:3478?transport=udp', username: 'mf', credential: 'secret' },
    ]
    net.defaultRtcIceTransportPolicy = 'relay'
    // Apply defaults as connect() does
    ;(net as any).activeRtcIceServers = net.defaultRtcIceServers
    ;(net as any).activeRtcIceTransportPolicy = net.defaultRtcIceTransportPolicy
    ;(net as any).activeUrl = 'wss://relay.example.com'

    await (net as any).initiateWebRTC('peer-remote-1')

    expect(mock.createdConfigs).toHaveLength(1)
    expect(mock.createdConfigs[0]).toEqual({
      iceServers: [
        { urls: 'stun:stun.example.com:3478' },
        { urls: 'turn:turn.example.com:3478?transport=udp', username: 'mf', credential: 'secret' },
      ],
      iceTransportPolicy: 'relay',
    })

    const routes = await net.refreshWebRtcRoutes()
    expect(routes).toHaveLength(1)
    expect(routes[0]).toMatchObject({
      peerId: 'peer-remote-1',
      transport: 'webrtc',
      route: 'relay',
      localCandidateType: 'relay',
      remoteCandidateType: 'srflx',
      protocol: 'udp',
      rttMs: 64,
      dataChannelState: 'open',
      iceConnectionState: 'connected',
    })
    expect(net.getStats().peerRoutes).toEqual(routes)
  })

  it('classifies host, srflx, relay and ws-fallback routes and falls back to default STUN or LAN ICE', async () => {
    let currentSpec: MockStatsSpec = { localType: 'host', remoteType: 'host', protocol: 'udp', rttSec: 0.004 }
    const mock = installMockRtc(() => currentSpec)
    restoreRtc = mock.restore

    const net = new NetManager()
    managers.push(net)
    net.mode = 'p2p-webrtc'
    net.connected = true

    // LAN URL without custom ICE -> empty iceServers
    ;(net as any).activeUrl = 'ws://127.0.0.1:8765'
    await (net as any).initiateWebRTC('peer-lan')
    expect(mock.createdConfigs[0].iceServers).toEqual([])

    let [lanRoute] = await net.refreshWebRtcRoutes()
    expect(lanRoute.route).toBe('host')
    expect(lanRoute.transport).toBe('webrtc')
    expect(lanRoute.rttMs).toBe(4)

    // Public URL without custom ICE -> default Google STUN
    ;(net as any).activeUrl = 'wss://signal.miniforge.dev'
    currentSpec = { localType: 'srflx', remoteType: 'srflx', protocol: 'udp', rttSec: 0.032 }
    await (net as any).initiateWebRTC('peer-wan')
    expect(mock.createdConfigs[1].iceServers).toEqual([{ urls: 'stun:stun.l.google.com:19302' }])

    const routes = await net.refreshWebRtcRoutes()
    const wanRoute = routes.find((r) => r.peerId === 'peer-wan')!
    expect(wanRoute.route).toBe('srflx')
    expect(wanRoute.rttMs).toBe(32)

    // Simulate DataChannel closure + ICE failure -> ws-fallback
    const wanPc = mock.instances[1]
    wanPc.dc.readyState = 'closed'
    wanPc.iceConnectionState = 'failed'
    const afterFail = await net.refreshWebRtcRoutes()
    const failedRoute = afterFail.find((r) => r.peerId === 'peer-wan')!
    expect(failedRoute.transport).toBe('ws-fallback')
    expect(failedRoute.route).toBe('ws-fallback')

    // Disconnect clears all peer routes
    net.disconnect()
    expect(net.getPeerRoutes()).toEqual([])
  })
})
