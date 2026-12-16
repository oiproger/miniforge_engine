# Miniforge Engine 4.0 — Блок VII: Кроссплатформенный экспорт (Cross-Platform Export)

## Поддерживаемые целевые профили сборки

Помимо классических профилей (`web`, `yandex`, `poki`, `windows`, `macos`, `linux` / Tauri), Miniforge 4.0 добавляет 4 кроссплатформенных профиля сборки в `packages/exporter/src/crossPlatform.ts` и `packages/exporter/src/index.ts`:

1. **`pwa` — Web / PWA (Offline Installable App)**
   - Генерирует `manifest.webmanifest`, векторную иконку `icon.svg` и Service Worker `sw.js` с автоматическим предкэшированием всех файлов сборки (`index.html`, `game.css`, `game.js`, `project.json`, `physics.js`, `scripts/*`, `assets/*`).
   - Встраивает мета-теги PWA и регистрацию Service Worker в `index.html`.
   - Работает полностью оффлайн после первого открытия и устанавливается как отдельное приложение.

2. **`mobile` — Mobile / Touch (PWA + Capacitor Android/iOS)**
   - Автоматически применяет мобильный профиль производительности (`low`, масштаб рендера `0.85`, отключённые тени/отражения) и включает сенсорное управление (`settings.touch.enabled = true`) в экспортируемом `project.json` без мутации исходного проекта.
   - Добавляет safe-area CSS и блокировку overscroll/выделения текста, а также `capacitor.config.json` для одношаговой упаковки в Android APK / iOS IPA через Capacitor.

3. **`vr` — VR / WebXR (Quest / Pico / PCVR)**
   - Автоматически применяет VR-профиль производительности (`vr`), активирует `settings.xr.enabled = true`, `autoPromptVR` и резервный Desktop VR Emulator.
   - Включает `manifest.webmanifest`, `sw.js` (для оффлайн-запуска на шлемах) и памятку `vr-launch-guide.txt`.

4. **`classroom-offline` — Offline Classroom Lab (PWA + Edu HUD)**
   - Собирает автономный оффлайн-киоск для школьных и университетских классов: PWA Service Worker + принудительный `classroom.offlineMode = true` + активный оверлей заданий с кнопкой выгрузки `.mfsub.json`.

## Pre-Flight валидация (`validateExportTarget`)
Перед сборкой диалог **Export** в редакторе запускает `validateExportTarget(project, profile)` и показывает целевой профиль производительности, активные возможности (PWA, WebXR, Capacitor, Rapier3D, задания), предупреждения (например, тяжёлые ассеты > 2 MiB на мобильных) и рекомендации.
