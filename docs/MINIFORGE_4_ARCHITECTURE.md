# Miniforge Engine 4.0 — Архитектура и базовая инфраструктура (Блок I)

## 1. Обзор и совместимость с Miniforge 3.x

Модернизация Miniforge Engine 4.0 строится поверх существующего монорепозитория без переписывания ядра и с сохранением 100% обратной совместимости с проектами Miniforge 3.0–3.3:

- Поле `project.version` остаётся `1` — старые JSON-проекты открываются, валидируются и запускаются без потери данных.
- Новые настройки 4.0 добавляются неразрушающей миграцией `migrateProjectToV4(project)` в `packages/project-schema/src/v4.ts` внутри `project.settings` (`engineVersion`, `editorMode`, `simulation`, `performance`, `security`, `compute`, `xr`).
- Все существующие подсистемы (`LittleJS / WebGL2`, `Rapier3D WASM`, `Event Graph + AOT`, `Shader Studio`, `Steamworks`, `WebSocket / WebRTC / LAN`, `Tauri v2`) сохранены и интегрированы в новый жизненный цикл.

## 2. Модульная архитектура (`packages/runtime/src/architecture.ts`)

Введён единый координатор логических подсистем **`EngineKernel`** и независимый контроллер времени **`SimulationClock`**:

| Подсистема (`EngineSubsystemId`) | Ответственность | Статус в Блоке I |
|---|---|---|
| `scene` | Жизненный цикл сцен, сущностей, префабов, сериализация | Зарегистрирована и активна |
| `graphics` | WebGL2 / будущий WebGPU рендеринг, профили качества | Зарегистрирована и активна |
| `physics` | Фиксированный шаг Rapier3D / коллизии / триггеры | Зарегистрирована и активна |
| `plugin` | Хост расширений с контролем доверия и watchdog | Зарегистрирована и активна |
| `compute` | WebGPU WGSL + CPU fallback вычисления | Точка интеграции готова (Блок II) |
| `xr` | WebXR VR/AR сессии, контроллеры, эмулятор | Точка интеграции готова (Блок III) |
| `lab` | Виртуальные лаборатории, датчики, графики, CSV | Точка интеграции готова (Блок IV) |
| `edu` | Учебные сценарии, проверка заданий, прогресс | Точка интеграции готова (Блок V) |
| `export` | Веб, PWA, Desktop, Mobile, VR-профили сборки | Точка интеграции готова (Блок VII) |

### Независимый цикл симуляции и рендеринга

`SimulationClock` отделяет частоту физических вычислений (`fixedStepHz`, по умолчанию 60 Гц, настраиваемо 15–240 Гц) от частоты отрисовки:

- Ограничивает `rawDt` (`maxFrameDt = 0.25s`) и число подшагов за кадр (`maxSubSteps`, по умолчанию 4) для защиты от spiral-of-death.
- Поддерживает `timeScale` (`0..8`), `pause()` / `resume()` и детерминированный пошаговый прогон `stepOnce()` в режиме паузы (критично для виртуальных лабораторий и отладки).
- Вычисляет коэффициент интерполяции `alpha ∈ [0, 1)` для рендера.
- Доступен скриптам и инструментам через `api.engine`.

## 3. Определение возможностей устройства (`packages/runtime/src/capabilities.ts`)

`CapabilityManager` и `detectCapabilities(env?)` проверяют в рантайме (и поддерживают инъекцию окружения для юнит-тестов):

- **WebGL2**: поддержка контекста, renderer/vendor, `MAX_TEXTURE_SIZE`, список расширений.
- **WebGPU**: наличие `navigator.gpu`, адаптер, поддержка compute pipelines, `maxStorageBufferBindingSize`, `maxComputeWorkgroupsPerDimension`, список `features`.
- **WebAssembly**: базовая поддержка, валидация `SIMD`, наличие `SharedArrayBuffer + crossOriginIsolated` (threads).
- **WebXR**: проверка `immersive-vr` и `immersive-ar`.
- **Устройства ввода и железо**: клавиатура, мышь, touch (`maxTouchPoints`), gamepad, pointerLock, `hardwareConcurrency`, `deviceMemory`, `devicePixelRatio`, `Worker`.

