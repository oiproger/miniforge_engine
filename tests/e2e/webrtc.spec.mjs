import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import { createRelayServer } from '../../server/relay-server.mjs'

test('WebRTC negotiation, RPC transport and disconnect with a real relay', async ({ page }) => {
  const relay = createRelayServer({ token: '' })
  await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve))
  try {
    const { outputFiles } = await build({ entryPoints: ['packages/runtime/src/net.ts'],
      bundle: true, write: false, format: 'iife', globalName: 'network' })
    await page.goto('/games/web/game.css')
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.evaluate(async url => {
      const a = new window.network.NetManager(), b = new window.network.NetManager()
      a.peerId = 'alpha'
      b.peerId = 'beta'
      const messages = []
      window.transport = { a, b, messages }
      b.onRpc('direct', (value, sender) => messages.push([value, sender]))
      const options = { mode: 'p2p-webrtc', url, room: 'test' }
      if (!await a.connect(options) || !await b.connect(options)) throw Error('Join failed')
    }, 'ws://127.0.0.1:' + relay.address().port)
    await page.waitForFunction(() => [window.transport.a, window.transport.b].every(peer => {
      const pc = [...peer.rtcPeers.values()][0]?.pc
      return pc?.remoteDescription && pc.signalingState === 'stable' && pc.iceGatheringState === 'complete'
    }))
    const direct = await page.evaluate(() => [window.transport.a, window.transport.b].every(peer =>
      [...peer.rtcPeers.values()][0].pc.localDescription.sdp.includes('a=candidate:')))
    if (direct) {
      await page.waitForFunction(() => window.transport.a.rtcPeers.get('beta')?.dc?.readyState === 'open',
        undefined, { timeout: 15000 })
    } else {
      test.info().annotations.push({ type: 'transport', description: 'No ICE candidates, testing WebSocket fallback' })
      console.info('No local ICE candidates. Verifying relay fallback.')
    }
    await page.evaluate(() => {
      const { a } = window.transport
      const send = a.ws.send.bind(a.ws)
      window.transport.relayed = 0
      a.ws.send = data => {
        if (JSON.parse(data).type === 'rpc') window.transport.relayed++
        send(data)
      }
      a.rpc('direct', 42, 'beta')
    })
    expect(await page.evaluate(() => window.transport.relayed)).toBe(direct ? 0 : 1)
    await expect.poll(() => page.evaluate(() => window.transport.messages)).toEqual([[42, 'alpha']])
    await page.evaluate(() => window.transport.b.disconnect())
    await expect.poll(() => page.evaluate(() => window.transport.a.rtcPeers.size)).toBe(0)
  } finally {
    await page.close()
    await new Promise(resolve => relay.close(resolve))
  }
})
