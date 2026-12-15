import { expect, test } from 'vitest'
import { collectUniforms, normalizeUniformValue, uniformDefault, type UniformType } from './uniforms'

test('custom uniforms cover both stages and preserve comments and diagnostic line numbers', () => {
  const types = new Map<string, UniformType>()
  const fragment = '/* uniform float ignored; */\nuniform\nvec2 pos; uniform bool on; // uniform float old;\nuniform vec3 iResolution;'
  const stripped = collectUniforms(fragment, types)
  collectUniforms('uniform vec4 rgba; uniform vec2 pos;', types)
  expect([...types]).toEqual([['pos', 'vec2'], ['on', 'bool'], ['rgba', 'vec4']])
  expect(stripped.split('\n')).toHaveLength(fragment.split('\n').length)
  expect(stripped).toContain('uniform vec3 iResolution;')
  expect(stripped).not.toContain('vec2 pos;')
  expect(stripped).toContain('// uniform float old;')
})

test('normalization preserves zero, black, false and transparent colors', () => {
  expect(normalizeUniformValue('float', 0)).toBe(0)
  expect(normalizeUniformValue('bool', 'false')).toBe(false)
  expect(normalizeUniformValue('vec3', '#000')).toEqual([0, 0, 0])
  expect(normalizeUniformValue('vec4', [1, 0, 1, 0])).toEqual([1, 0, 1, 0])
  expect(normalizeUniformValue('vec2', uniformDefault('vec2'))).toEqual([0, 0])
})
