# Miniforge Engine Roadmap

## v3.0 (Current Release) — Materials, Shaders, Gameplay Accelerators, Multiplayer, Embedded LAN & Steamworks

* **Live 3D PBR Material Editor & Shader Studio**: side-by-side 3D PBR preview (Sphere/Cube/Torus/Plane + lighting presets) in both Material Editor and Inspector, clean preset replacement, LittleJS `mainImage`/`mainVertex` Shader Studio with 5 presets + classic templates, runtime `api.materials.setShaderUniform/s`, and Event Graph shader nodes.
* **Scene Profiler**: real-time FPS/frame-time sparkline, draw calls with static-batching savings, triangles, entities, and texture/asset memory breakdown directly from the **Performance** tab.
* **Animation State Machine**: interactive pan/zoom visual transition graph (`Idle -> Walk -> Run -> Jump`), parameters (`float`/`bool`/`trigger`), `api.animation.setParam / setTrigger / playState / getCurrentState`, and 4 Event Graph + AOT nodes.
* **Standalone Prop / Foliage Scatter Brush**: dedicated viewport tool docked in the right sidebar that paints/erases Prefabs & 3D Models across both **Terrain** heightmaps and **any 3D Mesh** with automatic static batching.
* **Unified Input, Gamepad & Touch Manager**: rebindable Keyboard, Mouse, W3C Gamepad API (`GP0..GP15`, sticks + deadzone), and Touch / Virtual Controls in one modal, plus 2–4 player local profiles.
* **Multiplayer, Embedded Rust LAN Server & Steamworks SDK**:
  * Unified `NetManager` (`Singleplayer`, `Local Split-Screen`, `P2P WebRTC`, `Client-Server WebSocket`, `Steam P2P + Lobbies`) with WebSocket reconnect, WebRTC relay fallback, snapshot interpolation, lobby chat, and **Launch Host + Client** simulation.
  * Zero-dependency embedded Rust LAN WebSocket server + UDP discovery beacon (port `41234`) in both Editor and exported Desktop games (`api.net.hostLan`, `stopLan`, `discoverLan`), plus standalone `server/relay-server.mjs`.
  * `Network Sync` component with automatic colored remote proxy avatars for `owner: "local"`, delta-synced `Sync Keys` with late-join refresh, `animState` + `animClip` crossfade replication, and 14 Multiplayer/RPC/Chat Event Graph + AOT nodes.
  * `api.steam.*` (Lobbies, Steam P2P, Achievements, Cloud Saves, Rich Presence, Stats, DLC checks), **Play with Steam** in the Desktop editor, Local Debug simulation, and Steam depot export. [Steamworks guide](docs/STEAM_NATIVE.md)

### Networking priorities

1. Verify native Steam and LAN on target operating systems and run cross-network Steam and WebRTC tests with two clients. → *shipped (acceptance checklist & OS/scenario matrix prepared; live two-account / two-network / Steam depot & LAN run requires real environment): [docs/NATIVE_ACCEPTANCE_MATRIX.md](docs/NATIVE_ACCEPTANCE_MATRIX.md).*
2. Build a shared lobby UI, enforce room-specific access and capacity, and add protocol compatibility and reconnect/resync semantics. → *shipped (built-in Lobby / Server Browser with Ready/Start, relay-enforced capacity + passwords, public/hidden discovery; wire-protocol version + project identity checks with clear denial reasons; full resync on join, on host migration and on request via `api.net.requestResync()` — `net.hostChanged` / `net.resynced` events): [docs/NETWORKING.md](docs/NETWORKING.md).*
3. Expose ICE configuration and the active WebRTC path. Benchmark replication before adding prediction or scaling to larger rooms. → *shipped (configurable `rtcIceServers` STUN/TURN & `rtcIceTransportPolicy` in Multiplayer Settings and `NetManager`, per-peer route diagnostics `host`/`srflx`/`prflx`/`relay`/`ws-fallback` in Net Debugger and `api.net.getPeerRoutes()`, plus Steam Cloud runtime flag + 10 Steam Event Graph/AOT nodes, and multi-client replication benchmark harness `pnpm bench:network`; forced TURN on two real networks and live WAN budgets require real environment): [docs/NETWORKING.md](docs/NETWORKING.md), [docs/REPLICATION_BENCHMARK.md](docs/REPLICATION_BENCHMARK.md).*
4. Add an authoritative dedicated server when a game needs competitive rules or persistent matches.

