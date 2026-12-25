# Genting Stage 1: Smooth and Tunable Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing Genting loop render within fixed budgets, load in sections, and be adjustable from a Graphics section in the pause menu.

**Architecture:** An offline script cuts the Blender course into 192 m grid cells of geometry that share one materials file. At runtime a streamer loads cells around the car, for drawing and for collision, while one forest renderer draws every tree from a fixed set of instanced meshes. A settings store feeds a resolved `Quality` object to each renderer part, and pure controllers handle Auto and adaptive resolution.

**Tech Stack:** Next.js 16, React 19, Three.js 0.182, React Three Fiber 9, `@react-three/rapier` 2, Zustand 5, meshoptimizer, Node 22 test runner.

**Spec:** [2026-12-24-genting-full-climb-design.md](../specs/2026-12-24-genting-full-climb-design.md), sections 5.1, 5.2 and stage 1 of section 9. Stages 2 and 3 get their own plans after the user has played this one.

## Global Constraints

- Do not commit or push. The user has not asked for it. Each task ends with a checkpoint instead.
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Physics stays at 120 Hz (`PHYSICS_DT`) with unchanged handling. Do not edit `s15Physics.ts`, `driftMath.ts` or `driveDirection.ts`.
- Budgets count everything drawn in a frame, including the car, shadow and reflection passes: Potato 0.3 M triangles / 100 draws, Low 0.7 M / 150, Medium 1.5 M / 220, High 3 M / 300, Ultra 5 M / 400.
- No frame over 50 ms caused by loading, on the reference PC (RTX 5060 Ti).
- Reference target: High, 1080p, Unlimited, production build, p99 frame time at or below 16.7 ms over a lap.
- Initial download before driving must not exceed 24 MB plus the car.
- Generated assets come from scripts in `scripts/`. Source exports (`course.glb`, `tropical-trees.glb`, `silvia-s15.glb`) stay untouched.
- No emoji in code, copy or comments. New menu copy is short and starts with the effect.
- Keep the 52 existing tests passing.

**Test commands.** Run these three groups at the same time; the whole suite takes about a minute:

```bash
node --experimental-strip-types --test components/game/physics/*.test.mjs
node --experimental-strip-types --test components/game/effects/*.test.mjs components/game/audio/*.test.mjs components/game/garage/*.test.mjs components/game/models/*.test.mjs components/game/graphics/*.test.mjs components/game/world/*.test.mjs
node --experimental-strip-types --test scripts/*.test.mjs
```

Leave out the `graphics` and `world` patterns until those folders have tests; Node fails on a pattern that matches nothing. Also run `npx tsc --noEmit` and `npx eslint components/game scripts`. "Full checks" below means all of these. A test-covered module must import local files with a `.ts` extension, as `track.ts` consumers in tests do.

## Review Focus

1. The car reaches ground whose collision is not loaded (reset, teleport, slow network): it is held in place and resumes, never falls. Test in Task 7.
2. Saved settings are corrupt, from an older version, or storage is blocked: the game starts on Auto. Test in Task 3.
3. The tab is hidden or paused for a while, then resumed: no physics jump, and Auto does not treat the gap as a slow frame. Test in Task 5.
4. A cell download fails: it is retried, and the car is held rather than dropped if the cell is needed. Test in Task 7.
5. The player changes car parts or graphics preset mid-run: the car keeps its paint, parts and working lamps, and the run continues. Test in Task 9.

## File Structure

