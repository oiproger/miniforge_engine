// Miniforge Engine v3.3 — Pre-Export Audit
// Automatic pre-flight checks run before building: broken asset references,
// unused textures (with optional cleanup), missing icon, and Steam/Web export
// settings. Pure functions over the project graph — no DOM, fully testable.

import type { Project, Asset, Entity } from './index'

export type AuditSeverity = 'error' | 'warning' | 'info'

export interface AuditFinding {
  severity: AuditSeverity
  /** Stable area tag: assets | entities | icon | steam | web | settings */
  area: string
  message: string
  /** Asset id involved, when the fix is "open this asset". */
  assetId?: string
  /** Entity id involved, when the fix is "select this entity". */
  entityId?: string
  /** Auto-fixable findings expose the cleanup action name. */
  autofix?: 'remove-unused-textures'
}

export interface AuditReport {
  findings: AuditFinding[]
  counts: { errors: number; warnings: number; infos: number }
  stats: {
    assets: number
    entities: number
    unusedTextures: string[]
    brokenReferences: number
  }
  readyToExport: boolean
}

/** Every place an asset id can be referenced from a component or setting. */
function collectAssetReferences(project: Project): Map<string, string[]> {
  const refs = new Map<string, string[]>()
  const add = (assetId: unknown, where: string) => {
    if (typeof assetId !== 'string' || !assetId) return
    const list = refs.get(assetId) || []
    list.push(where)
    refs.set(assetId, list)
  }
  for (const scene of project.scenes) {
    for (const e of scene.entities) {
      for (const c of e.components) {
        const tag = `${scene.name} · ${e.name} · ${c.type}`
        add(c.asset, tag)
        add(c.material, tag)
        add((c as any).texture, tag)
        add((c as any).assetId, tag)
        add((c as any).gel, tag)
        add((c as any).prefab, tag)
        if (c.type === 'mesh' && (c as any).shape === 'model') add(c.asset, tag + ' (model)')
      }
      if (typeof e.properties?.prefabId === 'string') add(e.properties.prefabId, `${scene.name} · ${e.name} · prefab instance`)
    }
  }
  for (const el of project.ui) {
    if (typeof el.asset === 'string' && el.asset) add(el.asset, `HUD widget · ${el.id}`)
  }
  for (const [key, value] of Object.entries(project.settings)) {
    if (key.toLowerCase().includes('sky') && typeof value === 'string' && value) add(value, `settings.${key}`)
  }
  return refs
}

/** Textures reachable from entities, HUD, materials or particle configs. */
function collectUsedTextureIds(project: Project): Set<string> {
  const used = new Set<string>()
  const mark = (id: unknown) => {
    if (typeof id === 'string' && id) used.add(id)
  }
  for (const scene of project.scenes) {
    for (const e of scene.entities) {
      for (const c of e.components) {
        mark((c as any).texture)
        if (c.type === 'particle') {
          const particleAsset = project.assets.find((a) => a.id === c.assetId || a.id === (c as any).asset)
          const cfg = particleAsset?.properties as Record<string, any> | undefined
          mark(cfg?.texture)
        }
      }
    }
  }
  for (const el of project.ui) mark(el.asset)
  for (const asset of project.assets) {
    if (asset.type === 'material') {
      const props = asset.properties as Record<string, any>
      mark(props?.texture)
      mark(props?.textureUrl)
    }
    if (asset.type === 'particle') mark((asset.properties as any)?.texture)
  }
  return used
}

const isValidSemver = (v: string) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v)

