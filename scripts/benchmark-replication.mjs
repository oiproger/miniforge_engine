#!/usr/bin/env node
/**
 * Miniforge Replication Benchmark Harness (v3.x)
 *
 * Measures snapshot replication bandwidth, one-way delivery latency (p50/p95/p99/max),
 * packet delivery ratio, and Node.js CPU time across multiple real NetManager clients
 * connected to server/relay-server.mjs over loopback WebSocket.
 *
 * Usage:
 *   node --experimental-strip-types scripts/benchmark-replication.mjs
 *   node --experimental-strip-types scripts/benchmark-replication.mjs --clients 2,4,8 --entities 12 --tick-hz 20 --duration-ms 2000
 *   node --experimental-strip-types scripts/benchmark-replication.mjs --json
 *
 * Note: Loopback results measure serialization, framing, and relay fan-out overhead.
 * Production traffic/latency budgets must be validated on two real networks (WAN / TURN / Steam SDR).
 */

import { performance } from 'node:perf_hooks'
import { createRelayServer } from '../server/relay-server.mjs'
import { NetManager } from '../packages/runtime/src/net.ts'

function parseArgs(argv) {
  const opts = {
    clients: [2, 4, 8, 12],
    entities: 10,
    tickHz: 20,
    durationMs: 1500,
    json: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--clients' && argv[i + 1]) {
      opts.clients = argv[++i].split(',').map((n) => Math.max(2, Number(n) || 2))
    } else if (a === '--entities' && argv[i + 1]) {
      opts.entities = Math.max(1, Number(argv[++i]) || 10)
    } else if (a === '--tick-hz' && argv[i + 1]) {
      opts.tickHz = Math.max(5, Math.min(60, Number(argv[++i]) || 20))
    } else if (a === '--duration-ms' && argv[i + 1]) {
      opts.durationMs = Math.max(500, Number(argv[++i]) || 1500)
    } else if (a === '--json') {
      opts.json = true
    }
  }
  return opts
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function percentile(sorted, p) {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return sorted[idx]
}

