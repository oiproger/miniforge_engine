# Lightweight Visual & Gameplay Accelerators (v3.2 increment)

Editor-only slices of the ROADMAP v3.2 milestone so far. Runtime behavior and
exported games only change where a preset writes scene environment values
(which the runtime already consumed before this increment).

## Visual HUD Layout Editor

- **Drag-to-reanchor**: dragging any root HUD element now re-anchors it on the
  fly. The drag tracks the element's visual box in stage-normalized
  coordinates; after every pointer move the editor picks the most natural of
  the nine anchors (smallest inward offsets, outward candidates penalized,
  small hysteresis bonus so the anchor never flickers at candidate borders)
  and rewrites `anchor`/`x`/`y` while the element stays pixel-stable under the
  pointer. The math lives in pure `hudLayoutMath.ts`
  (`refFractions`, `resolvePlacement`) and is unit-tested.
- **Magnetic guides**: while dragging, edge / center / safe-area guides
  (0%, 3%, 50%, 97%, 100% on both axes) appear over the stage; the nearest
  box point (edges and center) snaps within ~1.2% and the active guide lights
  up in the accent color (`snapAxis`).
- **Live readout**: a chip on the stage shows the resolved
  `anchor · x · y` placement during the drag and disappears on drop.
- **3×3 anchor pad**: the Anchor dropdown in element properties is now a
  visual nine-dot pad (`aria-checked` radios, keyboard/screen-reader safe).
- **Dual-orientation preview**: the inactive 16:9 / 9:16 frame renders as a
  dashed ghost behind the active stage (labeled with its ratio), so layouts
  are composed with both aspect frames in view. The Monitor/Smartphone toggle
  switches the active frame as before.

## 1-Click Atmosphere & Lighting Presets

- Five curated full-look presets — **Sunny Day, Noir Night, Sunset,
  Retro PS1, Foggy Horror** — in Project settings → Atmosphere & Sky, above
  the legacy lighting-only presets.
- Each preset atomically restyles **environment + sky + fog + post-fx**:
  ambient/ambient color/exposure, sun color & intensity, procedural sky
  gradient with clouds and stars, fog density/color/depth fades, and the
  post stack (bloom, vignette, chromatic aberration, grain, scanlines,
  contrast, saturation, tone mapping, resolution scale, pixel ratio limit).
  `Retro PS1` additionally forces flat shading and a 0.45 scene resolution
  scale for the chunky-pixel look.
- Every preset defines the complete shared field set (enforced by
  `atmosphereFields` in tests), so switching looks never leaves stale values.
- Preset chips render a sky-to-fog gradient swatch previewing the mood.

## Tests

- `apps/editor/src/hudLayoutMath.test.ts` (11 cases): anchor pin fractions,
  corner/center/edge re-anchoring, inward-offset preference, hysteresis,
  box-stability round-trip for every anchor, guide snapping.
- `apps/editor/src/atmospherePresets.test.ts` (9 cases): five curated looks,
  full-field coverage, per-preset assertions (fog/ambient/post-fx ranges),
  in-place application, swatch gradients.
- Playwright dev-server smokes: anchor pad / ghost ratio / drag re-anchor to
  bottom-right with readout and guide visibility transitions; five chips
  applying fog (Noir Night) and resolution scale (Retro PS1) in the live
  settings panel.
- Full suite: typecheck, lint, 171 Vitest tests.
