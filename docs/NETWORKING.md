# Сеть Miniforge — выбор транспорта и план работ

## Какой режим выбрать

| Режим | Где запускать | Как проходит трафик | Как проверить |
|---|---|---|---|
| `singleplayer` | Редактор, Web, Desktop | Сетевого трафика нет. Подходит и для игры с экраном выбора лобби до ручного вызова `api.net.connect()`. | Обычный **Play**. |
| `local-splitscreen` | Редактор, Web, Desktop | 2–4 локальных игрока, один экземпляр игры. | **Split-Screen Co-op 3D**, обычный **Play**, отдельные раскладки или геймпады. |
| `client-server-ws` | Web и Desktop | Node.js-ретранслятор или встроенный Desktop LAN. Сервер принимает участников, разделяет комнаты и пересылает пакеты. | **Multiplayer Arena 3D**, два клиента и отдельный реальный relay. |
| `p2p-webrtc` | Web и Desktop с поддержкой WebRTC в браузере или WebView | WebSocket принимает игроков в комнату и передаёт сигнализацию. Для каждого получателя пакеты идут по открытому DataChannel или по WebSocket, пока прямой канал недоступен. Поддерживаются настраиваемые ICE-серверы STUN/TURN (`rtcIceServers`) и политика `rtcIceTransportPolicy` (`all` / `relay`). | **WebRTC Arena 3D**, клиенты в разных сетях. Активный маршрут по каждому пиру (`host` / `srflx` / `prflx` / `relay` / `ws-fallback`) виден в `api.net.getPeerRoutes()`, `api.net.getStats().peerRoutes` и в Net Debugger. |
| `steam-p2p` | Desktop-редактор через **Play with Steam**, Desktop-депо через Steamworks | Steam Lobbies для списка и владельца комнаты, Steam Networking Messages с доступом к Steam Datagram Relay для пакетов. Node.js relay не нужен. | **Steam Relay Lab**, два аккаунта с одним AppID, проверка **Relay status** и **Ping peer**. Подробности в [руководстве Steam](STEAM_NATIVE.md). |

`url: "local"` и **Project → Multiplayer & Net Debugger → Launch Host + Client** используют локальный обмен сообщениями в редакторе. Это быстрый тест логики двух клиентов, задержки и потерь. Для Steam используется отдельная **Local Debug Simulation**. Чтобы диагностировать реальные WebSocket, WebRTC, LAN или Steamworks, запускайте соответствующий транспорт. [Инструкции к проектам-примерам](NETWORK_EXAMPLES_3_0_4.md)

## WebSocket и LAN

Запустите Node.js relay из корня репозитория.

```bash
node server/relay-server.mjs 8765
curl http://127.0.0.1:8765/health
```

По умолчанию relay слушает только `127.0.0.1`. Для второго ПК в доверенной LAN укажите доступный интерфейс или `0.0.0.0` вторым аргументом, а в настройке клиента используйте IP хоста. Для Web-игры по HTTPS настройте `wss://` через TLS-прокси с поддержкой WebSocket Upgrade. `/health` показывает число подключений и комнат. Комнаты живут в памяти процесса.

`api.net.connect({ mode: 'client-server-ws', url, room, token })` возвращает успех после подтверждённого входа в комнату. При отказе используйте `getLastError()`. Опциональный `MINIFORGE_RELAY_TOKEN` проверяется при входе и подходит для закрытого теста. Токен, встроенный в открытый клиент, доступен игрокам. Node relay ограничивает комнату 32 участниками по умолчанию, принимает текстовые пакеты до 256 КиБ и ограничивает частоту отправки. На Node relay и встроенном Rust LAN relay вместимость комнаты (`maxPlayers`), SHA-256 пароль, `list-rooms` и `hostId` проверяются на уровне сервера через метаданные лобби.

В экспортированной Desktop-игре хост может включить **Auto-start embedded LAN server** или вызвать `api.net.hostLan({ port, room, gameName })`. По умолчанию игра слушает TCP `8765`, поиск соседних игр использует UDP `41234`. Клиент может прочитать `url` и `room` из `api.net.discoverLan(1400)` или ввести адрес вручную. Встроенный LAN-релей предназначен для локальной сети. Текущий **Play with Steam** передаёт кадру игровые Steam-команды, поэтому проверяйте нативный LAN API в Desktop-игре.

