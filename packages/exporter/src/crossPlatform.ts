import {
  MINIFORGE_ENGINE_VERSION,
  migrateProjectToV4,
  needsPhysics,
  type CrossPlatformExportSettings,
  type Project,
} from '../../project-schema/src'
import type { Profile } from '../../platform-sdk/src'

export type ExtendedWebProfile = Profile | 'pwa' | 'mobile' | 'vr' | 'classroom-offline'
export type AllBuildProfile = ExtendedWebProfile | 'windows' | 'macos' | 'linux'

export interface ExportPreflightReport {
  profile: AllBuildProfile
  ok: boolean
  performanceProfile: 'low' | 'balanced' | 'high' | 'vr'
  features: {
    pwaOffline: boolean
    touchOptimized: boolean
    webxrEnabled: boolean
    capacitorConfig: boolean
    physicsIncluded: boolean
    computeAssets: number
    labSensors: number
    eduAssignments: number
  }
  warnings: string[]
  recommendations: string[]
}

export function isExtendedWebProfile(profile: string): profile is ExtendedWebProfile {
  return ['web', 'yandex', 'poki', 'pwa', 'mobile', 'vr', 'classroom-offline'].includes(profile)
}

function safeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'miniforge-app'
  )
}

function escapeHtmlAttr(s: string): string {
  return s.replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[ch]!)
}

/**
 * Generates a crisp standalone SVG icon for PWA / Mobile / VR manifests (zero external files needed).
 */
