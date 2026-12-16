import type { PerformanceProfileId, PerformanceSettings } from '../../project-schema/src'
import type { GraphicsAPI } from './types'

export interface PerformanceProfileSpec {
  id: PerformanceProfileId
  resolutionScale: number
  renderQuality: 'low' | 'medium' | 'high'
  anisotropy: number
  mipmaps: boolean
  shadows: boolean
  shadowRange: number
  reflections: boolean
  reflectionMode: 'off' | 'baked' | 'realtime'
  postProcess: boolean
  cullDistance: number
  lightCullDistance: number
  particleCullDistance: number
  animationThrottle: boolean
  maxActiveEntities: number
  recommendedFixedStepHz: number
  particleBudget: number
}

export const PERFORMANCE_PROFILES: Record<PerformanceProfileId, PerformanceProfileSpec> = {
  low: {
    id: 'low',
    resolutionScale: 0.65,
    renderQuality: 'low',
    anisotropy: 1,
    mipmaps: true,
    shadows: false,
    shadowRange: 24,
    reflections: false,
    reflectionMode: 'off',
    postProcess: false,
    cullDistance: 65,
    lightCullDistance: 30,
    particleCullDistance: 25,
    animationThrottle: true,
    maxActiveEntities: 250,
    recommendedFixedStepHz: 30,
    particleBudget: 60,
  },
  balanced: {
    id: 'balanced',
    resolutionScale: 1.0,
    renderQuality: 'medium',
    anisotropy: 4,
    mipmaps: true,
    shadows: true,
    shadowRange: 48,
    reflections: false,
    reflectionMode: 'baked',
    postProcess: true,
    cullDistance: 140,
    lightCullDistance: 70,
    particleCullDistance: 60,
    animationThrottle: true,
    maxActiveEntities: 1000,
    recommendedFixedStepHz: 60,
    particleBudget: 250,
  },
  high: {
    id: 'high',
    resolutionScale: 1.0,
    renderQuality: 'high',
    anisotropy: 16,
    mipmaps: true,
    shadows: true,
    shadowRange: 80,
    reflections: true,
    reflectionMode: 'realtime',
    postProcess: true,
    cullDistance: 280,
    lightCullDistance: 140,
    particleCullDistance: 120,
    animationThrottle: false,
    maxActiveEntities: 4000,
    recommendedFixedStepHz: 60,
    particleBudget: 800,
  },
  vr: {
    id: 'vr',
    resolutionScale: 0.9,
    renderQuality: 'medium',
    anisotropy: 4,
    mipmaps: true,
    shadows: false,
    shadowRange: 32,
    reflections: false,
    reflectionMode: 'baked',
    postProcess: false,
    cullDistance: 120,
    lightCullDistance: 55,
    particleCullDistance: 45,
    animationThrottle: true,
    maxActiveEntities: 800,
    recommendedFixedStepHz: 90,
    particleBudget: 180,
  },
}

export function getPerformanceProfileSpec(
  profileId: PerformanceProfileId,
  overrides?: Partial<PerformanceSettings>,
): PerformanceProfileSpec {
  const base = PERFORMANCE_PROFILES[profileId] ?? PERFORMANCE_PROFILES.balanced
  const shadows = typeof overrides?.shadowsEnabled === 'boolean' ? overrides.shadowsEnabled : base.shadows
  return {
    ...base,
    resolutionScale:
      typeof overrides?.resolutionScale === 'number' && Number.isFinite(overrides.resolutionScale)
        ? Math.max(0.4, Math.min(1.0, overrides.resolutionScale))
        : base.resolutionScale,
    shadows,
    maxActiveEntities:
      typeof overrides?.maxActiveEntities === 'number' && Number.isFinite(overrides.maxActiveEntities)
        ? Math.max(50, Math.round(overrides.maxActiveEntities))
        : base.maxActiveEntities,
  }
}

export function applyPerformanceProfile(
  profileId: PerformanceProfileId,
  graphics?: Partial<GraphicsAPI> | null,
  overrides?: Partial<PerformanceSettings>,
): PerformanceProfileSpec {
  const spec = getPerformanceProfileSpec(profileId, overrides)
  if (graphics) {
    const safeCall = (fn?: () => void) => {
      try {
        fn?.()
      } catch {
        // Partial or headless RenderWorld mock may omit optional graphics setters
      }
    }
    safeCall(() => graphics.setResolutionScale?.(spec.resolutionScale))
    safeCall(() =>
      graphics.setRenderQuality?.({
        anisotropy: spec.anisotropy,
        mipmaps: spec.mipmaps,
        frustumCulling: true,
        sortTransparent: spec.renderQuality !== 'low',
      }),
    )
    safeCall(() => graphics.setShadows?.(spec.shadows, spec.shadowRange))
    safeCall(() => graphics.setReflections?.(spec.reflectionMode))
    safeCall(() =>
      graphics.setPostProcess?.({
        ao: spec.postProcess && spec.renderQuality === 'high' ? 0.35 : 0,
        bloom: spec.postProcess ? 0.25 : 0,
        vignette: 0,
        dof: 0,
      }),
    )
    safeCall(() => graphics.setCullDistance?.(spec.cullDistance))
    safeCall(() =>
      graphics.setOptimization?.({
        lightCullDistance: spec.lightCullDistance,
        particleCullDistance: spec.particleCullDistance,
        animationThrottle: spec.animationThrottle,
      }),
    )
  }
  return spec
}
