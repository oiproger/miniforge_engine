import React, { useState } from 'react'
import { Settings2, Upload, RotateCcw, Monitor, Globe, Package, ShieldCheck, AlertTriangle, CheckCircle2, Info, Wrench, Smartphone } from 'lucide-react'
import {
  auditProject,
  defaultExportSettings,
  DEFAULT_CROSS_PLATFORM_EXPORT_SETTINGS,
  removeUnusedTextures,
  type AuditFinding,
  type AuditReport,
  type CrossPlatformExportSettings,
  type ExportSettingsConfig,
  type Project,
} from '../../../packages/project-schema/src'
import { Field, Numeric } from './Fields'
import defaultIconUrl from '../../editor-desktop/src-tauri/icons/icon.png?url'

export function ExportSettingsPanel({
  p,
  edit,
  localTemplates,
  onPickLocalTemplate,
}: {
  p: Project
  edit: (fn: (project: Project) => void) => void
  localTemplates: Partial<Record<'windows' | 'macos' | 'linux', { name: string; bytes: Uint8Array }>>
  onPickLocalTemplate: (platform: 'windows' | 'macos' | 'linux', file: File) => void
}) {
  const cfg: ExportSettingsConfig = {
    ...defaultExportSettings(p),
    ...(p.settings.export || {}),
  }

  const [iconErr, setIconErr] = useState('')
  // v3.3 Pre-Export Audit
  const [audit, setAudit] = useState<AuditReport | null>(null)

  const xpCfg: CrossPlatformExportSettings = {
    ...DEFAULT_CROSS_PLATFORM_EXPORT_SETTINGS,
    ...(p.settings.crossPlatformExport || {}),
  }

  const patchCfg = (patch: Partial<ExportSettingsConfig>) => {
    edit((n) => {
      n.settings.export = {
        ...defaultExportSettings(n),
        ...(n.settings.export || {}),
        ...patch,
      }
    })
  }

  const patchXp = (patch: Partial<CrossPlatformExportSettings>) => {
    edit((n) => {
      n.settings.crossPlatformExport = {
        ...DEFAULT_CROSS_PLATFORM_EXPORT_SETTINGS,
        ...(n.settings.crossPlatformExport || {}),
        ...patch,
      }
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
      {/* App Identity */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#f3a05d' }}>
          <Settings2 size={13} /> Application Identity
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="App Name">
            <input
              value={cfg.appName}
              placeholder={p.name}
              onChange={(e) => patchCfg({ appName: e.target.value })}
            />
          </Field>
          <Field label="Version (SemVer)">
            <input
              value={cfg.version}
              placeholder="1.0.0"
              onChange={(e) => patchCfg({ version: e.target.value })}
            />
          </Field>
          <Field label="Bundle Identifier">
            <input
              value={cfg.identifier}
              placeholder="dev.miniforge.game.mygame"
              onChange={(e) => patchCfg({ identifier: e.target.value })}
            />
          </Field>
          <Field label="Author / Studio">
            <input
              value={cfg.author || ''}
              placeholder="Indie Studio"
              onChange={(e) => patchCfg({ author: e.target.value })}
            />
          </Field>
        </div>

        {/* Custom App Icon */}
        <Field label="Application Icon (PNG recommended, 256×256 or 512×512)">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <img
                src={cfg.iconDataUrl || defaultIconUrl}
                alt={cfg.iconDataUrl ? 'Custom App Icon' : 'Default Miniforge Icon'}
                style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', border: '1px solid #384452', background: '#0d1117', display: 'block' }}
              />
              {!cfg.iconDataUrl && (
                <span style={{ position: 'absolute', bottom: -5, left: '50%', transform: 'translateX(-50%)', background: '#1c2430', border: '1px solid #384452', borderRadius: 4, padding: '0 4px', fontSize: 9, color: '#f59e0b', whiteSpace: 'nowrap' }}>
                  Miniforge
                </span>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <label className="mf-btn" style={{ fontSize: 11.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Upload size={12} /> Upload Icon
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/x-icon"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      if (file.size > 4 * 1024 * 1024) {
                        setIconErr('Icon must be under 4 MB')
                        return
                      }
                      setIconErr('')
                      const reader = new FileReader()
                      reader.onload = () => patchCfg({ iconDataUrl: String(reader.result || '') })
                      reader.readAsDataURL(file)
                    }}
                  />
                </label>
                {cfg.iconDataUrl && (
                  <button type="button" className="mf-btn" style={{ fontSize: 11.5 }} onClick={() => patchCfg({ iconDataUrl: '' })}>
                    <RotateCcw size={11} /> Reset
                  </button>
                )}
              </div>
              {iconErr && <span style={{ fontSize: 11, color: '#f87171' }}>{iconErr}</span>}
            </div>
          </div>
        </Field>
      </div>

      {/* Window Configuration */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#58b8ff' }}>
          <Monitor size={13} /> Desktop Window Settings
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="Window Width (px)">
            <Numeric label="Width" value={cfg.windowWidth} min={320} max={3840} step={16} change={(v) => patchCfg({ windowWidth: Math.round(v) })} />
          </Field>
          <Field label="Window Height (px)">
            <Numeric label="Height" value={cfg.windowHeight} min={240} max={2160} step={16} change={(v) => patchCfg({ windowHeight: Math.round(v) })} />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', paddingTop: 2 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={cfg.fullscreen} onChange={(e) => patchCfg({ fullscreen: e.target.checked })} />
            Start Fullscreen
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={cfg.resizable} onChange={(e) => patchCfg({ resizable: e.target.checked })} />
            Resizable Window
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={cfg.decorated} onChange={(e) => patchCfg({ decorated: e.target.checked })} />
            Show Titlebar / Frame
          </label>
        </div>
      </div>

      {/* Desktop Export Mode & Export Templates */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#7ee787' }}>
          <Package size={13} /> Desktop Packaging Mode (Export Templates)
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className={cfg.desktopMode === 'template' ? 'mf-primary' : 'mf-btn'}
            style={{ padding: '8px 10px', fontSize: 12, textAlign: 'left' }}
            onClick={() => patchCfg({ desktopMode: 'template' })}
          >
            <div><strong>Instant Executable (Template)</strong></div>
            <div style={{ fontSize: 10.5, opacity: 0.85, marginTop: 2 }}>Packages prebuilt player + game/ in 1s (no Rust needed)</div>
          </button>
          <button
            type="button"
            className={cfg.desktopMode === 'source' ? 'mf-primary' : 'mf-btn'}
            style={{ padding: '8px 10px', fontSize: 12, textAlign: 'left' }}
            onClick={() => patchCfg({ desktopMode: 'source' })}
          >
            <div><strong>Tauri Source Project (.zip)</strong></div>
            <div style={{ fontSize: 10.5, opacity: 0.85, marginTop: 2 }}>Compile native installer (.exe/.dmg/.deb) on target OS</div>
          </button>
        </div>

        {cfg.desktopMode === 'template' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
            <Field label="Export Templates Base URL (folder with miniforge-player-windows.exe / -macos / -linux)">
              <input
                value={cfg.templateBaseUrl || 'https://github.com/oiproger/miniforge_engine/releases/latest/download/'}
                placeholder="https://github.com/oiproger/miniforge_engine/releases/latest/download/"
                onChange={(e) => patchCfg({ templateBaseUrl: e.target.value })}
              />
            </Field>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              Or load a local prebuilt player binary for offline instant export:
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
              {(['windows', 'macos', 'linux'] as const).map((plat) => (
                <label
                  key={plat}
                  className="mf-btn"
                  style={{
                    fontSize: 11,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                    padding: '6px 8px',
                    borderColor: localTemplates[plat] ? '#22c55e' : undefined,
                  }}
                >
                  <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{plat} Player</span>
                  <span style={{ fontSize: 10, color: localTemplates[plat] ? '#7ee787' : '#8b9bb0' }}>
                    {localTemplates[plat] ? `Loaded (${(localTemplates[plat]!.bytes.length / 1e6).toFixed(1)} MB)` : 'Pick file…'}
                  </span>
                  <input
                    type="file"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onPickLocalTemplate(plat, f)
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Performance: Event Graph Nativization */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#fbbf24' }}>
          Event Graph Nativization (AOT JS Compiler)
        </strong>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(cfg.nativizeEventGraphs)}
            onChange={(e) => patchCfg({ nativizeEventGraphs: e.target.checked })}
          />
          <span><strong>Compile Event Graphs to native JavaScript on export</strong></span>
        </label>
        <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>
          Replaces the runtime graph interpreter with ahead-of-time compiled ES modules during export (Web, Yandex Games, Poki, Desktop). Faster loop execution, zero <code>eval()</code>, 100% CSP-safe. Editor Play preview continues using the live interpreter for instant iteration.
        </div>
      </div>

      {/* Web Meta */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#cbd5e1' }}>
          <Globe size={13} /> Web / HTML5 Settings
        </strong>
        <Field label="Page Background Color">
          <input
            type="color"
            value={cfg.webBackground || '#0d1117'}
            onChange={(e) => patchCfg({ webBackground: e.target.value })}
            style={{ width: 64, height: 28, padding: 2 }}
          />
        </Field>
      </div>

      {/* Cross-Platform Export (PWA / Mobile / VR / Offline) */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#38bdf8' }}>
          <Smartphone size={13} /> Cross-Platform Export (PWA / Mobile / VR)
        </strong>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="PWA Theme Color">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="color"
                value={xpCfg.pwaThemeColor}
                onChange={(e) => patchXp({ pwaThemeColor: e.target.value })}
                style={{ width: 52, height: 26, padding: 2 }}
              />
              <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>{xpCfg.pwaThemeColor}</span>
            </div>
          </Field>
          <Field label="PWA Background Color">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="color"
                value={xpCfg.pwaBackgroundColor}
                onChange={(e) => patchXp({ pwaBackgroundColor: e.target.value })}
                style={{ width: 52, height: 26, padding: 2 }}
              />
              <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>{xpCfg.pwaBackgroundColor}</span>
            </div>
          </Field>
          <Field label="PWA Display Mode">
            <select
              value={xpCfg.pwaDisplay}
              onChange={(e) => patchXp({ pwaDisplay: e.target.value as CrossPlatformExportSettings['pwaDisplay'] })}
            >
              <option value="standalone">Standalone</option>
              <option value="fullscreen">Fullscreen</option>
              <option value="minimal-ui">Minimal UI</option>
            </select>
          </Field>
          <Field label="PWA Orientation">
            <select
              value={xpCfg.pwaOrientation}
              onChange={(e) => patchXp({ pwaOrientation: e.target.value as CrossPlatformExportSettings['pwaOrientation'] })}
            >
              <option value="any">Any</option>
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </Field>
        </div>
        <Field label="Mobile Capacitor App ID (optional override)">
          <input
            value={xpCfg.mobileCapacitorAppId || ''}
            placeholder={cfg.identifier || 'dev.miniforge.app'}
            onChange={(e) => patchXp({ mobileCapacitorAppId: e.target.value })}
          />
        </Field>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', paddingTop: 2 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={xpCfg.vrAutoPrompt}
              onChange={(e) => patchXp({ vrAutoPrompt: e.target.checked })}
            />
            Auto-prompt VR in Play / WebXR
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={xpCfg.vrAllowDesktopEmulator}
              onChange={(e) => patchXp({ vrAllowDesktopEmulator: e.target.checked })}
            />
            Allow Desktop VR Emulator
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={xpCfg.offlineCacheEnabled}
              onChange={(e) => patchXp({ offlineCacheEnabled: e.target.checked })}
            />
            Offline Service Worker Cache (PWA)
          </label>
        </div>
      </div>

      {/* v3.3 Pre-Export Audit */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--panel)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: '#7ee787' }}>
            <ShieldCheck size={13} /> Pre-Export Audit (v3.3)
          </strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="mf-btn"
              style={{ fontSize: 11.5 }}
              onClick={() => {
                if (!audit) return
                edit((n) => {
                  const removed = removeUnusedTextures(n)
                  setAudit(auditProject(n, { steamEnabled: Boolean(n.settings.steam?.enabled) }))
                  setIconErr(removed ? `Cleaned ${removed} unused texture asset(s)` : '')
                })
              }}
              disabled={!audit || !audit.stats.unusedTextures.length}
              title={audit?.stats.unusedTextures.length ? 'Remove texture assets not referenced anywhere' : 'No unused textures found yet'}
            >
              <Wrench size={12} /> Clean Unused Textures{audit ? ` (${audit.stats.unusedTextures.length})` : ''}
            </button>
            <button
              type="button"
              className="mf-primary"
              style={{ padding: '5px 10px', fontSize: 11.5 }}
              onClick={() => setAudit(auditProject(p, { steamEnabled: Boolean(p.settings.steam?.enabled) }))}
            >
              <ShieldCheck size={12} /> Run Audit
            </button>
          </div>
        </div>
        {audit ? (
          <>
            <div style={{ display: 'flex', gap: 10, fontSize: 11.5, color: 'var(--muted)', flexWrap: 'wrap' }}>
              <span style={{ color: audit.counts.errors ? '#ff7b72' : '#7ee787' }}>{audit.counts.errors} errors</span>
              <span style={{ color: audit.counts.warnings ? '#fbbf24' : '#7ee787' }}>{audit.counts.warnings} warnings</span>
              <span>{audit.counts.infos} hints</span>
              <span>· {audit.stats.assets} assets · {audit.stats.entities} entities</span>
              <span style={{ fontWeight: 700, color: audit.readyToExport ? '#7ee787' : '#ff7b72' }}>
                {audit.readyToExport ? 'Ready to export' : 'Fix errors before building'}
              </span>
            </div>
            {audit.findings.length === 0 ? (
              <div style={{ fontSize: 12, color: '#7ee787', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={13} /> Everything looks clean — no broken links, no missing icons, settings valid.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 240, overflowY: 'auto' }}>
                {audit.findings.map((f: AuditFinding, i: number) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 6,
                      fontSize: 11.5,
                      padding: '6px 9px',
                      borderRadius: 7,
                      background: f.severity === 'error' ? 'rgba(229,83,75,0.1)' : f.severity === 'warning' ? 'rgba(251,191,36,0.08)' : 'rgba(148,163,184,0.07)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {f.severity === 'error' ? (
                      <AlertTriangle size={12} style={{ color: '#ff7b72', flexShrink: 0, marginTop: 2 }} />
                    ) : f.severity === 'warning' ? (
                      <AlertTriangle size={12} style={{ color: '#fbbf24', flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <Info size={12} style={{ color: '#8b9bb0', flexShrink: 0, marginTop: 2 }} />
                    )}
                    <span style={{ flex: 1, color: 'var(--text)', lineHeight: 1.4 }}>{f.message}</span>
                    <span style={{ fontSize: 9.5, color: '#64748b', textTransform: 'uppercase', flexShrink: 0, marginTop: 2 }}>{f.area}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
            Run a one-click pre-flight check before building: broken asset links, script/audio components with empty
            assets, unused textures (with optional cleanup), app icon, SemVer version, bundle identifier and Steam
            AppID / Rich Presence.
          </div>
        )}
        {iconErr && <div style={{ fontSize: 11.5, color: '#7ee787' }}>{iconErr}</div>}
      </div>
    </div>
  )
}
