# Drift Cameras Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Five selectable drift cameras that move with the car's real slide, on keyboard, controller and touch, with Follow and Free unchanged.

**Architecture:** One rig holds springs, lens, roll, shake and clearance. Each style only returns where it wants to stand. Everything but `DriftCamera.tsx` is free of React and the scene, so Node tests it. `CarOrbitCamera` steps aside while a drift style is in charge.

**Tech Stack:** Next.js 16, React 19, three 0.182, React Three Fiber, Rapier, zustand, `node:test`. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-drift-cameras-design.md`. Read it with this plan; the table of styles and "My calls" are not repeated here.

## Global Constraints

- Follow and Free keep their places, 58 degree lens, drag, look-back, hunt and fall behaviour.
- Lens in drift styles: 65, 75 at the start of a drift, at most 85. Only Replay's roadside shots go down to 20.
- Roll at most 4 degrees (Chase 2.5). Shake at most 3 cm and 0.3 degrees. Knock at most 6 cm.
- Reduced motion: no roll, shake, knock, orbit or cuts; lens 65; angles halved.
- No allocation per frame in the rig; at most 4 rays per frame.
- Commits have **no** co-author line. No emoji anywhere. Plain words in comments, as in the neighbouring files.
- Read `node_modules/next/dist/docs/` before using any Next.js API (none is needed here).
- Tests: `node --experimental-strip-types --test <file>`. Independent test files may run at the same time.

**Angles:** yaw is `Math.atan2(x, z)`, as in `CarOrbitCamera`. `slide = wrap(nose - way)`. The camera stands at yaw `way + PI + off`. The flank that shows is at `off` with the sign **opposite** to `slide`.

## Review Focus

1. Car at a standstill or nudged by a wall: velocity heading is noise, the camera must stay still. (Task 2)
2. Reversing, and a spin past 90 degrees: no whirling round, no NaN. (Task 2)
3. A long frame after a hidden tab (dt of seconds), or dt 0 in pause: no explosion and no jump. (Task 3)
4. An old saved touch layout without the new button: kept as it is. (Task 7)
5. Recover (R) in the middle of Replay, 60 m from the car: the camera is at the car at once. (Task 6)

---

### Task 1: Modes and the store

**Files:** Create `components/game/camera/cameraModes.ts`, `cameraModes.test.mjs`. Modify `camera/useCameraStore.ts`, `camera/CarOrbitCamera.tsx` (key handler), `physics/useGamepad.ts:367`, `ui/settingsRows.ts:78`, `ui/settingsRows.test.mjs`. Delete `ui/GameHUD.tsx` only if `git grep` shows nothing imports it or anything it alone exports; otherwise make it compile.

**Produces:**
- `type CameraMode = "follow" | "chase" | "sideways" | "low" | "orbit" | "replay" | "free"`
- `CAMERA_MODES: readonly { id: CameraMode; name: string; help: string }[]` in that order
- `stepMode(mode: CameraMode, by: 1 | -1): CameraMode`, `isDriftMode(mode): boolean`, `readMode(saved: unknown): CameraMode`
- `useCameraStore`: `{ mode, step(by: 1 | -1): void }`, persisted as `genting-camera`. `toggleMode` is gone.

Names: Behind the car, Drift chase, Sideways, Low angle, Orbit, Replay, Free. Help:
- follow: "The camera follows the car. Drag to look around while it stands."
- chase: "Behind the car, swinging round to show its side as it slides."
- sideways: "Beside the car in a slide, with the rear wheel and the smoke in view."
- low: "Close to the road behind the car."
- orbit: "Circles the car in a long slide. For show: left and right can look swapped."
- replay: "Roadside and tracking shots, as on television. For show."
- free: "Drag to look around the car."

- [ ] **Step 1: Write the failing tests**

```js
test('the cameras step both ways and come round', () => {
  const ids = CAMERA_MODES.map(({ id }) => id);
  assert.deepEqual(ids, ['follow', 'chase', 'sideways', 'low', 'orbit', 'replay', 'free']);
  ids.forEach((id, i) => { assert.equal(stepMode(id, 1), ids[(i + 1) % 7]); assert.equal(stepMode(ids[(i + 1) % 7], -1), id); });
  assert.deepEqual(ids.filter(isDriftMode), ['chase', 'sideways', 'low', 'orbit', 'replay']);
});
test('free and unknown cameras are not restored', () => {
  assert.equal(readMode('low'), 'low');
  for (const saved of ['free', 'cockpit', null, 5, undefined]) assert.equal(readMode(saved), 'follow');
});
```

In `settingsRows.test.mjs`, replace the camera lines: `next()` from `follow` gives `['chase', 'Drift chase']`, and `prev()` twice gives `['free', 'Free']`.

- [ ] **Step 2: Run both files.** Expected: FAIL, no `cameraModes.ts`.
- [ ] **Step 3: Implement.** The settings row uses `turning("Camera", name, help, step)`. Persist only `mode`, and pass what was saved through `readMode` in `merge`.
- [ ] **Step 4: Run both files and `npx tsc --noEmit`.** Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(game): a list of cameras that is stepped through and remembered`

