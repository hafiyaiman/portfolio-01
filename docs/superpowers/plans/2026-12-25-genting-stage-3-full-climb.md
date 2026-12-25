# Genting Stage 3: Full Climb Implementation Plan

> **For agentic workers:** execute task by task, test first. Steps use checkbox (`- [ ]`) syntax. Do not commit; the user has not asked for commits.

**Goal:** Drive from Genting Sempah through Gohtong Jaya to the resort loop on one continuous road.

**Architecture:** The climb is a second, open road beside the untouched loop. `climb.ts` owns its shape, `route.ts` joins climb and loop into one distance from Sempah, and `scripts/climb/` makes its meshes. `build-world-cells.mjs` cuts both roads into the same cells, so streaming, collision and materials stay as they are.

**Tech Stack:** Next.js 16, React Three Fiber 9, Three 0.182, Rapier, Node 22 (`node --experimental-strip-types --test`), meshoptimizer.

**Spec:** `docs/superpowers/specs/2026-12-24-genting-full-climb-design.md`

## Global Constraints

- Road 12 m wide on the climb and the loop (the user's decision of 2026-12-25, replacing 18 m). Never move the centreline more than 5 m, record exceptions.
- OpenStreetMap uphill carriageway only. The loop's centreline, pavement and driving feel do not change.
- `course.glb`, `tropical-trees.glb`, `forest.json` and the car files are never modified.
- Whole-frame budgets, triangles/draws: Potato 0.3M/100, Low 0.7M/150, Medium 1.5M/220, High 3M/300, Ultra 5M/400.
- First download before driving at most about 24 MB plus the car, from every start point.
- World metres, +X east, +Y up, +Z north; y = height above sea level - 1278.15. `right` in a frame points to the driver's left.
- Malay JKR-style signs. No emoji. Few comments. No assets copied from Berkelana or photographers.
- Kilometre posts count from 0 at Sempah through the join and round the loop.
- Scripts and tests finish in about a minute.

## Review Focus

- Driving back down through the join: no barrier, step or snagging edge; reset puts the car on the leg it was on.
- Reset or fall on legs stacked above each other: recover to the leg at the car's height, not the horizontally nearest one.
- Restart after choosing another start point, and after the car has streamed far away: ground is ready before the car is released.
- Turning round at the closed lower end, and pushing against its barrier at speed.
- Dropping off the climb's edge or reaching the edge of the built ground: the car comes back instead of falling forever.

## Decisions

- **Heights.** Climb heights come from the survey (public Terrain Tiles, SRTM-based, zoom 13) plus 12 m, the median difference to the loop's course. The rest of the difference is blended out over the last kilometre.
- **Ground near the join.** The loop's outer ground is invented and up to 72 m above the survey where the climb runs. Its vertices move towards the survey around the climb, but not within 40 m of the loop's road except under the climb's own shelf. Triangle count stays the same.
- **Legs.** The closest legs are 23 m apart, which fits two 18 m roads with rails. A retaining wall closes the height between them. No narrowing needed.
- **Loop surface wins.** Where the climb meets the loop's pavement, the climb's surface takes the loop's height.
- **Ground detail.** 6 m grid in cells near the climb, 24 m grid in cells farther out, on the loop's grid, so borders share vertices.

## Interfaces

`components/game/environment/climb.ts`
```ts
export const CLIMB_LENGTH: number;                       // metres, about 13,200
export function climbFrame(distance: number): RoadFrame; // clamped; { point, tangent, right }
export function nearestClimb(x: number, y: number, z: number): { distance: number; away: number };  // y counts, so stacked legs stay apart
export function climbClearance(x: number, z: number): number; // horizontal metres to the centreline, Infinity beyond 64 m
export function climbSurfaceAt(distance: number, x: number, z: number): number;
```
`components/game/environment/route.ts`
```ts
export const ROUTE_LENGTH: number;                           // CLIMB_LENGTH + ROAD_LENGTH
export function routeFrame(distance: number): RoadFrame;     // from Sempah; past the end it keeps lapping the loop
export function nearestRoute(position: Vector3): RoadFrame & { distance: number };
export type StartPoint = "sempah" | "gohtong" | "resort";
export const START_POINTS: Record<StartPoint, { label: string; distance: number }>;
export function startFrame(start: StartPoint): { spawn: Vector3; yaw: number };
export function areaAt(distance: number): string;            // name shown on the HUD
```
`scripts/climb/road.mjs`: `buildClimbRoad(): { [node: string]: mesh }` with `Pavement, Shoulder, Verge, Rail, CollisionRail, Curb, Edge, Center, Wall`.
`scripts/climb/ground.mjs`: `readGround(): { heightAt(x, z), loopVertex(x, y, z), cells }`.

## Tasks

- [x] **1. Route data and shape.** `scripts/climb/build-route.mjs` writes `climbRoute.mjs`; `climb.ts`, `route.ts`. Tests `climb.test.mjs`: length 13.0-13.4 km; within 5 m of the mapped line; ends within 12 m of the loop's start and at its height within 5 cm; grade at most 12%; no grade change above 1.5% per 6 m; radius at least 12 m; nearest leg by height; distances round-trip across the join in both directions.
- [x] **2. Ground and road meshes, cells.** `ground.mjs`, `road.mjs`, `build-world-cells.mjs`. Tests: rays every 5 m at five offsets find pavement within 3 cm of `climbSurfaceAt`; no gap between cells; no rail inside either corridor; ground below the pavement everywhere; loop collision unchanged farther than 60 m from the climb; closed lower end with a turnaround.
- [x] **3. Driving.** The vehicle climbs from a standing start on the steepest stretch, crosses the join in both directions, and turns at the lower end. Test in `climbPhysics.test.mjs` with the shipped cells.
- [x] **4. Start points, reset, HUD.** Menu row, saved choice, restart to the chosen start, height-aware reset, whole-route minimap, area name, probe over the whole route.
- [x] **5. Climb roadside.** Rails, posts, chevrons, signs, kilometre posts, cut slopes and drains along the climb.
- [x] **6. Genting Sempah and Gohtong Jaya.** Mapped footprints first, then plausible shophouses; interpreted buildings recorded in the credits.
- [x] **7. Forest along the climb.** Trees and plants in streamed cells, clear of road, buildings and signs.
- [x] **8. Pavement, air and horizon.** Road map for the climb, altitude range from -640 m, cloud sea, mist, ridges seen from the climb.
- [x] **9. Review, budgets, drive, record.** Independent review and fixes, budgets at Sempah, Gohtong Jaya, the join, Chin Swee and First World, screenshots, timing when the pane is visible, README and measurements.
