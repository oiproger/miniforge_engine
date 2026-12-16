import { DEFAULT_XR_SETTINGS, type Vec3, type XRSettings } from '../../../project-schema/src'
import { computeTeleportArc, forwardFromEuler, raycastXRPanel, XRGrabSystem } from './interactions'
import type {
  XRControllerState,
  XREmulatorInputPatch,
  XREventName,
  XREventPayloads,
  XRHandedness,
  XRMode,
  XRPanelHit,
  XRPose,
  XRRuntimeOptions,
  XRSceneAdapter,
  XRTeleportArc,
} from './types'
import { DesktopXREmulator, WebXRHardwareBridge } from './webxrBackend'

export * from './types'
export * from './interactions'
export * from './webxrBackend'
export * from './playOverlay'

type Listener<K extends XREventName> = (payload: XREventPayloads[K]) => void

/**
 * Miniforge 4.0 Block III — WebXR / VR Runtime Subsystem.
 *
 * Manages immersive WebXR sessions, Desktop VR Emulator fallback,
 * parabolic teleportation, snap-turn & smooth locomotion, Grab & Throw physics,
 * and 3D world-space interactive UI panels.
 */
export class XRRuntime {
  private settings: Required<XRSettings>
  private canvas: HTMLCanvasElement | null
  private sceneAdapter?: XRSceneAdapter
  private mode: XRMode = 'none'
  private rigPosition: Vec3 = [0, 0, 0]
  private rigYaw = 0

  private hardware = new WebXRHardwareBridge()
  private emulator: DesktopXREmulator
  private grabSystem = new XRGrabSystem()

  private prevTrigger: Record<XRHandedness, number> = { left: 0, right: 0 }
  private prevGrip: Record<XRHandedness, number> = { left: 0, right: 0 }
  private prevSnapAxis = 0
  private teleportArc: XRTeleportArc = { active: false, valid: false, points: [], target: null, hand: 'right' }
  private controllers: Record<XRHandedness, XRControllerState>

  private listeners = new Map<XREventName, Set<Listener<XREventName>>>()

  constructor(options: XRRuntimeOptions = {}) {
    this.settings = { ...DEFAULT_XR_SETTINGS, ...(options.settings ?? {}) }
    this.canvas = options.canvas ?? null
    this.sceneAdapter = options.sceneAdapter
    this.emulator = new DesktopXREmulator(this.settings.eyeHeight)
    this.controllers = {
      left: this.emulator.getWorldController('left', this.rigPosition, this.rigYaw),
      right: this.emulator.getWorldController('right', this.rigPosition, this.rigYaw),
    }
  }

  setSceneAdapter(adapter: XRSceneAdapter): void {
    this.sceneAdapter = adapter
  }

  getSettings(): Required<XRSettings> {
    return { ...this.settings }
  }

  updateSettings(patch: Partial<XRSettings>): void {
    this.settings = { ...this.settings, ...patch }
    this.emulator.eyeHeight = this.settings.eyeHeight
  }

  async isSupported(): Promise<boolean> {
    return WebXRHardwareBridge.isImmersiveVRSupported()
  }

  getMode(): XRMode {
    return this.mode
  }

  isActive(): boolean {
    return this.mode !== 'none'
  }

  isDesktopEmulatorAllowed(): boolean {
    return this.settings.allowDesktopEmulator !== false && this.settings.emulateInEditor !== false
  }

  async enterVR(opts?: { emulator?: boolean }): Promise<XRMode> {
    if (this.mode !== 'none') return this.mode

    const forceEmulator = opts?.emulator === true
    if (!forceEmulator && (await WebXRHardwareBridge.isImmersiveVRSupported())) {
      try {
        const started = await this.hardware.start(
          this.settings.referenceSpace,
          this.canvas,
          () => {
            const prev = this.mode
            this.mode = 'none'
            this.grabSystem.clear()
            this.emit('sessionEnd', { previousMode: prev })
          },
          this.settings.enableHandTracking,
        )
        if (started) {
          this.mode = 'immersive-vr'
          this.emit('sessionStart', { mode: this.mode })
          return this.mode
        }
      } catch {
        // Fall through to Desktop VR Emulator if permitted
      }
    }

    if (this.isDesktopEmulatorAllowed() && (forceEmulator || this.settings.emulateInEditor)) {
      this.mode = 'desktop-emulator'
      this.emit('sessionStart', { mode: this.mode })
      return this.mode
    }

    throw new Error('WebXR immersive-vr is unavailable and Desktop VR Emulator is disabled.')
  }

  async exitVR(): Promise<void> {
    if (this.mode === 'none') return
    const prev = this.mode
    this.mode = 'none'
    this.grabSystem.clear()
    this.teleportArc = { active: false, valid: false, points: [], target: null, hand: 'right' }
    if (prev === 'immersive-vr') {
      await this.hardware.stop()
    }
    this.emit('sessionEnd', { previousMode: prev })
  }

