# Regression Tests — Miniforge 3.0.3

Полный набор и что именно каждый уровень подтверждает. Запускать из корня репозитория.
Базовая линия — `main`, резервная точка — тег `pre-stabilization-20261215-0305`.

```sh
pnpm install --frozen-lockfile
pnpm prepare:runtime            # собирает runtime-ассеты для экспортёра
pnpm typecheck                  # tsc --noEmit по всем workspace-проектам
pnpm lint                       # eslint
pnpm test                       # Vitest: 126 тестов (schema, runtime, graphics, exporter, editor io)
pnpm test:network               # 16 проверок relay-сервера, Steam IPC, late join, LAN, RPC
pnpm test:network-sync          # 5 проверок Network Sync полей
pnpm test:examples              # 7 проверок примеров/шаблонов
pnpm export:demo                # сборка web/yandex/poki архивов + nativизация графов демо-проектов
pnpm exec playwright install chromium   # один раз
pnpm test:e2e                   # 21 Playwright-сценарий редактора и экспортированных игр
NODE_OPTIONS=--max-old-space-size=5120 pnpm build   # production-сборка редактора (нужно >5 ГБ ОЗУ)
```

## Что покрывает каждый уровень

| Уровень | Файлы | Подтверждает |
|---|---|---|
| Схема проекта | `packages/project-schema/src/*.test.ts` | Валидация вложенных данных, парсинг графов, миграция легаси-имён нод (`migrateLegacyNodeTypes`), ссылки между ассетами |
| Event Graph — интерпретатор | `packages/exporter/src/graph-parity.test.ts` | Каталог имеет пути обработки; сеть/Steam/геймпад/теги переживают архив и AOT; чтения после записи; ветвления; нулевые uniform; длинные цепочки уходят в интерпретатор с явным отчётом |
| Event Graph — полный паритет | `packages/exporter/src/aot-catalog-parity.test.ts` | **Каждый тип каталога** (>190 записей) компилируется в AOT и даёт ту же последовательность вызовов API, что и интерпретатор: старт, подписки и события (custom/netRpc/peerJoin/peerLeave/netChat/GRAPH_RUNTIME_EVENTS/collision/trigger/click/enable/disable/destroy), polling ввода (pressed/released), асинхронные `completed`/`failed` с `result`/`error`, tween-пин `finished`, повторные запуски для stateful-нод (doOnce/flipFlop/gate), math.random, миграция `world.*`/`ad.show` |
| Runtime | `packages/runtime/src/*.test.ts` | Физика, объекты/иерархия, lifecycle, saveSystem (IndexedDB-отказ), база данных, sequencer-плагин |
| Графика | `packages/graphics/src/*.test.ts` | Uniform-нормализация, постпроцесс, декали (GPU-проекция), террейн, батчинг, device |
| Экспорт | `packages/exporter/src/export.test.ts` | Сборка game-бандла, nativizeProjectEventGraphs, отчёты fallback |
| Редактор I/O | `apps/editor/src/io.test.ts` | Сохранение/восстановление проекта |
| Сеть | `tests/network-steam.check.mjs`, `tests/steam-preview-bridge.check.mjs`, `tests/network-sync-fields.check.mjs`, `tests/network-examples.check.mjs` | Relay-сервер, Steam IPC + preview-мост, поля Network Sync, примеры |
| Демо-экспорт | `pnpm export:demo` | Три платформенных архива собираются; nativизация проходит без fallback на демо-проектах |
| E2E | `tests/e2e/*.spec.ts` | Редактор: авторинг, сохранение/повторное открытие, экспорт-матрица; игра: загрузка на подпути, реклама, коллизии, HUD с/без нативизации, рендер со считыванием пикселей, экраны/HUD-граф в preview и compiled |

## Известные ограничения прогонов

- В CI-песочнице с 4 ГБ ОЗУ не выполняются `pnpm build` и e2e-сценарии,
  требующие production-сборки редактора; на машине разработки набор зелёный.
- `tests/e2e/first-person.spec.ts` зависит от версии headless Chromium — см.
  KNOWN_LIMITATIONS.md.

## Как добавлять проверки

1. Новый тип ноды: дополнить каталог `GRAPH_NODE_CATALOG` — паритет-тест подхватит
   тип автоматически; при отсутствии обработчика тест упадёт с перечнем.
2. Новая асинхронная нода с пинами `completed`/`failed`: добавить тип в
   `resultPins` нативайзера и в блок parity-проверок `update loops...` теста.
3. Новая платформа экспорта: расширить `export.test.ts` и `export-matrix.spec.ts`.