## Скрипты, Event Graph и игровое состояние

| Задача | Script API | Event Graph |
|---|---|---|
| Подключить игру и показать состояние | `api.net.connect()`, `disconnect()`, `isConnected()`, `getLastError()`, `getPeers()`, `getStats()` | `net.connect`, `net.disconnect`, **Network Status** |
| Передать действие или чат | `rpc(name, payload, target)`, `onRpc()`, `sendChat()`, `onChat()` | `net.sendRpc`, **On Net RPC**, `net.sendChat`, **On Net Chat** |
| Поднять и искать LAN-игры | `hostLan()`, `discoverLan()`, `stopLan()` | **Net Host LAN Server**, **Discover LAN Games**. Остановку вызывает скрипт. |
| Обновить выбранное поле Network Sync | `setSyncedField()`, `getSyncedField()` | **Write Network Sync Field**, **Read Network Sync Field** |
| Следить за присутствием игроков | `onPeerJoin()`, `onPeerLeave()`, `peerId()`, `isHost()` | `event.peerJoin`, `event.peerLeave`, `net.peerId`, `net.isHost` |

У асинхронных нод с **Started / Completed / Failed** обновляйте UI по **Completed** или **Failed**. **Started** означает, что запрос запущен. При подписке из скрипта храните функцию отписки и вызывайте её в `onDestroy()`.

Компонент **Network Sync** синхронизирует выбранные поля, трансформы, анимацию, активность сущностей и поддерживаемые сценарии спавна и удаления. `owner: "local"` создаёт отдельные прокси для игроков. `owner: "host"` передаёт авторитет для общей сущности хосту. Для Steam текущий хост определяется владельцем лобби. У остальных транспортов роль определяется сортировкой peer ID. Смена роли не гарантирует восстановления состояния матча. WebSocket пытается переподключиться до пяти раз после обрыва уже принятого соединения. Возврат соединения сам по себе не гарантирует продолжение матча. [Настройка Network Sync](UNIVERSAL_NETWORK_SYNC.md)

Relay подтверждает, что пакет пришёл от сокета, принятого в комнату. Игровые правила исполняются в клиентах. Например, в **Multiplayer Arena 3D** подбор предмета обрабатывает хост и проверяет дистанцию. Для соревновательной игры серверный процесс должен сам проверять действия и рассчитывать итоговое состояние.

## Что осталось

