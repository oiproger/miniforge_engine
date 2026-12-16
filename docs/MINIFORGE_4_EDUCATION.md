# Miniforge Engine 4.0 — БЛОК V: Образовательная платформа (Education Platform)

## Обзор
Блок V интегрирует полноценную образовательную платформу непосредственно в редактор, рантайм, Event Graph + AOT-компилятор и HTML5-экспорт Miniforge Engine 4.0:

1. **Адаптация интерфейса редактора (`Beginner / Advanced / Professional`)**:
   - В режиме `Beginner` скрываются низкоуровневые и экспертные инструменты (Plugins, Steam, Multiplayer, Compute Studio, Profiler, Scatter Brush, raw Code Scripts), а в `Inspector` автоматически фильтруются сложные технические компоненты (`networkSync`, `compute`, `lightProbe`, `reflectionProbe`, `navZone`, `reverbZone`, `script`) и поля `Static (Batch)` / `Cull distance (m)`.
   - В верхней панели и баннере Beginner-режима доступен быстрый переход в **Education Studio**.
2. **Интерактивные задания и автопроверка (`EducationRuntime`)**:
   - Поддержка 6 типов критериев проверки:
     - `component` — наличие нужных компонентов в сцене (проверяется статически в редакторе и в Play);
     - `variable` — проверка игровых переменных/метрик (`>=`, `<=`, `>`, `<`, `==`, `!=`, `between`);
     - `event` — подсчёт событий рантайма (`lab.annotation`, `ui3d.click`, `xr.teleport` и др.);
     - `sensor` — проверка каналов `LabRuntime` (`samples`, `latest`, `min`, `max`, `mean`, `rms`);
     - `entityPosition` — проверка нахождения 3D-объекта в заданном радиусе от целевой точки;
     - `manual` — завершение шага через Event Graph (`edu.completeTask`) или скрипт (`api.edu.completeTask`).
   - Встроены 3 готовых шаблона заданий (`Pendulum Period & Energy Virtual Lab`, `Interactive 3D Scene & Event Graph Basics`, `VR Spatial Interaction & Teleportation`).
3. **Play HUD Overlay, Event Graph + AOT и отчёты**:
   - Во время запуска (Play / HTML5) отображается интерактивный чек-лист задания (`mountEduPlayOverlay`) с прогресс-баром, подсказками (`Hint`) и экспортом отчёта в 1 клик.
   - Добавлены 5 узлов Event Graph с полной поддержкой AOT-компиляции: `edu.completeTask`, `edu.reportMetric`, `edu.getProgress`, `edu.isPassed`, `edu.getScore`, а также `api.edu` в скриптах.
   - Генерация и скачивание отчётов о прохождении в форматах **HTML** (готовый печатный бланк с оценкой), **JSON** и **CSV**.
