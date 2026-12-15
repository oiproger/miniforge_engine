import { createServer } from 'node:http'
import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { createRelayServer } from '../../server/relay-server.mjs'
import { createTemplate, templates } from '../../templates'
import { importProject, buildGame } from '../../packages/exporter/src'
import { parseProject, serializeProject } from '../../packages/project-schema/src'

const relay = createRelayServer({ token: '' })
test.beforeAll(async () => {
  await new Promise<void>(resolve => relay.listen(0, '127.0.0.1', resolve))
})
test.afterAll(async () => {
  await new Promise<void>(resolve => relay.close(() => resolve()))
})

const sources = [
  ...templates.map(({ id }) => ({ label: 'template/' + id, read: () => createTemplate(id) })),
  ...['examples', 'projects'].flatMap(dir => readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(name => name.endsWith('.json')).map(name => ({
      label: dir + '/' + name, read: () => parseProject(readFileSync(dir + '/' + name, 'utf8')),
    }))),
]
const mime: Record<string, string> = {
  js: 'text/javascript', css: 'text/css', json: 'application/json', html: 'text/html',
  png: 'image/png', jpg: 'image/jpeg', wasm: 'application/wasm', glb: 'model/gltf-binary',
}

for (const source of sources) test('editor archive → standalone ZIP · ' + source.label, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.location().url + ' ' + msg.text())
  })
  // Keep the software renderer inexpensive while exercising the production UI.
  await page.setViewportSize({ width: 1024, height: 640 })
  await page.goto('/editor/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('New Project')).toBeVisible()
  const original = source.read()
  const data = serializeProject(original)
  await page.locator('input[accept*=".miniforge"]').setInputFiles({
    name: 'input.json', mimeType: 'application/json', buffer: Buffer.from(data),
  })
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible()
  await button('File').click()
  const saved = page.waitForEvent('download')
  await button('Export archive (.miniforge)').click()
  const bytes = await readFile(await (await saved).path())
  const reopened = await importProject(new Blob([Uint8Array.from(bytes)]))
  expect(reopened).toEqual(JSON.parse(data))
  const mp = reopened.settings.multiplayer
  if (mp && (mp.mode === 'client-server-ws' || mp.mode === 'p2p-webrtc')) {
    const address = relay.address()
    if (!address || typeof address === 'string') throw Error('Missing local relay')
    mp.serverUrl = 'ws://127.0.0.1:' + address.port
  }
  const { blob } = await buildGame(reopened, 'web', file => readFile('apps/editor/public/engine/' + file, 'utf8'))
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const config = JSON.parse(strFromU8(files['project.json']))
  expect(config.project.id).toBe(original.id)
  await page.setViewportSize({ width: 480, height: 300 })
  // Only ZIP entries may be served on this origin. There is no editor or dev server fallback.
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname
    const name = path.startsWith('/nested/game/') ? path.slice('/nested/game/'.length) || 'index.html' : ''
    if (!Object.hasOwn(files, name)) {
      errors.push('Missing archive entry ' + path)
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': mime[name.split('.').pop()!] || 'application/octet-stream' })
    response.end(files[name])
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Missing game server')
    await page.goto('http://127.0.0.1:' + address.port + '/nested/game/')
    await page.waitForFunction(() => performance.getEntriesByName('miniforge-game-ready').length ||
      document.body.innerText.includes('Game failed to start'))
    await expect(page.locator('body')).not.toContainText('Game failed to start')
    await expect(page.locator('#game canvas').first()).toBeVisible()
    const play = button('Play')
    if (await play.isVisible()) await play.click()
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    expect(errors).toEqual([])
  } finally {
    await page.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
