import {
  ALL_SCRIPT_PERMISSIONS,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_UNTRUSTED_PERMISSIONS,
  type ScriptPermission,
  type SecuritySettings,
  type TrustLevel,
} from '../../project-schema/src'
import type { GameAPI } from './types'

export class SecurityViolationError extends Error {
  readonly permission: ScriptPermission | 'sandbox'
  readonly target: string
  readonly sourceId: string

  constructor(permission: ScriptPermission | 'sandbox', target: string, sourceId = 'unknown') {
    super(`[Miniforge Security] Denied ${permission} access to "${target}" (source: ${sourceId})`)
    this.name = 'SecurityViolationError'
    this.permission = permission
    this.target = target
    this.sourceId = sourceId
  }
}

export class ScriptTimeoutError extends Error {
  readonly sourceId: string
  readonly limit: number
  readonly kind: 'loop-limit' | 'time-budget'

  constructor(sourceId: string, limit: number, kind: 'loop-limit' | 'time-budget' = 'loop-limit') {
    super(
      kind === 'loop-limit'
        ? `[Miniforge Watchdog] Script "${sourceId}" exceeded max loop iterations (${limit})`
        : `[Miniforge Watchdog] Script "${sourceId}" exceeded hook time budget (${limit}ms)`,
    )
    this.name = 'ScriptTimeoutError'
    this.sourceId = sourceId
    this.limit = limit
    this.kind = kind
  }
}

export interface SandboxPolicy {
  trustLevel: TrustLevel
  allowedPermissions: Set<ScriptPermission>
  maxHookMs: number
  maxLoopIterations: number
  allowUntrustedPlugins: boolean
  sourceId: string
}

export function createSandboxPolicy(
  settings?: Partial<SecuritySettings>,
  sourceId = 'project',
): SandboxPolicy {
  const trustLevel: TrustLevel = settings?.trustLevel === 'untrusted' ? 'untrusted' : 'trusted'
  const perms = Array.isArray(settings?.allowedPermissions)
    ? settings.allowedPermissions
    : trustLevel === 'untrusted'
      ? DEFAULT_UNTRUSTED_PERMISSIONS
      : ALL_SCRIPT_PERMISSIONS
  return {
    trustLevel,
    allowedPermissions: new Set<ScriptPermission>(perms),
    maxHookMs: Math.max(5, Math.min(2000, Number(settings?.maxHookMs) || DEFAULT_SECURITY_SETTINGS.maxHookMs!)),
    maxLoopIterations: Math.max(
      1000,
      Math.min(10_000_000, Number(settings?.maxLoopIterations) || DEFAULT_SECURITY_SETTINGS.maxLoopIterations!),
    ),
    allowUntrustedPlugins: Boolean(settings?.allowUntrustedPlugins),
    sourceId,
  }
}

const FORBIDDEN_IDENTIFIERS = [
  'window',
  'globalThis',
  'self',
  'document',
  'eval',
  'Function',
  'AsyncFunction',
  'GeneratorFunction',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'importScripts',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'navigator',
  'location',
  'history',
  'process',
  'require',
  'Deno',
  'Bun',
  '__proto__',
  'prototype',
  'constructor',
]

const SHADOWED_GLOBALS = [
  'window',
  'globalThis',
  'self',
  'document',
  'Function',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'importScripts',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'navigator',
  'location',
  'history',
  'process',
  'require',
]

function stripCommentsAndStrings(source: string): string {
  // Replace comments and string literals with spaces while preserving bracket string escape checks separately.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
}

/**
 * Static validator for untrusted educational scripts and plugins.
 * Rejects direct global escapes, prototype pollution, dynamic code execution, and network/DOM bypasses.
 */