[Acceptance criteria and current limits](docs/NETWORKING.md)

## v3.1 (Next) — Editor QoL & Level Design Polish

* **Faster Viewport Level Design**: box/multi-selection (`Shift+Click`) with group transform/delete, `Snap to Ground`, `Align to Surface`, and `Align Camera to View`. → *shipped (marquee `Shift+drag`, group translate/rotate/scale around a shared pivot with single undo, all three surface/camera commands): [docs/EDITOR_QOL_3_1.md](docs/EDITOR_QOL_3_1.md).*
* **Instant Navigation & Asset Workflow**: unified Command Palette (`Ctrl+K` / `Cmd+K`), search & folders/tags in Scene Tree and Assets, and Drag-and-Drop of Prefabs, Models, and Materials directly into the 3D viewport. → *shipped (palette, tag search, DnD verified): [docs/EDITOR_QOL_3_1.md](docs/EDITOR_QOL_3_1.md).*
* **Inspector & Play Mode Comfort**: visual Undo/Redo history stack, `Copy / Paste Component`, `Play from Here` (spawn at editor camera), quick scene reload (`Shift+R`; `R` stays on the Scale tool), and an integrated **Console** tab next to Performance with clickable script error links. → *shipped: [docs/EDITOR_QOL_3_1.md](docs/EDITOR_QOL_3_1.md).*

## v3.2 — Lightweight Visual & Gameplay Accelerators

* **Visual HUD Layout Editor**: drag-and-drop HUD anchor positioning with 16:9 / 9:16 preview guides instead of manual percentage inputs. → *shipped (drag-to-reanchor with magnetic guides and live anchor/x/y readout, 3×3 anchor pad, dual-orientation ghost frame): [docs/VISUAL_ACCELERATORS_3_2.md](docs/VISUAL_ACCELERATORS_3_2.md).*
* **1-Click Atmosphere & Lighting Presets**: curated `Environment + Sky + Fog + Post-FX` presets (Sunny Day, Noir Night, Sunset, Retro PS1, Foggy Horror). → *shipped (full-look presets with swatch chips in Project settings): [docs/VISUAL_ACCELERATORS_3_2.md](docs/VISUAL_ACCELERATORS_3_2.md).*
* **Audio, Physics & Gizmo Clarity**: 3D spatial audio radius visualization in viewport, reverb/music trigger zones, and clear wireframe gizmos for Colliders, Triggers, and NavGrid. → *shipped (three-ring audio radius gizmos + working Audio Source emitters with HRTF panning, Reverb/Music Zones with global reverb send and music crossfade, dashed-amber trigger boxes, NavGrid bounds overlay): [docs/VISUAL_ACCELERATORS_3_2.md](docs/VISUAL_ACCELERATORS_3_2.md).*
* **Multiplayer Lobby QoL**: ready-to-use in-game Lobby / Server Browser UI widget (Create/Join/Ready/Start) plus `maxPlayers` slot limits, room passwords, and configurable room discovery that exposes only intended public rooms. → *shipped (built-in lobby widget with server browser, relay-enforced capacity + SHA-256 room passwords, public/hidden room discovery, creator-stable host authority; also on `api.net.showLobby` / `lobbyState` / `setLobbyReady` / `startLobbyGame` / `listRooms`): [docs/NETWORKING.md](docs/NETWORKING.md).*

## v3.3 — Community Showcase & Publishing

* **Community Plugins & Games Showcase**: curated catalog on the engine website with 1-click `.mfplugin.json` install by URL inside Plugin Manager. → *shipped (Community Showcase section with 4 curated entries + arbitrary-HTTPS `Install by URL`, manifest validation via `normalizeFetchedPlugin`, per-entry install state): docs/NETWORKING.md sibling — see `packages/project-schema/src/showcase.ts`.*
* **Pre-Export Audit**: automatic check for broken asset links, unused textures (optional cleanup/compression), icons, and Steam/Web settings before building. → *shipped (`auditProject` in `packages/project-schema/src/exportAudit.ts` + Pre-Export Audit panel in Export Settings with severity-tagged findings, Ready-to-export verdict and one-click Clean Unused Textures).*
* **Interactive Onboarding**: concise contextual tips in Project Hub and commented starter mini-projects. → *shipped (Getting Started checklist on Project Hub with persisted per-step progress + commented "Coin Runner 101" starter script via `packages/project-schema/src/onboarding.ts`).