export function buildAppIconSvg(projectName: string, themeColor = '#0ea5e9', bgColor = '#0f172a'): string {
  const initials = (projectName.trim().slice(0, 2) || 'MF').toUpperCase().replace(/[<>&"]/g, '')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="${escapeHtmlAttr(bgColor)}"/>
  <rect x="32" y="32" width="448" height="448" rx="72" fill="none" stroke="${escapeHtmlAttr(themeColor)}" stroke-width="18"/>
  <text x="256" y="302" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="184" font-weight="800" fill="${escapeHtmlAttr(themeColor)}">${initials}</text>
</svg>`
}

/**
 * Generates a W3C Web App Manifest (manifest.webmanifest) for PWA, Mobile, VR, and Offline Classroom builds.
 */
export function buildWebAppManifest(
  project: Project,
  profile: ExtendedWebProfile,
  opts?: Partial<CrossPlatformExportSettings>,
): string {
  const themeColor = opts?.pwaThemeColor || (profile === 'vr' ? '#7c3aed' : profile === 'classroom-offline' ? '#059669' : '#0ea5e9')
  const bgColor = opts?.pwaBackgroundColor || '#0f172a'
  const display = opts?.pwaDisplay || (profile === 'mobile' || profile === 'vr' ? 'fullscreen' : 'standalone')
  const orientation = opts?.pwaOrientation || (profile === 'mobile' ? 'any' : 'landscape')
  const manifest = {
    name: project.name || 'Miniforge App',
    short_name: (project.name || 'Miniforge').slice(0, 24),
    description: `${project.name || 'Miniforge App'} — built with Miniforge Engine ${MINIFORGE_ENGINE_VERSION} (${profile.toUpperCase()} profile)`,
    start_url: './index.html',
    scope: './',
    display,
    orientation,
    theme_color: themeColor,
    background_color: bgColor,
    categories: profile === 'classroom-offline' ? ['education', 'science'] : ['games', 'education'],
    icons: [
      {
        src: './icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
    ],
  }
  return JSON.stringify(manifest, null, 2)
}

/**
 * Generates an offline-first Service Worker (sw.js) precaching all build files.
 */
export function buildServiceWorker(project: Project, profile: ExtendedWebProfile, assetPaths: string[]): string {
  const cacheName = `miniforge-${safeSlug(project.name)}-${profile}-v${Date.now().toString(36)}`
  const uniquePaths = Array.from(new Set(['./', './index.html', ...assetPaths.map((p) => (p.startsWith('./') ? p : './' + p))]))
  return `// Miniforge Engine ${MINIFORGE_ENGINE_VERSION} Offline Service Worker (${profile})
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(uniquePaths, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
`
}

/**
 * Generates capacitor.config.json for 1-step Android/iOS native wrapping of Mobile exports.
 */
export function buildCapacitorConfig(project: Project, opts?: Partial<CrossPlatformExportSettings>): string {
  const appId = (opts?.mobileCapacitorAppId || '').trim() || `com.miniforge.${safeSlug(project.name).replace(/-/g, '')}`
  return JSON.stringify(
    {
      appId,
      appName: project.name || 'Miniforge Mobile',
      webDir: '.',
      bundledWebRuntime: false,
      server: {
        androidScheme: 'https',
      },
      plugins: {
        SplashScreen: {
          launchAutoHide: true,
          backgroundColor: opts?.pwaBackgroundColor || '#0f172a',
        },
      },
    },
    null,
    2,
  )
}

/**
 * Generates concise VR/WebXR launch instructions bundled with VR exports.
 */
export function buildVRLaunchGuide(project: Project): string {
  return `Miniforge Engine ${MINIFORGE_ENGINE_VERSION} — VR / WebXR Export Guide
Project: ${project.name}

1. Standalone VR Headsets (Meta Quest / Pico / Apple Vision / Android XR):
   - Host this folder over HTTPS (WebXR requires a secure context, or localhost for dev).
   - Open the URL in Meta Quest Browser / Pico Browser and press "Enter VR".
   - Install as a PWA ("Add to Home Screen") for offline classroom/lab use.

2. Desktop PCVR & Emulation:
   - Connect SteamVR / OpenXR headset via Chrome or Edge with WebXR enabled.
   - Without a headset, the built-in Desktop VR Emulator activates automatically
     (WASD Move, Drag/Arrows Look, Q/E Turn, G Grab, T Teleport, F Click 3D Panel).
`
}

/**
 * Applies target-specific optimizations to a cloned project before serialization into project.json.
 * Never mutates the original editor project.
 */
export function applyCrossPlatformProfileToProject(project: Project, profile: ExtendedWebProfile): Project {
  const next = migrateProjectToV4(structuredClone(project))
  const xp = (next.settings.crossPlatformExport || {}) as Partial<CrossPlatformExportSettings>

  if (profile === 'mobile') {
    next.settings.performance = {
      ...next.settings.performance,
      profile: 'low',
      resolutionScale: next.settings.performance?.resolutionScale ?? 0.85,
      shadows: false,
      reflections: false,
    }
    next.settings.touch = {
      ...(next.settings.touch || {}),
      enabled: true,
    }
  } else if (profile === 'vr') {
    next.settings.performance = {
      ...next.settings.performance,
      profile: 'vr',
    }
    next.settings.xr = {
      ...next.settings.xr,
      enabled: true,
      autoPromptVR: xp.vrAutoPrompt !== false,
      allowDesktopEmulator: xp.vrAllowDesktopEmulator !== false,
    }
  } else if (profile === 'classroom-offline') {
    next.settings.classroom = {
      ...next.settings.classroom,
      enabled: true,
      offlineMode: true,
    }
    next.settings.education = {
      ...next.settings.education,
      enabled: true,
      showOverlayInPlay: true,
    }
  }
  return next
}

/**
 * Pre-flight compatibility & feature audit for any build profile (Web/PWA/Mobile/VR/Classroom/Desktop).
 */
export function validateExportTarget(project: Project, profile: AllBuildProfile): ExportPreflightReport {
  const migrated = migrateProjectToV4(project)
  const warnings: string[] = []
  const recommendations: string[] = []

  const physicsIncluded =
    migrated.assets.some((a) => {
      if (a.type !== 'prefab') return false
      try {
        return needsPhysics(JSON.parse(a.data))
      } catch {
        return false
      }
    }) || migrated.scenes.some((s) => needsPhysics(s.entities))

  const computeAssets = migrated.assets.filter((a) => a.type === 'compute').length
  let labSensors = 0
  let hasWorldUI = false
  let hasXRGrabbable = false
  for (const sc of migrated.scenes) {
    for (const ent of sc.entities) {
      for (const c of ent.components) {
        if (c.type === 'labSensor' || c.type === 'labApparatus') labSensors++
        if (c.type === 'worldUI' || c.type === 'xrPanel') hasWorldUI = true
        if (c.type === 'xrGrabbable') hasXRGrabbable = true
      }
    }
  }
  const eduAssignments = migrated.settings.education?.assignments?.length ?? 0

  const pwaOffline = profile === 'pwa' || profile === 'mobile' || profile === 'vr' || profile === 'classroom-offline'
  const touchOptimized = profile === 'mobile'
  const webxrEnabled = profile === 'vr' || Boolean(migrated.settings.xr?.enabled)
  const capacitorConfig = profile === 'mobile'

  const performanceProfile: 'low' | 'balanced' | 'high' | 'vr' =
    profile === 'mobile'
      ? 'low'
      : profile === 'vr'
        ? 'vr'
        : migrated.settings.performance?.profile || 'balanced'

  if (profile === 'vr') {
    if (!migrated.settings.xr?.enabled) {
      recommendations.push('WebXR will be auto-enabled in the exported VR bundle with Desktop VR Emulator fallback.')
    }
    if (!hasWorldUI && !hasXRGrabbable) {
      recommendations.push('Consider adding 3D UI or XR Grabbable components for richer VR interaction.')
    }
  }

  if (profile === 'mobile') {
    const heavyAssets = migrated.assets.filter((a) => (a.data?.length || 0) > 2 * 1024 * 1024)
    if (heavyAssets.length > 0) {
      warnings.push(`${heavyAssets.length} asset(s) exceed 2 MiB — consider compressing textures/meshes for mobile GPUs.`)
    }
    recommendations.push('Export includes Capacitor config (capacitor.config.json) + PWA offline Service Worker + Touch controls.')
  }

  if (profile === 'pwa') {
    recommendations.push('Includes manifest.webmanifest + offline Service Worker (sw.js) for installable offline web apps.')
  }

  if (profile === 'classroom-offline') {
    if (eduAssignments === 0) {
      warnings.push('No Education assignments configured yet — add one in Education Studio for live grading HUD.')
    }
    recommendations.push('Exports an offline PWA kiosk with Education HUD and 1-click .mfsub.json student submission.')
  }

  if (profile === 'windows' || profile === 'macos' || profile === 'linux') {
    if (!migrated.settings.export?.appId) {
      recommendations.push('Set an Application ID in Export Settings before signing desktop installers.')
    }
  }

  return {
    profile,
    ok: true,
    performanceProfile,
    features: {
      pwaOffline,
      touchOptimized,
      webxrEnabled,
      capacitorConfig,
      physicsIncluded,
      computeAssets,
      labSensors,
      eduAssignments,
    },
    warnings,
    recommendations,
  }
}