/** Run the full pre-export audit. `opts.cleanup` also reports (not applies) unused-texture autofix. */
export function auditProject(project: Project, opts: { steamEnabled?: boolean } = {}): AuditReport {
  const findings: AuditFinding[] = []
  const assets = project.assets
  const assetIds = new Set(assets.map((a) => a.id))
  const refs = collectAssetReferences(project)
  let brokenReferences = 0

  // 1. Broken asset links: every referenced id must exist.
  for (const [assetId, where] of refs) {
    if (!assetIds.has(assetId)) {
      brokenReferences++
      findings.push({
        severity: 'error',
        area: 'assets',
        message: `Missing asset "${assetId}" referenced by ${where[0]}`,
        assetId,
      })
    }
  }

  // 2. Empty required asset payloads on entities (silent runtime no-ops).
  for (const scene of project.scenes) {
    for (const e of scene.entities) {
      for (const c of e.components) {
        if (c.type === 'script' && !c.asset) {
          findings.push({
            severity: 'warning',
            area: 'entities',
            message: `Script component on "${e.name}" (${scene.name}) has no script asset`,
            entityId: e.id,
          })
        }
        if (c.type === 'audio' && !c.asset) {
          findings.push({
            severity: 'warning',
            area: 'entities',
            message: `Audio Source on "${e.name}" (${scene.name}) has no audio clip`,
            entityId: e.id,
          })
        }
        if (c.type === 'eventGraph' && !c.asset) {
          findings.push({
            severity: 'warning',
            area: 'entities',
            message: `Event Graph on "${e.name}" (${scene.name}) has no graph asset`,
            entityId: e.id,
          })
        }
      }
    }
  }

  // 3. Unused textures (optional cleanup).
  const usedTextures = collectUsedTextureIds(project)
  const unusedTextures = assets
    .filter((a) => a.type === 'texture' && !usedTextures.has(a.id))
    .map((a) => a.id)
  for (const id of unusedTextures) {
    const asset = assets.find((a) => a.id === id)!
    findings.push({
      severity: 'info',
      area: 'assets',
      message: `Texture "${asset.name}" is not referenced by any entity, HUD widget or material`,
      assetId: id,
      autofix: 'remove-unused-textures',
    })
  }

  // 4. Icon.
  const exportCfg = (project.settings as any).export || {}
  if (!exportCfg.iconDataUrl) {
    findings.push({
      severity: 'warning',
      area: 'icon',
      message: 'No custom app icon set — desktop builds fall back to the default Miniforge icon',
      autofix: undefined,
    })
  }

  // 5. Export identity & settings. An explicitly emptied app name is an error;
  // when the key is absent the project name is used as a fallback.
  const appName = String(exportCfg.appName ?? project.name ?? '')
  if (!appName.trim()) {
    findings.push({ severity: 'error', area: 'settings', message: 'Export app name is empty' })
  }
  if (exportCfg.version && !isValidSemver(String(exportCfg.version))) {
    findings.push({
      severity: 'warning',
      area: 'settings',
      message: `Version "${exportCfg.version}" is not valid SemVer (x.y.z)`,
    })
  }
  const identifier = String(exportCfg.identifier || '')
  if (identifier && !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(identifier)) {
    findings.push({
      severity: 'warning',
      area: 'web',
      message: `Bundle identifier "${identifier}" should look like dev.miniforge.game.yourgame`,
    })
  }
  if (!project.description) {
    findings.push({
      severity: 'info',
      area: 'settings',
      message: 'Project has no description — store listings and the community page will look bare',
    })
  }

  // 6. Steam settings.
  const steam = (project.settings as any).steam
  if (opts.steamEnabled ?? steam?.enabled) {
    const appId = Number(steam?.appId || 0)
    if (!appId || appId === 480) {
      findings.push({
        severity: 'warning',
        area: 'steam',
        message: 'Steam is enabled but AppID is the Spacewar test app (480) — replace it with your own AppID before shipping',
      })
    }
    if (!steam?.richPresence) {
      findings.push({
        severity: 'info',
        area: 'steam',
        message: 'Steam Rich Presence is not configured — friends will not see "Playing <level>" status',
      })
    }
  }

  const counts = {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    infos: findings.filter((f) => f.severity === 'info').length,
  }
  return {
    findings,
    counts,
    stats: {
      assets: assets.length,
      entities: project.scenes.reduce((n, s) => n + s.entities.length, 0),
      unusedTextures,
      brokenReferences,
    },
    readyToExport: counts.errors === 0,
  }
}

/** Apply the unused-texture cleanup. Returns the number of removed assets. */
export function removeUnusedTextures(project: Project): number {
  const used = collectUsedTextureIds(project)
  const before = project.assets.length
  project.assets = project.assets.filter(
    (a) => !(a.type === 'texture' && !used.has(a.id)),
  )
  return before - project.assets.length
}
