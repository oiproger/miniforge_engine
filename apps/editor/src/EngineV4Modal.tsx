import { useEffect, useMemo, useState } from 'react'
import {
  ALL_SCRIPT_PERMISSIONS,
  I18nRegistry,
  MINIFORGE_ENGINE_VERSION,
  migrateProjectToV4,
  type EditorMode,
  type LocaleCode,
  type PerformanceProfileId,
  type PerformanceSettings,
  type Project,
  type ScriptPermission,
  type SecuritySettings,
  type SimulationSettings,
} from '../../../packages/project-schema/src'
import {
  CapabilityManager,
  PERFORMANCE_PROFILES,
  type DeviceCapabilities,
} from '../../../packages/runtime/src'

export interface EngineV4SavePayload {
  language: LocaleCode
  editorMode: EditorMode
  performance: PerformanceSettings
  simulation: SimulationSettings
  security: SecuritySettings
}

interface EngineV4ModalProps {
  p: Project
  onSave: (payload: EngineV4SavePayload) => void
  onClose: () => void
}

const PROFILES: PerformanceProfileId[] = ['low', 'balanced', 'high', 'vr']
const MODES: EditorMode[] = ['beginner', 'advanced', 'professional']

function buildPerformanceFromProfile(
  prof: PerformanceProfileId,
  prev?: PerformanceSettings,
): PerformanceSettings {
  const s = PERFORMANCE_PROFILES[prof] || PERFORMANCE_PROFILES.balanced
  return {
    ...(prev || {}),
    profile: prof,
    resolutionScale: s.resolutionScale,
    shadowsEnabled: s.shadows,
    cullDistance: s.cullDistance,
    lightCullDistance: s.lightCullDistance,
    particleCullDistance: s.particleCullDistance,
    animationThrottle: s.animationThrottle,
    anisotropy: s.anisotropy,
    maxActiveEntities: s.maxActiveEntities,
  }
}

