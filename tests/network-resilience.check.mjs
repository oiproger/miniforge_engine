import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NetManager, PROTOCOL_VERSION } from '../packages/runtime/src/net.ts'

// v3.2 networking resilience: protocol-version and project-identity checks,
// host migration semantics and full-resync requests.
// Run with `node --experimental-strip-types --test tests/network-resilience.check.mjs`.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const waitUntil = async (fn, ms = 2000) => {
  const until = Date.now() + ms
  while (Date.now() < until) { if (fn()) return; await sleep(10) }
  throw new Error('Condition not met within ' + ms + 'ms')
}

// Regression: a WS frame whose 16-bit length field reads back exactly 127
// used to fall into the 64-bit branch and disconnect the peer (close 1009).
test('relay parses 127-byte frames without closing the peer', async () => {
  const { createRelayServer } = await import('../server/relay-server.mjs')
  const server = createRelayServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `ws://127.0.0.1:${server.address().port}`
  try {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => ws.addEventListener('open', resolve, { once: true }))
    const base = { type: 'join', from: 'edge', room: 'r1', ts: 1, payload: { name: 'x' } }
    let json = JSON.stringify(base)
    const deficit = 127 - json.length
    base.payload.name = 'x'.repeat(1 + deficit)
    json = JSON.stringify(base)
    assert.equal(json.length, 127)
    const first = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no peer-list')), 1500)
      ws.addEventListener('message', e => {
        const pkt = JSON.parse(e.data)
        if (pkt.type === 'peer-list') { clearTimeout(timer); resolve(pkt) }
      }, { once: false })
    })
    ws.send(json)
    const pkt = await first
    assert.deepEqual(pkt.payload.peers, ['edge'])
    ws.close()
  } finally { await new Promise(resolve => server.close(resolve)) }
})

test('PROTOCOL_VERSION is exported and advertised', () => {
  const net = new NetManager()
  assert.equal(typeof PROTOCOL_VERSION, 'number')
  assert.equal(net.protocolVersion, PROTOCOL_VERSION)
})

test('host denies a joiner advertising a mismatched wire version', async () => {
  const host = new NetManager()
  host.protocolVersion = PROTOCOL_VERSION + 1
  const guest = new NetManager()
  const reasons = []
  guest.onLobbyDenied(r => reasons.push(r))
  await host.connect({ mode: 'client-server-ws', url: 'local', room: 'res-v' })
  await guest.connect({ mode: 'client-server-ws', url: 'local', room: 'res-v' })
  await waitUntil(() => guest.connected === false && reasons.length > 0)
  assert.equal(reasons[0], 'version')
  assert.match(guest.lastError, /Protocol version/i)
  host.disconnect()
})

test('host denies a joiner from a different project', async () => {
  const host = new NetManager()
  host.clientInfo = { pid: 'game-alpha' }
  const guest = new NetManager()
  guest.clientInfo = { pid: 'game-beta' }
  const reasons = []
  guest.onLobbyDenied(r => reasons.push(r))
  await host.connect({ mode: 'client-server-ws', url: 'local', room: 'res-pid' })
  await guest.connect({ mode: 'client-server-ws', url: 'local', room: 'res-pid' })
  await waitUntil(() => guest.connected === false && reasons.length > 0)
  assert.equal(reasons[0], 'project')
  assert.match(guest.lastError, /Project mismatch/i)
  host.disconnect()
})

test('matching version and project identity join cleanly', async () => {
  const host = new NetManager()
  host.clientInfo = { pid: 'same-game' }
  const guest = new NetManager()
  guest.clientInfo = { pid: 'same-game' }
  await host.connect({ mode: 'client-server-ws', url: 'local', room: 'res-ok' })
  await guest.connect({ mode: 'client-server-ws', url: 'local', room: 'res-ok' })
  await waitUntil(() => guest.getLobbyState()?.players.length === 2)
  assert.equal(host.isHost, true)
  assert.equal(guest.isHost, false)
  host.disconnect(); guest.disconnect()
})

test('host migration: leaving host elects earliest joiner and fires onHostChange', async () => {
  const a = new NetManager()
  const b = new NetManager()
  const c = new NetManager()
  const events = []
  b.onHostChange((n, o) => events.push(['b', n, o]))
  c.onHostChange((n, o) => events.push(['c', n, o]))
  await a.connect({ mode: 'client-server-ws', url: 'local', room: 'res-host' })
  await b.connect({ mode: 'client-server-ws', url: 'local', room: 'res-host' })
  await c.connect({ mode: 'client-server-ws', url: 'local', room: 'res-host' })
  await waitUntil(() => c.getLobbyState()?.players.length === 3)
  assert.equal(a.isHost, true)
  a.disconnect()
  await waitUntil(() => b.isHost)
  assert.equal(events.some(e => e[0] === 'b' && e[1] === b.peerId && e[2] === a.peerId), true)
  await waitUntil(() => events.some(e => e[0] === 'c' && e[1] === b.peerId && e[2] === a.peerId))
  b.disconnect(); c.disconnect()
})

test('requestResync reaches the authoritative host and runs locally as host', async () => {
  const a = new NetManager()
  const b = new NetManager()
  let hostResyncs = 0
  a.onResyncRequest(() => hostResyncs++)
  await a.connect({ mode: 'client-server-ws', url: 'local', room: 'res-sync' })
  await b.connect({ mode: 'client-server-ws', url: 'local', room: 'res-sync' })
  await waitUntil(() => b.getLobbyState()?.players.length === 2)
  b.requestResync()
  await waitUntil(() => hostResyncs === 1)
  a.requestResync()
  await waitUntil(() => hostResyncs === 2)
  a.disconnect(); b.disconnect()
})
