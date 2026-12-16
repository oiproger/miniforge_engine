# Miniforge Engine 4.0 — БЛОК III: WebXR / VR и Desktop VR Emulator

## Обзор архитектуры (`packages/runtime/src/xr/`)

Подсистема **XR Runtime** зарегистрирована в `EngineKernel` под идентификатором `'xr'` и работает поверх WebGL2/LittleJS-сцены и физики Rapier3D:

- **WebXR Hardware Bridge (`webxrBackend.ts`)**:
  - Проверка доступности `navigator.xr.isSessionSupported('immersive-vr')`.
  - Запуск `requestSession('immersive-vr')` с опциями `local-floor`, `bounded-floor`, `hand-tracking`.
  - Привязка `XRWebGLLayer` к canvas, цикл `session.requestAnimationFrame`, чтение поз гарнитуры (`viewerPose`) и контроллеров (`inputSources` — grip/targetRay, trigger, grip, thumbstick, кнопки A/B).
- **Desktop VR Emulator (`DesktopXREmulator`)**:
  - Полноценная эмуляция VR-гарнитуры и двух 6DOF-контроллеров на обычном ПК без шлема (Head Yaw/Pitch, высота глаз, позиции/лучи левого и правого контроллеров, триггер, grip, thumbstick).
- **VR-взаимодействия (`interactions.ts`)**:
  - **Параболическая телепортация (`computeTeleportArc`)**: расчёт баллистической дуги от луча контроллера до пересечения с полом, проверка максимальной дальности и плавное перемещение VR Rig + **Snap Turn** (`snapTurnDegrees`) и **Smooth Locomotion**.
  - **Grab & Throw (`XRGrabSystem`)**: захват 3D-сущностей с компонентом `xrGrabbable` (по близости или лучу), режимы `free` / `snap` / `two-hand`, расчёт линейной скорости броска по кольцевому буферу поз с передачей в физику Rapier (`applyThrowVelocity`) и опция `returnOnDrop` для лабораторных приборов.
  - **3D World-Space UI Panels (`raycastXRPanel`)**: точное пересечение лучей контроллеров с 3D-панелями (`xrPanel`, с поддержкой `billboard`), вычисление локальных UV-координат `[u, v]` и генерация событий `xr.panelHover` / `xr.panelClick`.

## Компоненты сцены (Инспектор)

В **Инспектор → + Add Component** (категория `XR / VR`) добавлены два нативных 3D-компонента:
- `xrGrabbable` (`grabMode`, `throwVelocityScale`, `returnOnDrop`).
- `xrPanel` (`title`, `text`, `width`, `height`, `interactive`, `billboard`).

## Runtime API (`api.xr`) и Event Graph (+ 100% AOT паритет)

- **Скриптовый API (`api.xr`, с проверкой права `'xr'` в песочнице)**:
  - `isSupported()`, `isActive()`, `getMode()`, `enterVR(opts?)`, `exitVR()`, `getRigPosition()`, `setRigPosition()`, `getHeadPose()`, `getController(hand)`, `getTeleportArc()`, `teleportTo(pos)`, `snapTurn(deg?)`, `grab(hand, id?)`, `release(hand)`, `raycastPanels(hand)`, `clickPanel(hand)`, `setPanelText(id, text)`, `setEmulatorInput(patch)`.
  - События `api.on(...)`: `xr.sessionStart`, `xr.sessionEnd`, `xr.teleport`, `xr.snapTurn`, `xr.grab`, `xr.release`, `xr.panelHover`, `xr.panelClick`.
- **Event Graph (категория `XR / VR`, полный паритет с AOT-компилятором `nativizeEventGraph`)**:
  - `xr.enterVR`, `xr.exitVR`, `xr.teleport`, `xr.setPanelText`, `xr.isActive` (pure), `xr.getControllerPose` (pure).

## VR / WebXR Studio (`apps/editor/src/XRStudio.tsx`)

Широкий диалог (`mf-hud-dialog`), доступный из тулбара (иконка `Glasses`), меню `Проект` и палитры команд:
- Живой 3D Desktop VR Emulator (переключение `3D Overview / HMD View`) с отображением пола, VR Rig, лучей контроллеров, параболической дуги телепортации, `xrGrabbable`-объектов и `xrPanel`-панелей текущей сцены.
- Интерактивное управление головой и контроллерами, кнопки `Grab / Release`, `Teleport`, `Snap Turn`, `Click 3D Panel` и живой журнал VR-событий.
- Редактор `project.settings.xr` и кнопка **Spawn VR Starter Kit in Scene** (в один клик добавляет `xrGrabbable`-куб, 3D-панель `xrPanel` и `EventGraph` с компонентом `eventGraph`).
