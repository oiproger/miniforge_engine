import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRelayServer } from '../server/relay-server.mjs'
import { NetManager } from '../packages/runtime/src/net.ts'

// v3.2 Multiplayer Lobby QoL: server browser listing, maxPlayers slot limits,
// room passwords, public-room discovery and the Create/Join/Ready/Start flow.
// Run with `node --experimental-strip-types --test tests/network-lobby.check.mjs`.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const waitUntil = async (fn, ms = 2000) => {
  const until = Date.now() + ms
  while (Date.now() < until) { if (fn()) return; await sleep(10) }
  throw new Error('Condition not met within ' + ms + 'ms')
}
async function start() {
  const server = createRelayServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { server, url: `ws://127.0.0.1:${server.address().port}` }
}
const connect = url => new Promise((resolve, reject) => {
  const ws = new WebSocket(url)
  ws.addEventListener('open', () => resolve(ws), { once: true })
  ws.addEventListener('error', reject, { once: true })
})
const recv = (ws, predicate, timeout = 1500, tag = '?') => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { ws.removeEventListener('message', handler); reject(new Error(`message timeout [${tag}]`)) }, timeout)
  const handler = e => {
    let packet
    try { packet = JSON.parse(e.data) } catch { return }
    if (predicate(packet)) { clearTimeout(timer); ws.removeEventListener('message', handler); resolve(packet) }
  }
  ws.addEventListener('message', handler)
})
const join = (ws, id, room = 'r1', extra = {}) => ws.send(JSON.stringify({ type: 'join', from: id, room, ts: Date.now(), payload: { name: id, ...extra } }))
const closeServer = server => new Promise(resolve => server.close(resolve))
const collectClosed = ws => new Promise(resolve => ws.addEventListener('close', resolve, { once: true }))

test('relay registers lobby metadata and exposes public rooms to the browser', async () => {
  const { server, url } = await start()
  try {
    const host = await connect(url)
    const roster = recv(host, p => p.type === 'peer-list')
    join(host, 'host-1', 'r1', { lobby: { name: 'Co-op Night', maxPlayers: 3, password: 'pw123', public: true, game: 'miniforge-demo' }, password: 'pw123' })
    await roster

    const browser = await connect(url)
    const listing = recv(browser, p => p.type === 'room-list')
    browser.send(JSON.stringify({ type: 'list-rooms', from: 'browser-1', room: '', ts: Date.now() }))
    const list = (await listing).payload.rooms
    assert.equal(list.length, 1)
    assert.equal(list[0].room, 'r1')
    assert.equal(list[0].name, 'Co-op Night')
    assert.equal(list[0].game, 'miniforge-demo')
    assert.equal(list[0].players, 1)
    assert.equal(list[0].maxPlayers, 3)
    assert.equal(list[0].hasPassword, true)
    browser.close()
    host.close()
  } finally { await closeServer(server) }
})

test('relay denies joins over maxPlayers with a structured join-denied packet', async () => {
  const { server, url } = await start()
  try {
    const host = await connect(url)
    const hostRoster = recv(host, p => p.type === 'peer-list')
    const hostSawGuest = recv(host, p => p.type === 'join' && p.from === 'guest-1')
    join(host, 'host-1', 'r1', { lobby: { name: 'Duo', maxPlayers: 2, public: true } })
    await hostRoster

    const b = await connect(url)
    const bRoster = recv(b, p => p.type === 'peer-list')
    join(b, 'guest-1', 'r1')
    await bRoster
    await hostSawGuest

    const c = await connect(url)
    const denied = recv(c, p => p.type === 'join-denied')
    const closed = collectClosed(c)
    join(c, 'late-1', 'r1')
    const pkt = await denied
    assert.equal(pkt.from, 'server')
    assert.equal(pkt.payload.reason, 'full')
    assert.equal(pkt.payload.maxPlayers, 2)
    await closed
    b.close(); host.close()
  } finally { await closeServer(server) }
})

test('relay rejects wrong room passwords and accepts the correct one', async () => {
  const { server, url } = await start()
  try {
    const host = await connect(url)
    const hostRoster = recv(host, p => p.type === 'peer-list', 1500, 'host-roster')
    join(host, 'host-1', 'r1', { lobby: { name: 'Locked', maxPlayers: 4, password: 'sesame', public: true } })
    await hostRoster

    const wrong = await connect(url)
    const denied = recv(wrong, p => p.type === 'join-denied', 1500, 'wrong-denied')
    const closed = collectClosed(wrong)
    join(wrong, 'intruder', 'r1', { password: 'wrong' })
    assert.equal((await denied).payload.reason, 'password')
    await closed

    const right = await connect(url)
    const roster = recv(right, p => p.type === 'peer-list', 1500, 'right-roster')
    join(right, 'friend', 'r1', { password: 'sesame' })
    const peers = (await roster).payload.peers
    assert.deepEqual(peers, ['host-1', 'friend'])
    right.close(); host.close()
  } finally { await closeServer(server) }
})

