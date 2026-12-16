# Miniforge Compute Engine 4.0 (Блок II)

## Архитектура

`ComputeEngine` (`packages/runtime/src/compute/index.ts`) предоставляет единый высокопроизводительный интерфейс вычислений для научных симуляций, физических полей и систем частиц:

- **WebGPU / WGSL Backend** (`webgpuBackend.ts`):
  - Компиляция WGSL-шейдеров (`createShaderModule` + диагностика `getCompilationInfo`) и создание `GPUComputePipeline`.
  - Storage, Uniform и Readback буферы с 16-байтным выравниванием и повторным использованием между кадрами.
  - Последовательное выполнение нескольких compute-проходов (`dispatchPasses`) в одном `GPUCommandEncoder`.
  - Синхронизация (`queue.onSubmittedWorkDone`) и чтение результатов (`readBuffer` / `readFloat32`) через staging-буфер.
- **CPU Fallback Backend** (`cpuBackend.ts`):
  - Автоматическое переключение на `cpu-worker` или `cpu-sync` через `CapabilityManager.selectComputeBackend()`, если WebGPU недоступен или инициализация адаптера завершилась ошибкой.
  - Полная API-совместимость: те же буферы, пайплайны, проходы и профилирование.
- **Интеграция в движок**:
  - Зарегистрирован как логическая подсистема `compute` в `EngineKernel`.
  - Доступен из пользовательских скриптов и лабораторий через `api.compute` (с проверкой права `'compute'` в песочнице недоверенных проектов).

## Встроенные научные симуляции (`simulations.ts`)

Каждая симуляция содержит одновременно WGSL compute-шейдер и эквивалентное CPU-ядро:

1. **N-Body Gravity (`nbody`)**: гравитационное взаимодействие частиц (симплектический интегратор Эйлера, параметр смягчения $\varepsilon$, телеметрия кинетической энергии и суммарного импульса).
2. **2D Heat Diffusion (`heat2d`)**: двумерное уравнение теплопроводности $\frac{\partial T}{\partial t} = \alpha \nabla^2 T$ на ping-pong буферах с изолированными границами Неймана, интерактивным внесением тепла и телеметрией $\min/\max/\text{avg}/E_{\text{total}}$.
3. **2D Wave Field (`wave2d`)**: затухающее двумерное волновое уравнение на кольцевом буфере из 3 сеток с интерактивным возбуждением волн и телеметрией амплитуды/энергии.

## Инструмент редактора (`apps/editor/src/ComputeStudio.tsx`)

Окно **Compute Studio** (доступно из меню `Проект`, палитры команд и иконки `Cpu` в верхней панели) позволяет в реальном времени переключать бэкенд (`Auto / WebGPU / CPU Worker / CPU Sync`), запускать и пошагово отлаживать все 3 симуляции на живом 2D Canvas, взаимодействовать с полями мышью, менять физические параметры и просматривать WGSL-код шейдера.

## Compute-ассеты проекта и 3D Compute (`asset.type === 'compute'`)

В Miniforge 4.0 compute-шейдеры являются полноценными ассетами проекта (`packages/project-schema/src/computeAsset.ts`), сохраняются внутри проекта, валидируются через `validateProject()` и редактируются в редакторе наравне со скриптами и шейдерами:

- **Поддерживаемые размерности**: `1d` (буферы), `2d` (поля и сетки), `3d` (3D-частицы и 3D-воксельные объёмы с `@workgroup_size(4, 4, 4)` и 3D-диспетчеризацией `[x, y, z]`).
- **Встроенные шаблоны (`COMPUTE_ASSET_TEMPLATES`)**:
  - `particles3d` — 3D-вихрь и гравитационное притяжение частиц (детерминированная 3D-сфера Фибоначчи, хранение `[x, y, z, mass]`).
  - `volume3d` — 3D-диффузия тепла в объёме $16 \times 16 \times 16$ (7-точечный 3D-лапласиан, `@workgroup_size(4, 4, 4)`).
  - `heat2d` — 2D-диффузия тепла.
  - `wave2d` — 2D-волновое уравнение.
  - `custom` — базовый 1D-шаблон.
- **Безопасность (`ComputeAssetRunner`)**: WGSL-код исполняется на WebGPU, а CPU fallback-ядро (`cpuCode`) компилируется через `compileSandboxedScript` и выполняется под контролем `ScriptWatchdog` (с блокировкой доступа к `window`, `fetch` и другим небезопасным глобалам в недоверенных проектах).

## Использование из Runtime API (`api.compute`) и Event Graph (+ AOT)

- **Runtime API (`api.compute`)**:
  - `listAssets()` — список compute-ассетов проекта.
  - `runAsset(idOrName, uniformsOverride?, passes?)` — запуск compute-ассета (по ID или имени).
  - `setUniform(idOrName, name, value)` / `getUniform(idOrName, name)` — чтение и запись uniform-параметров.
  - `readAssetBuffer(idOrName, binding?)` / `writeAssetBuffer(idOrName, binding, data)` / `resetAsset(idOrName)` — работа с storage-буферами.
  - `applyToScene(idOrName, { tag?, entityIds?, binding?, stride?, scale? })` — прямая запись 3D-координат `[x, y, z]` из storage-буфера в `entity.transform.position` и 3D-объекты сцены.
- **Узлы Event Graph (категория `Compute`, 100% паритет с AOT-компилятором `nativizeEventGraph`)**:
  - `compute.run` — выполнить compute-ассет (`passes` проходов).
  - `compute.setUniform` — изменить uniform-параметр.
  - `compute.reset` — сбросить буферы ассета.
  - `compute.applyToScene` — применить 3D-результат буфера к сущностям сцены по тегу.
  - `compute.getBackend` (pure) — вернуть активный бэкенд (`webgpu` / `cpu-worker` / `cpu-sync`).

## Редактор Compute-ассетов (`apps/editor/src/ComputeAssetEditor.tsx`)

Создаётся через меню **Ассеты → New Compute Shader (3D/2D)** и отображается в папке **Compute** браузера ассетов:

- Живое интерактивное 3D/2D-превью: вращаемая мышью 3D-камера для частиц и 3D-вокселей, переключение `3D Voxels / Z-Slice` со слайдером среза `Z` для 3D-объёмов, 2D-тепловые карты и 1D-графики.
- Вкладки редактирования **WGSL Shader**, **CPU Kernel (JS)** и **Buffers & 3D Dispatch** (размерность, `workgroupSize`, `dispatchSize`, `gridSize`, storage-буферы, живые uniform-параметры).
- Кнопка **Spawn 3D Entities & Event Graph Driver** в один клик создаёт 3D-сущности с нужным тегом и подключает готовый `EventGraph` (`event.update → compute.run → compute.applyToScene`), чтобы симуляция сразу работала в 3D-сцене по нажатию **Play**.
