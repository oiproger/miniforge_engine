import type { Vec3 } from '../../../project-schema/src'
import { eulerToQuat, forwardFromEuler } from './interactions'
import type { XRControllerState, XREmulatorInputPatch, XRHandedness, XRPose } from './types'

// Minimal structural types for WebXR Device API so TypeScript compiles cleanly across DOM/Node environments
export interface WebXRNavigator {
  xr?: {
    isSessionSupported(mode: 'immersive-vr' | 'immersive-ar' | 'inline'): Promise<boolean>
    requestSession(
      mode: 'immersive-vr' | 'immersive-ar' | 'inline',
      options?: { optionalFeatures?: string[]; requiredFeatures?: string[] },
    ): Promise<WebXRSessionLike>
  }
}

export interface WebXRSessionLike {
  inputSources?: Iterable<WebXRInputSourceLike>
  renderState?: { baseLayer?: unknown }
  updateRenderState?(state: { baseLayer?: unknown }): void
  requestReferenceSpace(type: string): Promise<unknown>
  requestAnimationFrame(cb: (time: number, frame: WebXRFrameLike) => void): number
  cancelAnimationFrame?(handle: number): void
  end(): Promise<void>
  addEventListener?(event: string, cb: () => void): void
}

export interface WebXRInputSourceLike {
  handedness: 'left' | 'right' | 'none'
  targetRaySpace?: unknown
  gripSpace?: unknown
  gamepad?: {
    axes?: readonly number[]
    buttons?: ReadonlyArray<{ value?: number; pressed?: boolean }>
  }
}

export interface WebXRFrameLike {
  getViewerPose?(refSpace: unknown): {
    transform: {
      position: { x: number; y: number; z: number }
      orientation: { x: number; y: number; z: number; w: number }
    }
  } | null
  getPose?(space: unknown, refSpace: unknown): {
    transform: {
      position: { x: number; y: number; z: number }
      orientation: { x: number; y: number; z: number; w: number }
    }
  } | null
}

function makeDefaultController(hand: XRHandedness): XRControllerState {
  const x = hand === 'left' ? -0.32 : 0.32
  const pose: XRPose = {
    position: [x, 1.25, -0.45],
    rotation: [-0.25, 0, 0],
    quaternion: eulerToQuat(-0.25, 0, 0),
  }
  return {
    handedness: hand,
    connected: true,
    pose,
    rayOrigin: [...pose.position] as Vec3,
    rayDirection: forwardFromEuler(-0.25, 0),
    trigger: 0,
    grip: 0,
    thumbstick: [0, 0],
    buttons: { a: false, b: false, thumbstickPress: false },
    grabbedEntityId: null,
    hoveredEntityId: null,
    hoveredPanelId: null,
    hoveredPanelUV: null,
  }
}

function rotateY(v: Vec3, yaw: number): Vec3 {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]
}

/**
 * Full Desktop VR Emulator for testing VR scenes, controllers, teleportation,
 * Grab & Throw, and 3D UI panels on any standard PC without a headset.
 */
export class DesktopXREmulator {
  headYaw = 0
  headPitch = 0
  eyeHeight = 1.65
  private leftLocal = makeDefaultController('left')
  private rightLocal = makeDefaultController('right')

  constructor(eyeHeight = 1.65) {
    this.eyeHeight = eyeHeight
  }