### Task 2: Reading the slide

**Files:** Create `camera/slideReader.ts`, `camera/slideReader.test.mjs`.

**Produces:**
```ts
export type CarMotion = { nose: number; vx: number; vy: number; vz: number; grounded: number };
export type Slide = { way: number; slide: number; /** -1 | 1, side of the camera: the sign of `off` */ side: -1 | 1;
  speed: number; /** signed, in g */ sideways: number; drift: number; cornering: number; /** seconds of this drift */ lasted: number;
  /** 0 to 1, only in the frame in which the slide changed side */ knock: number; /** vertical unrest, 0 to 1 */ rough: number };
export class SlideReader { readonly now: Slide; step(motion: CarMotion, dt: number): Slide; clear(nose: number): void }
```

Values: way follows the nose below 4 m/s, blending to the velocity by 7 m/s, and always in reverse. Slide clamps at 90 degrees. Drift is 0 at 10 and 1 at 35 degrees, above 8 m/s, with 3 wheels down; time constants 0.25 s up and 0.7 s down. Cornering is 0 at 0.4 g and 0.4 at 0.9 g; sideways is limited to 1.2. `side` changes after 0.2 s on the new side. `knock` needs 12 degrees to both sides within 1 s. `dt` is limited to 0.1 and 0 changes nothing.

- [ ] **Step 1: Write the failing tests.** Helper `drive(reader, { slide, speed, way = 0, seconds, hz = 60 })` feeds a steady slide in degrees.