export function validateUntrustedScript(source: string): { ok: boolean; violations: string[] } {
  const violations: string[] = []
  const cleaned = stripCommentsAndStrings(source)

  if (/\bimport\s*\(/.test(cleaned)) {
    violations.push('Dynamic import() is forbidden in untrusted mode')
  }
  if (/\bwith\s*\(/.test(cleaned)) {
    violations.push('with() statement is forbidden in untrusted mode')
  }

  for (const ident of FORBIDDEN_IDENTIFIERS) {
    const re = new RegExp(`\\b${ident}\\b`)
    if (re.test(cleaned)) {
      violations.push(`Forbidden identifier "${ident}"`)
    }
  }

  // Also catch computed property escapes like obj['constructor'] or obj["__proto__"]
  if (/\[\s*['"`](?:constructor|__proto__|prototype|globalThis|window|eval|Function)['"`]\s*\]/.test(source)) {
    violations.push('Computed access to forbidden prototype/global property')
  }

  return { ok: violations.length === 0, violations }
}

/**
 * Injects deterministic loop-iteration guards into while/for/do loops so infinite loops
 * in untrusted educational scripts terminate cleanly instead of freezing the UI thread.
 */
export function instrumentLoopGuards(
  source: string,
  maxIterations = 250_000,
  guardVar = '__mfLoopCount',
): string {
  const limit = Math.max(100, Math.floor(maxIterations))
  const check = `if (++${guardVar} > ${limit}) { throw new __mfTimeout(__mfSourceId, ${limit}, 'loop-limit'); }`

  let result = ''
  let i = 0
  const n = source.length

  const skipStringOrComment = (): boolean => {
    const ch = source[i]
    const next = source[i + 1]
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i)
      const sliceEnd = end === -1 ? n : end + 1
      result += source.slice(i, sliceEnd)
      i = sliceEnd
      return true
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2)
      const sliceEnd = end === -1 ? n : end + 2
      result += source.slice(i, sliceEnd)
      i = sliceEnd
      return true
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch
      result += ch
      i++
      while (i < n) {
        const c = source[i]
        result += c
        i++
        if (c === '\\' && i < n) {
          result += source[i]
          i++
          continue
        }
        if (c === quote) break
      }
      return true
    }
    return false
  }

  while (i < n) {
    if (skipStringOrComment()) continue

    // Detect loop keywords on word boundary
    const prev = i > 0 ? source[i - 1] : ' '
    const isWordStart = !/[A-Za-z0-9_$]/.test(prev)
    if (isWordStart) {
      const rest = source.slice(i)
      const mWhileOrFor = /^(while|for)\b/.exec(rest)
      if (mWhileOrFor) {
        const kw = mWhileOrFor[1]
        result += kw
        i += kw.length
        while (i < n && /\s/.test(source[i])) {
          result += source[i++]
        }
        if (source[i] === '(') {
          let depth = 0
          while (i < n) {
            if (skipStringOrComment()) continue
            const c = source[i]
            result += c
            i++
            if (c === '(') depth++
            else if (c === ')') {
              depth--
              if (depth === 0) break
            }
          }
          while (i < n && /\s/.test(source[i])) {
            result += source[i++]
          }
          if (source[i] === '{') {
            result += '{ ' + check + ' '
            i++
          }
          continue
        }
      }
      const mDo = /^do\b/.exec(rest)
      if (mDo) {
        result += 'do'
        i += 2
        while (i < n && /\s/.test(source[i])) {
          result += source[i++]
        }
        if (source[i] === '{') {
          result += '{ ' + check + ' '
          i++
        }
        continue
      }
    }

    result += source[i++]
  }

  return `let ${guardVar} = 0;\n${result}`
}

const API_PERMISSION_MAP: Record<string, ScriptPermission> = {
  net: 'network',
  steam: 'steam',
  save: 'storage',
  db: 'storage',
  html: 'dom',
  audio: 'audio',
  ui: 'ui',
  ui3d: 'ui',
  screens: 'ui',
  physics: 'physics',
  compute: 'compute',
  xr: 'xr',
  lab: 'lab',
}

function createDeniedNamespaceProxy(
  namespace: string,
  permission: ScriptPermission,
  sourceId: string,
  onViolation?: (err: SecurityViolationError) => void,
): any {
  const throwDenied = (prop: string) => {
    const err = new SecurityViolationError(permission, `${namespace}.${prop}`, sourceId)
    onViolation?.(err)
    throw err
  }
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'symbol') return undefined
        return (..._args: any[]) => throwDenied(String(prop))
      },
    },
  )
}