| File | Responsibility |
|---|---|
| `components/game/graphics/quality.ts` | Types, preset table, parsing, resolving. Pure |
| `components/game/graphics/useGraphicsStore.ts` | Zustand store and local storage |
| `components/game/graphics/pacing.ts` | Frame limiter, adaptive resolution and Auto controllers. Pure |
| `components/game/graphics/FrameDriver.tsx` | Drives the R3F loop and applies pacing results |
| `components/game/graphics/Lighting.tsx` | Sun, hemisphere light, fog, shadows, environment map |
| `components/game/graphics/PerfProbe.tsx` | Measurement hook, mounted only with `?perf` in the URL |
| `components/game/world/cells.ts` | Cell keys, selection and load ordering. Pure |
| `components/game/world/CellStreamer.ts` | Loads, activates and disposes cells |
| `components/game/world/StreamedWorld.tsx` | React wrapper that mounts the streamer and forest |
| `components/game/world/Forest.tsx`, `forestCells.ts` | Tree rendering; pure tree binning and LOD choice |
| `components/game/models/mergeCar.ts` | Merges visible car meshes by material |
| `scripts/build-world-cells.mjs` | Course GLB to cells, materials and manifest |
| `scripts/build-car-lods.mjs` | Reduced car models |

`BlenderMountain.tsx` stops being used but stays in the repository, like the earlier worlds.

---

### Task 1: Measure, and find the stall

**Files:**
- Create: `components/game/graphics/PerfProbe.tsx`
- Modify: `components/game/GameCanvas.tsx`
- Create: `docs/superpowers/plans/2026-12-24-genting-stage-1-measurements.md`

**Interfaces:**
- Produces: `window.__GAME_PERF__` with:
  - `sample(): { triangles: number; drawCalls: number }`, for the last complete frame, all passes
  - `record(seconds: number): Promise<{ fps, median, p95, p99, max, over50: number, longest: { at: number; ms: number }[] }>`, times in ms
  - `teleport(distance: number): void`, metres along the route
  - `glide(from: number, speed: number, seconds: number): Promise<RecordResult>`, moves the car along the centreline at `speed` m/s while recording

- [ ] **Step 1: Implement `PerfProbe`.** Mount it inside `Physics` only when `location.search` contains `perf`. Set `gl.info.autoReset = false` and reset it once per frame, so shadow and reflection passes are counted. `teleport` and `glide` place the car with `roadFrame` at `S15.cgHeight + 0.25` above the road, facing the tangent; register the rigid body through a module-level ref set by `CarController`.
- [ ] **Step 2: Verify the probe.** At `/game?perf`, `sample()` reports 5-9 M triangles and 200-300 draws at spawn, matching the earlier hand measurement. Without `?perf`, `window.__GAME_PERF__` is undefined.
- [ ] **Step 3: Find the stall.** Use superpowers:systematic-debugging. Record 60 s of driving from a fresh load with drifting, then again without reloading. For each frame over 50 ms, use `performance.mark` around these candidates: first tyre smoke and skid draw (shader compile), forest LOD swap, gear change audio node creation, and garbage collection. Test one candidate at a time.
- [ ] **Step 4: Fix it if the cause is outside the course and forest code,** which Tasks 7 and 8 replace. For shader compilation, the fix is `gl.compileAsync(scene, camera)` with smoke and skid materials present before the loading screen clears. If the cause is in the code being replaced, record it and re-check in Task 11.
- [ ] **Step 5: Write the baseline** into the measurements file: environment, `sample()` and `record(30)` at distances 250, 2500, 5000, 7500, the stall's cause, and the evidence for it.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 2: Publish telemetry once per frame

**Files:**
- Create: `components/game/physics/telemetryBuffer.ts`
- Modify: `components/game/physics/CarController.tsx`
- Test: `components/game/physics/telemetryBuffer.test.mjs`

**Interfaces:**
- Produces: `class TelemetryBuffer { write(next: Partial<Telemetry>): void; flush(publish: (t: Partial<Telemetry>) => void): boolean; clear(): void }`

- [ ] **Step 1: Write the failing tests**