```js
test('a slide fills the drift, and it fades slowly', () => {
  const reader = new SlideReader();
  drive(reader, { slide: 35, speed: 20, seconds: 2 });
  assert.ok(reader.now.drift > 0.98 && reader.now.lasted > 1.2);
  drive(reader, { slide: 0, speed: 20, seconds: 0.35 });
  assert.ok(reader.now.drift > 0.4 && reader.now.drift < 0.8);
});
test('left and right mirror each other, and the camera takes the flank that shows', () => {
  const a = new SlideReader(), b = new SlideReader();
  drive(a, { slide: 30, speed: 20, seconds: 1 }); drive(b, { slide: -30, speed: 20, seconds: 1 });
  assert.deepEqual([a.now.side, b.now.side], [-1, 1]);
  assert.ok(Math.abs(a.now.drift - b.now.drift) < 1e-9 && Math.abs(a.now.slide + b.now.slide) < 1e-9);
});
test('a standing or nudged car keeps the way of its nose', () => { // Review Focus 1
  const reader = new SlideReader(); reader.clear(0.5);
  for (let i = 0; i < 120; i++) reader.step({ nose: 0.5, vx: Math.sin(i * 7), vy: 0, vz: Math.cos(i * 5), grounded: 4 }, 1 / 60);
  assert.ok(Math.abs(reader.now.way - 0.5) < 1e-6 && reader.now.drift === 0);
});
test('reverse and a full spin stay finite and below 90 degrees', () => { // Review Focus 2
  const reader = new SlideReader();
  drive(reader, { slide: 180, speed: 6, seconds: 1 });
  assert.equal(reader.now.drift, 0);
  for (let i = 0; i < 360; i++) { const { slide, way } = reader.step({ nose: i * Math.PI / 60, vx: 0, vy: 0, vz: 20, grounded: 4 }, 1 / 60); assert.ok(Number.isFinite(way) && Math.abs(slide) <= Math.PI / 2 + 1e-9); }
});
test('a hard change of side knocks once, a slow one never', () => {
  const count = gap => { const reader = new SlideReader(); let knocks = 0; drive(reader, { slide: 25, speed: 20, seconds: 1 });
    if (gap) drive(reader, { slide: 0, speed: 20, seconds: gap });
    drive(reader, { slide: -25, speed: 20, seconds: 1 }, now => { if (now.knock) knocks++; }); return knocks; };
  assert.deepEqual([count(0), count(1.5)], [1, 0]);
});
test('hard cornering without a slide counts a little, and never as a drift', () => {
  const reader = new SlideReader();
  for (let i = 0, way = 0; i < 180; i++) { way += 9 / 20 / 60; reader.step({ nose: way, vx: Math.sin(way) * 20, vy: 0, vz: Math.cos(way) * 20, grounded: 4 }, 1 / 60); }
  assert.ok(reader.now.cornering > 0.35 && reader.now.cornering <= 0.4 && reader.now.drift === 0);
});
```

