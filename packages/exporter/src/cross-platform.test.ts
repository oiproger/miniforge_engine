import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { makeProject } from '../../project-schema/src'
import { buildGame, validateExportTarget } from './index'

const fakeRead = async (file: string) => `// runtime:${file}\nexport {}`

describe('Miniforge 4.0 Block VII — Cross-Platform Export (PWA, Mobile, VR, Offline Classroom)', () => {
  it('builds a Web/PWA offline bundle with manifest.webmanifest, icon.svg, and precaching sw.js', async () => {
    const project = makeProject('Solar System Lab')
    const { files, blob, report } = await buildGame(project, 'pwa', fakeRead)
    expect(report.profile).toBe('pwa')
    expect(files['manifest.webmanifest']).toBeDefined()
    expect(files['icon.svg']).toBeDefined()
    expect(files['sw.js']).toBeDefined()

    const html = strFromU8(files['index.html'])
    expect(html).toContain('manifest.webmanifest')
    expect(html).toContain('serviceWorker')

    const manifest = JSON.parse(strFromU8(files['manifest.webmanifest']))
    expect(manifest.name).toBe('Solar System Lab')
    expect(manifest.display).toBe('standalone')

    const sw = strFromU8(files['sw.js'])
    expect(sw).toContain('./index.html')
    expect(sw).toContain('./game.js')
    expect(sw).toContain('./project.json')

    const unpacked = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(unpacked['sw.js']).toBeDefined()
  })

  it('builds a Mobile/Touch bundle with low performance profile, touch enabled, PWA, and capacitor.config.json', async () => {
    const project = makeProject('Pocket Runner')
    const { files } = await buildGame(project, 'mobile', fakeRead)
    expect(files['capacitor.config.json']).toBeDefined()
    expect(files['manifest.webmanifest']).toBeDefined()
    expect(files['sw.js']).toBeDefined()

    const cap = JSON.parse(strFromU8(files['capacitor.config.json']))
    expect(cap.appName).toBe('Pocket Runner')
    expect(cap.appId).toMatch(/^com\.miniforge\./)

    const exportedConfig = JSON.parse(strFromU8(files['project.json']))
    expect(exportedConfig.project.settings.performance.profile).toBe('low')
    expect(exportedConfig.project.settings.touch.enabled).toBe(true)
    // Original project must not be mutated
    expect(project.settings.performance?.profile).not.toBe('low')
  })

  it('builds a VR/WebXR bundle with vr performance profile, xr auto-enabled, and vr-launch-guide.txt', async () => {
    const project = makeProject('VR Physics Lab')
    const { files } = await buildGame(project, 'vr', fakeRead)
    expect(files['vr-launch-guide.txt']).toBeDefined()
    expect(files['manifest.webmanifest']).toBeDefined()
    expect(files['sw.js']).toBeDefined()

    const exportedConfig = JSON.parse(strFromU8(files['project.json']))
    expect(exportedConfig.project.settings.performance.profile).toBe('vr')
    expect(exportedConfig.project.settings.xr.enabled).toBe(true)
    expect(exportedConfig.project.settings.xr.allowDesktopEmulator).toBe(true)

    const guide = strFromU8(files['vr-launch-guide.txt'])
    expect(guide).toContain('Meta Quest')
    expect(guide).toContain('Desktop VR Emulator')
  })

  it('builds an Offline Classroom bundle and runs pre-flight target validation', async () => {
    const project = makeProject('Chemistry Kiosk')
    const { files } = await buildGame(project, 'classroom-offline', fakeRead)
    expect(files['sw.js']).toBeDefined()
    const exportedConfig = JSON.parse(strFromU8(files['project.json']))
    expect(exportedConfig.project.settings.classroom.offlineMode).toBe(true)
    expect(exportedConfig.project.settings.education.showOverlayInPlay).toBe(true)

    const preVr = validateExportTarget(project, 'vr')
    expect(preVr.ok).toBe(true)
    expect(preVr.performanceProfile).toBe('vr')
    expect(preVr.features.webxrEnabled).toBe(true)
    expect(preVr.features.pwaOffline).toBe(true)

    const preClassroom = validateExportTarget(project, 'classroom-offline')
    expect(preClassroom.warnings.some((w) => w.includes('No Education assignments'))).toBe(true)

    const preMobile = validateExportTarget(project, 'mobile')
    expect(preMobile.features.capacitorConfig).toBe(true)
    expect(preMobile.performanceProfile).toBe('low')
  })
})
