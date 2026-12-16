import { parsePluginManifest, type Project } from '../../project-schema/src'
import type { ScriptLifecycle } from './lifecycle'
import {
  compileSandboxedScript,
  createSandboxPolicy,
  createScopedApi,
  ScriptWatchdog,
  SecurityViolationError,
  type SandboxPolicy,
} from './sandbox'
import type { GameAPI } from './types'

export type PluginBehaviorFactory = (api: GameAPI, params: Record<string, any>) => ScriptLifecycle

export interface RuntimePluginContext {
  pluginId: string
  onGameStart(fn: (api: GameAPI) => void): void
  onUpdate(fn: (dt: number, api: GameAPI) => void): void
  onFixedUpdate(fn: (dt: number, api: GameAPI) => void): void
  onDestroy(fn: (api: GameAPI) => void): void
  registerBehavior(kind: string, factory: PluginBehaviorFactory): void
  registerService<T>(name: string, service: T, api: GameAPI): T
}

interface BoundHook<T extends (...args: any[]) => void> {
  pluginId: string
  policy: SandboxPolicy
  fn: T
}

export interface PluginSecurityReport {
  blockedPlugins: Array<{ id: string; name: string; reason: string }>
  loadedPlugins: Array<{ id: string; name: string; trustLevel: 'trusted' | 'untrusted' }>
  watchdog: ReturnType<ScriptWatchdog['getReport']>
}

export class RuntimePluginHost {
  private startHooks: BoundHook<(api: GameAPI) => void>[] = []
  private updateHooks: BoundHook<(dt: number, api: GameAPI) => void>[] = []
  private fixedHooks: BoundHook<(dt: number, api: GameAPI) => void>[] = []
  private destroyHooks: BoundHook<(api: GameAPI) => void>[] = []
  private behaviors = new Map<string, { factory: PluginBehaviorFactory; policy: SandboxPolicy; pluginId: string }>()
  private started = false
  private watchdog = new ScriptWatchdog(3)
  private blockedPlugins: Array<{ id: string; name: string; reason: string }> = []
  private loadedPlugins: Array<{ id: string; name: string; trustLevel: 'trusted' | 'untrusted' }> = []

  constructor(project: Project, modules?: Record<string, { default?: (exports: Record<string, any>) => void }>) {
    const projectSecurity = project.settings?.security
    const basePolicy = createSandboxPolicy(projectSecurity, 'project')
    const pluginAssets = project.assets.filter((a) => a.type === 'plugin')

    for (const asset of pluginAssets) {
      const manifest = parsePluginManifest(asset.data)
      if (!manifest.enabled) continue

      const pluginPolicy = createSandboxPolicy(projectSecurity, `plugin:${manifest.id}`)
      const isUntrusted = basePolicy.trustLevel === 'untrusted'
      if (isUntrusted && !basePolicy.allowUntrustedPlugins) {
        const reason = 'Untrusted plugins are disabled by project security settings'
        this.blockedPlugins.push({ id: manifest.id, name: manifest.name, reason })
        console.warn(`[Miniforge Plugin:${manifest.name}] Blocked: ${reason}`)
        continue
      }

      try {
        const exportsObj: Record<string, any> = {}
        // Exported games and sandboxed previews may supply a precompiled ES module.
        // For untrusted projects, always run through the defense-in-depth sandbox compiler.
        const runner =
          !isUntrusted && modules?.[asset.id]?.default
            ? modules[asset.id].default!
            : compileSandboxedScript(manifest.code, pluginPolicy, ['exports'])

        this.watchdog.run(pluginPolicy.sourceId, pluginPolicy.maxHookMs, () => {
          runner(exportsObj)
        })

        if (typeof exportsObj.registerRuntime === 'function') {
          const starts: typeof this.startHooks = []
          const updates: typeof this.updateHooks = []
          const fixed: typeof this.fixedHooks = []
          const destroys: typeof this.destroyHooks = []
          const factories = new Map<string, PluginBehaviorFactory>()
          const ctx: RuntimePluginContext = {
            pluginId: manifest.id,
            onGameStart: (fn) => starts.push({ pluginId: manifest.id, policy: pluginPolicy, fn }),
            onUpdate: (fn) => updates.push({ pluginId: manifest.id, policy: pluginPolicy, fn }),
            onFixedUpdate: (fn) => fixed.push({ pluginId: manifest.id, policy: pluginPolicy, fn }),
            onDestroy: (fn) => destroys.push({ pluginId: manifest.id, policy: pluginPolicy, fn }),
            registerBehavior: (kind, factory) => factories.set(kind, factory),
            registerService: (name, svc, api) => api.services.register(name, svc),
          }
          this.watchdog.run(pluginPolicy.sourceId, pluginPolicy.maxHookMs, () => {
            exportsObj.registerRuntime(ctx)
          })
          // Publish registrations only after the entire plugin initialized cleanly.
          this.startHooks.push(...starts)
          this.updateHooks.push(...updates)
          this.fixedHooks.push(...fixed)
          this.destroyHooks.push(...destroys)
          factories.forEach((factory, kind) =>
            this.behaviors.set(kind, { factory, policy: pluginPolicy, pluginId: manifest.id }),
          )
        }
        this.loadedPlugins.push({ id: manifest.id, name: manifest.name, trustLevel: pluginPolicy.trustLevel })
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        if (err instanceof SecurityViolationError) {
          this.blockedPlugins.push({ id: manifest.id, name: manifest.name, reason })
        }
        console.error(`[Miniforge Plugin:${manifest.name}] Load error:`, err)
      }
    }
  }

  getSecurityReport(): PluginSecurityReport {
    return {
      blockedPlugins: [...this.blockedPlugins],
      loadedPlugins: [...this.loadedPlugins],
      watchdog: this.watchdog.getReport(),
    }
  }

  getBehaviorFactory(kind: string): PluginBehaviorFactory | undefined {
    const entry = this.behaviors.get(kind)
    if (!entry) return undefined
    if (entry.policy.trustLevel === 'trusted') return entry.factory
    return (api, params) => {
      const scoped = createScopedApi(api, entry.policy)
      return entry.factory(scoped, params)
    }
  }

  private invokeHook(hook: BoundHook<any>, api: GameAPI, ...extraArgs: any[]) {
    if (this.watchdog.isQuarantined(hook.policy.sourceId)) return
    const scopedApi = hook.policy.trustLevel === 'untrusted' ? createScopedApi(api, hook.policy) : api
    try {
      this.watchdog.run(hook.policy.sourceId, hook.policy.maxHookMs, () => {
        hook.fn(...extraArgs, scopedApi)
      })
    } catch (err) {
      console.error(`[Miniforge Plugin:${hook.pluginId}] Hook error:`, err)
    }
  }

  start(api: GameAPI) {
    if (this.started) return
    this.started = true
    for (const hook of this.startHooks) {
      this.invokeHook(hook, api)
    }
  }

  update(dt: number, api: GameAPI) {
    for (const hook of this.updateHooks) {
      this.invokeHook(hook, api, dt)
    }
  }

  fixedUpdate(dt: number, api: GameAPI) {
    for (const hook of this.fixedHooks) {
      this.invokeHook(hook, api, dt)
    }
  }

  dispose(api?: GameAPI) {
    if (api) {
      for (const hook of this.destroyHooks) {
        this.invokeHook(hook, api)
      }
    }
    this.startHooks = []
    this.updateHooks = []
    this.fixedHooks = []
    this.destroyHooks = []
    this.behaviors.clear()
  }
}