| Приоритет | Работа | Критерий готовности |
|---|---|---|
| P0 · Нативная приёмка | *shipped (документация):* подготовлена [матрица нативной приёмки](NATIVE_ACCEPTANCE_MATRIX.md) (ОС, два Steam-аккаунта, разные сети, депо, лобби/инвайты, RPC/снимки, смена хоста, обрыв, сервисы Steam, LAN discovery, WebRTC). **Живой прогон требует реальной среды.** | Заполненная матрица ОС и сценариев с результатами на реальных машинах. |
| P1 · Комнаты и вход | *shipped (v3.2):* общий UI лобби, Ready/Start, `maxPlayers`, SHA-256 пароли и публичное/скрытое обнаружение комнат. Эксплуатация публичного Web (TLS-прокси, короткоживущие токены, мониторинг) настраивается на стороне хостинга. | Три клиента видят одинаковый список и состояние. Полная или закрытая комната возвращает ясную причину отказа. |
| P1 · Обрывы и совместимость | *shipped (v3.2):* `PROTOCOL_VERSION`, проверка `project.id`, ре-синхронизация (`requestResync()`, `net.resynced`) и детерминированная смена хоста (`net.hostChanged`). | После потери хоста игра либо восстанавливает согласованное состояние, либо завершает матч с явной причиной. |
| P1 · WebRTC через интернет | *shipped (код + unit-тесты):* настраиваемые ICE/STUN/TURN (`rtcIceServers`, `rtcIceTransportPolicy`) в Multiplayer Settings и `NetManager`, диагностика маршрута по каждому пиру (`host`/`srflx`/`prflx`/`relay`/`ws-fallback`) в `api.net.getPeerRoutes()` / `getStats().peerRoutes` и Net Debugger. **Проверка принудительного TURN на двух реальных сетях требует реальной среды.** | Явно виден используемый маршрут; unit-тесты с моками `RTCPeerConnection` зелёные; живой прогон TURN фиксируется в [матрице приёмки](NATIVE_ACCEPTANCE_MATRIX.md). |
| P2 · API и Event Graph | *shipped:* флаг `settings.steam.cloudSaves` подключён к `SteamManager` и `SaveManager` (при выключенном флаге сейвы остаются локальными); добавлены 10 Event Graph + AOT нод (`steam.cloudRead`, `steam.cloudDelete`, `steam.listCloudFiles`, `steam.readStat`, `steam.writeStat`, `steam.clearAchievement`, `steam.queryAchievement`, `steam.isDlcInstalled`, `steam.clearRichPresence`, `steam.setLobbyData`) с обработкой ошибок на ветке `Failed`. | При выключенном облаке сохранение остаётся локальным; граф отображает ошибки чтения Cloud/статистики; AOT-паритет покрыт unit-тестами. |
| P2 · Производительность | *shipped (харнесс + методика):* добавлен многоклиентский бенчмарк `pnpm bench:network` (`scripts/benchmark-replication.mjs`) и [методика замеров](REPLICATION_BENCHMARK.md) с базовым loopback-прогоном. **Реальные бюджеты фиксируются на живой сети.** | Воспроизводимый харнесс + таблица loopback-базлайна и пороги перехода к оптимизациям/предсказанию. |
| По требованиям игры | Выделенный авторитетный сервер, постоянное состояние матчей, серверная проверка команд. Для Steam при необходимости добавить выделенные серверы и аутентификацию сессионными билетами. | Сервер принимает решения об уроне, движении и наградах, а перезапуск следует заданной политике восстановления. |

Для небольшого Steam-коопа текущий API уже покрывает лобби, обмен сообщениями и синхронизацию. Ближайшая задача для такого проекта — нативная приёмка и понятное поведение при обрыве связи. Для публичного кроссплатформенного или соревновательного мультиплеера основные пробелы лежат в протоколе, серверных правилах и эксплуатации. WebRTC/TURN и Steam SDR можно развивать в текущем стеке.

## Проверки в репозитории

```bash
pnpm test:network
pnpm test:network-sync
pnpm test:examples
pnpm build
pnpm exec playwright test steam-relay-lab.spec.ts
```

Playwright проверяет два клиента Local Debug, Desktop-архив и жизненный цикл **Play with Steam** с подменой нативного IPC. Реальные Steam ID, маршрутизацию SDR и работу на двух сетях фиксируйте отдельно.

## Лобби и браузер серверов (v3.2)

Готовый внутриигровой виджет **Multiplayer Lobby / Server Browser** (Create / Join / Ready / Start) входит в рантайм: `api.net.showLobby()` открывает его, флаг **Built-in Lobby UI** в Multiplayer Settings показывает его автоматически на экране меню. Скриптам доступны `api.net.lobbyState()`, `setLobbyReady()`, `startLobbyGame()`, `listRooms()`, `onLobbyState()`, `onLobbyStart()`, а движок публикует события `lobby.state` и `lobby.start`.

Ограничения и обнаружение комнат:

| Механизм | Вместимость (`maxPlayers`) | Пароль комнаты | Публичный список |
| --- | --- | --- | --- |
| WebSocket relay (`server/relay-server.mjs`) | Сервер отклоняет лишних (`join-denied: full`) | Сервер сверяет SHA-256 (`join-denied: password`) | Метаданные комнаты + `list-rooms` / `GET /rooms`; скрытые комнаты не отдаются |
| Steam P2P | `maxMembers` лобби Steam | Флаг `pwProtected` + проверка пароля на хосте (RPC `lobby:auth`) | `public: '0'` скрывает лобби из списка |
| BroadcastChannel / локальный превью | Хост отклоняет по RPC `lobby:denied` | Хост запрашивает пароль (`lobby:auth-request`) | Локальный превью не публикуется наружу |