export function EngineV4Modal({ p, onSave, onClose }: EngineV4ModalProps) {
  const migrated = useMemo(() => migrateProjectToV4(p), [p])
  const initialLang: LocaleCode = String(migrated.settings.language || 'en').startsWith('ru') ? 'ru' : 'en'
  const initialPerf = useMemo(() => {
    const raw = migrated.settings.performance as PerformanceSettings
    const base = buildPerformanceFromProfile(raw.profile || 'balanced', raw)
    return {
      ...base,
      resolutionScale: raw.resolutionScale ?? base.resolutionScale,
      shadowsEnabled: raw.shadowsEnabled ?? base.shadowsEnabled,
      cullDistance: raw.cullDistance ?? base.cullDistance,
      maxActiveEntities: raw.maxActiveEntities ?? base.maxActiveEntities,
    }
  }, [migrated])

  const [language, setLanguage] = useState<LocaleCode>(initialLang)
  const [editorMode, setEditorMode] = useState<EditorMode>(migrated.settings.editorMode || 'professional')
  const [performance, setPerformance] = useState<PerformanceSettings>(initialPerf)
  const [simulation, setSimulation] = useState<SimulationSettings>(migrated.settings.simulation)
  const [security, setSecurity] = useState<SecuritySettings>(migrated.settings.security)
  const [caps, setCaps] = useState<DeviceCapabilities | null>(null)
  const [capError, setCapError] = useState<string>('')

  const i18n = useMemo(() => new I18nRegistry(language), [language])
  const capManager = useMemo(() => new CapabilityManager(), [])

  useEffect(() => {
    let active = true
    capManager
      .probe()
      .then((res) => {
        if (active) setCaps(res)
      })
      .catch((err) => {
        if (active) setCapError(String(err))
      })
    return () => {
      active = false
    }
  }, [capManager])

  const spec = PERFORMANCE_PROFILES[performance.profile] || PERFORMANCE_PROFILES.balanced
  const activeScale = performance.resolutionScale ?? spec.resolutionScale
  const activeShadows = performance.shadowsEnabled ?? spec.shadows
  const selectedPermissions = new Set<ScriptPermission>(security.allowedPermissions || [])

  const togglePermission = (perm: ScriptPermission) => {
    const next = new Set(selectedPermissions)
    if (next.has(perm)) next.delete(perm)
    else next.add(perm)
    setSecurity({ ...security, allowedPermissions: Array.from(next) })
  }

  const handleSelectProfile = (prof: PerformanceProfileId) => {
    const nextPerf = buildPerformanceFromProfile(prof, performance)
    setPerformance(nextPerf)
    setSimulation((sim) => ({
      ...sim,
      fixedStepHz: PERFORMANCE_PROFILES[prof].recommendedFixedStepHz,
    }))
  }

  const handleSave = () => {
    onSave({
      language,
      editorMode,
      performance,
      simulation,
      security,
    })
    onClose()
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="dialog"
        style={{ width: 760, maxWidth: '94vw', maxHeight: '88vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0 }}>{i18n.t('app.engineTitle')}</h3>
            <small style={{ opacity: 0.7 }}>
              v{MINIFORGE_ENGINE_VERSION} · Modular Architecture · Capabilities · Sandbox · Profiles
            </small>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 12, opacity: 0.8 }}>{i18n.t('ui.language')}:</span>
            <button
              type="button"
              className={language === 'en' ? 'primary' : ''}
              onClick={() => setLanguage('en')}
              style={{ padding: '4px 10px' }}
            >
              EN
            </button>
            <button
              type="button"
              className={language === 'ru' ? 'primary' : ''}
              onClick={() => setLanguage('ru')}
              style={{ padding: '4px 10px' }}
            >
              RU
            </button>
          </div>
        </div>

        {/* Editor Mode */}
        <section style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{i18n.t('mode.label')}</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                className={editorMode === m ? 'primary' : ''}
                onClick={() => setEditorMode(m)}
              >
                {i18n.t(`mode.${m}`)}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 12, opacity: 0.78 }}>{i18n.t(`mode.${editorMode}.desc`)}</div>
        </section>

        {/* Performance Profile */}
        <section style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 600 }}>{i18n.t('perf.title')}</span>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={Boolean(performance.autoDetect)}
                onChange={(e) => setPerformance({ ...performance, autoDetect: e.target.checked })}
              />
              Auto-detect on launch
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 12 }}>
            {PROFILES.map((prof) => (
              <button
                key={prof}
                type="button"
                className={performance.profile === prof ? 'primary' : ''}
                onClick={() => handleSelectProfile(prof)}
                style={{ fontSize: 12 }}
              >
                {i18n.t(`perf.${prof}`)}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, alignItems: 'center', marginBottom: 10 }}>
            <label style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span>
                {i18n.t('perf.resolutionScale')}: <b>{Math.round(activeScale * 100)}%</b>
              </span>
              <input
                type="range"
                min={0.4}
                max={1.0}
                step={0.05}
                value={activeScale}
                onChange={(e) => setPerformance({ ...performance, resolutionScale: Number(e.target.value) })}
              />
            </label>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={Boolean(activeShadows)}
                onChange={(e) => setPerformance({ ...performance, shadowsEnabled: e.target.checked })}
              />
              {i18n.t('perf.shadows')}
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 12, opacity: 0.85 }}>
            <div>{i18n.t('perf.reflections')}: <b>{spec.reflectionMode.toUpperCase()}</b></div>
            <div>{i18n.t('perf.cullDistance')}: <b>{performance.cullDistance ?? spec.cullDistance}m</b></div>
            <div>{i18n.t('perf.fixedStepHz')}: <b>{simulation.fixedStepHz} Hz</b></div>
          </div>
        </section>

        {/* Simulation Clock */}
        <section style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{i18n.t('sim.title')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <label style={{ fontSize: 12 }}>
              {i18n.t('sim.fixedStepHz')}
              <input
                type="number"
                min={15}
                max={240}
                value={simulation.fixedStepHz}
                onChange={(e) => setSimulation({ ...simulation, fixedStepHz: Number(e.target.value) || 60 })}
                style={{ width: '100%', marginTop: 4 }}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              {i18n.t('sim.maxSubSteps')}
              <input
                type="number"
                min={1}
                max={16}
                value={simulation.maxSubSteps}
                onChange={(e) => setSimulation({ ...simulation, maxSubSteps: Number(e.target.value) || 4 })}
                style={{ width: '100%', marginTop: 4 }}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              {i18n.t('sim.timeScale')}
              <input
                type="number"
                min={0}
                max={8}
                step={0.1}
                value={simulation.timeScale}
                onChange={(e) => setSimulation({ ...simulation, timeScale: Number(e.target.value) })}
                style={{ width: '100%', marginTop: 4 }}
              />
            </label>
          </div>
        </section>

        {/* Security & Sandbox */}
        <section style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{i18n.t('sec.title')}</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <button
              type="button"
              className={security.trustLevel === 'trusted' ? 'primary' : ''}
              onClick={() => setSecurity({ ...security, trustLevel: 'trusted' })}
            >
              {i18n.t('sec.trusted')}
            </button>
            <button
              type="button"
              className={security.trustLevel === 'untrusted' ? 'primary' : ''}
              onClick={() => setSecurity({ ...security, trustLevel: 'untrusted' })}
            >
              {i18n.t('sec.untrusted')}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 10 }}>
            <label style={{ fontSize: 12 }}>
              {i18n.t('sec.maxHookMs')}
              <input
                type="number"
                min={5}
                max={2000}
                value={security.maxHookMs ?? 50}
                onChange={(e) => setSecurity({ ...security, maxHookMs: Number(e.target.value) || 50 })}
                style={{ width: '100%', marginTop: 4 }}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              {i18n.t('sec.maxLoopIterations')}
              <input
                type="number"
                min={1000}
                max={10000000}
                step={10000}
                value={security.maxLoopIterations ?? 250000}
                onChange={(e) => setSecurity({ ...security, maxLoopIterations: Number(e.target.value) || 250000 })}
                style={{ width: '100%', marginTop: 4 }}
              />
            </label>
          </div>

          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={Boolean(security.allowUntrustedPlugins)}
              onChange={(e) => setSecurity({ ...security, allowUntrustedPlugins: e.target.checked })}
            />
            {i18n.t('sec.allowUntrustedPlugins')}
          </label>

          {security.trustLevel === 'untrusted' && (
            <div>
              <div style={{ fontSize: 12, opacity: 0.8, marginBottom: 6 }}>{i18n.t('sec.permissions')}:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {ALL_SCRIPT_PERMISSIONS.map((perm) => (
                  <label key={perm} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="checkbox"
                      checked={selectedPermissions.has(perm)}
                      onChange={() => togglePermission(perm)}
                    />
                    <code>{perm}</code>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Live Device Capabilities */}
        <section style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{i18n.t('cap.title')}</div>
          {capError && <div style={{ color: '#ff7b7b', fontSize: 12 }}>{capError}</div>}
          {!caps ? (
            <div style={{ fontSize: 12, opacity: 0.7 }}>Probing device capabilities…</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, fontSize: 12 }}>
              <div>
                {i18n.t('cap.webgl2')}:{' '}
                <b>{caps.webgl2.supported ? i18n.t('cap.supported') : i18n.t('cap.unsupported')}</b>
              </div>
              <div>
                {i18n.t('cap.webgpu')}:{' '}
                <b>{caps.webgpu.supported ? i18n.t('cap.supported') : i18n.t('cap.unsupported')}</b>
              </div>
              <div>
                {i18n.t('cap.wasm')}:{' '}
                <b>
                  {caps.wasm.supported
                    ? `${i18n.t('cap.supported')}${caps.wasm.simd ? ' (SIMD)' : ''}`
                    : i18n.t('cap.unsupported')}
                </b>
              </div>
              <div>
                {i18n.t('cap.webxr')}:{' '}
                <b>{caps.webxr.immersiveVr ? i18n.t('cap.supported') : i18n.t('cap.unsupported')}</b>
              </div>
              <div>
                {i18n.t('cap.computeBackend')}:{' '}
                <code>{capManager.selectComputeBackend(caps)}</code>
              </div>
              <div>
                {i18n.t('cap.recommendedProfile')}:{' '}
                <code>{capManager.recommendPerformanceProfile(caps)}</code>
              </div>
            </div>
          )}
        </section>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" onClick={onClose}>
            {i18n.t('ui.cancel')}
          </button>
          <button type="button" className="primary" onClick={handleSave}>
            {i18n.t('ui.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