  getRigPosition(): Vec3 {
    return [...this.rigPosition] as Vec3
  }

  getRigYaw(): number {
    return this.rigYaw
  }

  setRigPosition(pos: Vec3): void {
    this.rigPosition = [pos[0], pos[1], pos[2]]
  }

  getHeadPose(): XRPose {
    if (this.mode === 'immersive-vr') {
      const hp = this.hardware.getHeadPose()
      if (hp) {
        return {
          position: [
            this.rigPosition[0] + hp.position[0],
            this.rigPosition[1] + hp.position[1],
            this.rigPosition[2] + hp.position[2],
          ],
          rotation: [...hp.rotation] as Vec3,
          quaternion: [...hp.quaternion] as [number, number, number, number],
        }
      }
    }
    return this.emulator.getWorldHeadPose(this.rigPosition, this.rigYaw)
  }

  getController(hand: XRHandedness): XRControllerState {
    return this.controllers[hand]
  }

  getTeleportArc(): XRTeleportArc {
    return this.teleportArc
  }

  setEmulatorInput(patch: XREmulatorInputPatch): void {
    this.emulator.applyPatch(patch)
    if (this.mode === 'desktop-emulator') {
      this.syncControllerPoses()
    }
  }

  teleportTo(target: Vec3): boolean {
    const from: Vec3 = [...this.rigPosition] as Vec3
    this.rigPosition = [target[0], target[1], target[2]]
    this.syncControllerPoses()
    this.emit('teleport', { from, to: [...this.rigPosition] as Vec3 })
    return true
  }

  snapTurn(degrees?: number): number {
    const deg = degrees ?? this.settings.snapTurnDegrees
    this.rigYaw += (deg * Math.PI) / 180
    this.syncControllerPoses()
    this.emit('snapTurn', { degrees: deg, rigYaw: this.rigYaw })
    return this.rigYaw
  }

  grab(hand: XRHandedness, entityId?: string): string | null {
    if (!this.sceneAdapter) return null
    const ctrl = this.controllers[hand]
    const grabbables = this.sceneAdapter.listGrabbables()
    const target = entityId
      ? grabbables.find((g) => g.id === entityId && g.enabled) ?? null
      : this.grabSystem.findCandidate(ctrl.pose.position, ctrl.rayOrigin, ctrl.rayDirection, grabbables)
    if (!target) return null
    if (!this.grabSystem.grab(hand, ctrl.pose.position, target)) return null
    ctrl.grabbedEntityId = target.id
    this.emit('grab', { hand, entityId: target.id })
    return target.id
  }

  release(hand: XRHandedness): boolean {
    const res = this.grabSystem.release(hand)
    if (!res) return false
    this.controllers[hand].grabbedEntityId = null
    if (res.resetPosition && this.sceneAdapter) {
      this.sceneAdapter.setEntityTransform(res.entityId, res.resetPosition)
    } else if (this.sceneAdapter?.applyThrowVelocity) {
      this.sceneAdapter.applyThrowVelocity(res.entityId, res.throwVelocity)
    }
    this.emit('release', { hand, entityId: res.entityId, throwVelocity: res.throwVelocity })
    return true
  }

  raycastPanels(hand: XRHandedness): XRPanelHit | null {
    if (!this.sceneAdapter) return null
    const ctrl = this.controllers[hand]
    const viewerPos = this.getHeadPose().position
    let best: XRPanelHit | null = null
    for (const panel of this.sceneAdapter.listPanels()) {
      const hit = raycastXRPanel(ctrl.rayOrigin, ctrl.rayDirection, panel, viewerPos)
      if (hit && (!best || hit.distance < best.distance)) best = hit
    }
    return best
  }

  clickPanel(hand: XRHandedness): XRPanelHit | null {
    const hit = this.raycastPanels(hand)
    if (hit) {
      this.emit('panelClick', { hand, entityId: hit.entityId, uv: hit.uv })
    }
    return hit
  }

  setPanelText(entityId: string, text: string): void {
    this.sceneAdapter?.setPanelText?.(entityId, text)
  }

  private syncControllerPoses(): void {
    for (const hand of ['left', 'right'] as const) {
      const prevGrabbed = this.grabSystem.getGrabbedId(hand)
      if (this.mode === 'immersive-vr') {
        const hw = this.hardware.getController(hand)
        this.controllers[hand] = {
          ...hw,
          pose: {
            position: [
              this.rigPosition[0] + hw.pose.position[0],
              this.rigPosition[1] + hw.pose.position[1],
              this.rigPosition[2] + hw.pose.position[2],
            ],
            rotation: [...hw.pose.rotation] as Vec3,
            quaternion: [...hw.pose.quaternion] as [number, number, number, number],
          },
          rayOrigin: [
            this.rigPosition[0] + hw.rayOrigin[0],
            this.rigPosition[1] + hw.rayOrigin[1],
            this.rigPosition[2] + hw.rayOrigin[2],
          ],
          grabbedEntityId: prevGrabbed,
        }
      } else {
        const emu = this.emulator.getWorldController(hand, this.rigPosition, this.rigYaw)
        emu.grabbedEntityId = prevGrabbed
        this.controllers[hand] = emu
      }
    }
  }

