import { describe, expect, it } from 'vitest'
import { findScriptRefInLine } from './consoleLinks'
import type { Asset } from '../../../packages/project-schema/src'

const scripts: Asset[] = [
  { id: 'scr_coin', name: 'coin.ts', type: 'script', data: '', properties: {} },
  { id: 'scr_hud', name: 'hud logic.ts', type: 'script', data: '', properties: {} },
]

describe('findScriptRefInLine', () => {
  it('resolves module-load failures by asset id', () => {
    const line = 'Error: Cannot load game module scr_coin: SyntaxError: unexpected token'
    expect(findScriptRefInLine(line, scripts)?.id).toBe('scr_coin')
  })

  it('resolves error lines mentioning a script file name', () => {
    const line = '[error] Game script TypeError: x is not a function    at coin.ts:12:3'
    expect(findScriptRefInLine(line, scripts)?.id).toBe('scr_coin')
  })

  it('resolves script.error events by asset name', () => {
    const line = 'script.error: hud logic.ts crashed while updating'
    expect(findScriptRefInLine(line, scripts)?.id).toBe('scr_hud')
  })

  it('ignores non-error lines and unknown scripts', () => {
    expect(findScriptRefInLine('[warn] low FPS in meadow scene', scripts)).toBeNull()
    expect(findScriptRefInLine('Cannot load game module nope', scripts)).toBeNull()
    expect(findScriptRefInLine('', scripts)).toBeNull()
    expect(findScriptRefInLine('plain log with coin.ts mention', scripts)).toBeNull()
  })
})
