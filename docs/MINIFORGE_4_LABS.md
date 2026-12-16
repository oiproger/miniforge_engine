# Miniforge Engine 4.0 — Virtual Labs Framework (БЛОК IV)

## Обзор архитектуры

Подсистема **Virtual Labs Framework** (`packages/runtime/src/lab/`) превращает Miniforge Engine 4.0 в интерактивную среду для физических, инженерных и естественно-научных экспериментов с живыми измерениями в 3D-сцене и экспортом научных данных.

### Ключевые модули

1. **Схема проекта и безопасность (`packages/project-schema/src/v4.ts`)**
   - `LabSettings` (`enabled`, `autoRecord`, `showOverlay`, `defaultSampleRateHz`, `maxSamplesPerChannel`, `experimentTitle`) с автоматической неразрушающей миграцией в `migrateProjectToV4()`.
   - Право песочницы `'lab'` в `ScriptPermission` и `API_PERMISSION_MAP` (`packages/runtime/src/sandbox.ts`), разрешённое по умолчанию в учебных недоверенных проектах.

2. **Ядро `LabRuntime` (`packages/runtime/src/lab/index.ts`)**
   - Зарегистрировано как подсистема `EngineKernel` (`id: 'lab'`) с фиксированным шагом `onFixedStep(fixedDt)` и отрисовкой оверлея в `onRender()`.
   - Автоматически опрашивает все активные компоненты `labSensor` в 3D-сцене с индивидуальной частотой (`sampleRateHz`):
     - `height` (высота Y), `position` (ось X/Y/Z или модуль), `velocity` (из Rapier3D или конечно-разностная), `speed` ($|\vec{v}|$), `rotation`, `distance` (дистанция до целевой сущности), `custom`.
   - Считает статистику в реальном времени: `current`, `min`, `max`, `mean`, `rms`, `stdDev`, `peakToPeak`, `count`.
   - Поддерживает временные метки (`addAnnotation`), кольцевой буфер сэмплов и экспорт в **CSV** (выровненная временная сетка `time_s`) и **JSON** (полный отчёт эксперимента).

3. **Научные RK4-симуляторы (`packages/runtime/src/lab/presets.ts`)**
   - `pendulum`: нелинейный затухающий маятник ($\ddot{\theta} = -\frac{g}{L}\sin\theta - b\dot{\theta}$).
   - `spring-mass`: вынужденный затухающий гармонический осциллятор ($m\ddot{x} + c\dot{x} + kx = F_0\cos(\omega_d t)$).
   - `rc-circuit`: RC-цепь с прямоугольным/синусоидальным сигналом ($RC\frac{dV_c}{dt} + V_c = V_{in}(t)$).
   - `projectile`: баллистическая траектория с квадратичным сопротивлением воздуха.

4. **Живой Play / HTML5-оверлей осциллографа (`packages/runtime/src/lab/playOverlay.ts`)**
   - Автоматически монтируется при `project.settings.lab.enabled` или наличии `labSensor` в сцене.
   - Показывает графики всех каналов в реальном времени, кнопки **Rec/Stop**, **Mark**, **Clear**, **CSV**, **JSON** и сворачивание.

5. **Runtime API (`api.lab`) и Event Graph + AOT**
   - Полный API `api.lab` в `GameAPI`.
   - 6 узлов категории **`Virtual Lab`** с 100% паритетом AOT-компилятора (`nativizeEventGraph.ts`):
     - `lab.recordSample`, `lab.startRecording`, `lab.stopRecording`, `lab.addAnnotation`, `lab.getLatest` (pure), `lab.isRecording` (pure).

6. **Интеграция в редактор**
   - Компонент **`Lab Sensor (Virtual Lab)`** в `Inspector.tsx`.
   - Широкое окно **`Virtual Lab Studio`** (`apps/editor/src/LabStudio.tsx`) на тулбаре (иконка колбы), в меню **Project** и Command Palette: живой осциллограф с RK4-пресетами, таблица статистики, настройки лаборатории и кнопка **Spawn 3D Physics Lab Experiment in Scene** для мгновенного запуска 3D-эксперимента.

## Интерактивный 3D World-Space UI (`worldUI` / `api.ui3d`)

Любая 3D-поверхность в сцене (экран прибора, настенный монитор, пульт управления) может стать живым интерактивным 3D-интерфейсом, которым пользователь управляет прямо в 3D-пространстве:

- **Рендеринг в 3D (`packages/runtime/src/worldUI/index.ts`)**: Canvas2D-поверхность транслируется в живую GPU-текстуру сущности через `world.setEntityLiveCanvasTexture(...)` и поддерживает виджеты `heading`, `text`, `button`, `slider`, `toggle`, `input`, `log` и живой 3D-осциллограф `labScope`.
- **Мышь и прокрутка**: точное 3D-пересечение луча `world.screenToRay` с плоскостью экрана (с учётом поворота и обратной стороны) — наведение курсора, левый клик по кнопкам/переключателям/полям ввода, перетаскивание ползунков и прокрутка длинного содержимого колёсиком мыши (`wheel`) с полосой прокрутки.
- **Клавиатура при фокусе**: клик по 3D-экрану переводит на него фокус (рамка подсвечивается, захват клавиш в фазе `capture` не мешает остальному управлению):
  - `Tab` / `Shift+Tab` — переключение фокуса между интерактивными виджетами;
  - ввод текста, `Backspace` и `Enter` — в текстовых полях `input` (отправка логов и маркеров эксперимента);
  - `ArrowLeft` / `ArrowRight` — регулировка ползунков `slider`;
  - `Enter` / `Space` — нажатие кнопок `button` и переключение `toggle`;
  - `ArrowUp` / `ArrowDown` / `PageUp` / `PageDown` — прокрутка панели;
  - `Escape` — снятие фокуса с 3D-экрана.
- **Интеграция**: компонент **`World 3D UI Screen`** (`worldUI`) в `Inspector.tsx` с редактором виджетов, 2 готовых drag-and-drop пресета в доке **`Lab Kit`** (`3D Interactive Lab Monitor` и `3D Interactive Control Terminal`), Runtime API `api.ui3d` и 4 узла Event Graph + AOT (`ui3d.setText`, `ui3d.setValue`, `ui3d.appendLog`, `ui3d.getValue`).