test('non-public rooms never appear in the server browser listing', async () => {
  const { server, url } = await start()
  try {
    const host = await connect(url)
    const hostRoster = recv(host, p => p.type === 'peer-list')
    join(host, 'host-1', 'secret-room', { lobby: { name: 'Invite Only', maxPlayers: 4, public: false } })
    await hostRoster

    const open = await connect(url)
    const openRoster = recv(open, p => p.type === 'peer-list')
    join(open, 'host-2', 'open-room', { lobby: { name: 'Open Room', maxPlayers: 4, public: true } })
    await openRoster

    const browser = await connect(url)
    const listing = recv(browser, p => p.type === 'room-list')
    browser.send(JSON.stringify({ type: 'list-rooms', from: 'browser-2', room: '', ts: Date.now() }))
    const rooms = (await listing).payload.rooms
    assert.equal(rooms.length, 1)
    assert.equal(rooms[0].room, 'open-room')
    browser.close()
    open.close(); host.close()
  } finally { await closeServer(server) }
})

test('NetManager.listRooms returns typed public room info from the relay', async () => {
  const { server, url } = await start()
  try {
    const host = await connect(url)
    const roster = recv(host, p => p.type === 'peer-list')
    join(host, 'host-1', 'r1', { lobby: { name: 'Listed Room', maxPlayers: 6, public: true, game: 'demo' } })
    await roster
    const net = new NetManager()
    const rooms = await net.listRooms(url)
    assert.equal(rooms.length, 1)
    assert.equal(rooms[0].room, 'r1')
    assert.equal(rooms[0].name, 'Listed Room')
    assert.equal(rooms[0].maxPlayers, 6)
    assert.equal(rooms[0].players, 1)
    assert.equal(rooms[0].hasPassword, false)
    host.close()
  } finally { await closeServer(server) }
})

test('NetManager lobby flow: Create/Join/Ready/Start with host-side auth over BroadcastChannel', async () => {
  const host = new NetManager()
  const guest = new NetManager()
  const intruder = new NetManager()
  const lobby = { name: 'Test Room', maxPlayers: 2, password: 'shhh', public: true, game: 'demo' }
  const guestStates = []
  const starts = { host: 0, guest: 0 }
  const unsubGuestState = guest.onLobbyState(s => guestStates.push(s))
  host.onLobbyStart(() => starts.host++)
  guest.onLobbyStart(() => starts.guest++)

  const okHost = await host.connect({ mode: 'client-server-ws', url: 'local', room: 'bc-room', lobby })
  assert.equal(okHost, true, 'host connects')
  assert.equal(host.isHost, true)
  assert.equal(host.getLobbyState()?.players.length, 1)

  const okGuest = await guest.connect({ mode: 'client-server-ws', url: 'local', room: 'bc-room', lobby: { ...lobby, password: 'shhh' } })
  assert.equal(okGuest, true, 'guest joins with the correct password')
  await waitUntil(() => guest.getLobbyState()?.players.length === 2)
  const state = host.getLobbyState()
  assert.equal(state.players.length, 2)
  assert.equal(state.hasPassword, true)
  assert.equal(state.maxPlayers, 2)
  assert.ok(state.players.some(p => p.isHost))

  guest.setLobbyReady(true)
  await waitUntil(() => host.getLobbyState().players.find(p => p.id === guest.peerId)?.ready === true)
  assert.equal(host.getLobbyState().players.find(p => p.id === guest.peerId).ready, true)

  // A third peer over capacity (maxPlayers: 2) is denied and disconnects itself.
  const deniedReasons = []
  intruder.onLobbyDenied(r => deniedReasons.push(r))
  await intruder.connect({ mode: 'client-server-ws', url: 'local', room: 'bc-room', lobby })
  await waitUntil(() => intruder.connected === false && deniedReasons.length > 0)
  assert.equal(deniedReasons[0], 'full')
  assert.match(intruder.lastError, /full/i)

  host.startLobbyGame()
  await waitUntil(() => starts.host === 1 && starts.guest === 1)
  assert.equal(starts.host, 1)
  assert.equal(starts.guest, 1)
  assert.ok(guestStates.length >= 2)
  unsubGuestState()
  host.disconnect(); guest.disconnect()
})

test('NetManager lobby flow: wrong password leads to denial over BroadcastChannel', async () => {
  const host = new NetManager()
  const stranger = new NetManager()
  const lobby = { name: 'Locked Room', maxPlayers: 4, password: 'shhh', public: true, game: 'demo' }
  const reasons = []
  stranger.onLobbyDenied(r => reasons.push(r))
  assert.equal(await host.connect({ mode: 'client-server-ws', url: 'local', room: 'bc-room-2', lobby }), true)
  assert.equal(await stranger.connect({ mode: 'client-server-ws', url: 'local', room: 'bc-room-2', lobby: { ...lobby, password: 'nope' } }), true)
  await waitUntil(() => stranger.connected === false && reasons.length > 0)
  assert.equal(reasons[0], 'password')
  assert.match(stranger.lastError, /password/i)
  host.disconnect()
})
