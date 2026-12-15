import { expect, test, vi } from 'vitest'
import { makeProject } from '../../project-schema/src'
import { RuntimePluginHost } from './plugins'
import { SequencerPlayer } from './sequencer'
import type { GameAPI } from './types'

test('sequencer applies final poses and delivers boundary keys even across a loop', () => {
  const project = makeProject()
  project.assets.push({ id: 's', name: 'Intro', type: 'sequence', properties: {}, data: JSON.stringify({
    duration: 1, tracks: [
      { id: 'a', targetKind: 'camera', property: 'fov', keyframes: [
        { id: 'end', time: 1, value: 80 }, { id: 'start', time: 0, value: 40 },
      ] },
      { id: 'b', targetKind: 'event', property: 'emitEvent', keyframes: [
        { id: 'end', time: 1, value: 'end' }, { id: 'start', time: 0, value: 'begin' },
      ] },
    ],
  }) })
  const events: string[] = []
  const api = { camera: { fov: 50 }, events: { emit: (name: string) => events.push(name) } } as unknown as GameAPI
  const player = new SequencerPlayer(project, () => api)
  player.play('s')
  player.update(0.75)
  expect(api.camera.fov).toBe(70)
  player.update(0.4)
  expect(api.camera.fov).toBe(80)
  expect(events).toEqual(['begin', 'end', 'sequence.finished'])
  expect(player.isPlaying()).toBe(false)
  events.length = 0
  player.play('s', { loop: true })
  player.update(2.5)
  expect(events).toEqual(['begin', 'end', 'begin', 'end', 'begin'])
  expect(api.camera.fov).toBe(60)
})

test('plugin registration rolls back hooks and behaviors if initialization fails', () => {
  const project = makeProject()
  project.assets.push({ id: 'p', name: 'Bad', type: 'plugin', properties: {}, data: JSON.stringify({
    code: 'exports.registerRuntime = ctx => {ctx.onGameStart(api => api.vars.bad = true); ctx.registerBehavior("bad", () => ({})); throw Error("failed")}',
  }) })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const host = new RuntimePluginHost(project)
    const api = { vars: {} } as unknown as GameAPI
    host.start(api)
    expect(log).toHaveBeenCalledOnce()
    expect(host.getBehaviorFactory('bad')).toBeUndefined()
    expect(api.vars.bad).toBeUndefined()
    host.dispose(api)
  } finally { log.mockRestore() }
})