  update(dt: number): void {
    if (this.mode === 'none') return
    const safeDt = Math.max(0.001, Math.min(0.1, dt))
    this.syncControllerPoses()

    // 1. Locomotion: smooth movement (left thumbstick) + snap-turn / teleport arc (right thumbstick)
    const left = this.controllers.left
    const right = this.controllers.right
    if (this.settings.locomotion === 'smooth' || this.settings.locomotion === 'both') {
      const [lx, ly] = left.thumbstick
      if (Math.hypot(lx, ly) > 0.15) {
        const fwd = forwardFromEuler(0, this.getHeadPose().rotation[1])
        const rightVec: Vec3 = [-fwd[2], 0, fwd[0]]
        const speed = 3.2
        this.rigPosition[0] += (fwd[0] * -ly + rightVec[0] * lx) * speed * safeDt
        this.rigPosition[2] += (fwd[2] * -ly + rightVec[2] * lx) * speed * safeDt
        this.syncControllerPoses()
      }
    }

    // Snap turn on right thumbstick X
    const snapX = right.thumbstick[0]
    if (Math.abs(snapX) > 0.7 && Math.abs(this.prevSnapAxis) <= 0.7) {
      this.snapTurn(snapX > 0 ? -this.settings.snapTurnDegrees : this.settings.snapTurnDegrees)
    }
    this.prevSnapAxis = snapX

    // Parabolic teleportation on right thumbstick push-forward (or B button)
    const wantTeleport =
      (this.settings.locomotion === 'teleport' || this.settings.locomotion === 'both') &&
      (right.thumbstick[1] < -0.55 || right.buttons.b)
    if (wantTeleport) {
      this.teleportArc = computeTeleportArc(right.rayOrigin, right.rayDirection, 'right', {
        floorY: this.rigPosition[1],
      })
    } else if (this.teleportArc.active) {
      if (this.teleportArc.valid && this.teleportArc.target) {
        this.teleportTo(this.teleportArc.target)
      }
      this.teleportArc = { active: false, valid: false, points: [], target: null, hand: 'right' }
    }

    // 2. Per-hand Grab & Throw + 3D UI Panel raycasting
    const grabbables = this.sceneAdapter?.listGrabbables() ?? []
    for (const hand of ['left', 'right'] as const) {
      const ctrl = this.controllers[hand]
      const hoveredObj = this.grabSystem.findCandidate(ctrl.pose.position, ctrl.rayOrigin, ctrl.rayDirection, grabbables)
      ctrl.hoveredEntityId = hoveredObj?.id ?? null

      // Grip rising / falling edge
      if (ctrl.grip > 0.65 && this.prevGrip[hand] <= 0.65 && !ctrl.grabbedEntityId) {
        this.grab(hand)
      } else if (ctrl.grip <= 0.45 && this.prevGrip[hand] > 0.45 && ctrl.grabbedEntityId) {
        this.release(hand)
      }
      this.prevGrip[hand] = ctrl.grip

      // Update held entity transform
      const held = this.grabSystem.update(hand, ctrl.pose.position, safeDt)
      if (held && this.sceneAdapter) {
        this.sceneAdapter.setEntityTransform(held.entityId, held.position)
      }

      // Raycast 3D panels
      const panelHit = this.raycastPanels(hand)
      const prevPanel = ctrl.hoveredPanelId
      ctrl.hoveredPanelId = panelHit?.entityId ?? null
      ctrl.hoveredPanelUV = panelHit?.uv ?? null
      if (ctrl.hoveredPanelId !== prevPanel) {
        this.emit('panelHover', { hand, entityId: ctrl.hoveredPanelId, uv: ctrl.hoveredPanelUV })
      }
      if (ctrl.trigger > 0.7 && this.prevTrigger[hand] <= 0.7 && panelHit) {
        this.emit('panelClick', { hand, entityId: panelHit.entityId, uv: panelHit.uv })
      }
      this.prevTrigger[hand] = ctrl.trigger
    }
  }

  on<K extends XREventName>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(fn as Listener<XREventName>)
    return () => {
      set?.delete(fn as Listener<XREventName>)
    }
  }

  private emit<K extends XREventName>(event: K, payload: XREventPayloads[K]): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const fn of set) {
      try {
        fn(payload)
      } catch {
        /* isolate listener error */
      }
    }
  }

  dispose(): void {
    void this.exitVR()
    this.listeners.clear()
  }
}
