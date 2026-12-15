# Editor QoL & Level Design Polish (v3.1 increment)

First slice of the ROADMAP v3.1 "Editor QoL & Level Design Polish" milestone.
All features are editor-only (`apps/editor`, `packages/editor-tools`, one
exposed `pickRay` method in `packages/graphics`); runtime behavior and exported
games are unchanged.

## Faster Viewport Level Design

- **Box / marquee selection**: `Shift + drag` with the Select tool draws a
  dashed rectangle over the viewport overlay; every entity whose projected
  position falls inside is added to the selection. Plain `Shift + Click`
  multi-select keeps working; `Shift + drag` still pans in Move/Rotate/Scale
  tools and middle-mouse pans in every tool.
- **Group transform**: with several entities selected, dragging a translate
  gizmo handle moves the whole selection by the same world delta (computed
  through parent matrices, so parented entities keep their local transforms).
  Dragging a **rotate** handle turns the whole selection rigidly around a
  **shared pivot** — the primary entity's world position — along the gizmo axis
  (the primary node's parent-space axis, matching the drawn handle): every
  member's world position orbits the pivot and its world orientation is
  pre-multiplied by the rotation, then converted back to the local `'yxz'`
  euler. Dragging a **scale** handle stretches the selection around the same
  pivot: the primary's local scale ratio drives a world-axis factor applied to
  member positions (about the pivot) and member local scales. Selection
  members are the *topmost* selected entities; their descendants follow through
  the hierarchy instead of being transformed twice (this also removes a
  double-move when a parent and its child were both marquee-selected in the
  earlier translate slice). The commit reports through `onEntitiesTransform`,
  producing a **single undo step** labeled `Viewport transform`. Group delete
  already worked via the multi-selection remove path.
- **Snap to Ground** (viewport toolbar / palette): probes straight down from
  every selected entity — terrain heightmaps first (`raycastTerrain`), then
  scene meshes via the newly exposed `world.pickRay` — and places the entity on
  the highest surface below. Unit-size primitives are lifted by half their
  world Y scale so the bottom rests on the surface (`groundOffset`); flat
  shapes and imported models keep their pivot. The entity itself and its
  descendants are excluded from the probe.
- **Align to Surface**: same probe, plus a surface normal. Terrain normals come
  from heightfield central differences (`terrainNormal`); the entity euler is
  computed with `eulerYXZForNormal`, which keeps the current yaw and applies the
  minimal tilt mapping local +Y onto the normal (matching the `'yxz'` rotation
  order of `SceneNode`). Mesh hits (no normal available) snap position only.
- **Align Camera to View**: copies the current editor camera pose (orbit *or*
  fly) into the selected camera entity — or the first camera entity in the
  scene — as `rotation = [pitch, yaw, 0]`, matching the runtime camera
  convention. Single history entry.

The editor camera pose is exposed through the new `ViewportApi`
(`controllerRef` prop): `cameraPose()`, `runCommand(kind)`, `focus()`,
`face(i)`. Commands are triggered from the toolbar via a `{ kind, token }`
prop and report results through `onCommandDone` (toast).

## Instant Navigation & Asset Workflow

- **Command Palette** (`Ctrl+K` / `Cmd+K`, also in the File-less top level):
  new `CommandPalette` component with fuzzy-lite multi-term filtering, arrow
  navigation, `Enter` to run, `Esc` to close. Ships ~45 commands: save/export,
  undo/redo, tools, grid/snap/ortho/helpers toggles, viewport commands,
  Play / Play from Here / Restart preview, every dock and tab, all "New …"
  asset actions, project panels, import, Project Hub.
- **Scene Tree search by tags**: the Hierarchy search now matches entity tags
  (`#tag` prefix filters tags exclusively); Assets already had folders and
  search.
- **Drag-and-drop into the 3D viewport** was already implemented
  (`miniforge/asset` drop → prefab/model/material/texture/shader/script/audio
  placement at the ground point); unchanged.

## Inspector & Play Mode Comfort

- **Undo/Redo history stack**: every `patch()`/`change()` records an action
  label (`Edit` by default, specific labels for viewport commands, placement,
  delete, duplicate). A new History button next to Undo/Redo opens the stack —
  newest ten undo steps (`Undo · <label>`, jump in one atomic step via
  `undoTo(i)`) and the next five redo steps (`Redo · <label>`, `redoTo(n)`).
  Labels travel with undo/redo so the panel stays correct after mixed moves.
- **Copy / Paste Component**: every component section header gains a copy
  button; a `Paste <Component>` button appears next to *Add component* while a
  component sits in the clipboard (module-scoped, survives entity switches,
  deep-cloned on paste).
- **Play from Here**: chevron next to Play → `Play from Here (editor camera)`
  clones the project, teleports the player entity (`id === 'player'` or name
  match) to the editor camera position/yaw and starts preview.
- **Quick scene reload**: `Shift+R` restarts the running preview with a fresh
  project clone (`R` stays bound to the Scale tool). Also in the Play menu and
  the palette.
- **Console script links**: the Console dock renders error lines (from
  `miniforge:log`, `script.error` events and boot failures) in red and appends
  an `Open <script>` button when the line references a script asset id or file
  name (`findScriptRefInLine`, incl. `Cannot load game module <id>`).

## Tests

- `packages/editor-tools/src/commands.test.ts` (21 cases): ground offsets,
  look-direction round-trips, orbit camera pose formula, terrain normals
  (flat + ramp), euler-for-normal alignment incl. degenerate input; group-pivot
  math — point rotation about a pivot (right-hand rule, axis points stay
  fixed), per-axis pivot scaling, local scale factors, `'yxz'`
  euler/quaternion round-trips, world-rotation composition with parent
  compensation, and gizmo-axis world mapping.
- `apps/editor/src/consoleLinks.test.ts` (4 cases): module-load id parsing,
  error-line name matching, non-error rejection.
- Full suite: typecheck, lint, 151 Vitest tests, dev-server boot + interaction
  smoke (palette open/filter/run, toolbar buttons, toast `Snap to ground ·
  Player`, history enablement) — see PR notes for the environment limits.

## Known scope notes

- Align to Surface uses terrain normals; arbitrary-mesh normals require a
  raycast normal API in the renderer and are listed as future work.
