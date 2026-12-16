import { describe, expect, it, vi } from 'vitest'
import type { EventGraphData, Vec3 } from '../../project-schema/src'
import { createEventGraphLifecycle } from './eventGraph'
import { computeTeleportArc, raycastXRPanel, XRRuntime, type XRSceneAdapter } from './xr'

function createMockScene() {
  const entities = {
    cube: { id: 'cube-1', position: [0.35, 1.25, -0.55] as Vec3, velocity: [0, 0, 0] as Vec3, returnOnDrop: false },
    probe: { id: 'probe-1', position: [-0.32, 1.25, -0.45] as Vec3, velocity: [0, 0, 0] as Vec3, returnOnDrop: true },
    panel: {
      id: 'panel-1',
      title: 'Lab HUD',
      text: 'Initial',
      position: [0.32, 1.25, -2.0] as Vec3,
      rotation: [0, 0, 0] as Vec3,
      width: 2.0,
      height: 1.2,
    },
  }

  const adapter: XRSceneAdapter = {
    listGrabbables: () => [
      {
        id: entities.cube.id,
        position: [...entities.cube.position] as Vec3,
        enabled: true,
        grabMode: 'free',
        throwVelocityScale: 1.0,
        returnOnDrop: entities.cube.returnOnDrop,
      },
      {
        id: entities.probe.id,
        position: [...entities.probe.position] as Vec3,
        enabled: true,
        grabMode: 'snap',
        throwVelocityScale: 1.0,
        returnOnDrop: entities.probe.returnOnDrop,
      },
    ],
    listPanels: () => [
      {
        id: entities.panel.id,
        title: entities.panel.title,
        text: entities.panel.text,
        position: [...entities.panel.position] as Vec3,
        rotation: [...entities.panel.rotation] as Vec3,
        width: entities.panel.width,
        height: entities.panel.height,
        interactive: true,
        billboard: false,
      },
    ],
    setEntityTransform: (id, pos) => {
      if (id === entities.cube.id) entities.cube.position = [...pos] as Vec3
      if (id === entities.probe.id) entities.probe.position = [...pos] as Vec3
    },
    applyThrowVelocity: (id, vel) => {
      if (id === entities.cube.id) entities.cube.velocity = [...vel] as Vec3
    },
    setPanelText: (id, text) => {
      if (id === entities.panel.id) entities.panel.text = text
    },
  }

  return { entities, adapter }
}

