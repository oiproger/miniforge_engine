# Miniforge Engine 4.0 — Журнал прогресса модернизации

## Резервная копия перед началом модернизации
- **Базовый коммит (`v3.3.0`)**: `4f5908084f5ef8b68a23c866125b6af8d02b1a22`
- **Локальная резервная ветка**: `backup/pre-miniforge-4-20261215-2312`
- **Локальный аннотированный тег**: `backup-before-miniforge-4-20261215-2312`
- **Примечание**: работа выполняется напрямую с локальным архивом по указанию пользователя (без push на удалённый GitHub origin).

---

## БЛОК I — Архитектура и базовая инфраструктура Miniforge 4.0
**Статус**: Завершён и протестирован.

### Реализованные модули
- `packages/project-schema/src/v4.ts` — схема настроек 4.0 (`SimulationSettings`, `PerformanceSettings`, `SecuritySettings`, `ComputeSettings`, `XRSettings`, `EditorMode`, `ScriptPermission`) и неразрушающая миграция `migrateProjectToV4()`.
- `packages/project-schema/src/i18n.ts` — единый реестр локализации `I18nRegistry` (RU/EN) с интерполяцией и расширением словарей.
- `packages/runtime/src/architecture.ts` — модульное ядро `EngineKernel` и независимые часы симуляции `SimulationClock`.
- `packages/runtime/src/capabilities.ts` — `CapabilityManager` и `detectCapabilities()` (WebGL2, WebGPU, WASM SIMD/Threads, WebXR, устройства ввода, выбор бэкенда и профиля).
- `packages/runtime/src/sandbox.ts` — многоуровневая песочница (`validateUntrustedScript`, `instrumentLoopGuards`, `createScopedApi`, `ScriptWatchdog`, `compileSandboxedScript`).
- `packages/runtime/src/performance.ts` — профили `Low / Balanced / High / VR` и `applyPerformanceProfile()`.
- `packages/runtime/src/plugins.ts` — интеграция политики доверия, песочницы и watchdog в `RuntimePluginHost`.
- `packages/runtime/src/index.ts` и `packages/runtime/src/types.ts` — интеграция в `startGame()`, обновлённый цикл симуляции, новые API `api.engine`, `api.capabilities`, `api.performance`, `api.i18n`.
- `apps/editor/src/EngineV4Modal.tsx` и `apps/editor/src/main.tsx` — диалог **Engine 4.0 Settings & Capabilities** в редакторе (язык RU/EN, режим редактора, профиль производительности, параметры цикла симуляции, политика безопасности, живая диагностика устройства).
- `packages/runtime/src/v4Foundation.test.ts` — 13 модульных тестов, покрывающих все компоненты Блока I.
- `docs/MINIFORGE_4_ARCHITECTURE.md` — архитектурная документация Блока I.

### Результаты проверок
- `pnpm typecheck` — 0 ошибок.
- `pnpm lint` — 0 ошибок.
- `pnpm test` — 33 файла, 208/208 тестов пройдены.
- `pnpm test:network` — 30/30 пройдены.
- `pnpm test:network-sync` — 5/5 пройдены.
- `pnpm test:examples` — 7/7 пройдены.
- `pnpm build` — успешно собрано за 1m 7s (2945 модулей).

### Ограничения среды тестирования
- В контейнере не установлен `cargo` (Rust toolchain), поэтому нативные Tauri/LAN проверки (`tests/native-lan.check.mjs`, `cargo check`) необходимо запускать на целевой desktop-машине.
- Аппаратные адаптеры WebGPU и физическая WebXR-гарнитура проверялись через моки окружения в юнит-тестах; натурная проверка на реальных GPU/VR-устройствах требуется при приёмке Блоков II–III.

---

## Дорожная карта следующих блоков
- [x] **БЛОК II** — Miniforge Compute Engine (WebGPU WGSL + CPU Worker/Sync fallback + 3 научные симуляции + Compute Studio UI)
- [x] **БЛОК III** — WebXR / VR (WebXR сессия + Desktop VR Emulator, контроллеры, параболическая телепортация/Snap-Turn, Grab & Throw, 3D-панели `xrPanel`/`xrGrabbable`, Event Graph + AOT, `XRStudio`)
- [x] **БЛОК IV** — Virtual Labs Framework (датчики `labSensor`, `LabRuntime`, 4 RK4-пресета, живой осциллограф в Play/HTML5 и `LabStudio`, статистика, CSV/JSON экспорт, 6 узлов Event Graph + AOT)
- [x] **БЛОК V** — Образовательная платформа (адаптация Beginner/Advanced/Professional в редакторе и Inspector, EducationRuntime с 6 типами критериев, Play HUD Overlay, 5 узлов Event Graph + AOT, `EducationStudio`, отчёты HTML/JSON/CSV)
- [x] **БЛОК VI** — Школьный и университетский хаб (`ClassroomHubStore`, классы и списки студентов, подписанные оффлайн-шаблоны `.mfclass.json`, сдача работ `.mfsub.json` с 3D-снимком сцены, резервные копии `.mfhub.json`, ведомости CSV/HTML, оффлайн-очередь синхронизации, кнопка Submit в Play HUD, `ClassroomHubModal`)
- [x] **БЛОК VII** — Кроссплатформенный экспорт (`pwa` с `manifest.webmanifest` и `sw.js`, `mobile` с `capacitor.config.json` + low/touch, `vr` с VR-профилем и WebXR guide, `classroom-offline` PWA-киоск, `validateExportTarget()` pre-flight диагностика в диалоге Export)
- [x] **БЛОК VIII** — Совместная работа и пакеты образовательного контента (`CollabSession` через BroadcastChannel/WS, комментарии к сцене/объектам, `diffProjects`, формат `.mfpack.json` с контрольной суммой и 2 встроенных кураторских комплекта по Физике и Химии для 7–11 классов — 10 готовых 3D/VR лабораторий, `CollabPacksModal`)