```js
test('several physics steps publish once with the newest values', () => {
  const b = new TelemetryBuffer(), out = [];
  b.write({ speed: 1, rpm: 900 }); b.write({ speed: 2 });
  assert.equal(b.flush(t => out.push(t)), true);
  assert.deepEqual(out, [{ speed: 2, rpm: 900 }]);
});
test('nothing is published without a new step, or after clear', () => {
  const b = new TelemetryBuffer(), out = [];
  assert.equal(b.flush(t => out.push(t)), false);
  b.write({ speed: 5 }); b.clear();
  assert.equal(b.flush(t => out.push(t)), false);
  assert.equal(out.length, 0);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `TelemetryBuffer`,** then replace the `useGameStore.setState` telemetry call in `useBeforePhysicsStep` with `write`, and `flush` in the existing `useFrame`. Call `clear()` in both reset paths, so an old speed or score cannot overwrite a reset.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Verify in the browser.** Store writes per second are no higher than FPS. Audio pitch, gauges, minimap, score, restart and recover behave as before.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 3: Graphics settings model and store

**Files:**
- Create: `components/game/graphics/quality.ts`, `components/game/graphics/useGraphicsStore.ts`
- Test: `components/game/graphics/quality.test.mjs`

**Interfaces:**
- Produces, from `quality.ts`:

```ts
export type Level = "potato" | "low" | "medium" | "high" | "ultra";
export type Preset = "auto" | Level | "custom";
export type FrameLimit = "display" | 30 | 45 | 60 | 90 | 120 | "unlimited";
export type Quality = {
  resolutionScale: number;                        // 50-110, step 5
  viewDistance: 250 | 400 | 650 | 1100 | 1800;
  vegetation: Level;
  shadows: "off" | "basic" | "medium" | "high" | "ultra";
  reflections: "static" | "basic" | "medium" | "high";
  effects: "low" | "medium" | "high";
};
export type GraphicsSettings = {
  preset: Preset; frameLimit: FrameLimit; adaptiveResolution: boolean; showFps: boolean; custom: Quality;
};
export const LEVELS: readonly Level[];
export const PRESETS: Record<Level, Quality>;
export const DEFAULT_SETTINGS: GraphicsSettings;
export function parseSettings(raw: string | null): GraphicsSettings;
export function resolveQuality(s: GraphicsSettings, autoLevel: Level): Quality;
export function withQuality(s: GraphicsSettings, autoLevel: Level, change: Partial<Quality>): GraphicsSettings;
```

- Produces, from `useGraphicsStore.ts`: `useGraphicsStore` with `{ settings, autoLevel, renderScale, setPreset(p), setQuality(change), setOption(change: Partial<Pick<GraphicsSettings, "frameLimit" | "adaptiveResolution" | "showFps">>), setAutoLevel(l), setRenderScale(n) }`, and `useQuality(): Quality`. `renderScale` is the live percentage after adaptive changes; it is not saved.

Preset values:

| | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| resolutionScale | 60 | 75 | 90 | 100 | 100 |
| viewDistance | 250 | 400 | 650 | 1100 | 1800 |
| vegetation | potato | low | medium | high | ultra |
| shadows | off | basic | medium | high | ultra |
| reflections | static | static | basic | medium | high |
| effects | low | low | medium | high | high |

Defaults: preset `auto`, auto level `medium`, frame limit `display`, adaptive resolution on, show FPS off, `custom` equal to Medium.

- [ ] **Step 1: Write the failing tests**

```js
test('bad saved data falls back to Auto', () => {
  for (const raw of [null, '', '{', '[]', '{"preset":"extreme"}', '{"preset":"custom","custom":{"viewDistance":9}}'])
    assert.deepEqual(parseSettings(raw), DEFAULT_SETTINGS);
});
test('valid settings survive a round trip', () => {
  const s = { ...DEFAULT_SETTINGS, preset: 'high', frameLimit: 120, showFps: true };
  assert.deepEqual(parseSettings(JSON.stringify(s)), s);
});
test('changing one quality value starts from what is on screen and becomes Custom', () => {
  const s = withQuality({ ...DEFAULT_SETTINGS, preset: 'auto' }, 'high', { shadows: 'off' });
  assert.equal(s.preset, 'custom');
  assert.deepEqual(s.custom, { ...PRESETS.high, shadows: 'off' });
});
test('auto follows its level; a chosen preset ignores it', () => {
  assert.equal(resolveQuality(DEFAULT_SETTINGS, 'low'), PRESETS.low);
  assert.equal(resolveQuality({ ...DEFAULT_SETTINGS, preset: 'ultra' }, 'low'), PRESETS.ultra);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `quality.ts`,** then the store. Storage key: `genting_drift_graphics`. Load on the client in the existing startup effect of `GentingDriftGame`. Wrap reads and writes in `try/catch`, as `initAssistFromStorage` does.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Checkpoint.** Full checks pass.

### Task 4: Graphics section in the pause menu

**Files:**
- Create: `components/game/ui/graphicsRows.ts`, `components/game/ui/FpsCounter.tsx`
- Modify: `components/game/ui/RacingPauseMenu.tsx`, `PauseMenuView.tsx`, `RacingPauseMenu.module.css`, `SimpleGameHUD.tsx`, `SimpleGameHUD.module.css`
- Test: `components/game/graphics/graphicsRows.test.mjs`

**Interfaces:**
- Consumes: everything Task 3 produces.
- Produces: `buildGraphicsRows(state: { settings: GraphicsSettings; autoLevel: Level }, actions: { setPreset; setQuality; setOption }): PauseRow[]`, and `PAUSE_TABS = ["Race", "Controls", "Audio", "Graphics"] as const` exported from `PauseMenuView.tsx` and used by both files in place of their own lists.

Row order, labels and help text:

| Label | Help |
|---|---|
| Preset | Sets everything below at once. Auto adjusts while you drive. |
| Frame limit | Match display is smoothest. Lower limits save battery and heat. |
| Adaptive resolution | Lowers sharpness briefly when the frame rate drops. |
| Resolution scale | Lower is faster and softer. |
| View distance | How far you can see before the mist. |
| Vegetation | Tree detail and density. |
| Shadows | Basic draws a soft shadow under the car only. |
| Reflections | Static uses a fixed sky. Higher settings reflect the road around you. |
| Effects | Amount of tyre smoke and mist. |
| Show FPS | Shows the frame rate while driving. |

- [ ] **Step 1: Write the failing tests:** row labels equal the table's order; Preset shows `AUTO (MEDIUM)` when auto is at medium; `next` on Preset walks Auto, Potato, Low, Medium, High, Ultra and wraps to Auto, never landing on Custom; `next` on Shadows calls `setQuality({ shadows })` with the following option; Resolution scale stops at 50 and 110 instead of wrapping; Frame limit shows `MATCH DISPLAY`.
- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the rows and tab. Replace the hardcoded `tab !== "Audio"` check for ArrowRight with "not the last tab". Rows must be tighter in this section so ten fit in a 760 px tall window without hiding the help text; keep 44 px arrow buttons. `FpsCounter` updates its text twice a second through a ref, not React state, and sits below the pause button.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Verify in the browser** at 1280x720, 1920x1080 and 375x812: reach and change every row with keyboard only, with a mouse, and with touch; the focused row scrolls into view; the four tabs fit without horizontal overflow; settings survive a reload. Check controller navigation if one is connected, otherwise record it as untested.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 5: Frame limit, adaptive resolution and Auto

**Files:**
- Create: `components/game/graphics/pacing.ts`, `components/game/graphics/FrameDriver.tsx`
- Modify: `components/game/GameCanvas.tsx`
- Test: `components/game/graphics/pacing.test.mjs`

**Interfaces:**
- Consumes: `FrameLimit`, `Level`, `LEVELS`, the store from Task 3.
- Produces:

```ts
export class FrameLimiter { constructor(limit: FrameLimit); shouldRender(nowMs: number): boolean }
export class AdaptiveResolution { constructor(max: number, targetMs: number); push(frameMs: number): number } // live scale
export class AutoQuality { constructor(start: Level, targetMs: number); push(frameMs: number, atMinimumScale: boolean): Level }
export function targetFrameMs(limit: FrameLimit): number; // display, unlimited, 60 and above: 1000/60; otherwise 1000/limit
```

Rules:
- `FrameLimiter` keeps its phase (`last += interval`) so a 60 limit averages 60 on a 144 Hz display. It allows 1 ms of timer jitter. `display` and `unlimited` render every callback; browsers cap both at the display's refresh rate.
- `AdaptiveResolution` judges windows of 30 frames by p90. Above 1.15x target: down 10 points, to no lower than 60% of `max`. Below 1.05x target for 4 windows in a row: up 5 points.
- `AutoQuality` judges windows of 120 frames by p90. Two windows in a row above 1.2x target while at minimum scale: down one level. Ten windows in a row below 1.05x target: up one level. A level that was dropped from is not tried again in the session.
- Both ignore frames over 250 ms and restart their window after one, which covers hidden tabs and pauses.
- With adaptive resolution off, `atMinimumScale` is always true.

- [ ] **Step 1: Write the failing tests:** one second of 144 Hz ticks renders 59-61 frames at limit 60 and 144 at `display`; a slow run lowers the scale but never below 60% of `max`; a fast run raises it back to `max` and no further; Auto goes down after two slow windows only when `atMinimumScale` is true; Auto alternating between fast and slow input changes level at most twice in 5,000 frames; a single 5,000 ms frame changes neither controller.
- [ ] **Step 2: Run it.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `pacing.ts`,** then `FrameDriver`. While driving, the canvas uses `frameloop="never"` and `FrameDriver` calls R3F's `advance(seconds)` from its own `requestAnimationFrame`; paused uses `"demand"` and hidden stops the loop, as today. Read `update` in the installed R3F for the timestamp unit and clock reset before relying on it. Clamp the first step after a resume to 1/60 s. Apply `renderScale / 100 * Math.min(devicePixelRatio, 2)` as the DPR, at most twice a second, and call `invalidate()` when a setting changes while paused.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Verify physics speed.** From spawn, hold throttle for 6 s of simulated time at limits 30 and Unlimited. Distance and speed agree within 1%. Pausing for 10 s and resuming moves the car less than 0.1 m.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 6: Cut the course into cells

**Files:**
- Create: `scripts/build-world-cells.mjs`, `components/game/world/cells.ts`
- Create (generated): `public/maps/genting/world/manifest.json`, `materials.glb`, `cell_<x>_<z>.glb`
- Test: `scripts/world-cells.test.mjs`

**Interfaces:**
- Produces:

```ts
export const CELL_SIZE = 192;
export type CellEntry = { key: string; x: number; z: number; file: string; bytes: number;
  bounds: { min: [number, number, number]; max: [number, number, number] } };
export type WorldManifest = { version: 1; revision: string; cellSize: 192; cells: CellEntry[] };
export function cellKey(x: number, z: number): string; // world metres, floor division
```

- Node names inside each cell file: `Terrain_0` (full), `Terrain_1` (about 25%), `Pavement`, `Mat_<material name>` for textured or metal materials, `Flat` for all other materials merged with vertex colours, and `Col_Pavement`, `Col_Shoulder`, `Col_Terrain`, `Col_Rail` for collision.

Method: transform meshes to world space, assign each triangle to the cell of its centroid, and merge per material. Simplify `Terrain_1` with `MeshoptSimplifier` and `LockBorder`, so neighbouring cells at different detail levels meet without cracks. Drop the terrain's skirt and underside from drawn geometry. Cells hold geometry only; `materials.glb` holds each named material and its textures once. Reuse the compression approach in `optimize-game-assets.mjs`, moving shared code into `scripts/lib/glb.mjs` with that script's output unchanged.

- [ ] **Step 1: Write the failing tests:** summed over cells, triangles of `Pavement`, `Col_Pavement`, `Col_Shoulder`, `Col_Rail` and `Col_Terrain` equal the source meshes' counts; every drawn non-terrain triangle in the source appears once; no index is out of range and no position is non-finite; `Terrain_0` and `Terrain_1` have the same border vertices; every `Mat_` name exists in `materials.glb`; every cell has at most 8 drawn meshes; `materials.glb`, the manifest and the 16 cells nearest spawn total under 12 MB.
- [ ] **Step 2: Run it.** Expected: FAIL, missing manifest.
- [ ] **Step 3: Implement and run** `node scripts/build-world-cells.mjs`.
- [ ] **Step 4: Run the tests,** including `scripts/game-assets.test.mjs`. Expected: PASS.
- [ ] **Step 5: Check collision against the source.** Extend the test to cast 200 downward rays along the route at offsets -8, 0 and 8 m; hit heights on cell collision match `course.glb` within 1 mm.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 7: Stream cells around the car

**Files:**
- Create: `components/game/world/CellStreamer.ts`, `StreamedWorld.tsx`
- Modify: `components/game/world/cells.ts`, `components/game/GameCanvas.tsx`, `components/game/physics/CarController.tsx`
- Test: `components/game/world/cells.test.mjs`, `components/game/world/streamer.test.mjs`

**Interfaces:**
- Consumes: Task 6's manifest and node names; `useQuality().viewDistance`.
- Produces:

```ts
// cells.ts
export type Wanted = { key: string; collide: boolean; detail: 0 | 1; priority: number };
export function selectCells(m: WorldManifest, x: number, z: number, vx: number, vz: number, viewDistance: number, loaded: ReadonlySet<string>): Wanted[];
// CellStreamer.ts
export class CellStreamer {
  constructor(o: { manifest: WorldManifest; load: (e: CellEntry) => Promise<CellData>; activate: (c: CellData, w: Wanted) => void; deactivate: (key: string) => void; now?: () => number });
  update(x: number, z: number, vx: number, vz: number, viewDistance: number): void; // once per frame
  groundReady(x: number, z: number): boolean;
}
export const worldGround: { ready: (x: number, z: number) => boolean }; // read by CarController
```

Rules: distances are measured to cell bounds. Draw within `viewDistance`, collide within 300 m, full terrain detail within 250 m. Order by distance from a point 2 s ahead of the car, with collision cells first. Keep a loaded cell until it is 100 m beyond its limit, so driving along an edge does not reload it. Activate at most one cell's drawing or one cell's collision per frame. Run at most 6 downloads at once. Retry a failed download after 1, 2, 4 and then every 8 s. `groundReady` needs collision in every cell within 40 m that exists in the manifest.

- [ ] **Step 1: Write the failing tests:** cells ahead are ordered before cells behind at equal distance; crossing a boundary back and forth by 10 m does not drop a cell; walking the full route at 70 m/s in both directions with a fake loader that takes 500 ms never makes `groundReady` false after start; a load that fails twice succeeds on the third attempt, and `groundReady` is false until then; only one activation happens per `update`; deactivated cells are released.
- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement both modules,** then `StreamedWorld`. Create colliders directly on the Rapier world with friction 0.85, or 0.25 for `Col_Rail`, matching today. Dispose geometry on release, never the shared materials.
- [ ] **Step 4: Hold the car.** In `CarController`, before `v.step`, when `worldGround.ready` is false, store linear and angular velocity once, zero them, set gravity scale 0 and skip the step. Restore all three when it is ready again. The reset paths go through the same gate.
- [ ] **Step 5: Swap `BlenderMountain` for `StreamedWorld`** in `GameCanvas`, keeping today's fog, lights and `TropicalForest` (export it) until Tasks 8 and 10. The loading message stays until the ground is ready at spawn.
- [ ] **Step 6: Run the tests.** Expected: PASS.
- [ ] **Step 7: Verify in the browser.** Glide 60 s at 50 m/s from distances 0, 3000 and 6000: no missing road, no cracks, `over50` is 0. With the network throttled, the car waits and then continues. Drive into a barrier and off onto the verge: contact feels as before.
- [ ] **Step 8: Checkpoint.** Full checks pass.

### Task 8: One forest renderer with fixed draw calls

**Files:**
- Create: `components/game/world/Forest.tsx`, `forestCells.ts`
- Create (generated): `public/maps/genting/blender/tropical-trees-mid.glb`
- Modify: `scripts/optimize-game-assets.mjs`, `StreamedWorld.tsx`
- Test: `components/game/world/forestCells.test.mjs`, `scripts/game-assets.test.mjs`

**Interfaces:**
- Consumes: `Quality.vegetation`, `Quality.viewDistance`, `forest.json` rows `[x, y, z, scale, yaw, variant]`.
- Produces: `binTrees(trees, size = 96): TreeCell[]`; `treeDetail(distance: number, level: Level): "near" | "mid" | "far" | null`; `VEGETATION: Record<Level, { near: number; mid: number; density: number }>`.

Starting values, in metres to the cell's bounds, to be tuned against budgets in Task 11:

| | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| near | 0 | 0 | 30 | 60 | 120 |
| mid | 0 | 60 | 120 | 200 | 350 |
| density | 0.5 | 0.7 | 1 | 1 | 1 |

Method: one `InstancedMesh` per variant, material part and detail level, at most 48 in total. Precompute each cell's matrices. When the set of visible cells or their detail changes, copy the visible cells' matrices into the instance buffers. Test cells against the camera frustum widened by 10 degrees, and always include cells within 60 m so shadows do not vanish. Density keeps the same trees every time, chosen by index, not at random. The mid model targets 25% of the full model's triangles, using the existing leaf-card method for leaves.

- [ ] **Step 1: Write the failing tests:** binning keeps all 24,772 trees exactly once; `treeDetail` returns the table's bands and `null` past the view distance; density 0.5 keeps 45-55% and returns the same set twice; the mid asset has 15-35% of the full triangle count and all 8 variants.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement,** regenerate the tree assets, and remove `TropicalForest` from `StreamedWorld`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Verify in the browser** at each vegetation level: forest uses at most 48 draws; spinning the free camera quickly shows no empty patches; walking through a detail change is not jarring at 50 km/h.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 9: Lighter car

**Files:**
- Create: `scripts/build-car-lods.mjs`, `components/game/models/mergeCar.ts`
- Create (generated): `public/models/silvia-drive-medium.glb`, `silvia-drive-low.glb`
- Modify: `components/game/models/SilviaModel.tsx`
- Test: `components/game/models/mergeCar.test.mjs`, `scripts/car-lods.test.mjs`

**Interfaces:**
- Consumes: `selectedParts(build)`, `CUSTOM_PARTS`, `Quality` through `useQuality`.
- Produces: `mergeCar(root: Object3D, selected: ReadonlySet<number>): { group: Group; triangles: number; dispose(): void }`; `carDetail(vegetation: Level): "full" | "medium" | "low"`, where High and Ultra give full, Medium gives medium, and Potato and Low give low.

Rules: merge visible meshes that share a material and a lamp `role`, baking transforms relative to the body. Keep paint, each lamp role and glass as separate meshes. Each generated file holds the base and customization parts with their `sourcePart` and `role` data, so garage choices still work. Triangles for the default build with four wheels: medium at most 130,000, low at most 45,000. Low may drop engine, chassis and interior parts hidden by the default bonnet, but must keep the engine when the bonnet choice is "Exposed engine". The garage, which passes `build` to `SilviaModel`, always uses the full unmerged model.

- [ ] **Step 1: Write the failing tests:** merged triangle count equals the sum of selected meshes; hidden parts are absent; paint, head, tail, signal and reverse materials stay separate; the default build merges to at most 30 body meshes; every catalogue option exists in both generated files; triangle limits hold; "Exposed engine" keeps engine meshes on low.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Rebuild the merged car when the build or detail level changes, without remounting `CarController`. Dispose the previous merged geometry.
- [ ] **Step 4: Run the tests,** including `silvia.test.mjs` and `catalog.test.mjs`. Expected: PASS.
- [ ] **Step 5: Verify in the browser.** Compare chase-camera screenshots before and after at High: the car looks the same. Change paint and three parts in the garage, then switch presets while paused mid-run: paint, parts, brake lights and reverse lights stay correct, and the score and position are kept.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 10: Shadows, reflections, view distance and effects

**Files:**
- Create: `components/game/graphics/Lighting.tsx`, `components/game/graphics/lightingSettings.ts`
- Modify: `StreamedWorld.tsx`, `GameCanvas.tsx`, `TireSmoke.tsx`, `SilviaModel.tsx`
- Test: `components/game/graphics/lightingSettings.test.mjs`

**Interfaces:**
- Consumes: `useQuality()`.
- Produces: `fogDensity(viewDistance: number): number`, `cameraFar(viewDistance: number): number`, `SHADOWS`, `REFLECTIONS`, `EFFECTS` tables.

| Shadows | off | basic | medium | high | ultra |
|---|---|---|---|---|---|
| Method | none | soft blob under car | sun map | sun map | sun map |
| Map size | - | - | 1024 | 2048 | 4096 |
| Radius (m) | - | - | 35 | 70 | 120 |
| Casters | - | - | car | car, trees, rails | car, trees, rails |

| Reflections | static | basic | medium | high |
|---|---|---|---|---|
| Method | fixed sky map | live cube, 1 face every 4th frame | live cube, 1 face every 2nd frame | live cube, 1 face per frame |
| Face size | - | 64 | 128 | 256 |

| Effects | low | medium | high |
|---|---|---|---|
| Smoke particles | 48 | 100 | 160 |

Rules: `fogDensity` hides 98% of an object at the view distance: `Math.sqrt(-Math.log(0.02)) / viewDistance`. `cameraFar` is the view distance plus 100. The shadow camera follows the car and snaps to whole shadow texels, so edges do not shimmer. Live reflections draw only terrain, pavement and far trees, and only affect the car. Mist strength joins Effects in stage 2.

- [ ] **Step 1: Write the failing tests:** fog hides 97-99% at every view distance; `cameraFar` exceeds the view distance; the tables contain exactly the option names from Task 3.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** Move fog, background and lights out of `StreamedWorld` into `Lighting`. Changing a setting must not remount `Physics` or `CarController`.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Verify in the browser.** Step through every option of every quality row: each one changes the picture or `sample()`, and none resets the run. Shadows do not crawl while driving slowly.
- [ ] **Step 6: Checkpoint.** Full checks pass.

### Task 11: Meet the budgets and hand over

**Files:**
- Modify: tuning tables from Tasks 8 and 10, `components/game/README.md`, the measurements file

- [ ] **Step 1: Make a production build** with `npm run build` and serve it with `npm start` on a free port.
- [ ] **Step 2: Measure each preset** with `sample()` at distances 250, 2500, 5000 and 7500, at 1920x1080, facing both ways along the road. Every value must be within its budget. If one is not, tune vegetation distances first, then shadow radius, then the preset's options. Do not change budgets.
- [ ] **Step 3: Record a lap** at High, Unlimited, as `glide` segments at 50 m/s: p99 at or below 16.7 ms and `over50` is 0. Then drive 3 minutes by hand with drifting from a fresh load: the Task 1 stall does not return. If it does, go back to Task 1 Step 3.
- [ ] **Step 4: Check memory.** After two laps, GPU geometry and texture counts from `gl.info.memory` are within 10% of the count after one.
- [ ] **Step 5: Check the download.** Bytes fetched before driving starts are at most 24 MB, excluding the car.
- [ ] **Step 6: Update the README** rendering section and record before and after numbers. State plainly that low-end laptops, phones and any untested controller were not verified.
- [ ] **Step 7: Full checks,** then show the user the result with screenshots at Potato, Medium and Ultra, and stop for their play-test before planning stage 2.
