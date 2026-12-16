import { computeTeleportArc } from './interactions'
import type { XRRuntime } from './index'

export interface XRPlayOverlayHandle {
  update(): void
  dispose(): void
}

/**
 * Mounts an interactive VR / Desktop VR Emulator HUD and keyboard+mouse controller
 * directly inside the live Play / Exported Game viewport whenever XR is enabled
 * or the active scene contains `xrGrabbable` / `xrPanel` entities.
 */
export function mountXRPlayOverlay(
  container: HTMLElement,
  xr: XRRuntime,
  getEntityLabel?: (id: string) => string,
  getPanelInfo?: (id: string) => { title: string; text: string } | null,
): XRPlayOverlayHandle {
  if (typeof document === 'undefined' || !container) {
    return { update: () => {}, dispose: () => {} }
  }

  const root = document.createElement('div')
  root.setAttribute('data-miniforge-xr-overlay', 'true')
  Object.assign(root.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '40',
    fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
    color: '#f8fafc',
  })

  // Center reticle (visible only while XR is active)
  const reticle = document.createElement('div')
  Object.assign(reticle.style, {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: '10px',
    height: '10px',
    marginLeft: '-5px',
    marginTop: '-5px',
    borderRadius: '50%',
    border: '2px solid rgba(167, 139, 250, 0.9)',
    boxShadow: '0 0 8px rgba(124, 58, 237, 0.8)',
    display: 'none',
  })
  root.appendChild(reticle)

  // Center hover prompt (Grabbable / 3D Panel live info)
  const hoverBadge = document.createElement('div')
  Object.assign(hoverBadge.style, {
    position: 'absolute',
    left: '50%',
    top: '54%',
    transform: 'translateX(-50%)',
    padding: '6px 12px',
    borderRadius: '8px',
    background: 'rgba(15, 23, 42, 0.86)',
    border: '1px solid rgba(167, 139, 250, 0.45)',
    fontSize: '12px',
    whiteSpace: 'nowrap',
    display: 'none',
  })
  root.appendChild(hoverBadge)

  // Bottom-right action bar
  const bar = document.createElement('div')
  Object.assign(bar.style, {
    position: 'absolute',
    right: '14px',
    bottom: '14px',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    pointerEvents: 'auto',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  })
  root.appendChild(bar)

  const makeBtn = (label: string, onClick: () => void, accent = false) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    Object.assign(b.style, {
      padding: '7px 12px',
      borderRadius: '8px',
      border: accent ? '1px solid rgba(167, 139, 250, 0.7)' : '1px solid rgba(148, 163, 184, 0.35)',
      background: accent ? 'rgba(124, 58, 237, 0.88)' : 'rgba(15, 23, 42, 0.82)',
      color: '#f8fafc',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      backdropFilter: 'blur(6px)',
    })
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      onClick()
    })
    return b
  }

  const enterVrBtn = makeBtn('Enter VR (Headset)', () => void xr.enterVR({ emulator: false }), true)
  enterVrBtn.style.display = 'none'
  const enterEmuBtn = makeBtn('VR Emulator', () => void xr.enterVR({ emulator: true }), true)
  if (!xr.isDesktopEmulatorAllowed()) enterEmuBtn.style.display = 'none'

  // Optional autoPromptVR banner when configured in XR / Cross-Platform Export settings
  let promptDismissed = false
  const promptBanner = document.createElement('div')
  Object.assign(promptBanner.style, {
    position: 'absolute',
    top: '14px',
    left: '50%',
    transform: 'translateX(-50%)',
    display: xr.getSettings().autoPromptVR ? 'flex' : 'none',
    alignItems: 'center',
    gap: '8px',
    padding: '7px 12px',
    borderRadius: '10px',
    background: 'rgba(15, 23, 42, 0.92)',
    border: '1px solid rgba(167, 139, 250, 0.6)',
    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
    fontSize: '12px',
    pointerEvents: 'auto',
  })
  const promptText = document.createElement('span')
  promptText.textContent = 'VR mode ready'
  const promptEnter = makeBtn('Enter VR', () => {
    promptDismissed = true
    promptBanner.style.display = 'none'
    void xr.enterVR({ emulator: !xr.isDesktopEmulatorAllowed() ? false : undefined })
  }, true)
  const promptClose = makeBtn('×', () => {
    promptDismissed = true
    promptBanner.style.display = 'none'
  })
  promptBanner.append(promptText, promptEnter, promptClose)
  root.appendChild(promptBanner)
  const exitBtn = makeBtn('Exit VR', () => void xr.exitVR())
  exitBtn.style.display = 'none'

  const hintBar = document.createElement('div')
  Object.assign(hintBar.style, {
    padding: '6px 10px',
    borderRadius: '8px',
    background: 'rgba(15, 23, 42, 0.82)',
    border: '1px solid rgba(148, 163, 184, 0.28)',
    fontSize: '11px',
    color: '#cbd5e1',
    display: 'none',
  })
  hintBar.textContent = 'WASD: Move • Drag / Arrows: Look • Q/E: Turn • G: Grab • T: Teleport • F: Click Panel'

  bar.appendChild(hintBar)
  bar.appendChild(enterVrBtn)
  bar.appendChild(enterEmuBtn)
  bar.appendChild(exitBtn)

  void xr.isSupported().then((ok) => {
    if (ok && !xr.isActive()) enterVrBtn.style.display = 'inline-block'
  })

  // Keyboard & mouse-drag controls for Desktop VR Emulator inside Play viewport
  const keys = new Set<string>()
  let yaw = 0
  let pitch = 0
  let dragging = false
  let lastX = 0
  let lastY = 0

  const applyLook = (dYaw: number, dPitch: number) => {
    yaw += dYaw
    pitch = Math.max(-1.35, Math.min(1.35, pitch + dPitch))
    xr.setEmulatorInput({
      headYaw: yaw,
      headPitch: pitch,
      right: { rotation: [pitch * 0.7, 0, 0] },
    })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!xr.isActive()) return
    const k = e.code
    keys.add(k)
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault()
    }
    if (k === 'KeyQ') xr.snapTurn(xr.getSettings().snapTurnDegrees)
    if (k === 'KeyE') xr.snapTurn(-xr.getSettings().snapTurnDegrees)
    if (k === 'KeyG') {
      const right = xr.getController('right')
      if (right.grabbedEntityId) xr.release('right')
      else xr.grab('right')
    }
    if (k === 'KeyT') {
      const right = xr.getController('right')
      const arc = computeTeleportArc(right.rayOrigin, right.rayDirection, 'right', {
        floorY: xr.getRigPosition()[1],
      })
      if (arc.valid && arc.target) xr.teleportTo(arc.target)
    }
    if (k === 'KeyF') {
      xr.clickPanel('right')
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code)
  }
  const onPointerDown = (e: PointerEvent | MouseEvent) => {
    if (xr.getMode() !== 'desktop-emulator') return
    if (e.button !== 0 && e.button !== 2) return
    const target = e.target as Node | null
    if (!target || !container.contains(target)) return
    if (target instanceof HTMLElement && target.closest('button')) return
    dragging = true
    lastX = e.clientX
    lastY = e.clientY
  }
  const onPointerMove = (e: PointerEvent | MouseEvent) => {
    if (xr.getMode() !== 'desktop-emulator') return
    const locked = typeof document !== 'undefined' && document.pointerLockElement && container.contains(document.pointerLockElement)
    if (!dragging && !locked) return
    const dx = locked ? e.movementX : e.clientX - lastX
    const dy = locked ? e.movementY : e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    if (dx === 0 && dy === 0) return
    applyLook(-dx * 0.0045, -dy * 0.0045)
  }
  const onPointerUp = () => {
    dragging = false
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('mousedown', onPointerDown, true)
  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('mousemove', onPointerMove, true)
  window.addEventListener('pointerup', onPointerUp, true)
  window.addEventListener('mouseup', onPointerUp, true)
  window.addEventListener('blur', onPointerUp)

  container.appendChild(root)

  return {
    update: () => {
      const active = xr.isActive()
      enterEmuBtn.style.display = !active && xr.isDesktopEmulatorAllowed() ? 'inline-block' : 'none'
      promptBanner.style.display = !active && !promptDismissed && xr.getSettings().autoPromptVR ? 'flex' : 'none'
      if (active) enterVrBtn.style.display = 'none'
      exitBtn.style.display = active ? 'inline-block' : 'none'
      reticle.style.display = active ? 'block' : 'none'
      hintBar.style.display = active && xr.getMode() === 'desktop-emulator' ? 'block' : 'none'

      if (!active) {
        hoverBadge.style.display = 'none'
        return
      }

      if (xr.getMode() === 'desktop-emulator') {
        const moveX = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
        const moveY = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0)
        xr.setEmulatorInput({ left: { thumbstick: [moveX, moveY] } })
        const lookYaw = ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 0.045
        const lookPitch = ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 0.035
        if (lookYaw !== 0 || lookPitch !== 0) applyLook(lookYaw, lookPitch)
      }

      const right = xr.getController('right')
      if (right.grabbedEntityId) {
        const name = getEntityLabel?.(right.grabbedEntityId) ?? right.grabbedEntityId
        hoverBadge.textContent = `Holding: ${name}  [G to throw / release]`
        hoverBadge.style.display = 'block'
      } else if (right.hoveredPanelId) {
        const info = getPanelInfo?.(right.hoveredPanelId)
        hoverBadge.textContent = info
          ? `3D Panel: ${info.title} — "${info.text}"  [F to click]`
          : `3D Panel: ${right.hoveredPanelId}  [F to click]`
        hoverBadge.style.display = 'block'
      } else if (right.hoveredEntityId) {
        const name = getEntityLabel?.(right.hoveredEntityId) ?? right.hoveredEntityId
        hoverBadge.textContent = `Grabbable: ${name}  [G to grab]`
        hoverBadge.style.display = 'block'
      } else {
        hoverBadge.style.display = 'none'
      }
    },
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('mousedown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('mousemove', onPointerMove, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('mouseup', onPointerUp, true)
      window.removeEventListener('blur', onPointerUp)
      root.remove()
    },
  }
}