  applyPatch(patch: XREmulatorInputPatch): void {
    if (typeof patch.headYaw === 'number') this.headYaw = patch.headYaw
    if (typeof patch.headPitch === 'number') this.headPitch = Math.max(-1.45, Math.min(1.45, patch.headPitch))
    if (typeof patch.eyeHeight === 'number') this.eyeHeight = Math.max(0.5, Math.min(2.6, patch.eyeHeight))

    for (const [hand, p] of [
      ['left', patch.left],
      ['right', patch.right],
    ] as const) {
      if (!p) continue
      const ctrl = hand === 'left' ? this.leftLocal : this.rightLocal
      if (p.position) ctrl.pose.position = [...p.position] as Vec3
      if (p.rotation) {
        ctrl.pose.rotation = [...p.rotation] as Vec3
        ctrl.pose.quaternion = eulerToQuat(p.rotation[0], p.rotation[1], p.rotation[2])
      }
      if (typeof p.trigger === 'number') ctrl.trigger = Math.max(0, Math.min(1, p.trigger))
      if (typeof p.grip === 'number') ctrl.grip = Math.max(0, Math.min(1, p.grip))
      if (p.thumbstick) ctrl.thumbstick = [p.thumbstick[0], p.thumbstick[1]]
      if (typeof p.a === 'boolean') ctrl.buttons.a = p.a
      if (typeof p.b === 'boolean') ctrl.buttons.b = p.b
    }
  }

  getWorldHeadPose(rigPosition: Vec3, rigYaw: number): XRPose {
    const yaw = rigYaw + this.headYaw
    return {
      position: [rigPosition[0], rigPosition[1] + this.eyeHeight, rigPosition[2]],
      rotation: [this.headPitch, yaw, 0],
      quaternion: eulerToQuat(this.headPitch, yaw, 0),
    }
  }

  getWorldController(hand: XRHandedness, rigPosition: Vec3, rigYaw: number): XRControllerState {
    const local = hand === 'left' ? this.leftLocal : this.rightLocal
    const totalYaw = rigYaw + this.headYaw
    const rotatedOffset = rotateY(local.pose.position, totalYaw)
    const worldPos: Vec3 = [
      rigPosition[0] + rotatedOffset[0],
      rigPosition[1] + rotatedOffset[1],
      rigPosition[2] + rotatedOffset[2],
    ]
    const pitch = local.pose.rotation[0] + this.headPitch * 0.35
    const yaw = local.pose.rotation[1] + totalYaw
    const roll = local.pose.rotation[2]
    const dir = forwardFromEuler(pitch, yaw)
    return {
      ...local,
      pose: {
        position: worldPos,
        rotation: [pitch, yaw, roll],
        quaternion: eulerToQuat(pitch, yaw, roll),
      },
      rayOrigin: worldPos,
      rayDirection: dir,
      thumbstick: [...local.thumbstick] as [number, number],
      buttons: { ...local.buttons },
    }
  }
}

/**
 * Hardware WebXR Device API session bridge.
 */
export class WebXRHardwareBridge {
  private session: WebXRSessionLike | null = null
  private refSpace: unknown = null
  private rafHandle = 0
  private latestHeadPose: XRPose | null = null
  private latestControllers: Record<XRHandedness, XRControllerState> = {
    left: { ...makeDefaultController('left'), connected: false },
    right: { ...makeDefaultController('right'), connected: false },
  }

  static async isImmersiveVRSupported(): Promise<boolean> {
    const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as WebXRNavigator | undefined
    if (!nav?.xr || typeof nav.xr.isSessionSupported !== 'function') return false
    try {
      return await nav.xr.isSessionSupported('immersive-vr')
    } catch {
      return false
    }
  }

