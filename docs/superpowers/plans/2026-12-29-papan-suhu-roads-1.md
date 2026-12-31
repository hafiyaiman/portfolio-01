# Papan Suhu Roads, Group 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the invented ramp and open yard at the Papan Suhu with the real roads A, C, D and P: separate up and down lanes with their hairpins, the road along Highlands Hotel, both roads past Genting Grand, and the real aisles, rows and hedges.

**Architecture:** The hill roads become named roads in `resortLines.ts` / `resortRoads.ts`, which already carry lines, widths, heights and junctions into asphalt, land, map, parking and recovery. The roads round the car park stay one sheet of asphalt, the yard, as in reality; its outline grows to the outer edge of the road past Genting Grand, and hedges and gardens stand on it as islands. `hotelDrive.ts` keeps only the yard.

**Tech Stack:** TypeScript and `.mjs` run with `node --experimental-strip-types`, three.js, Rapier, node:test.

**Spec:** `docs/superpowers/specs/2026-12-29-papan-suhu-workshop-design.md` (part 1, and "Order"). Groups 2 (E, F, and the arrival lane under the hotel's porch, because it also needs an opening in the building) and 3 (G, H) get their own plans after the owner has seen this one.

## Global Constraints

- Work only in the worktree `.claude/worktrees/papan-suhu-roads` (branch `papan-suhu-roads`, from `development`). Never touch `.claude/worktrees/pack-race`, the main checkout's code, or the servers that already run.
- **Do not commit or push.** The owner has not asked for it. (This replaces the usual commit steps.)
- Lines follow OpenStreetMap to within 1 m. The main road's line, heights, spawn places and races do not change.
- No road is steeper than 16 percent along its middle.
- Every small road can be driven both ways; arrows are painted as in reality.
- Everything has a real texture from the existing atlas; no plain boxes, no real brand names or logos, no parked cars, no emoji.
- All asphalt is made in `scripts/climb/road.mjs`. No new material: cells near the screen may have nine meshes at most.
- Openings between hedges are at least 6 m wide.
- Do not touch `GameCanvas.tsx`, `Lighting.tsx`, `nightLights.ts` (except a `?v=` number) or `worldMaterials.ts`: the `pack-race` branch changes them.
- Google's pictures are private references in the scratchpad. Never copy them into the repository.
- Slow commands: split test files into independent parts and run them side by side, at most four at once.

## Review Focus

1. A car on `up` that slides over the kerb must be stopped by a rail before it drops onto `down`, and the other way round (Task 2, collision test).
2. A car at full lock from the main road into `rampIn` meets no lip, rail or gap where the asphalts join at a flat angle for 60 m (Task 5, drive test at 30 and 60 km/h).
3. A friend parked in a bay beside the outer hedge: the joiner must stand on the same side of that hedge (Task 3).
4. Recover car on the new lanes puts the car on the lane it left, not on the one beside it (Task 1).
5. Saved or shared places on the old single ramp now lie on grass: joining or recovering there finds the nearest new road instead of failing (Task 1).

## Private references (scratchpad `C:/Users/USER/AppData/Local/Temp/claude/s/430092995676/scratchpad/`)

- `roads.json`: every OpenStreetMap way with `id` (as on the roads picture), `osm`, tags and points `g` in game coordinates.
- `uv-east.jpg`, `uv-west.jpg`: the aerial straightened onto the car park's grid (`yardAt(u, v)`), yellow lines each 10 m. Accurate to about 3 m; where the map has a line, the map wins.
- `fit2.jpg`: the whole aerial with the map lines.

## Files

| File | After this |
|---|---|
| `components/game/environment/resortLines.ts` | Also the lines of `rampIn`, `rampOut`, `hill`, `up`, `down`, `service` |
| `components/game/environment/resortRoads.ts` | Also their widths, lanes and heights |
| `components/game/environment/hotelDrive.ts` | Only the yard: outline, plane, `yardAt`, `outsideYard`, `DRIVE_FROM` |
| `components/game/environment/sideRoads.ts` | Yard and small roads as one surface |
| `components/game/environment/papanSuhu.ts` | Hedges, gardens, rows, solids of the real car park |
| `components/game/environment/parkingSpot.ts` | Free places from the solids and the roads |
| `scripts/climb/road.mjs`, `ground.mjs` | Lanes of any width, the dig at Genting Grand |
| `scripts/scenery/papanSuhu.mjs`, `resort.mjs` | Kerbs, hedges, garden, paint, lamps; the hotel's front set back |
| `scripts/climb/fit-hill.mjs` (new) | Finds the heights of the hill roads |

---

### Task 1: The lines, widths and heights

**Files:** Modify `resortLines.ts`, `resortRoads.ts`, `hotelDrive.ts`, `sideRoads.ts`, `parkingSpot.ts`, `route.ts`, `track.ts` (imports only), `ui/routeMap.ts` if it needs it. Create `scripts/climb/fit-hill.mjs`. Test: `hotelDrive.test.mjs`, `resortRoads.test.mjs`, `parkingSpot.test.mjs`, `papanSuhu.test.mjs` (imports), `ui/routeMap.test.mjs`.

**Interfaces, produces:**
- `RESORT_LINES` gains, in the direction of travel: `rampIn` (ids 49), `rampOut` (54), `hill` (33), `up` (35), `down` (31), `service` (36). `ResortRoad` follows.
- `halfOf(name: RoadName): number`: half the usual width: `hill` 4.75, `rampIn` and `rampOut` 3, `up` and `down` 2.75, `service` 2.5, all others `RESORT_HALF`. `halfAt(name, s)` builds on it.
- `ONE_WAY: ReadonlySet<RoadName>` = rampIn, rampOut, up, down.
- `HILL_ROADS: readonly ResortRoad[]`, the six new names.
- `hotelDrive.ts` keeps `DRIVE_FROM`, `YARD_EDGE`, `outsideYard`, `yardAt`, `yardLevel`. `DRIVE_HALF`, `DRIVE_LENGTH`, `driveFrame`, `nearestOnDrive`, `outsideLane`, `outsideDrive`, `driveLevel` are removed with every use.
- `yardGround(x, z): number` in `hotelDrive.ts`: the yard's plane, for the screen and its terrace (replaces `driveLevel` there).

**Decisions:**
- `rampIn` starts on the main road and shares its asphalt until it leaves it: the map line runs 6 to 9 m from the main road's middle for some 60 m, and both are one sheet there. `rampOut` ends on the main road at `[717.5, -1535.4]`.
- `up` and `down` run about 8 m apart over 60 m. Move them by at most 1 m so that their asphalts are at least 2.8 m apart wherever they are not joined.
- `up` ends and `down` starts at least 5 m inside the yard. `down` ends on `hill`; `up` starts at its upper end. `service` runs from `[752.3, -1569.1]` across `down` to `up`.
- Heights: `fit-hill.mjs` prints the arrays for `HEIGHTS`. Fixed: the main road's surface where they leave it, `yardLevel` where they enter the yard, one height per junction. Between, as even as possible, at most 16 percent, and `up` and `down` at most 1.5 m apart in height where they run side by side.
- `DRIVE_FROM` stays 4556, so Restart at Papan Suhu does not move.
- The yard's outline (`EDGE`): unchanged past the screen. At Genting Grand it runs 4 m outside the map's way 13: through about uv (146, 107), (163.5, 90), (170, 79.5), (175.5, 67), (178, 57), (182, 44), (183, 22), (180, 0), (175, -12.5), (163, -33), then back round the junction at (155, -36) and along the hotel at v = -9.5 from u = 118 to u = 0 (4 m further out than the map's way 18), and round the west end where `up` and `down` meet it. Corners at least 4 m in radius.

- [ ] **Step 1: Write the failing tests.** In `resortRoads.test.mjs`: every point of ways 49, 54, 33, 35, 31, 36 (copied from `roads.json`) lies on its road within 1 m of the middle, except where it shares the main road; `up` and `down` asphalts are `>= 2.8` m apart or overlap at a junction; the existing slope, step, asphalt and loop-surface tests run over the new roads too; the "do not touch" test gets the named pairs as exceptions. In `hotelDrive.test.mjs`: every point of ways 13, 11, 7, 41, 42, 18, 17 is more than 2.4 m inside the yard, every building outline there stays more than 1.5 m outside it, with the hotel's front at v = -11.5; the edge is round. In `parkingSpot.test.mjs`: a car on each new road is given a place on that road, facing along it; a place on the old ramp, `[735, -1664]` to `[797, -1691]`, still returns a place on a new road or null, and `RouteTracker` with `StrayWatch` returns a car from there within 15 s.
- [ ] **Step 2: Run them; they fail** because the roads do not exist: `node --experimental-strip-types --test components/game/environment/{resortRoads,hotelDrive,parkingSpot,papanSuhu}.test.mjs`
- [ ] **Step 3: Implement** the interfaces above, run `fit-hill.mjs`, put its arrays in.
- [ ] **Step 4: Run all tests of `components/game` that need no built cells.** Expected: pass, except `papanSuhu` layout tests that Task 3 rewrites; list those by name.

### Task 2: Asphalt and land

**Files:** Modify `scripts/climb/road.mjs`, `scripts/climb/ground.mjs`, `scripts/build-plants.mjs` (its road list and clear area), `scripts/scenery/roadside.mjs` where it places lamps, posts or signs by road. Test: `scripts/climb/road.test.mjs`, `scripts/world-cells.test.mjs`.

**Interfaces, consumes:** Task 1's names. **Produces:** `terraceOfYard(x, z): { level: number; share: number }` in `ground.mjs`, the dig.

**Decisions:**
- Every place that adds or subtracts `RESORT_HALF`, `DRIVE_HALF` or `DRIVE_IN` as a fixed width uses `halfAt` / `halfOf`.
- One-way roads have edge lines and no middle line. On `up`, `down`, `rampIn`, `rampOut` a white arrow lies every 40 m in the direction of travel; `hill` has a middle line. Give-way lines only where a road ends on a two-way road.
- Yellow bars across the lane, 0.5 m wide and 3 m apart, on the straight of `down` at the yard and of `up` at the yard, as in the aerial.
- Kerbs yellow and black.
- Rails stand on both sides of `up` and `down`, also between the two.
- The dig: land outside the yard's edge at Genting Grand follows `yardLevel` for 6 m, then rises to the old land no steeper than 50 degrees, with the builder's own wall where that does not reach. The podium of Genting Grand stays where it is.
- `build-plants.mjs`: trees that would stand within 5 m of the yard or a road, in the dig, or in front of the screen (between it and the car park, and 12 m to either side) go. Removing them happens **after** the random stream, so every plant farther than 150 m from the yard and the hill roads stays exactly as it is; a check at the end of the script proves it.

- [ ] **Step 1: Write the failing tests.** `road.test.mjs`: the asphalt of every new road is whole (no gap at 0.5 m steps over its width), nothing solid above it, a rail between `up` and `down` wherever both run free, arrows point along travel. `world-cells.test.mjs`: the length check includes the new roads; "Terrain moved" allows exactly the dig and 16 m beside the new roads.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Build the cells into the scratchpad,** `node --experimental-strip-types scripts/build-world-cells.mjs <scratchpad>/cells/`, and run the tests with `WORLD_CELLS=<scratchpad>/cells/`. Expected: pass, except what waits for Tasks 3 and 4.

### Task 3: The car park and the garden

**Files:** Modify `components/game/environment/papanSuhu.ts`, `components/game/environment/parkingSpot.ts` (solids only, after Task 1), `scripts/scenery/papanSuhu.mjs`. Test: `papanSuhu.test.mjs` (both), `parkingSpot.test.mjs`.

**Interfaces, produces:**
- `ISLANDS: { line: Flat[]; half: number }[]` as today, for hedges.
- `GARDENS: { outline: Flat[] }[]`: closed kerbs with planting inside.
- `outsideSolids(x: number, z: number): number`: metres to the nearest hedge, garden or post in the yard, negative inside. `isFree` in `parkingSpot.ts` uses it in place of `ISLANDS` and `TENTS`.
- `sameSide(a: Flat, b: Flat): boolean`: whether no hedge or garden lies on the straight line between two places. `spotAt` keeps to the friend's side.
- `TENTS` is removed. `BAYS` keeps its shape.

**Layout, in metres of `yardAt(u, v)`:**

| What | Where |
|---|---|
| Outer hedge, half 1.0 | (-1, 2) to (146, 2); west end round (-6, 4), (-10, 10), (-11, 15), (-10, 27), (-5, 35), (0, 37.5); along v = 37.5 to (95, 37.5); (109, 43), (118, 51.5), (133, 78), (138, 84), (145, 82), (149.5, 76), (150.5, 70.5) |
| Openings to the road past Genting Grand | in the east side at u = 146 to 151: 7 m wide at v = 12, 30, 49 and 66; short pieces of hedge between them |
| Aisles, 6 m wide | v = 12 and v = 30 along the whole length, joined at the west end round u = -4; v = 49 from u = 118 to the opening; the slanting one (96, 30.4), (107, 38.5), (118.6, 49), (126, 63), (131, 66.4) to the opening at v = 66 |
| Hedges between rows, half 0.6 | v = 20.5: u 0 to 33, 41 to 64, 72 to 121, 126 to 145; v = 40.5: u 112 to 121 and 126 to 145 |
| Rows of bays, by middle; `way` 1 looks to larger v | v = 6.5 way -1, u 2 to 146; v = 17.3 way 1, u 0 to 145; v = 23.7 way -1, u 0 to 145; v = 34 way 1, u -4 to 92; v = 37 way 1, u 112 to 145; v = 43.9 way -1, u 112 to 145; v = 56.5 way 1, u 128 to 149; v = 72 way 1, u 132 to 147 |
| Gaps in all rows | u 33 to 41 and 64 to 72 (cross lanes); u 121 to 126 (footpath across the rows, white bars) |
| Garden between the roads | oval through (161, -11), (167, -11), (172, 0), (174, 20), (173, 42), (169, 54), (163, 56), (160.5, 48), (156, 30), (154, 14), (156, 0) |
| Second garden, north of the link | (160, 66), (166, 66), (161, 78), (154, 88), (148, 91), (153, 80) |
| Tip of the car park | grass and bushes inside the outer hedge beyond v = 76 |

- A row that would come within 0.3 m of a hedge or 2.5 m of an aisle's middle gives way, not the aisle.
- The garden has a kerb, a low wall of rubble with a white cap on the side of the car park, clipped bushes and low planting, made with `putHedge`, `putBush` and the existing `rubble` tile. Its trees come with part 2.
- Paint: T-ends as today; "IN", an arrow and "ZONE" at the opening at v = 49, new tiles in the existing atlas; yellow crossings on the road past Genting Grand at v = 0, 12, 24, 33 and 56, and across the hotel's road at u = 13, 57 and 112, bars 0.5 m wide; one-way arrows on ways 1, 18, 11, 13 every 40 m, pointing as in `roads.json`.
- Lamps: twin-arm lamps on the hedge lines v = 2, 20.5 and 37.5 every 30 m, and round the outer road past Genting Grand every 30 m.

- [ ] **Step 1: Write the failing tests:** 150 to 330 bays, none in a solid or an aisle; from each of the four openings, from the top of `up` and to the start of `down`, a path with 2 m to either side reaches every aisle; both ways round the whole outer road likewise; no place from `spotAt` for a friend in any bay lies in a solid or across a hedge; every hedge and garden kerb stops a car; hedges and kerbs are closed meshes that look outward; nothing covers the picture or the numbers of the screen from the aisles.
- [ ] **Step 2: Run them; they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --experimental-strip-types --test components/game/environment/{papanSuhu,parkingSpot}.test.mjs scripts/scenery/papanSuhu.test.mjs`. Expected: pass.

### Task 4: Room for the road along the hotel

**Files:** Modify `scripts/scenery/resort.mjs`, `scripts/scenery/papanSuhu.mjs` (only `PORCH`, in agreement with Task 3: Task 3 owns the rest). Test: `scripts/scenery/resort.test.mjs`.

**Decisions:** The podium of Highlands Hotel (`building_9b74b550..._part_1`) has its front at v = -6 to -7; the real road needs v = -9.5. Move the front corners of its footprint back to v = -11.5 when the prism is read (`HOTEL_FRONT = { name, v: -11.5 }`), leaving back and height as they are. The porch moves with it: front -9.9, back -12.4. The look of the hotel is part 2.

- [ ] **Step 1: Failing test:** no wall of that building lies at v > -11.2 for u from 0 to 118; the footprint test excepts exactly this building's front and no other.
- [ ] **Step 2: Run it; it fails. Step 3: Implement. Step 4: Run** `node --experimental-strip-types --test scripts/scenery/resort.test.mjs`. Expected: pass.

### Task 5: Build everything and drive it

**Files:** All generated files in the order of `components/game/README.md` (plants twice if it says so, climb forest, world cells, cable cars, lamps, skyline), the `?v=` numbers of what changed, `components/game/README.md`. Test: `components/game/physics/climbPhysics.test.mjs`, everything else.

- [ ] **Step 1: Write the failing drive test** in `climbPhysics.test.mjs`, in place of the one for the old ramp: with the game's own car, from the main road over `rampIn`, `hill`, `up`, once round the yard on ways 1, 13, 18, through each opening, then `down`, `hill`, `rampOut` to the main road, and the same against the arrows. No wheel leaves the ground for more than 0.3 s, no hit above 3 m/s, never `off` for `StrayWatch`. The turn into `rampIn` at 30 and at 60 km/h.
- [ ] **Step 2: Rebuild all files. Step 3: Run the drive test until it passes**, fixing causes in the owning file.
- [ ] **Step 4: Run every test of `components/game`, `scripts` and `realtime`, `npx tsc --noEmit` and `npm run lint`.** Expected: no failure that `development` does not have; compare with a run there.
- [ ] **Step 5: Bring the README up to date** where it describes the ramp, the yard and the car park.

### Task 6: Show it

- [ ] **Step 1: Photograph the finished game** from above in the aerial's framing with and without the map lines, from the 360 view's spot in its five directions, and from the driver's seat on `up`, `down` and past Genting Grand, by day and by night.
- [ ] **Step 2: Compare with the references, fix what differs, repeat.**
- [ ] **Step 3: Measure** triangles, draw calls and frame time on Medium at the bay (884.7, -1510) before and after.
- [ ] **Step 4: Show the owner** the pictures from above beside the aerial, say what is still missing (groups 2 and 3, the look of the buildings), and wait before group 2.
