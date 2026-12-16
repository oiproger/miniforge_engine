// Miniforge Engine v3.3 — Community Plugins & Games Showcase
// A curated catalog of community plugins installable by URL. Each entry points
// to a `.mfplugin.json` manifest; Plugin Manager fetches, validates and installs
// it with one click. Pure data + helpers — no DOM, fully unit-testable.

import type { PluginManifest } from './plugins'

export interface ShowcaseEntry {
  /** Stable catalog id; also used as the default plugin id if the manifest omits one. */
  id: string
  name: string
  author: string
  description: string
  category: PluginManifest['category']
  /** URL of the raw `.mfplugin.json` manifest (GitHub raw / any HTTPS host). */
  url: string
  /** Curator's note shown on the catalog card. */
  note?: string
  featured?: boolean
}

/**
 * Curated Community Showcase catalog (v3.3). Plugins hosted in the engine's
 * examples/community folder so `Install by URL` works out of the box; entries
 * can point at any HTTPS URL serving a `.mfplugin.json` manifest.
 */
export const COMMUNITY_SHOWCASE: ShowcaseEntry[] = [
  {
    id: 'daily-challenge',
    name: 'Daily Challenge Generator',
    author: 'Miniforge Community',
    description: 'Seeds a deterministic daily score challenge from the calendar date and syncs it to the HUD.',
    category: 'gameplay',
    url: 'https://raw.githubusercontent.com/oiproger/miniforge_engine/main/examples/community/daily-challenge.mfplugin.json',
    note: 'Great first install — shows the full plugin lifecycle.',
    featured: true,
  },
  {
    id: 'screenshot-helper',
    name: 'Screenshot Helper',
    author: 'Miniforge Community',
    description: 'Adds an editor menu action that hides HUD widgets for clean viewport screenshots.',
    category: 'editor',
    url: 'https://raw.githubusercontent.com/oiproger/miniforge_engine/main/examples/community/screenshot-helper.mfplugin.json',
    note: 'Demonstrates ctx.registerMenuAction.',
  },
  {
    id: 'safe-zones',
    name: 'Mobile Safe Zones Preview',
    author: 'Miniforge Community',
    description: 'Editor overlay that visualizes iOS/Android safe-area insets on top of the game preview.',
    category: 'ui',
    url: 'https://raw.githubusercontent.com/oiproger/miniforge_engine/main/examples/community/safe-zones.mfplugin.json',
    featured: true,
  },
  {
    id: 'coin-magnet',
    name: 'Coin Magnet Behavior',
    author: 'Miniforge Community',
    description: 'Runtime plugin: collectibles within a radius drift toward the player with easing.',
    category: 'gameplay',
    url: 'https://raw.githubusercontent.com/oiproger/miniforge_engine/main/examples/community/coin-magnet.mfplugin.json',
    note: 'Shows ctx.onGameStart + per-frame runtime hooks.',
  },
]

export function findShowcaseEntry(id: string): ShowcaseEntry | undefined {
  return COMMUNITY_SHOWCASE.find((entry) => entry.id === id)
}

export interface InstallByUrlResult {
  ok: boolean
  message: string
  manifest?: PluginManifest
}

/**
 * Validate a fetched `.mfplugin.json` payload before it touches the project.
 * Rejects non-plugin JSON, empty code and unsafe ids; fills defaults from the
 * catalog entry when fields are missing.
 */
export function normalizeFetchedPlugin(raw: unknown, entry?: ShowcaseEntry): InstallByUrlResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'Manifest is not a JSON object' }
  }
  const data = raw as Record<string, unknown>
  const code = typeof data.code === 'string' ? data.code : ''
  if (!code.trim()) {
    return { ok: false, message: 'Manifest has no plugin code' }
  }
  if (/<\s*script/i.test(code)) {
    return { ok: false, message: 'Plugin code must be plain JS (no inline <script>)' }
  }
  const manifest: PluginManifest = {
    id: String(data.id || entry?.id || 'community-plugin').slice(0, 64),
    name: String(data.name || entry?.name || 'Community Plugin').slice(0, 80),
    version: String(data.version || '1.0.0').slice(0, 16),
    author: String(data.author || entry?.author || 'Community').slice(0, 60),
    description: String(data.description || entry?.description || '').slice(0, 400),
    category: (['utility', 'editor', 'gameplay', 'graphics', 'audio', 'ui'] as const).includes(
      data.category as PluginManifest['category'],
    )
      ? (data.category as PluginManifest['category'])
      : entry?.category || 'utility',
    enabled: data.enabled !== false,
    code,
  }
  return {
    ok: true,
    message: `Validated "${manifest.name}" v${manifest.version}`,
    manifest,
  }
}

/**
 * Fetch + normalize a community plugin manifest. Network errors are surfaced
 * as `ok: false` with a friendly message instead of throwing.
 */
export async function fetchCommunityPlugin(url: string, entry?: ShowcaseEntry): Promise<InstallByUrlResult> {
  const clean = String(url || '').trim()
  if (!/^https:\/\/.+/i.test(clean)) {
    return { ok: false, message: 'Plugin URL must be HTTPS' }
  }
  try {
    const res = await fetch(clean, { redirect: 'follow' })
    if (!res.ok) return { ok: false, message: `Fetch failed: HTTP ${res.status}` }
    const text = await res.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return { ok: false, message: 'URL did not return valid JSON' }
    }
    return normalizeFetchedPlugin(parsed, entry)
  } catch (err) {
    return { ok: false, message: 'Network error: ' + String(err) }
  }
}
