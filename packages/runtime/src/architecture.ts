export type EngineSubsystemId =
  | 'scene'
  | 'graphics'
  | 'physics'
  | 'compute'
  | 'xr'
  | 'lab'
  | 'ui3d'
  | 'edu'
  | 'export'
  | 'plugin'

export type EngineSubsystemStatus = 'idle' | 'ready' | 'running' | 'paused' | 'error' | 'disposed'

export interface EngineSubsystem {
  readonly id: EngineSubsystemId
  readonly name: string
  readonly version?: string
  init?(): void | Promise<void>
  onFixedUpdate?(fixedDt: number, stepIndex: number): void
  onRender?(renderDt: number, alpha: number): void
  dispose?(): void
  getStatus?(): EngineSubsystemStatus
}

export interface SimulationClockConfig {
  fixedStepHz?: number
  maxSubSteps?: number
  timeScale?: number
  maxFrameDt?: number
}

export interface SimulationTickResult {
  subSteps: number
  alpha: number
  simTime: number
  renderTime: number
  clampedDt: number
}

export interface SimulationClockSnapshot {
  fixedStepHz: number
  fixedDt: number
  maxSubSteps: number
  timeScale: number
  paused: boolean
  simTime: number
  renderTime: number
  stepCount: number
  frameCount: number
  alpha: number
}

/**
 * Decoupled fixed-timestep simulation clock & render interpolation controller.
 * Keeps physics and scientific simulations deterministic and independent of display refresh rate.
 */
export class SimulationClock {
  private fixedStepHz: number
  private maxSubSteps: number
  private timeScale: number
  private maxFrameDt: number
  private accumulator = 0
  private paused = false
  private simTime = 0
  private renderTime = 0
  private stepCount = 0
  private frameCount = 0
  private alpha = 0

  constructor(config: SimulationClockConfig = {}) {
    this.fixedStepHz = this.clampHz(config.fixedStepHz ?? 60)
    this.maxSubSteps = this.clampSubSteps(config.maxSubSteps ?? 4)
    this.timeScale = this.clampTimeScale(config.timeScale ?? 1)
    this.maxFrameDt = Math.max(0.01, Math.min(1, config.maxFrameDt ?? 0.25))
  }

  private clampHz(hz: number): number {
    return Math.max(15, Math.min(240, Number.isFinite(hz) ? hz : 60))
  }

  private clampSubSteps(n: number): number {
    return Math.max(1, Math.min(16, Math.round(Number.isFinite(n) ? n : 4)))
  }

  private clampTimeScale(scale: number): number {
    return Math.max(0, Math.min(8, Number.isFinite(scale) ? scale : 1))
  }

  getFixedStepHz(): number {
    return this.fixedStepHz
  }

  setFixedStepHz(hz: number): number {
    this.fixedStepHz = this.clampHz(hz)
    return this.fixedStepHz
  }

  getFixedDt(): number {
    return 1 / this.fixedStepHz
  }

  getMaxSubSteps(): number {
    return this.maxSubSteps
  }

  setMaxSubSteps(n: number): number {
    this.maxSubSteps = this.clampSubSteps(n)
    return this.maxSubSteps
  }

  getTimeScale(): number {
    return this.timeScale
  }

  setTimeScale(scale: number): number {
    this.timeScale = this.clampTimeScale(scale)
    return this.timeScale
  }

  isPaused(): boolean {
    return this.paused
  }

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
  }

  setPaused(paused: boolean): void {
    this.paused = Boolean(paused)
  }

  reset(): void {
    this.accumulator = 0
    this.simTime = 0
    this.renderTime = 0
    this.stepCount = 0
    this.frameCount = 0
    this.alpha = 0
  }

  /**
   * Advances simulation accumulator by raw frame delta time and executes 0..maxSubSteps fixed steps,
   * followed by an optional render callback with interpolation factor alpha in [0, 1).
   */
  advance(
    rawDt: number,
    onFixedStep: (fixedDt: number, stepIndex: number) => void,
    onRender?: (renderDt: number, alpha: number) => void,
  ): SimulationTickResult {
    const safeDt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, this.maxFrameDt) : 0
    this.frameCount++
    this.renderTime += safeDt

    const fixedDt = this.getFixedDt()
    let subSteps = 0

    if (!this.paused && this.timeScale > 0 && safeDt > 0) {
      this.accumulator += safeDt * this.timeScale
      const maxAccum = fixedDt * this.maxSubSteps
      if (this.accumulator > maxAccum) {
        // Prevent spiral-of-death when frame rate drops far below fixedStepHz
        this.accumulator = maxAccum
      }
      while (this.accumulator + 1e-9 >= fixedDt && subSteps < this.maxSubSteps) {
        this.accumulator = Math.max(0, this.accumulator - fixedDt)
        this.stepCount++
        this.simTime += fixedDt
        onFixedStep(fixedDt, this.stepCount)
        subSteps++
      }
    }

    this.alpha = fixedDt > 0 ? Math.min(1, Math.max(0, this.accumulator / fixedDt)) : 0
    if (onRender) {
      onRender(safeDt, this.alpha)
    }

    return {
      subSteps,
      alpha: this.alpha,
      simTime: this.simTime,
      renderTime: this.renderTime,
      clampedDt: safeDt,
    }
  }

  /**
   * Executes exactly one deterministic fixed simulation step (works even while paused).
   */
  stepOnce(onFixedStep: (fixedDt: number, stepIndex: number) => void): number {
    const fixedDt = this.getFixedDt()
    this.stepCount++
    this.simTime += fixedDt
    this.accumulator = 0
    this.alpha = 0
    onFixedStep(fixedDt, this.stepCount)
    return this.simTime
  }

  getSnapshot(): SimulationClockSnapshot {
    return {
      fixedStepHz: this.fixedStepHz,
      fixedDt: this.getFixedDt(),
      maxSubSteps: this.maxSubSteps,
      timeScale: this.timeScale,
      paused: this.paused,
      simTime: this.simTime,
      renderTime: this.renderTime,
      stepCount: this.stepCount,
      frameCount: this.frameCount,
      alpha: this.alpha,
    }
  }
}

