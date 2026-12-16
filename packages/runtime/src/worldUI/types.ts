import type { UIElement, Vec3 } from '../../../project-schema/src'
import type { LabRuntime } from '../lab'

export type WorldUISourceType = 'html' | 'uiScreen' | 'uiElement' | 'widgets'

export type WorldUIWidgetType =
  | 'heading'
  | 'text'
  | 'button'
  | 'slider'
  | 'toggle'
  | 'input'
  | 'log'
  | 'labScope'

export interface WorldUIWidget {
  id: string
  type: WorldUIWidgetType
  label?: string
  text?: string
  value?: number | boolean | string
  min?: number
  max?: number
  step?: number
  unit?: string
  placeholder?: string
  action?: string
  targetEntity?: string
  paramKey?: string
  eventName?: string
  channel?: string
  color?: string
  lines?: string[]
}

export interface WorldUIScreenSpec {
  entityId: string
  entityName: string
  sourceType: WorldUISourceType
  position: Vec3
  rotation: Vec3
  scale: Vec3
  /** Optional 16-element column-major world matrix from SceneNode.worldMatrix() for exact mesh alignment. */
  worldMatrix?: number[]
  width: number
  height: number
  resolutionW: number
  resolutionH: number
  title: string
  background: string
  accentColor: string
  interactive: boolean
  billboard: boolean
  scrollable?: boolean
  opacity?: number
  /** Bound HTML UI asset ID (type === 'html') when sourceType === 'html'. */
  htmlAssetId?: string
  /** Optional inline HTML/CSS/JS fallback when sourceType === 'html'. */
  html?: string
  css?: string
  js?: string
  /** Bound UI Editor Screen ID when sourceType === 'uiScreen'. */
  uiScreenId?: string
  /** Bound UI Editor Element ID when sourceType === 'uiElement'. */
  uiElementId?: string
  /** Legacy / Lab Kit canvas widgets when sourceType === 'widgets'. */
  widgets: WorldUIWidget[]
}

export interface WorldUIHit {
  entityId: string
  u: number
  v: number
  px: number
  py: number
  distance: number
  widgetId?: string
}

export interface WorldUIAdapter {
  getScreens(): WorldUIScreenSpec[]
  screenToRay(x: number, y: number): { origin: Vec3; direction: Vec3 }
  setEntityCanvasTexture(entityId: string, canvas: HTMLCanvasElement): boolean
  getCameraPosition(): Vec3
  getEntityWorldMatrix?(entityId: string): number[] | undefined
  worldToScreen?(pos: Vec3): { x: number; y: number; visible: boolean; depth: number }
  resolveHtmlAsset?(assetId: string): { html: string; css: string; js: string } | null
  resolveUIScreen?(screenId: string): { background?: string; items: UIElement[] } | null
  resolveUIElement?(elementId: string): { items: UIElement[] } | null
  resolveAssetData?(assetId: string): string | undefined
  getVariables?(): Record<string, unknown>
  setEntityRotation?(entityId: string, rotation: Vec3): void
  getLabRuntime?(): LabRuntime | undefined
  onEvent?(name: string, payload: unknown): void
  onSetVar?(key: string, value: unknown): void
  onUIAction?(action: string, target?: string, item?: UIElement): void
}