- [ ] **Step 2: Run.** Expected: FAIL, no module.
- [ ] **Step 3: Implement.** While the slide is under 5 degrees, `side` comes from `sideways`: the side it would have in a slide through the same bend, nose into the bend.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): the camera knows how the car slides`

### Task 3: The rig and the four moving styles

**Files:** Create `camera/spring.ts`, `camera/driftShots.ts`, `camera/driftRig.ts`, `camera/driftRig.test.mjs`.

**Consumes:** `Slide` from Task 2, `CameraMode` from Task 1.

**Produces:**
```ts
// spring.ts: critically damped, fixed inner steps of 1/120 s, at most 0.1 s a call
export class Spring { value: number; speed: number; constructor(value?: number); to(target: number, stiffness: number, dt: number): number; set(value: number): void }
// driftShots.ts: angles in radians, lengths in metres
export type Shot = { off: number; distance: number; height: number; aimAhead: number; aimUp: number; roll: number; shake: number };
export type MovingStyle = "chase" | "sideways" | "low" | "orbit";
export function shotFor(style: MovingStyle, slide: Slide, still: boolean, out: Shot): Shot;
export class OrbitTurn { angle: number; step(slide: Slide, dt: number): number; clear(): void } // added to off, signed by side
// driftRig.ts
export type Pose = { position: Vector3; look: Vector3; roll: number; fov: number };
export class DriftRig {
  readonly pose: Pose;
  /** Starts from where the camera is now, so that taking over glides. */
  takeOver(camera: Vector3, car: Vector3, way: number, fov: number): void;
  /** At the calm place at once. */
  place(style: MovingStyle, car: Vector3, slide: Slide): void;
  step(style: MovingStyle, car: Vector3, slide: Slide, still: boolean, dt: number): Pose;
}
```

`shotFor`: `off = side * clamp(view * max(drift, cornering) - |slide|, 0, limit)`, table values from the spec. The rig springs `off`, distance and height round the car, in the frame of the way, and the aim with about twice the stiffness. `way` is sprung as an angle without jumps at the half turn. Lens: 65 + 10 x drift + 10 x drift x (60 to 120 km/h). Roll goes into the turn with `sideways`. Shake is a sum of sines at unrelated rates, scaled by speed and `rough`.

- [ ] **Step 1: Write the failing tests.** Helper `run(style, { slide, speed, seconds, hz, still })` drives a `SlideReader` and a `DriftRig` with the car moving along z, and returns the rig and, per frame, the camera measured from the car.

```js
test('calm driving is level, straight behind, at 65 degrees', ...)      // |roll| < 1e-3, |fov - 65| < 0.01, |x| < 0.1, z < -7 for chase
test('a fast drift opens to 85 and never more', ...)                     // slide 35, 35 m/s, 4 s: last fov > 84, every fov <= 85 + 1e-6
test('a slide shows the side: view angle from the tail', ...)            // steady 35 degrees: chase 45, sideways 85, low 50, each within 3 degrees
test('left and right slides mirror each other', ...)                     // at 15 m/s: x negated, y and z equal within 1e-6
test('a change of side never jumps nor goes through the car', ...)       // +35 to -35 in one frame at 20 m/s: step per frame < 0.6 m, distance >= 4.5 m, and it passes behind (z < 0) for chase, sideways, low
test('30, 60 and 144 frames a second look alike', ...)                   // after 2.5 s of the same slide: within 0.15 m
test('a long frame and a frame of no time do no harm', ...)              // Review Focus 3: dt 5 then finite and distance within 3 to 12 m; dt 0 leaves the pose equal
test('orbit goes right round in a long drift and comes back', ...)       // 14 s: angle from behind passes 360 degrees; then 4 s straight: |x| < 0.5, z < 0; starts only after 1.2 s
test('less motion: no roll, shake, orbit or wider lens, half the angle', ...) // still: roll 0, fov 65, orbit equals chase, off is half of the usual
test('taking over starts where the camera is', ...)                      // takeOver from (3, 2, -9): first frame within 0.5 m of it
```

Each has exactly the assertions in its comment. To compare mirrored poses, shake must be a function of speed and `rough` that is 0 at `rough` 0 and below 60 km/h; use 15 m/s in that test.

- [ ] **Step 2: Run.** Expected: FAIL, no module.
- [ ] **Step 3: Implement the three files.**
- [ ] **Step 4: Run.** Expected: PASS. Tune stiffness, never the limits in the tests.
- [ ] **Step 5: Commit** `feat(game): a rig with springs, and four drift styles`

### Task 4: Keeping clear

**Files:** Create `camera/clearView.ts`, `camera/clearView.test.mjs`.

**Produces:**
```ts
export type Probes = {
  /** Height of the ground under a place, or null. */ ground(x: number, y: number, z: number): number | null;
  /** Share of the way from `from` to `to` that is free, 1 for all of it. Rails are already left out. */ free(from: Vector3, to: Vector3): number;
  tunnel(camera: Vector3, car: Vector3): Vector3 };
