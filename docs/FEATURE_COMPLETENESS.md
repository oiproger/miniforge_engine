# Feature Completeness — Miniforge 3.0.3

Сводка по фактическому состоянию заявленных возможностей. Статусы:
Fully Implemented / Partially Implemented / Placeholder / Broken / Interpreter-only
/ Requires External Dependency / Planned. Проверки перечислены в REGRESSION_TESTS.md,
ограничения — в KNOWN_LIMITATIONS.md. Строки обновляются по мере проходов.

| Система | Исходное состояние | Исправления | Проверки | Итоговый статус |
|---|---|---|---|---|
| Project Hub (создание/сохранение/импорт/автосейв) | P0: невалидные вложенные данные попадали в сохранение; отказ IndexedDB блокировал сохранение | Валидация вложенных графов/плагинов/дорожек до записи; повторный доступ к IndexedDB после сбоя; экспорт архива отвязан от localStorage | 111→126 Vitest (io/saveSystem), Playwright editor.spec | Fully Implemented |
| Scene Editor (объекты, иерархия, gizmos, undo) | Работает; в старых сценариях терялась камера | Камера в старых сценариях — 87ca711 | Playwright editor/terrain, editor.spec | Fully Implemented |
| Prefabs | Работают; экспорт архива мог потерять ссылки | Переписывание компонентов при нативизации затрагивает префабы | graph-parity + parity-каталог | Fully Implemented |
| Model Editor (импорт assimp, клипы) | Работает | — | Playwright model.spec | Fully Implemented (нативный Steam/платформы — см. KNOWN_LIMITATIONS) |
| CSG Mesh Builder | Работает | — | Playwright editor.spec | Fully Implemented |
| Materials / Shader Studio | P1: второй индекс шейдеров хранил уничтоженные программы; нормализация параметров расходилась с runtime | Общий кэш программ; общая нормализация uniform — f211d34, d395f7d | uniform.test, renderer.spec (WebGL2, считывание пикселей) | Fully Implemented (WebGL2; WebGPU — план 4.0) |
| Event Graph — интерпретатор | P0: 11 выходных узлов без обработчика, self, кэш чтений | 87ca711, 992bd49 | graph-parity.test | Fully Implemented |
| Event Graph — AOT-нативайзер | P0: обработчики под черновыми именами `world.*`/`ad.show`; allowlist исключал ~88 поддерживаемых типов; неизвестные узлы молча пропускались | Переименованы и сведены к семантике интерпретатора; allowlist закрыт; асинхронные completed/failed; finished-пин tween; подписки GRAPH_RUNTIME_EVENTS; миграция легаси-имён при запуске и экспорте; предупреждение интерпретатора об неизвестных типах | aot-catalog-parity.test: каждый тип каталога интерпретатор↔AOT; graph-parity.test; e2e screens.spec «preview и compiled» | Fully Implemented (исключения: графы с func.* — явный fallback; entity.getWorldTransform — interpreter-only) |
| Runtime (жизненный цикл, сцены, пауза) | Отмена подписок/таймеров, границы Sequencer, ошибки запуска — 87ca711; освобождение ресурсов сцены — d395f7d | см. STABILIZATION_PROGRESS §4–5 | lifecycle.test, objects.test, game.spec | Fully Implemented |
| Rapier Physics | Работает (WASM-совмест) | — | physics.test, first-person.spec* | Fully Implemented (*один e2e зависит от среды, см. KNOWN_LIMITATIONS) |
| Скрипты и плагины | P0: ошибка загрузки не мешала отметке готовности; CSP в preview | boot/plugins — 992bd49; регистрация в модулях — 87ca711 | plugins.spec, sequence-plugin.test | Fully Implemented |
| Мультиплеер WebSocket/WebRTC/LAN | Повторное подключение, состояние комнаты, действительный порт — f211d34, 87ca711 | Клиент ждёт подтверждение входа; RPC через DataChannel подтверждён werift-тестом | test:network (16), network-sync (5), steam-relay-lab.spec | Fully Implemented в доступных средах (без реального Steam-клиента — Requires External Dependency) |
| Steamworks (лобби, SDR, cloud, achievements) | Локальный debug и мост родительского окна отделены от нативного SDK; native preview в desktop-редакторе | steam.ts: молчаливые catch ограничены best-effort; `steam.pendingInvite`/listLobbies/relayStatus доведены до AOT | test:network (native IPC, late join, LAN admission), SteamStudio UI | Partially Implemented — Requires External Dependency (Steam-клиент/аккаунт; mock строго opt-in) |
| Экспорт Web (HTML5/Yandex/Poki) | P0: graph fallback-отчёты; execute across branches — 87ca711; standalone exports — f211d34 | Паритет AOT устраняет рассинхрон preview/экспорт | export:demo (3 архива), game.spec (boots, ads, script collision, HUD с/без нативизации), screens.spec | Fully Implemented |
| Экспорт Tauri Desktop (Win/Linux/macOS) | Загрузка исходных пакетов всех трёх платформ через интерфейс — f211d34 | — | tests/e2e/export-matrix.spec (в среде без ОЗУ на editor-build не выполнялся), ручная сборка | Partially Implemented — Requires External Dependency (запуск бинарников целевых ОС вне этой среды) |
| HUD/UI инструменты | Экраны, окна, HUD-граф — screens.spec | ui.sendEvent/patchWidget/set* доведены до AOT | screens.spec, widget-studio.spec | Fully Implemented |
| Dialogue / Quest / Sequencer | Работают; границы Sequencer — 87ca711 | quest.getStatus/setStatus, sequencer.play/stop в AOT | parity-каталог, sequence-plugin.test | Fully Implemented |
| Sound Synth / Music | Работает (wav-экспорт, runtime-модуляция) | audio.set* в AOT | parity-каталог | Fully Implemented |
| Примеры и шаблоны (12 шаблонов, 13 примеров) | 24/27 архивов запускались сразу, 3 после переноса на HTTP — f211d34 | Регресс-набор сохранён | test:examples (7), export:demo | Fully Implemented в доступных средах |
| Performance-настройки | Настройки разрешения применялись совместно; performance scaling — d395f7d | — | renderer.spec (resolution scaling) | Fully Implemented |
| Steam Relay Lab / Steam Relay сервер | Отдельный пример и гайд | — | test:network, steam-relay-lab.spec | Fully Implemented (native части — Requires External Dependency) |