  async start(
    referenceSpace: string,
    canvas?: HTMLCanvasElement | null,
    onEnded?: () => void,
    enableHandTracking = true,
  ): Promise<boolean> {
    const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as WebXRNavigator | undefined
    if (!nav?.xr) return false
    const optionalFeatures = ['local-floor', 'bounded-floor']
    if (enableHandTracking) optionalFeatures.push('hand-tracking')
    const session = await nav.xr.requestSession('immersive-vr', { optionalFeatures })
    this.session = session

    if (canvas && session.updateRenderState) {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      const XRWebGLLayerCtor = (globalThis as unknown as { XRWebGLLayer?: new (s: WebXRSessionLike, gl: unknown) => unknown }).XRWebGLLayer
      if (gl && XRWebGLLayerCtor) {
        const xrGl = gl as unknown as { makeXRCompatible?: () => Promise<void> }
        if (typeof xrGl.makeXRCompatible === 'function') {
          await xrGl.makeXRCompatible()
        }
        session.updateRenderState({ baseLayer: new XRWebGLLayerCtor(session, gl) })
      }
    }

    try {
      this.refSpace = await session.requestReferenceSpace(referenceSpace)
    } catch {
      this.refSpace = await session.requestReferenceSpace('local')
    }

    session.addEventListener?.('end', () => {
      this.session = null
      this.refSpace = null
      onEnded?.()
    })

    const onFrame = (_time: number, frame: WebXRFrameLike) => {
      if (!this.session) return
      this.sampleFrame(frame)
      this.rafHandle = this.session.requestAnimationFrame(onFrame)
    }
    this.rafHandle = session.requestAnimationFrame(onFrame)
    return true
  }

  private sampleFrame(frame: WebXRFrameLike): void {
    if (!this.session || !this.refSpace) return
    const vp = frame.getViewerPose?.(this.refSpace)
    if (vp) {
      const p = vp.transform.position
      const q = vp.transform.orientation
      this.latestHeadPose = {
        position: [p.x, p.y, p.z],
        rotation: [0, 0, 0],
        quaternion: [q.x, q.y, q.z, q.w],
      }
    }

    this.latestControllers.left.connected = false
    this.latestControllers.right.connected = false
    if (this.session.inputSources) {
      for (const src of this.session.inputSources) {
        if (src.handedness !== 'left' && src.handedness !== 'right') continue
        const hand = src.handedness
        const ctrl = this.latestControllers[hand]
        ctrl.connected = true
        const poseObj = src.gripSpace
          ? frame.getPose?.(src.gripSpace, this.refSpace)
          : src.targetRaySpace
            ? frame.getPose?.(src.targetRaySpace, this.refSpace)
            : null
        if (poseObj) {
          const p = poseObj.transform.position
          const q = poseObj.transform.orientation
          ctrl.pose = {
            position: [p.x, p.y, p.z],
            rotation: [0, 0, 0],
            quaternion: [q.x, q.y, q.z, q.w],
          }
          ctrl.rayOrigin = [p.x, p.y, p.z]
          // Forward vector -Z rotated by quaternion q
          const fx = -2 * (q.x * q.z + q.w * q.y)
          const fy = -2 * (q.y * q.z - q.w * q.x)
          const fz = -(1 - 2 * (q.x * q.x + q.y * q.y))
          const len = Math.hypot(fx, fy, fz) || 1
          ctrl.rayDirection = [fx / len, fy / len, fz / len]
        }
        const gp = src.gamepad
        if (gp) {
          ctrl.trigger = gp.buttons?.[0]?.value ?? 0
          ctrl.grip = gp.buttons?.[1]?.value ?? 0
          ctrl.thumbstick = [gp.axes?.[2] ?? gp.axes?.[0] ?? 0, gp.axes?.[3] ?? gp.axes?.[1] ?? 0]
          ctrl.buttons = {
            a: Boolean(gp.buttons?.[4]?.pressed),
            b: Boolean(gp.buttons?.[5]?.pressed),
            thumbstickPress: Boolean(gp.buttons?.[3]?.pressed),
          }
        }
      }
    }
  }

  getHeadPose(): XRPose | null {
    return this.latestHeadPose
  }

  getController(hand: XRHandedness): XRControllerState {
    return this.latestControllers[hand]
  }

  async stop(): Promise<void> {
    const s = this.session
    this.session = null
    if (s) {
      if (this.rafHandle && s.cancelAnimationFrame) s.cancelAnimationFrame(this.rafHandle)
      try {
        await s.end()
      } catch {
        /* already ended */
      }
    }
    this.refSpace = null
  }
}