export type CarBox = { half: number; wide: number; roof: number; yaw: number };
export class ClearView { /** Moves the camera. False when there is no room at all. */ fit(camera: Vector3, car: Vector3, box: CarBox, behind: number, probes: Probes, dt: number): boolean; clear(): void }
```

`behind` is the yaw straight behind. Order without room: turn to `behind`, come nearer, rise to at most 2.5 m. Gives way at once (within 0.1 s), returns with a time of about 1 s. Never nearer than 0.8 m to the box. Ground clearance 0.35 m.

- [ ] **Step 1: Write the failing tests** with made-up probes (planes), no Rapier:

```js
test('open road: the camera is left alone', ...)                 // equal, returns true
test('it stands at least 0.35 m over a slope', ...)              // ground = z * -0.3: y - ground >= 0.35
test('a wall at the side turns it back behind the car', ...)     // wall at x = 3, wanted (7, 1.2, -2): x < 3, distance to box >= 0.8, true
test('under a low roof it comes down and nearer, never in', ...) // tunnel probe shortens to 4 m: distance to box >= 0.8, true
test('no room at all is said, not hidden', ...)                  // free returns 0.1 everywhere: false
test('it comes back slowly', ...)                                // wall gone: after one frame moved < 0.3 m, after 4 s within 0.1 m of wanted
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** At most 4 probes a frame in the open case.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): the drift camera keeps clear of walls and ground`

### Task 5: Replay

**Files:** Create `camera/roadsideShots.ts`, `camera/roadsideShots.test.mjs`.

**Consumes:** `Slide`, `Pose`, `DriftRig`, `Probes["free"]`; `routeFrame`, `ROUTE_LENGTH` from `environment/route.ts`, `ROAD_WIDTH` from `environment/track.ts`, `loopFrames` and `climbFrame` for cheap lookups.

**Produces:**
```ts
export class ReplayDirector {
  /** True in the frame of a cut. */ readonly cut: boolean;
  constructor(random?: () => number);
  /** `distance` is null off the route and in tunnels and the car park; then only tracking shots. */
  step(car: Vector3, slide: Slide, distance: number | null, direction: 1 | -1, free: Probes["free"], still: boolean, dt: number): Pose;
  clear(): void;
}
```

Roadside: 30 to 60 m ahead, 1.5 m outside `ROAD_WIDTH / 2` (on the divided climb outside its own edge: take the offset from `SPLIT` in `environment/toll.ts`), 1.8 to 4 m over the road, lens 20 to 65 so a 4.5 m car fills about a third of the width at 16:9. Tracking: rear quarter, side and front quarter, 65 to 85. Look for a place at most once per 0.5 s, with at most two rays.

- [ ] **Step 1: Write the failing tests.** Drive a car along `routeFrame` from 15000 m at 20 m/s for 120 s with a seeded `random`.

```js
test('shots last 3.5 to 9 seconds while the car is in sight', ...)
test('roadside places are outside the road, near it, and above it', ...)   // edge + 1 to + 3 m, 1.5 to 4.5 m up
test('no place that cannot see the car, and never three in a row on one side', ...) // free blocks one side: only the other, with tracking between
test('a hidden car ends the shot', ...)                                      // free 0.5 for 0.4 s: cut within 0.5 s
test('off the route only tracking shots', ...)                               // distance null: pose within 12 m of the car for 30 s
test('the lens stays between 20 and 85', ...)
test('less motion: one slow tracking shot without cuts', ...)                // still: cut never true after the first frame
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): replay shots from the roadside while driving`

### Task 6: In the game

**Files:** Create `camera/DriftCamera.tsx`, `camera/cameraCharge.ts`, `camera/cameraCharge.test.mjs`. Modify `camera/CarOrbitCamera.tsx`, `physics/CarController.tsx:521`, `graphics/picture.ts`.

**Produces:**
- `driftInCharge(state: { mode: CameraMode; hunting: boolean; falling: boolean; spins: boolean; noRoom: boolean }): boolean`
- `charge: { noRoom: boolean }`, set by `DriftCamera`, true for at least 1 s once set
- `cutPicture(): void` in `picture.ts`: the next frame has no motion blur and no wet-road memory (`known = false` on the picture in use, and `forget()`)

- [ ] **Step 1: Write the failing test** for `driftInCharge`: true for the five styles with all flags false; false for `follow` and `free`; false when any one flag is true.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `cameraCharge.ts` and `cutPicture`.**
- [ ] **Step 4: `CarOrbitCamera` steps aside.** After the look-back block: when `driftInCharge`, set `orbit.enabled = false`, copy the car into `orbit.target`, set `view.current = "behind"`, and return. Keep `reset` false then, as `DriftCamera` handles the event itself. When Follow takes back and the camera is over 15 m from the car, set `reset.current = true`. Nothing else in that file changes.
- [ ] **Step 5: `DriftCamera`,** `useFrame` at priority -1.95, mounted beside `CarOrbitCamera`:
  - Reads the drawn car (`getWorldPosition`, `getWorldQuaternion`) and `carBody.current.linvel()`; wheels down from `useGameStore.getState().grounded`.
  - `SlideReader` runs also while Follow is in charge, so a takeover knows the slide.
  - Returns without moving anything while paused, or while looking back.
  - On taking charge or a change of style: `takeOver`, and the turn of the view eases over 0.8 s. Changes to or from Replay are cuts.
  - Giving charge back: the lens eases to 58 and the view's turn eases over 0.8 s on top of Follow's own, at priority -0.85, without touching the position.
  - `genting-reset-camera`: `place`, `clear` on all, `cutPicture()` (Review Focus 5). C already sends the same reset in `CarOrbitCamera`; send the event from there, so both hear it.
  - Each cut calls `cutPicture()`.
  - Rays use `EXCLUDE_DYNAMIC`. A hit with friction below 0.5 is tried again between the same two places with both ends 3.2 m above the ground under the car; if that is free it was a rail.
  - `keepInTunnel` is the tunnel probe. `CarBox` comes from `carOf(build).floor.half` and `cabin`.
  - `camera.updateProjectionMatrix()` only when the lens changed by more than 0.01.
- [ ] **Step 6: Run** all `camera/*.test.mjs`, `graphics/picture.test.mjs`, `npx tsc --noEmit` and `npx eslint components/game/camera components/game/graphics/picture.ts` at the same time. Expected: all pass.
- [ ] **Step 7: Commit** `feat(game): drift cameras on the road`

### Task 7: The touch button and the name on screen

**Files:** Create `ui/CameraNotice.tsx`. Modify `ui/touchLayout.ts`, `ui/touchLayout.test.mjs`, `ui/SimpleGameHUD.tsx`, `ui/SimpleGameHUD.module.css`, `ui/TouchEditor.tsx`.

**Produces:** control id `"camera"`, named "Camera", optional in `Layout` like `pack`; `CameraNotice()`.

- [ ] **Step 1: Write the failing tests.** Add `camera` to the pack test as a second optional control (Review Focus 4):

```js
test('a layout saved before there was a camera button is kept', () => {
  const { camera, ...before } = all({ x: 0.5, y: 0.5, size: 1.2 });
  assert.ok(camera);
  assert.deepEqual(readTouchLayout({ layout: before, opacity: 1 }), { layout: before, opacity: 1 });
  assert.equal(placeOf('camera', { layout: before, opacity: 1 }), undefined);
});
```

Add `'camera'` to the names in the "one row with pause" test.

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The button looks like `lookBack`: 44 px, shown with `(pointer: coarse)` only, `right: 180px` (172px on small screens), lucide `SwitchCamera`, `aria-label` "Camera: Drift chase. Switch camera". It calls `step(1)` on click. Check that it does not cover `routeMessage` at 667 x 375; if it does, put it under `lookBack` instead and take it out of the row test. In the editor use `round("camera", ...)`.
- [ ] **Step 4: `CameraNotice`** shows the name for 1.5 s after a change, not on the first render, in the style of `.toll`, with one `role="status"`. No animation under reduced motion.
- [ ] **Step 5: Run** `ui/*.test.mjs`, `npx tsc --noEmit`, `npx eslint components/game/ui`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(game): a camera button for touch, and the name of the camera on screen`

### Task 8: Look, tune, write down

**Files:** Modify `components/game/README.md` (the Follow / Free paragraph and the file tree), and values in `driftShots.ts` where the pictures ask for it.

- [ ] **Step 1: One short drive** in the browser with the S15 in its Drift setup: a screenshot of each style in a slide, one of Chase going straight, one in a tunnel, one on a phone-sized touch screen with the button. Keep the whole check to about a minute of driving.
- [ ] **Step 2: Look at each picture.** The car is whole, readable and not cut by the HUD; the side shows in Sideways; the road ahead shows in Chase, Sideways and Low. Tune values, then repeat only the picture that changed.
- [ ] **Step 3: Compare frame time** in Chase and Follow with `?perf` at the same place. Expected: within 0.3 ms.
- [ ] **Step 4: Update the README.**
- [ ] **Step 5: Run every game test, split in parallel groups by folder, with `npx tsc --noEmit`, `npm run lint` and `npm run build`.** Expected: all pass. Report what fails as it is.
- [ ] **Step 6: Commit** `docs(game): the drift cameras, and values tuned on the road`