async function runScenario({ clientCount, entities, tickHz, durationMs }) {
  const server = createRelayServer({ maxRoomSize: Math.max(32, clientCount + 4) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const url = `ws://127.0.0.1:${port}`
  const room = `bench-${clientCount}-${Date.now()}`

  const peers = Array.from({ length: clientCount }, (_, idx) => {
    const m = new NetManager()
    m.peerId = `bench-${String(idx).padStart(2, '0')}-${Math.random().toString(36).slice(2, 6)}`
    return m
  })

  const latenciesMs = []
  let rxSnapshots = 0
  let rxBytes = 0
  let txSnapshots = 0
  let txBytes = 0

  try {
    for (let i = 0; i < peers.length; i++) {
      const ok = await peers[i].connect({
        mode: 'client-server-ws',
        url,
        room,
        name: `Bot-${i}`,
        lobby: i === 0 ? { name: 'Benchmark', maxPlayers: Math.max(32, clientCount + 4), public: false } : undefined,
      })
      if (!ok) throw new Error(`Peer ${i} failed to connect: ${peers[i].lastError}`)
    }

    // Wait for full roster convergence
    const deadline = Date.now() + 4000
    while (Date.now() < deadline) {
      if (peers.every((p) => p.getPeers().length === clientCount)) break
      await sleep(15)
    }

    for (const p of peers) {
      p.onSnapshot((snaps) => {
        const now = performance.now()
        rxSnapshots++
        rxBytes += Buffer.byteLength(JSON.stringify(snaps), 'utf8')
        const first = snaps[0]
        if (first?.vars && typeof first.vars._t === 'number') {
          latenciesMs.push(Math.max(0, now - first.vars._t))
        }
      })
    }

    const tickMs = 1000 / tickHz
    const totalTicks = Math.max(1, Math.floor(durationMs / tickMs))
    const cpuStart = process.cpuUsage()
    const wallStart = performance.now()

    for (let tick = 0; tick < totalTicks; tick++) {
      const tickStart = performance.now()
      // Host sends authoritative world entities
      const hostBatch = Array.from({ length: entities }, (_, eIdx) => ({
        id: `ent-${eIdx}`,
        pos: [Math.sin(tick * 0.1 + eIdx), 1.0, Math.cos(tick * 0.1 + eIdx)],
        rot: [0, (tick * 0.05) % 6.28, 0],
        animState: tick % 2 === 0 ? 'Run' : 'Idle',
        vars: eIdx === 0 ? { hp: 100 - (tick % 50), _t: tickStart } : { hp: 100 },
      }))
      txSnapshots++
      txBytes += Buffer.byteLength(JSON.stringify(hostBatch), 'utf8')
      peers[0].sendSnapshot(hostBatch)

      // Each client sends its own player avatar snapshot
      for (let c = 1; c < peers.length; c++) {
        const playerBatch = [{
          id: `player-${c}`,
          pos: [c * 2 + Math.sin(tick * 0.2), 0.5, Math.cos(tick * 0.2)],
          rot: [0, tick * 0.1, 0],
          animState: 'Run',
          vars: { stamina: 80, _t: performance.now() },
        }]
        txSnapshots++
        txBytes += Buffer.byteLength(JSON.stringify(playerBatch), 'utf8')
        peers[c].sendSnapshot(playerBatch)
      }

      const elapsed = performance.now() - tickStart
      const wait = tickMs - elapsed
      if (wait > 1) await sleep(wait)
    }

    // Drain in-flight packets
    await sleep(120)
    const wallMs = performance.now() - wallStart
    const cpuDiff = process.cpuUsage(cpuStart)
    const cpuTotalMs = (cpuDiff.user + cpuDiff.system) / 1000

    latenciesMs.sort((a, b) => a - b)
    const expectedRx = txSnapshots * (clientCount - 1)
    const sec = wallMs / 1000

    return {
      clients: clientCount,
      entities,
      tickHz,
      durationMs: Math.round(wallMs),
      txSnapshots,
      rxSnapshots,
      deliveryPct: expectedRx > 0 ? Number(((rxSnapshots / expectedRx) * 100).toFixed(1)) : 100,
      avgHostPayloadBytes: Math.round(Buffer.byteLength(JSON.stringify(
        Array.from({ length: entities }, (_, eIdx) => ({
          id: `ent-${eIdx}`, pos: [0.123, 1.0, 0.456], rot: [0, 1.23, 0], animState: 'Run', vars: { hp: 100 },
        })),
      ), 'utf8')),
      txKBpsTotal: Number((txBytes / 1024 / sec).toFixed(1)),
      rxKBpsPerClient: Number((rxBytes / clientCount / 1024 / sec).toFixed(1)),
      p50Ms: Number(percentile(latenciesMs, 50).toFixed(2)),
      p95Ms: Number(percentile(latenciesMs, 95).toFixed(2)),
      p99Ms: Number(percentile(latenciesMs, 99).toFixed(2)),
      maxMs: Number((latenciesMs[latenciesMs.length - 1] ?? 0).toFixed(2)),
      cpuMsPerSec: Number((cpuTotalMs / sec).toFixed(1)),
      cpuMsPerTick: Number((cpuTotalMs / totalTicks).toFixed(2)),
    }
  } finally {
    for (const p of peers) p.disconnect()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const results = []
  for (const clientCount of opts.clients) {
    results.push(await runScenario({
      clientCount,
      entities: opts.entities,
      tickHz: opts.tickHz,
      durationMs: opts.durationMs,
    }))
  }

  if (opts.json) {
    console.log(JSON.stringify({ environment: 'local-loopback', ...opts, results }, null, 2))
    return
  }

  console.log(`Miniforge Replication Benchmark (local loopback WebSocket relay, ${opts.entities} host entities, ${opts.tickHz} Hz, ${opts.durationMs} ms/scenario)\n`)
  console.log('| Clients | Delivery % | TX total (KB/s) | RX / client (KB/s) | Latency p50 (ms) | p95 (ms) | max (ms) | CPU (ms/s) | CPU/tick (ms) |')
  console.log('|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
  for (const r of results) {
    console.log(`| ${r.clients} | ${r.deliveryPct}% | ${r.txKBpsTotal} | ${r.rxKBpsPerClient} | ${r.p50Ms} | ${r.p95Ms} | ${r.maxMs} | ${r.cpuMsPerSec} | ${r.cpuMsPerTick} |`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
