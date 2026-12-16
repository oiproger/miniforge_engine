import type { Vec3, XRSettings } from '../../../project-schema/src'

export type XRMode = 'none' | 'immersive-vr' | 'desktop-emulator'
export type XRHandedness = 'left' | 'right'

export interface XRPose {
  position: Vec3
  /** Euler angles [pitch, yaw, roll] in radians */
  rotation: Vec3
  /** Unit quaternion [x, y, z, w] */
  quaternion: [number, number, number, number]
}

export interface XRControllerState {
  handedness: XRHandedness
  connected: boolean
  pose: XRPose
  rayOrigin: Vec3
  rayDirection: Vec3
  trigger: number
  grip: number
  thumbstick: [number, number]
  buttons: {
    a: boolean
    b: boolean
    thumbstickPress: boolean
  }
  grabbedEntityId: string | null
  hoveredEntityId: string | null
  hoveredPanelId: string | null
  hoveredPanelUV: [number, number] | null
}

export interface XRTeleportArc {
  active: boolean
  valid: boolean
  points: Vec3[]
  target: Vec3 | null
  hand: XRHandedness
}

export interface XRGrabbableTarget {
  id: string
  position: Vec3
  rotation?: Vec3
  enabled: boolean
  grabMode: 'free' | 'snap' | 'two-hand'
  throwVelocityScale: number
  returnOnDrop: boolean
}

export interface XRPanelTarget {
  id: string
  title: string
  text: string
  position: Vec3
  rotation: Vec3
  width: number
  height: number
  interactive: boolean
  billboard: boolean
}

export interface XRPanelHit {
  entityId: string
  distance: number
  point: Vec3
  uv: [number, number]
}

export interface XREmulatorInputPatch {
  headYaw?: number
  headPitch?: number
  eyeHeight?: number
  left?: Partial<{
    position: Vec3
    rotation: Vec3
    trigger: number
    grip: number
    thumbstick: [number, number]
    a: boolean
    b: boolean
  }>
  right?: Partial<{
    position: Vec3
    rotation: Vec3
    trigger: number
    grip: number
    thumbstick: [number, number]
    a: boolean
    b: boolean
  }>
}

export interface XREventPayloads {
  sessionStart: { mode: XRMode }
  sessionEnd: { previousMode: XRMode }
  teleport: { from: Vec3; to: Vec3 }
  snapTurn: { degrees: number; rigYaw: number }
  grab: { hand: XRHandedness; entityId: string }
  release: { hand: XRHandedness; entityId: string; throwVelocity: Vec3 }
  panelHover: { hand: XRHandedness; entityId: string | null; uv: [number, number] | null }
  panelClick: { hand: XRHandedness; entityId: string; uv: [number, number] }
}

export type XREventName = keyof XREventPayloads

export interface XRSceneAdapter {
  listGrabbables(): XRGrabbableTarget[]
  listPanels(): XRPanelTarget[]
  setEntityTransform(entityId: string, position: Vec3, rotation?: Vec3): void
  applyThrowVelocity?(entityId: string, velocity: Vec3): void
  setPanelText?(entityId: string, text: string): void
}

export interface XRRuntimeOptions {
  settings?: Partial<XRSettings>
  canvas?: HTMLCanvasElement | null
  sceneAdapter?: XRSceneAdapter
}
