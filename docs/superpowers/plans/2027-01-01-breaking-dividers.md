# Breaking Dividers Implementation Plan

> Executed natively in one session. Steps use checkboxes.

**Goal:** A hard hit at 120 km/h or more breaks the divider above a drop, the car flies out, and a memorial marks the place.

**Architecture:** A pure rule and a pure geometry cut, a small module that holds the current break, and hooks in the car's
physics step, the streamed cells, the camera and the crash sign. Everything drawn lives in one component.

**Tech Stack:** Rapier, three.js, React Three Fiber, zustand, node:test. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-breaking-dividers-design.md`

## Global Constraints

- At least 120 km/h before the hit, at least 20 km/h lost in one step, a drop of at least 3 m.
- Solid: tunnels, buildings, the middle divider, resort hill roads, the car park roof; races, tandem, hunt, rooms.
- Everything textured. No emoji. No commit unless asked. The user's uncommitted work stays as it is.

## Review Focus

- The car hits the end of its own gap because it also moves along the road: the gap grows with the speed along it.
- Reset, garage, race start or restart in the middle of a fall: the divider is whole afterwards and the car is on the road.
- The car lands on its wheels on a lower leg of the road: the break ends without a memorial.
- A cell unloads during the fall: mending must not throw or leave a hole.
- The frame of the first break: no shader is built in it.

## Tasks

### Task 1: The rule and the cut (`breakaway/rule.ts`, `breakaway/cut.ts`, `breakaway/breakaway.test.mjs`)

- [x] `breaks({ speed, lost, drop, solid }): boolean`, tested on both sides of every limit.
- [x] `gapLine(distance, aside, base, way, ahead): Point[]` follows the bend of the road, one point a metre.
- [x] `cutOut(positions, indices, line, shape): { kept, removed }`; collision goes when it touches the gap, drawing when its middle lies in it.

### Task 2: Finding a break (`breakaway/findBreak.ts`)

- [x] `findBreak(world, rapier, body, before): Gap | null` reads the contact, then checks the place, the free air above and the drop.
- [x] Simulated drives on the shipped road: the car always leaves through the gap, and nothing breaks in tunnels.

### Task 3: The break in the game (`breakaway/breakControl.ts`, `CarController.tsx`, `StreamedWorld.tsx`, `CrashSign.tsx`, `crashJokes.ts`, `CarOrbitCamera.tsx`)

- [x] `startBreak`, `endBreak(memorial)`, `breakaway.current`; `worldGap.open(gap)` returns the pieces, `worldGap.mend()`.

### Task 4: What it looks and sounds like (`breakaway/BreakScene.tsx`, `breakaway/Memorial.tsx`, `breakaway/BreakSound.ts`)

- [x] Pieces from the removed geometry, dust, sparks, the memorial; all drawn once while loading.

### Task 5: Proof

- [x] All tests, tsc, eslint. In the browser: a crash, the longest frame, screenshots by day and night, and a second crash at the mended place.
