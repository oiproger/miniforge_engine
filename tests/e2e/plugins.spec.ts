import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createTemplate } from '../../templates'
import { EXAMPLE_PLUGINS, serializeProject } from '../../packages/project-schema/src'
import { buildGame } from '../../packages/exporter/src'

test('runtime plugin runs in the sandbox and standalone, missing module prevents ready', async ({ page }) => {
  const project = createTemplate('empty')
  const plugin = EXAMPLE_PLUGINS.find(p => p.id === 'fps-counter-hud')!
  project.assets.push({ id: plugin.id, name: plugin.name, properties: {}, type: 'plugin', data: JSON.stringify(plugin) })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/editor/')
  await expect(page.getByRole('button', { name: 'New Project' })).toBeVisible()
  await page.locator('input[accept*=".miniforge"]').setInputFiles({
    name: 'plugin.json', mimeType: 'application/json', buffer: Buffer.from(serializeProject(project)),
  })
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const frame = page.frameLocator('iframe.preview')
  await expect(frame.locator('#mf-fps-box')).toContainText('Pos:')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  const { files } = await buildGame(project, 'web', file => readFile('apps/editor/public/engine/' + file, 'utf8'))
  let missing = false
  await page.route('**/plugin-game/**', route => {
    const path = new URL(route.request().url()).pathname.slice('/plugin-game/'.length) || 'index.html'
    const bytes = missing && path.startsWith('scripts/') ? null : files[path]
    if (!bytes) return route.fulfill({ status: 404 })
    const types: Record<string, string> = { js: 'text/javascript', css: 'text/css', json: 'application/json' }
    return route.fulfill({ body: Buffer.from(bytes), contentType: types[path.split('.').pop()!] || 'text/html' })
  })
  await page.goto('/plugin-game/')
  await expect(page.locator('#mf-fps-box')).toContainText('Pos:')
  expect(errors).toEqual([])
  missing = true
  await page.reload()
  await expect(page.locator('#game')).toContainText('Cannot load game module ' + plugin.id)
  expect(await page.evaluate(() => performance.getEntriesByName('miniforge-game-ready'))).toHaveLength(0)
})