API выбора режимов:
- `selectComputeBackend(caps, preferred)` → `'webgpu' | 'cpu-worker' | 'cpu-sync'`
- `selectGraphicsMode(caps, preferWebGPU)` → `'webgpu' | 'webgl2' | 'fallback'`
- `recommendPerformanceProfile(caps, xrRequested)` → `'low' | 'balanced' | 'high' | 'vr'`

Доступно в рантайме через `api.capabilities` и в редакторе через окно **Engine 4.0 Settings & Capabilities**.

## 4. Безопасность и песочница (`packages/runtime/src/sandbox.ts`, `plugins.ts`)

Для режима недоверенных образовательных проектов (`trustLevel: 'untrusted'`) реализована многоуровневая защита (defense-in-depth), не полагающаяся на голый `new Function`:

1. **Статическая проверка (`validateUntrustedScript`)**: отклоняет обращения к опасным глобальным объектам и векторам побега (`window`, `globalThis`, `self`, `document`, `eval`, `Function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `process`, `require`, `__proto__`, `prototype`, `constructor`, динамический `import()`, `with()`), включая вычисляемые ключи `obj['constructor']`.
2. **Защита от зависающих циклов (`instrumentLoopGuards`)**: автоматически вставляет счётчик итераций в циклы `while`, `for`, `do` с детерминированным прерыванием через `ScriptTimeoutError`.
3. **Затенение глобальных имён и `'use strict'`** (`compileSandboxedScript`).
4. **Контроль прав доступа (`createScopedApi`)**: ограничивает доступ к `api.net`, `api.steam`, `api.save`, `api.db`, `api.html`, `api.audio`, `api.ui`, `api.physics`, `api.compute`, `api.xr` и мутациям сцены согласно `allowedPermissions`; при нарушении выбрасывается `SecurityViolationError`.
5. **Runtime Watchdog (`ScriptWatchdog`)**: замеряет время каждого хука (`maxHookMs`) и автоматически отправляет в карантин скрипты/плагины, превышающие бюджет времени или лимит цикла.
6. **Разграничение доверенных и недоверенных расширений (`RuntimePluginHost`)**: по умолчанию недоверенные плагины блокируются (`allowUntrustedPlugins: false`); при явном разрешении выполняются через песочницу и watchdog.

> **Важное архитектурное примечание**: в браузерной среде JS-песочница в основном потоке и даже Web Worker сами по себе не заменяют изоляцию на уровне процесса/origin. Для публичного запуска произвольного стороннего кода в веб-порталах песочница Miniforge 4.0 должна комбинироваться с изолированным cross-origin `iframe` (`sandbox="allow-scripts"`) и строгим CSP.

## 5. Режимы производительности (`packages/runtime/src/performance.ts`)

Поддерживаются 4 предустановленных профиля (`PERFORMANCE_PROFILES`), применяемых напрямую к `GraphicsAPI` через `applyPerformanceProfile`:

| Профиль | Scale | Качество / Aniso | Тени | Отражения | Постобработка | Cull (м) | Шаг (Гц) | Макс. сущностей |
|---|---|---|---|---|---|---|---|---|
| `low` | 0.65 | low / 1x | OFF | `off` | OFF | 65 | 30 | 250 |
| `balanced` | 1.00 | medium / 4x | ON (48м) | `baked` | Bloom | 140 | 60 | 1000 |
| `high` | 1.00 | high / 16x | ON (80м) | `realtime` | AO + Bloom | 280 | 60 | 4000 |
| `vr` | 0.90 | medium / 4x | OFF | `baked` | OFF | 120 | 90 | 800 |

## 6. Единая локализация (`packages/project-schema/src/i18n.ts`)

`I18nRegistry` обеспечивает единый словарь для редактора, подсистем, режимов (`beginner`/`advanced`/`professional`), профилей производительности, безопасности, симуляции, лабораторий и учебного контента на **русском (`ru`)** и **английском (`en`)** языках с интерполяцией параметров (`{key}`), fallback на `en` и динамической регистрацией словарей `registerMessages()`.