describe('Miniforge 4.0 Block III — WebXR / VR Runtime & Desktop VR Emulator', () => {
  it('falls back cleanly to Desktop VR Emulator and emits session lifecycle events', async () => {
    const rt = new XRRuntime({ settings: { enabled: true, emulateInEditor: true } })
    const started = vi.fn()
    const ended = vi.fn()
    rt.on('sessionStart', started)
    rt.on('sessionEnd', ended)

    const mode = await rt.enterVR()
    expect(mode).toBe('desktop-emulator')
    expect(rt.isActive()).toBe(true)
    expect(started).toHaveBeenCalledWith({ mode: 'desktop-emulator' })

    await rt.exitVR()
    expect(rt.isActive()).toBe(false)
    expect(rt.getMode()).toBe('none')
    expect(ended).toHaveBeenCalledWith({ previousMode: 'desktop-emulator' })
    rt.dispose()
  })

  it('connects to hardware WebXR Device API when navigator.xr supports immersive-vr', async () => {
    const endMock = vi.fn().mockResolvedValue(undefined)
    const mockSession = {
      requestReferenceSpace: vi.fn().mockResolvedValue({}),
      requestAnimationFrame: vi.fn().mockReturnValue(1),
      cancelAnimationFrame: vi.fn(),
      end: endMock,
      addEventListener: vi.fn(),
      inputSources: [],
    }
    const origNav = globalThis.navigator
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        xr: {
          isSessionSupported: vi.fn().mockResolvedValue(true),
          requestSession: vi.fn().mockResolvedValue(mockSession),
        },
      },
    })

    try {
      const rt = new XRRuntime({ settings: { enabled: true, referenceSpace: 'local-floor' } })
      expect(await rt.isSupported()).toBe(true)
      const mode = await rt.enterVR({ emulator: false })
      expect(mode).toBe('immersive-vr')
      expect(mockSession.requestReferenceSpace).toHaveBeenCalledWith('local-floor')
      await rt.exitVR()
      expect(endMock).toHaveBeenCalled()
      rt.dispose()
    } finally {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNav })
    }
  })

  it('computes parabolic teleport arc, teleports rig, and performs snap-turn', async () => {
    const arc = computeTeleportArc([0, 1.3, 0], [0, -0.25, -1], 'right', { floorY: 0 })
    expect(arc.valid).toBe(true)
    expect(arc.target).not.toBeNull()
    expect(arc.target![1]).toBeCloseTo(0, 5)
    expect(arc.target![2]).toBeLessThan(-1)

    const rt = new XRRuntime({ settings: { enabled: true, emulateInEditor: true, snapTurnDegrees: 45 } })
    await rt.enterVR({ emulator: true })

    const onTeleport = vi.fn()
    rt.on('teleport', onTeleport)
    rt.teleportTo(arc.target!)
    expect(rt.getRigPosition()[2]).toBeCloseTo(arc.target![2], 4)
    expect(onTeleport).toHaveBeenCalledTimes(1)

    const yawBefore = rt.getRigYaw()
    rt.snapTurn(45)
    expect(rt.getRigYaw() - yawBefore).toBeCloseTo(Math.PI / 4, 4)
    rt.dispose()
  })

  it('supports Grab & Throw with physics throw velocity and returnOnDrop', async () => {
    const { entities, adapter } = createMockScene()
    const rt = new XRRuntime({ settings: { enabled: true, emulateInEditor: true }, sceneAdapter: adapter })
    await rt.enterVR({ emulator: true })

    // Grab cube with right hand and move hand forward & up to build throw velocity
    rt.setEmulatorInput({ right: { position: [0.35, 1.25, -0.55], grip: 1 } })
    rt.update(0.016)
    expect(rt.getController('right').grabbedEntityId).toBe('cube-1')

    rt.setEmulatorInput({ right: { position: [0.35, 1.45, -0.95], grip: 1 } })
    rt.update(0.016)
    expect(entities.cube.position[2]).toBeCloseTo(-0.95, 2)

    // Release -> throw velocity should be non-zero along +Y and -Z
    rt.setEmulatorInput({ right: { position: [0.35, 1.55, -1.15], grip: 0 } })
    rt.update(0.016)
    expect(rt.getController('right').grabbedEntityId).toBeNull()
    expect(entities.cube.velocity[1]).toBeGreaterThan(1)
    expect(entities.cube.velocity[2]).toBeLessThan(-1)

    // Left hand grabs returnOnDrop probe and moves it, then releases -> snaps back to origin
    rt.setEmulatorInput({ left: { position: [-0.32, 1.25, -0.45], grip: 1 } })
    rt.update(0.016)
    expect(rt.getController('left').grabbedEntityId).toBe('probe-1')
    rt.setEmulatorInput({ left: { position: [-0.9, 1.5, -1.0], grip: 1 } })
    rt.update(0.016)
    expect(entities.probe.position[0]).toBeCloseTo(-0.9, 2)
    rt.setEmulatorInput({ left: { position: [-0.9, 1.5, -1.0], grip: 0 } })
    rt.update(0.016)
    expect(entities.probe.position[0]).toBeCloseTo(-0.32, 2)

    rt.dispose()
  })

  it('raycasts 3D world-space XR panels, computes UV hits, and fires panelClick', async () => {
    const { entities, adapter } = createMockScene()
    const hit = raycastXRPanel(
      [0.32, 1.25, -0.45],
      [0, 0, -1],
      {
        id: 'panel-1',
        title: 'Lab HUD',
        text: 'Initial',
        position: [0.32, 1.25, -2.0],
        rotation: [0, 0, 0],
        width: 2.0,
        height: 1.2,
        interactive: true,
        billboard: false,
      },
    )
    expect(hit).not.toBeNull()
    expect(hit!.uv[0]).toBeCloseTo(0.5, 2)
    expect(hit!.uv[1]).toBeCloseTo(0.5, 2)

    const rt = new XRRuntime({ settings: { enabled: true, emulateInEditor: true }, sceneAdapter: adapter })
    await rt.enterVR({ emulator: true })
    const onClick = vi.fn()
    rt.on('panelClick', onClick)

    // Aim right controller straight at panel center and pull trigger
    rt.setEmulatorInput({ right: { position: [0.32, 1.25, -0.45], rotation: [0, 0, 0], trigger: 1 } })
    rt.update(0.016)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick.mock.calls[0][0].entityId).toBe('panel-1')

    rt.setPanelText('panel-1', 'Updated from VR')
    expect(entities.panel.text).toBe('Updated from VR')
    rt.dispose()
  })

  it('executes XR Event Graph nodes (xr.enterVR, xr.teleport, xr.setPanelText, xr.isActive)', async () => {
    const { entities, adapter } = createMockScene()
    const rt = new XRRuntime({ settings: { enabled: true, emulateInEditor: true }, sceneAdapter: adapter })

    const mockApi: any = {
      log: () => {},
      on: () => () => {},
      fire: () => {},
      vars: {},
      worldState: {},
      xr: {
        isActive: () => rt.isActive(),
        getMode: () => rt.getMode(),
        enterVR: (opts?: { emulator?: boolean }) => rt.enterVR(opts),
        exitVR: () => rt.exitVR(),
        teleportTo: (t: Vec3) => rt.teleportTo(t),
        setPanelText: (id: string, text: string) => rt.setPanelText(id, text),
        getController: (h: 'left' | 'right') => rt.getController(h),
      },
    }

    const graph: EventGraphData = {
      version: 1,
      variables: [],
      functions: [],
      nodes: [
        { id: 'n1', type: 'event.start', x: 0, y: 0 },
        { id: 'n2', type: 'xr.enterVR', x: 200, y: 0, inputs: { emulator: true } },
        { id: 'n3', type: 'xr.teleport', x: 420, y: 0, inputs: { target: [3, 0, -4] } },
        { id: 'n4', type: 'xr.setPanelText', x: 640, y: 0, inputs: { entity: 'panel-1', text: 'Teleported!' } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n1', fromPin: 'exec', toNode: 'n2', toPin: 'exec' },
        { id: 'e2', fromNode: 'n2', fromPin: 'completed', toNode: 'n3', toPin: 'exec' },
        { id: 'e3', fromNode: 'n3', fromPin: 'exec', toNode: 'n4', toPin: 'exec' },
      ],
    }

    const lifecycle = createEventGraphLifecycle(graph, mockApi, {})
    lifecycle.onStart?.()
    await new Promise((r) => setTimeout(r, 30))

    expect(rt.isActive()).toBe(true)
    expect(rt.getRigPosition()).toEqual([3, 0, -4])
    expect(entities.panel.text).toBe('Teleported!')
    lifecycle.onDestroy?.()
    rt.dispose()
  })

  it('respects allowDesktopEmulator: false when entering VR without WebXR hardware', async () => {
    const rt = new XRRuntime({
      settings: { enabled: true, emulateInEditor: false, allowDesktopEmulator: false },
    })
    expect(rt.isDesktopEmulatorAllowed()).toBe(false)
    await expect(rt.enterVR({ emulator: true })).rejects.toThrow(/Desktop VR Emulator is disabled/)
    expect(rt.isActive()).toBe(false)
    rt.dispose()
  })
})