/**
 * Wraps GameAPI in a capability-restricted proxy for untrusted educational projects & plugins.
 */
export function createScopedApi(
  api: GameAPI,
  policy: SandboxPolicy,
  onViolation?: (err: SecurityViolationError) => void,
): GameAPI {
  if (policy.trustLevel === 'trusted') return api
  const deniedProxies = new Map<string, any>()

  return new Proxy(api as any, {
    get(target, prop, receiver) {
      if (typeof prop !== 'string') return Reflect.get(target, prop, receiver)
      const requiredPerm = API_PERMISSION_MAP[prop]
      if (requiredPerm && !policy.allowedPermissions.has(requiredPerm)) {
        if (!deniedProxies.has(prop)) {
          deniedProxies.set(prop, createDeniedNamespaceProxy(prop, requiredPerm, policy.sourceId, onViolation))
        }
        return deniedProxies.get(prop)
      }
      // Guard scene mutation methods if scene.write is revoked
      if (!policy.allowedPermissions.has('scene.write')) {
        if (['spawn', 'destroy', 'setPosition', 'setRotation', 'setScale', 'setActive', 'loadScene'].includes(prop)) {
          return (..._args: any[]) => {
            const err = new SecurityViolationError('scene.write', prop, policy.sourceId)
            onViolation?.(err)
            throw err
          }
        }
      }
      // Guard sensitive grading / engine / performance mutations in untrusted mode
      if (prop === 'edu') {
        const eduTarget = Reflect.get(target, prop, receiver)
        if (eduTarget && typeof eduTarget === 'object') {
          if (!deniedProxies.has('__edu_scoped')) {
            deniedProxies.set(
              '__edu_scoped',
              new Proxy(eduTarget, {
                get(t, k, r) {
                  if (k === 'completeTask' || k === 'reset') {
                    return (..._args: any[]) => {
                      const err = new SecurityViolationError('scene.write', `edu.${String(k)}`, policy.sourceId)
                      onViolation?.(err)
                      throw err
                    }
                  }
                  return Reflect.get(t, k, r)
                },
              }),
            )
          }
          return deniedProxies.get('__edu_scoped')
        }
      }
      if ((prop === 'engine' || prop === 'performance') && !policy.allowedPermissions.has('scene.write')) {
        const nsTarget = Reflect.get(target, prop, receiver)
        if (nsTarget && typeof nsTarget === 'object') {
          const cacheKey = `__${prop}_scoped`
          if (!deniedProxies.has(cacheKey)) {
            const blocked = prop === 'engine' ? new Set(['setTimeScale', 'setFixedStepHz', 'pauseSimulation', 'resumeSimulation', 'stepSimulation']) : new Set(['applyProfile', 'setProfile'])
            deniedProxies.set(
              cacheKey,
              new Proxy(nsTarget, {
                get(t, k, r) {
                  if (typeof k === 'string' && blocked.has(k)) {
                    return (..._args: any[]) => {
                      const err = new SecurityViolationError('scene.write', `${prop}.${k}`, policy.sourceId)
                      onViolation?.(err)
                      throw err
                    }
                  }
                  return Reflect.get(t, k, r)
                },
              }),
            )
          }
          return deniedProxies.get(cacheKey)
        }
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as GameAPI
}

export interface WatchdogEntry {
  calls: number
  overruns: number
  lastMs: number
  maxMs: number
  quarantined: boolean
  reason?: string
}

/**
 * Runtime execution watchdog that measures hook durations and automatically quarantines
 * misbehaving or hanging scripts/plugins.
 */
export class ScriptWatchdog {
  private entries = new Map<string, WatchdogEntry>()
  private readonly maxOverruns: number

  constructor(maxOverruns = 3) {
    this.maxOverruns = Math.max(1, maxOverruns)
  }

  isQuarantined(sourceId: string): boolean {
    return this.entries.get(sourceId)?.quarantined ?? false
  }

  quarantine(sourceId: string, reason: string): void {
    const entry = this.entries.get(sourceId) ?? {
      calls: 0,
      overruns: 0,
      lastMs: 0,
      maxMs: 0,
      quarantined: false,
    }
    entry.quarantined = true
    entry.reason = reason
    this.entries.set(sourceId, entry)
  }

  run<T>(sourceId: string, maxHookMs: number, fn: () => T): T | undefined {
    const entry = this.entries.get(sourceId) ?? {
      calls: 0,
      overruns: 0,
      lastMs: 0,
      maxMs: 0,
      quarantined: false,
    }
    this.entries.set(sourceId, entry)
    if (entry.quarantined) return undefined

    const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())
    const t0 = now()
    entry.calls++
    try {
      const result = fn()
      const elapsed = now() - t0
      entry.lastMs = elapsed
      if (elapsed > entry.maxMs) entry.maxMs = elapsed
      if (elapsed > maxHookMs) {
        entry.overruns++
        if (entry.overruns >= this.maxOverruns) {
          entry.quarantined = true
          entry.reason = `Exceeded ${maxHookMs}ms hook budget ${entry.overruns} times (last: ${elapsed.toFixed(1)}ms)`
        }
      }
      return result
    } catch (err) {
      const elapsed = now() - t0
      entry.lastMs = elapsed
      if (elapsed > entry.maxMs) entry.maxMs = elapsed
      if (err instanceof ScriptTimeoutError) {
        entry.quarantined = true
        entry.reason = err.message
      }
      throw err
    }
  }

  getReport(): Record<string, WatchdogEntry> {
    const out: Record<string, WatchdogEntry> = {}
    for (const [k, v] of this.entries.entries()) {
      out[k] = { ...v }
    }
    return out
  }

  reset(sourceId?: string): void {
    if (sourceId) this.entries.delete(sourceId)
    else this.entries.clear()
  }
}

/**
 * Compiles user or plugin code under the active SandboxPolicy.
 * NOTE: Defense-in-depth combines static validation + loop guards + global shadowing + capability proxy + watchdog.
 * For fully untrusted third-party code in web deployments, pair with an isolated Worker/cross-origin iframe boundary.
 */
export function compileSandboxedScript(
  source: string,
  policy: SandboxPolicy,
  argNames: string[] = ['exports'],
): (...args: any[]) => any {
  if (policy.trustLevel === 'trusted') {
    // Trusted projects retain full backwards compatibility with Miniforge 3.x scripts/plugins.
    const fn = new Function(...argNames, source)
    return (...args: any[]) => fn(...args)
  }

  const check = validateUntrustedScript(source)
  if (!check.ok) {
    throw new SecurityViolationError('sandbox', check.violations.join('; '), policy.sourceId)
  }

  const guarded = instrumentLoopGuards(source, policy.maxLoopIterations)
  const shadowedNames = SHADOWED_GLOBALS.filter((g) => !argNames.includes(g))
  const allParams = ['__mfTimeout', '__mfSourceId', ...argNames, ...shadowedNames]
  const wrappedBody = `'use strict';\n${guarded}`
  const compiled = new Function(...allParams, wrappedBody)
  const undefinedShadows = new Array(shadowedNames.length).fill(undefined)

  return (...args: any[]) => compiled(ScriptTimeoutError, policy.sourceId, ...args, ...undefinedShadows)
}