Хост лобби — создатель комнаты: relay передаёт `hostId` в составе ростера, а без сервера побеждает самый ранний joinedAt (микросекундная метка), поэтому поздний игрок с «меньшим» peer ID не перехватывает авторитет. Пароль комнаты хранится только в виде хеша на relay и никогда не возвращается в списке.

Проверки: `node --experimental-strip-types --test tests/network-lobby.check.mjs` — метаданные и листинг, отказ по вместимости, отказ по паролю, скрытые комнаты, `listRooms`, полный цикл Ready/Start и отказ «не того» пароля.

## Устойчивость сети: версии, ре-синхронизация и смена хоста (v3.2)

* **Версия протокола**: `PROTOCOL_VERSION` передаётся в join/welcome-пакетах. Хост отклоняет пира с другой версией (`lobby:denied` → причина `version`, сообщение «Protocol version mismatch»); гость аналогично проверяет welcome хоста. Клиенты без метки версии допускаются — обратная совместимость со старыми сборками.
* **Идентичность проекта**: рантайм передаёт `clientInfo.pid` (id проекта); хост сравнивает со своим и отклоняет чужой проект (`project` / «Project mismatch»).
* **Ре-синхронизация**: полный снапшот и world-state отправляются при входе пира, при смене хоста и по запросу `api.net.requestResync()` (ограничение 1 раз/с). Событие `net.resynced` уведомляет о выполненной ре-синхронизации.
* **Смена хоста**: детерминированные выборы (создатель комнаты → самый ранний вход). Все выжившие пиры получают `net.hostChanged` (`api.net.onHostChange`); новый хост чистит кэши дельт и выполняет полную ре-синхронизацию, поэтому матч либо восстанавливает согласованное состояние, либо игра может завершить его с явной причиной по событию.
* Проверки: `node --experimental-strip-types --test tests/network-resilience.check.mjs` — отказ по версии, отказ по проекту, совместимое подключение, миграция хоста, доставка `requestResync`.

## WebRTC ICE/STUN/TURN, диагностика маршрутов и Steam Cloud / ноды (v3.3)

* **Настройка ICE/STUN/TURN**: в **Multiplayer Settings** (при режиме `p2p-webrtc`) и в `api.net.connect({ rtcIceServers, rtcIceTransportPolicy })` можно задать список STUN/TURN-серверов и политику `all` или `relay` (принудительный TURN). По умолчанию для публичных URL используется `stun:stun.l.google.com:19302`, для LAN — пустой список.
* **Диагностика маршрута по пирам**: `api.net.getPeerRoutes()`, `await api.net.refreshPeerRoutes()` и `api.net.getStats().peerRoutes` возвращают активный транспорт (`webrtc` / `ws-fallback` / `connecting`), тип маршрута (`host` / `srflx` / `prflx` / `relay` / `ws-fallback`), протокол (`udp`/`tcp`), RTT и состояние ICE; таблица также выводится в **Net Debugger**. Проверка: `packages/runtime/src/webrtcIceRoutes.test.ts`.
* **Steam Cloud и недостающие ноды Event Graph / AOT**: проектный флаг `settings.steam.cloudSaves` управляет синхронизацией `SaveManager` и доступом к `api.steam.cloud*` (`api.steam.isCloudEnabled()`). При `cloudSaves: false` сохранения остаются строго локальными, а облачные ноды возвращают ошибку `Steam Cloud disabled in project settings` на ветке `Failed`. Добавлены 10 Steam-нод (`steam.cloudRead`, `steam.cloudDelete`, `steam.listCloudFiles`, `steam.readStat`, `steam.writeStat`, `steam.clearAchievement`, `steam.queryAchievement`, `steam.isDlcInstalled`, `steam.clearRichPresence`, `steam.setLobbyData`) с полным AOT-паритетом. Проверка: `packages/runtime/src/steamCloudNodes.test.ts` и `packages/exporter/src/aot-catalog-parity.test.ts`.
* **Бенчмарк и нативная приёмка**: `pnpm bench:network` ([docs/REPLICATION_BENCHMARK.md](REPLICATION_BENCHMARK.md)) и чек-лист нативной приёмки ([docs/NATIVE_ACCEPTANCE_MATRIX.md](NATIVE_ACCEPTANCE_MATRIX.md)).