export interface EngineSubsystemSummary {
  id: EngineSubsystemId
  name: string
  version?: string
  status: EngineSubsystemStatus
}

/**
 * Modular Miniforge 4.0 Engine Kernel coordinating logical subsystems
 * (Scene, Graphics, Physics, Compute, XR, Lab, Edu, Export, Plugin)
 * with decoupled fixed-step simulation and rendering lifecycles.
 */
export class EngineKernel {
  readonly clock: SimulationClock
  private subsystems = new Map<EngineSubsystemId, EngineSubsystem>()
  private statuses = new Map<EngineSubsystemId, EngineSubsystemStatus>()

  constructor(clockConfig?: SimulationClockConfig) {
    this.clock = new SimulationClock(clockConfig)
  }

  register(subsystem: EngineSubsystem): void {
    this.subsystems.set(subsystem.id, subsystem)
    this.statuses.set(subsystem.id, subsystem.getStatus?.() ?? 'idle')
  }

  unregister(id: EngineSubsystemId): boolean {
    const sub = this.subsystems.get(id)
    if (!sub) return false
    try {
      sub.dispose?.()
    } catch (err) {
      console.error(`[Miniforge Kernel] Failed to dispose subsystem ${id}:`, err)
    }
    this.subsystems.delete(id)
    this.statuses.delete(id)
    return true
  }

  get<T extends EngineSubsystem = EngineSubsystem>(id: EngineSubsystemId): T | undefined {
    return this.subsystems.get(id) as T | undefined
  }

  has(id: EngineSubsystemId): boolean {
    return this.subsystems.has(id)
  }

  list(): EngineSubsystemSummary[] {
    const result: EngineSubsystemSummary[] = []
    for (const [id, sub] of this.subsystems.entries()) {
      result.push({
        id,
        name: sub.name,
        version: sub.version,
        status: sub.getStatus?.() ?? this.statuses.get(id) ?? 'idle',
      })
    }
    return result
  }

  async initAll(): Promise<void> {
    for (const [id, sub] of this.subsystems.entries()) {
      try {
        await sub.init?.()
        this.statuses.set(id, 'ready')
      } catch (err) {
        this.statuses.set(id, 'error')
        console.error(`[Miniforge Kernel] Subsystem ${id} init failed:`, err)
      }
    }
  }

  fixedStepAll(fixedDt: number, stepIndex: number): void {
    for (const [id, sub] of this.subsystems.entries()) {
      if (!sub.onFixedUpdate) continue
      try {
        this.statuses.set(id, 'running')
        sub.onFixedUpdate(fixedDt, stepIndex)
      } catch (err) {
        this.statuses.set(id, 'error')
        console.error(`[Miniforge Kernel] Subsystem ${id} fixedUpdate failed:`, err)
      }
    }
  }

  renderStepAll(renderDt: number, alpha: number): void {
    for (const [id, sub] of this.subsystems.entries()) {
      if (!sub.onRender) continue
      try {
        sub.onRender(renderDt, alpha)
      } catch (err) {
        this.statuses.set(id, 'error')
        console.error(`[Miniforge Kernel] Subsystem ${id} render failed:`, err)
      }
    }
  }

  tick(rawDt: number): SimulationTickResult {
    return this.clock.advance(
      rawDt,
      (fixedDt, stepIndex) => this.fixedStepAll(fixedDt, stepIndex),
      (renderDt, alpha) => this.renderStepAll(renderDt, alpha),
    )
  }

  disposeAll(): void {
    const entries = Array.from(this.subsystems.entries()).reverse()
    for (const [id, sub] of entries) {
      try {
        sub.dispose?.()
      } catch (err) {
        console.error(`[Miniforge Kernel] Subsystem ${id} dispose failed:`, err)
      }
      this.statuses.set(id, 'disposed')
    }
    this.subsystems.clear()
  }
}
