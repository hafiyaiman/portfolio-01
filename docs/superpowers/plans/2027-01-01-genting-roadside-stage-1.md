# Genting Roadside, Stage 1: The Whole Roadside - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give all 23.3 km the real edges, kerbs, dividers and slopes, and remove the 29 invented shop rows and the invented concrete grids.

**Architecture:** One table, `roadsideTable.ts`, says what stands where, in metres of the route. `road.mjs` stops drawing its steel rail and concrete wall where the table names something else, and its colliders stay byte for byte. New modules `edges.mjs` and `dividers.mjs` draw textured walls and hedges into the roadside picture that exists, with a plain core in `Flat` for the distance. Everything is baked into the world cells by the scripts that exist.

**Tech Stack:** Node scripts (`node --experimental-strip-types`), Three.js math, sharp, GLB world cells, `node:test`.

**Spec:** `docs/superpowers/specs/2027-01-01-real-genting-roadside-design.md` (this plan: "Stage 1" only). Sources: `docs/genting-views/roadside-by-kilometre.md` ("the list"), `docs/genting-views/survey-records.json`.

## Global Constraints

- The ground and everything a car can hit stay as they are. No change to `PROTOCOL`.
- Left alone until stage 2: the way down at KM 0.8-1.15, 2.75-3.0, 5.05-5.1, 6.35-6.5, 8.3-8.8, 10.7-10.9; today's wall wherever the real road has no divider; side roads; openings.
- Anchored concrete only at KM 2.90-3.04 (left) and KM 20.1-20.2 (right): smooth, anchor heads, no raised beams.
- No new material. At most 8 drawn meshes in a world cell, 9 where a cell already has that.
- At most 120,000 roadside triangles within 350 m. Plants within 95% of today's budget on every quality level. First download at most 12 MB. `climb-forest.bin` at most 1.3 MB. No other budget is raised.
- Everything looks like real material; no plain coloured boxes. No real logos or brand names.
- What is guessed is marked `assumed`. No emoji. Commit messages carry no Co-Authored-By line.
- Only tests that demand the invented things change, and only as named here. No other test is loosened.
- `side`: `1` = left going up / left of a loop driver, `-1` = right. The vector called `right` in road frames points to side `1`; take the side of an edge place as `railPosts` does: `out . right < 0 ? -1 : 1`.
- Route metres: climb `d`, loop `CLIMB_LENGTH + d`.
- Work only in the worktree of Task 1. The main folder has uncommitted work that is not ours.
- Run independent test files at the same time, at most four; generators one at a time. Anything over 2 minutes runs in the background.

## Review Focus

1. **A plain verge above a drop:** the car would stop at nothing visible. Expected: a steel rail stands there instead (Task 4).
2. **A very fast crash through a stone wall:** expected: nothing of the wall hangs in the gap, and it is whole again after mending (Task 4).
3. **Type changes in mid-road:** expected: each wall ends in a closed face; no gap over 0.5 m and no overlap between neighbours (Tasks 4, 5).
4. **Driving 250 m away or on Potato:** textured walls are not drawn there. Expected: the plain core stands in the same place, so nothing pops up (Tasks 4, 5).
5. **Steep loop ground where a grid is removed:** expected: rock covers it; no bare grass steeper than 52 degrees beside the road (Task 3).

## Files

| File | Responsibility |
| --- | --- |
| Create `components/game/environment/roadsideTable.ts` + `.test.mjs` | The table and its lookups. Plain data; lengths come from `climb.ts` and `route.ts` |
| Create `scripts/scenery/edges.mjs` + `.test.mjs` | Draws edge types along runs of places |
| Create `scripts/scenery/dividers.mjs` + `.test.mjs` | Draws divider types along the middle |
| Modify `scripts/climb/road.mjs` | Rail, kerb and wall only where the table says; exports the runs |
| Modify `scripts/scenery/roadside.mjs`, `climbRoadside.mjs`, `signs.mjs` | Slope faces, picture tiles, joining the new meshes |
| Modify `scripts/scenery/towns.mjs`, `scripts/climb/site.mjs` | Invented rows out, far shops behind trees |
| Modify `scripts/build-world-cells.mjs` | `Flat` cores, plain kerb colour, steel divider rail |
| Modify `scripts/scenery/hedge.mjs` | Hedges without shoots that stick out |
| Create `scripts/stage-check.mjs` | Colliders and road surface before and after |

---

### Task 1: A safe workplace and proof of today's state

**Files:** Create `scripts/stage-check.mjs`; commit the survey files, spec and this plan.

**Interfaces:** Produces `node --experimental-strip-types scripts/stage-check.mjs <cells folder> <out.json>`: a SHA-1 per cell for each of `Pavement`, `Terrain_0` and every `Col_*` node, over its positions and indices; with a third argument, an older JSON, it prints differences and exits 1 if there are any.

- [ ] **Step 1:** With superpowers:using-git-worktrees make worktree `genting-roadside` on branch `genting-roadside` from `development`; merge `origin/main` in it (a dry run was clean). This takes the place of merging it into `development`, whose folder has uncommitted work on the same files. Copy `docs/genting-views/`, the spec and this plan from the main folder and commit them: `docs: survey, design and plan for the real Genting roadside`. Do not touch the main folder.
- [ ] **Step 2:** Run each generator of the chain in Task 7, Step 1 once, untouched. Expected: `git status --short` lists no changed file. If one differs, stop and report it; do not commit it.
- [ ] **Step 3:** Write `stage-check.mjs`. Run it on `public/maps/genting/world/` into `tmp/stage1-before.json`, then again with that file as third argument. Expected: `0 differences`. Change one number in a copy of the JSON: expected exit 1, naming that cell.
- [ ] **Step 4:** Run all `scripts/**/*.test.mjs` and `components/game/**/*.test.mjs`, four files at a time; keep the result as `tmp/stage1-tests-before.txt`. Failures that exist already are listed there and reported. Also write down, per town and way, the approach share of `town-fronts.test.mjs` counted over mapped fronts only, without the `HIDDEN_SHOPS` of Task 6.
- [ ] **Step 5:** Commit `test: compare colliders and road surface between builds`.

### Task 2: The table

**Files:** Create `components/game/environment/roadsideTable.ts`, `roadsideTable.test.mjs`.

**Interfaces:** Produces

```ts
export type EdgeType = "rail" | "stone" | "hedge" | "parapet" | "stained" | "chevron" | "footway" | "verge";
export type DividerType = "concrete" | "stone" | "hedge" | "planter" | "strip" | "posts" | "rail" | "none";
export type KerbType = "yellow" | "white" | "plain" | "none";
export type SlopeType = "bank" | "low" | "tall" | "rock" | "anchored";
export type LampType = "twin" | "single" | "none";
export type Side = 1 | -1;
export type Row<T> = { from: number; to: number; side: Side; type: T; assumed?: true; source?: string }; // source: survey stop, e.g. "U7.50"
export const EDGES: readonly Row<EdgeType>[], KERBS: readonly Row<KerbType>[], SLOPES: readonly Row<SlopeType>[], LAMPS: readonly Row<LampType>[];
export const DIVIDERS: readonly Omit<Row<DividerType>, "side">[];
export const INNER: readonly { from: number; to: number; way: "up" | "down"; type: DividerType; assumed?: true }[];
/** Openings the survey saw, for stage 2. Not drawn. */
export const OPENINGS: readonly number[]; // 3357, 5796, 10300
/** The real type at a route metre. */
export function edgeAt(at: number, side: Side): EdgeType;       // likewise kerbTypeAt, slopeAt, lampAt
export function dividerAt(at: number): DividerType;             // climb only
export function innerAt(at: number, way: "up" | "down"): DividerType; // where land lies between the ways
/** What stage 1 draws: "today" where the look waits for stage 2. */
export function drawnEdge(at: number, side: Side): EdgeType | "today";
export function drawnKerb(at: number, side: Side): KerbType | "today";
export function drawnDivider(at: number, way?: "up" | "down"): DividerType | "today";
export const HELD: readonly (readonly [from: number, to: number])[];
```

**Data.** Each list holds `metre type` of a survey stop or of an in-between point of `checkClimb`/`checkLoop`, already placed on the road by its coordinates. Rows are made from it: each runs to the middle between its two stops, equal neighbours join, the first starts at 0 (loop: at `CLIMB_LENGTH`, 13,176.95), the last ends at the end. "Exact" rows cut into these. The header of the file names the survey, its date and its source. `*` = `assumed`.

- **Climb, left edge (outer, going up):** 96 stone, 357 verge, 606 stone, 1104 verge, 1602 stone, 2100 stone, 2598 stone, 3108 stone, 3600 stone, 4098 stone, 4596 stone, 5106 stone, 5592 stone, 6102 stone, 6600 verge, 7099 verge, 7303 rail, 7507 stone, 7699 stone, 7903 stone, 8101 hedge, 8299 hedge, 8497 verge, 8701 stone, 8905 verge, 9097 stone, 9307 verge*, 9799 verge, 10303 verge, 10557 stone, 10795 chevron, 11305 stone, 11809 stone, 12030 chevron, 12060 parapet, 12295 verge, 12552 rail, 12799 stone
- **Climb, right edge (outer, going down):** 96 rail, 294 chevron, 798 rail, 1296 parapet, 1530 rail, 1800 chevron, 2304 parapet, 2766 rail, 3300 rail, 3558 verge, 3798 rail*, 4296 parapet, 4800 stone, 5292 stone, 5553 verge, 5796 stone, 6060 rail, 6300 stone, 6798 rail, 7303 stone, 7501 stone, 7699 rail, 7897 verge, 8101 stone, 8305 verge, 8623 verge, 8701 stone, 8899 stone, 9103 stone, 9204 parapet, 9301 hedge, 9528 verge, 9799 hedge, 10041 rail, 10297 verge, 10530 stone, 10741 parapet, 11299 stone, 11803 stone, 12295 stone, 12805 rail
- **Climb, left kerb:** 96 white, 357 plain, 606 white, 1104 white, 1602 yellow, 2100 yellow, 2598 none, 3108 plain, 3600 none, 4098 none, 4596 yellow, 5106 none, 5592 none, 6102 none, 6600 plain, 7099 plain, 7303 none, 7507 none, 7699 none, 7903 yellow, 8101 white, 8299 none, 8497 yellow, 8701 none, 8905 none, 9097 none, 9307 plain, 9799 plain, 10303 plain, 10795 none, 11305 none, 11809 none, 12295 plain, 12799 none
- **Climb, right kerb:** 294 none, 7501 none, 7699 plain, 7897 none, 9799 none, 10297 plain, 10741 none
- **Divider:** 96 strip, 294 hedge, 606 concrete, 1353 concrete, 1602 concrete, 1800 concrete, 1845 posts, 2100 posts, 2304 planter, 2598 rail, 2766 strip, 3108 concrete, 3600 concrete, 3798 stone, 4098 hedge, 4296 hedge, 4596 concrete, 5106 strip, 5292 concrete, 5796 concrete, 5844 hedge, 6102 hedge, 6300 planter, 6600 strip, 6798 strip, 7099 stone, 7303 hedge, 8299 hedge, 8497 none, 9097 none, 9307 strip, 9799 concrete, 10053 posts, 10303 planter, 10557 concrete, 10795 rail, 11052 hedge. Exact rows: 300-500 none, 8,900-9,100 none, 11,300-11,600 none, 11,600-11,800 hedge, 11,800-12,560 none, 12,560-12,830 hedge*, 12,830-12,900 none, 12,900-`CLIMB_LENGTH` planter
- **Inner edges,** where `bandAt(d) > TWO_WALLS`: both ways have the divider's type, except (`INNER`) up 620-1,100 `stone`*, up 1,100-1,230 `stone`, up 1,230-1,416 `concrete`, down 620-1,416 `stone`; 2,450-2,682 up `rail`, down `stone`*; 3,698-3,912 up `rail`, down `stone`
- **Loop, left edge:** 13297 rail, 13496 rail, 13705 stained, 13894 verge, 14094 hedge, 14293 stone, 14503 hedge, 14691 parapet, 14889 stained, 15089 stone, 15288 chevron, 15488 stone, 15686 hedge, 15885 stone, 16085 verge*, 16283 verge*, 16482 hedge, 16680 stone, 16870 hedge, 17079 hedge, 17279 stone, 17477 footway, 17676 footway, 17866 verge, 18066 footway, 18275 parapet, 18465 footway, 18675 rail, 18790 parapet, 18875 rail, 19074 rail, 19267 footway, 19467 verge, 19675 stone, 19873 stone, 20072 rail, 20271 stone, 20460 stone, 20657 rail, 20857 stained, 21056 stone, 21255 rail, 21455 stained, 21653 parapet, 21853 stone, 22052 stained, 22251 rail, 22441 rail, 22650 stained, 22850 rail, 23049 rail. Exact: 15,300-15,440 rail*
- **Loop, right edge:** 13297 verge, 13496 stone, 13705 stone, 13894 stone, 14094 verge, 14293 stained, 14503 stained, 14691 hedge, 14889 hedge, 15089 stone, 15288 stone, 15488 stone, 15686 parapet, 15885 verge, 16085 verge, 16283 stone, 16482 rail, 16680 stone, 16870 stone, 17079 hedge, 17279 hedge, 17477 stone, 17676 verge, 17866 hedge, 18066 stone, 18275 stone, 18465 parapet, 18675 hedge, 18875 stone, 19074 stone, 19267 verge, 19467 verge, 19675 stone, 19873 rail, 20072 verge*, 20271 rail, 20460 verge, 20657 stone, 20857 stone, 21056 stone, 21255 parapet, 21455 hedge, 21653 parapet, 21853 stone, 22052 stone, 22251 verge, 22441 verge, 22650 stone, 22850 hedge, 23049 stone. Exact: 14,300-14,330 stone*, 14,330-14,400 rail*
- **Loop, left kerb:** 13705 none, 13894 plain, 14094 none, 16283 none, 16482 plain, 16680 none, 16870 yellow, 17079 none, 17279 none, 17477 yellow, 17676 yellow, 17866 plain, 18066 yellow, 18275 none, 18465 yellow, 18675 none, 19074 none, 19267 yellow, 19467 yellow, 19675 yellow, 19873 none
- **Loop, right kerb:** 17866 none, 18066 plain, 18275 none, 19267 none, 19467 yellow, 19675 none, 20271 none, 20460 yellow, 20657 none, 22052 none, 22251 yellow, 22441 yellow, 22650 none, 22850 none, 23049 yellow
- **Slopes:** `bank` everywhere except these exact rows. All but the anchored ones are `assumed`: the type was seen, the ends are guessed. Left: 1,980-2,220 rock, 2,900-3,040 anchored, 7,950-8,050 tall, 20,960-21,150 rock, 21,760-21,950 rock. Right: 14,600-14,780 rock, 20,100-20,200 anchored, 20,760-20,950 rock, 22,160-22,540 tall
- **Lamps:** climb `twin`, but `single` where the divider is `none`; loop `single`. All `assumed` except within 100 m of a stop that records a lamp. Recorded only: stage 1 moves no lamp
- **HELD:** 800-1,150, 2,750-3,000, 5,050-5,100, 6,350-6,500, 8,300-8,800, 10,700-10,900

`drawnEdge` and `drawnKerb` give "today" on side -1 inside HELD. `drawnDivider` gives "today" inside HELD and where the type is `none` or `posts`.

- [ ] **Step 1: Failing tests**

```js
test('every metre has one row of each kind, without overlap', () => {
  for (const [rows, from, to] of [[EDGES, 0, ROUTE_LENGTH], [KERBS, 0, ROUTE_LENGTH], [SLOPES, 0, ROUTE_LENGTH], [LAMPS, 0, ROUTE_LENGTH]]) for (const side of [1, -1]) {
    const own = rows.filter(r => r.side === side).sort((a, b) => a.from - b.from);
    assert.equal(own[0].from, from); assert.equal(own.at(-1).to, to);
    own.slice(1).forEach((r, i) => assert.equal(r.from, own[i].to));
  }
  assert.equal(DIVIDERS[0].from, 0); assert.equal(DIVIDERS.at(-1).to, CLIMB_LENGTH);
  DIVIDERS.slice(1).forEach((r, i) => assert.equal(r.from, DIVIDERS[i].to));
});
test('a type runs to the middle between two stops', () => {
  assert.equal(edgeAt((7099 + 7303) / 2 - 1, 1), 'verge'); assert.equal(edgeAt((7099 + 7303) / 2 + 1, 1), 'rail');
});
test('anchored concrete stands at the two real places only', () => {
  assert.deepEqual(SLOPES.filter(r => r.type === 'anchored').map(r => [r.side, r.from, r.to]), [[1, 2900, 3040], [-1, 20100, 20200]]);
});
test('stage 1 leaves the places of stage 2 as they are', () => {
  for (const [from, to] of HELD) for (let d = from + 1; d < to; d += 5) { assert.equal(drawnDivider(d), 'today'); assert.equal(drawnEdge(d, -1), 'today'); assert.notEqual(drawnEdge(d, 1), 'today'); }
  for (const d of [400, 1900, 2100, 9000, 10053, 11400, 11900, 12100, 12300]) assert.equal(drawnDivider(d), 'today');
});
test('the survey is in the table', () => {
  assert.equal(drawnDivider(7700), 'hedge'); assert.equal(drawnDivider(4200), 'hedge'); assert.equal(edgeAt(17500, 1), 'footway');
  assert.equal(innerAt(1200, 'up'), 'stone'); assert.equal(kerbTypeAt(17500, 1), 'yellow'); assert.equal(edgeAt(15250, 1), 'chevron');
  assert.equal(edgeAt(12552, 1), 'rail'); assert.equal(edgeAt(6060, -1), 'rail'); assert.equal(edgeAt(9528, -1), 'verge'); assert.equal(edgeAt(15350, 1), 'rail');
  assert.equal(drawnDivider(10557), 'concrete'); assert.equal(drawnDivider(11100), 'hedge'); assert.equal(innerAt(3800, 'up'), 'rail');
});
test('what is guessed is marked', () => {
  for (const r of SLOPES) if (!['bank', 'anchored'].includes(r.type)) assert.equal(r.assumed, true);
});
```

- [ ] **Step 2:** `node --experimental-strip-types --test components/game/environment/roadsideTable.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Write the module. Adjacent rows must share the same number at their border; `CLIMB_LENGTH`, `ROUTE_LENGTH` and `bandAt` are imported, never typed as numbers.
- [ ] **Step 4:** Same command. Expected: PASS. **Step 5:** Commit `feat(game): a table of what stands beside the real road`.

### Task 3: Real slopes instead of concrete grids

**Files:** Modify `scripts/scenery/signs.mjs:152-163,238-245`, `roadside.mjs:80-222,509,657-719`, `climbRoadside.mjs:49-64,144-153`, `scripts/climb/site.mjs:153-167` (`slopeLookup`); Test `roadside.test.mjs:148-165`, `climbRoadside.test.mjs:202-208,267-325`, `climb-forest.test.mjs`.

**Interfaces:**
- Consumes `slopeAt`, `SLOPES`.
- Produces slope nodes with `face: 'low' | 'tall' | 'rock' | 'anchored'` beside `toe, out, base, hill, fill, rows, d`; `rows` stays (0 except on `anchored`), because the signs read it. Each node also has `cover`, the metres behind the toe that the built face reaches (`low` 0.2, `tall` 2.5, `rock` to its top edge, `anchored` `rows * GRID.run + 0.2`): `slopeLookup` returns `behind = back - cover` and looks as far as `cover` plus the turf; `plantStop` uses `cover + 0.5`. `planSlopes(course, road, { typeAt: (side, d) => SlopeType, free })` replaces `mapped` and `limit`. Roadside picture tiles `leaves`, `rubble`, `rock` (248 x 248) replace `cell0`-`cell3`.

What is built for each type:

| Type | Built |
| --- | --- |
| `bank` | Nothing: the ground and its plants show. On the loop, where the ground within 8 m behind the toe is steeper than 52 degrees: a `rock` face |
| `low` | Today's low wall, drain and turf |
| `tall` | Two walls of `rubble`, 1.5 m each, 1 m apart, turf on the step and above |
| `rock` | Where the ground is steeper than 40 degrees: a face 0.15 m in front of the ground that follows it up to where it is flatter, at most 12 m high, tile `rock`, uneven by up to 0.25 m by a hash of its place |
| `anchored` | A flat face from a 0.9 m foot wall, at the slope of today's rows (`GRID.rise / GRID.run`), tile `concrete`; anchor heads 0.3 m square and 0.06 m proud, every 2.4 m along and 1.62 m up; turf from its top to the hill |

For `rock` and `tall` rows `planToes` and `fitRows` are not used, because the ground there often falls first and rises only 14 to 30 m from the toe. A `rock` face starts at the first place within 30 m of the wall foot where the ground rises steeper than 40 degrees; where there is none, a `low` wall stands at the foot. `tall` has its two walls only where the ground at the foot is at most 1 m below the road; elsewhere it is one wall of 1.5 m with a closed back.

The other run rules stay: taper at both ends, at least 12 nodes, clear of roads and buildings. A `rock` face that replaces a grid on steep loop ground has no least length.

- [ ] **Step 1: Failing tests.** In both test files replace the demands for grids:

```js
test('no raised beams are left, and anchored faces stand at the two real places', () => {
  for (const tile of ['cell0', 'cell1', 'cell2', 'cell3']) assert.equal(atlas.uv[tile], undefined);
  const anchored = allSlopes.flatMap(s => s.nodes).filter(n => n.face === 'anchored').map(n => n.route);
  assert.ok(anchored.every(d => d >= 2895 && d <= 3045 || d >= 20095 && d <= 20205));
  assert.ok(anchored.some(d => d < 3045) && anchored.some(d => d > 20095));
});
test('steep ground beside the loop is covered by rock', () => {
  // Every 5 m, both sides, from WALL_FOOT to WALL_FOOT + 8 m, outside buildings and other roads.
  assert.deepEqual(bareSteepPlaces(52), []);
});
```

Add `test('every rock, tall and anchored row is built over at least 70% of its length')`, naming shorter ones with their reason in the test, and in `climb-forest.test.mjs` `test('no plant stands within the cover of a slope')` (green after Task 7). `node.route` is the route metre. `bareSteepPlaces(limit)` lives in `roadside.test.mjs` and lists places steeper than `limit` that no slope covers; list those bare before this change in a comment with their number, and allow only them. Delete the test for fields of eight bays and all of `climbRoadside.test.mjs:269` (both counts). In the test at 202-208 every node keeps the least distance from the road, and the rule that a third stands at the wall foot counts only `low`, `tall` and `anchored`. Also, in "cut slopes start below ground" drop the line that demands the bank at KM 13.28-13.72 and change `rows >= 1` to `rows >= 0`. All other checks there stay (foot near ground, joins the hill, clear of roads).
- [ ] **Step 2:** Run both files at the same time. Expected: FAIL on `cell0` and on `face`.
- [ ] **Step 3:** Move the drawings of `leaves` and `rubble` into constants that both pictures use; draw `rock` as grey to rust-brown stone with cracks and moss, with edges that repeat. Remove `cell`, `planGridZones`, `RETAINING`, `isMapped`, and the beam code. `zones` for the falling-rock signs becomes the `rock` and `anchored` rows with their `rows` set to 3, for climb and loop alike. Keep `buildWalls` (the relief between stacked legs).
- [ ] **Step 4:** Run both files and `scripts/scenery/papanSuhu.test.mjs`, `toll.test.mjs`. Expected: PASS; atlas height at most 3,072; `rockFall` sign still there. **Step 5:** Commit `feat(game): real slopes instead of concrete grids`.

### Task 4: Edges and kerbs

**Files:** Create `scripts/scenery/edges.mjs`, `edges.test.mjs`; Modify `scripts/climb/road.mjs:332,360-384,572-583,702-704`, `roadside.mjs:726-745`, `climbRoadside.mjs:220-231`, `scripts/build-world-cells.mjs:26,140-147`, `scripts/scenery/hedge.mjs:53`; Test `scripts/climb/road.test.mjs`, `climbRoadside.test.mjs`, `roadside.test.mjs` (post counts), `scripts/world-cells.test.mjs:53,183-204`, `hedge.test.mjs`.

**Interfaces:**
- Consumes `drawnEdge`, `drawnKerb`; `putHedge(mesh, line, level, { low, seed })`, which gets an option `sprigs = true`; edges and dividers pass `false`, or shoots stick out 0.1 m over the road; `Mesh` with `quad`, `box`, `data()`.
- Produces in `road.mjs`: `edgeTypeOf(place, heightAt): EdgeType | 'today'`, stored by `buildRoads` as `place.edge` on every place before any strip is laid, and `edgeRuns(ground): { type: EdgeType, road: 'climb' | 'loop', side: 1 | -1, closed: boolean, places: { x, y, z, ox, oz, d, rail, ledge }[] }[]`. Neighbouring runs share their border place. `rail` is the distance of the barrier from the pavement's edge, taken from the same code that places `CollisionRail`. `edgeRuns` runs `buildRoads(ground)` first. `hasRail` reads `place.edge` and throws when it is missing, so callers of `railPosts()` build the roads before; add that call to `roadside.mjs` and to the tests where it is not made.
- Produces in `edges.mjs`: `buildEdges(mesh, flat, runs)` with `mesh` in the roadside picture and `flat` a `{ positions, normals, indices, colors }` collector.

Rules:

- `edgeTypeOf` gives "today" for every road other than climb and loop, for hedges and lawns that exist, tunnels, ways into buildings, and where `mix` blends in a road other than these two. `verge` becomes `rail` where the ground 2, 4, 8 or 13 m behind the barrier lies 3 m or more below the road, the distances and limit of `findBreak.ts` and `rule.ts` (a level shelf hides drops from a nearer look). Rails less than 20 m apart join; none is shorter than 12 m.
- `hasRail` is true only for `rail` and "today"; rail posts follow from that. `CollisionRail` keeps its line of code.
- Walls stand with their front 0.02 m behind the barrier and are at most 0.36 m thick, so that kilometre posts, signs and lamps behind stay free. Foot: 0.15 m below the ledge.

| Type | Look (height above the road) |
| --- | --- |
| `stone` | `rubble`, 0.6 m, top in `rubble` |
| `hedge` | `rubble` 0.5 m, hedge on it up to 1.2 m, half width 0.17 m |
| `parapet`, `stained` | `concrete`, 0.95 m, sloped front; stained: brown-orange streaks by vertex colour |
| `chevron` | The same, yellow with black bands leaning 45 degrees, pointing the way the bend turns |
| `footway` | Paving in `concrete` from kerb to ledge, `rubble` parapet 0.9 m at the barrier. Narrower than the real 2 m footway, because cars must stop where they stop today |
| `verge` | `turf` from the kerb to the ledge, 0.02 m above the shoulder, no wall |

- Pieces are at most 1.5 m long and have a cut at 0.12 m above the road, so that the breaking rule takes everything above it. A run ends in a closed face.
- `flat` gets a core of three faces (front, top, back) 0.04 m inside the textured wall, in pieces of at most 1.5 m and with the same cut at 0.12 m, or parts of it stay hanging after a crash, in the average colour of its tile (`stone [0.20, 0.19, 0.16]`, `hedge [0.06, 0.11, 0.035]`, `concrete WEATHERED`, chevron `[0.55, 0.36, 0.03]`: never exactly `Hazard yellow`, by which a test finds the rumble strips).
- Kerbs: `yellow` and `white` as today, `plain` in a new mesh `KerbPlain` (colour of `Concrete`, no dark blocks), `none` draws nothing. "today" keeps the rule by road and distance. Kerbs of small roads do not change.

- [ ] **Step 1: Failing tests** in `edges.test.mjs` and `road.test.mjs`:

```js
test('every metre of both roads has an edge that a driver can see', () => { /* walk edgeRuns() + railPosts(): for each outline place on climb and loop outside tunnels and ways in */
  assert.ok(covered(place), `${place.road} ${place.d}`); assert.ok(gapTo(next) < 0.5 && overlapWith(next) < 0.5); });
test('no verge lies above a drop', () => { for (const run of edgeRuns()) if (run.type === 'verge') for (const p of run.places) for (const o of [2, 4, 8, 13]) assert.ok(p.y - groundBehind(p, o) < 3); });
test('walls stand behind the barrier and before the posts', () => { for (const [off] of wallPoints()) assert.ok(off >= 0.66 && off <= 1.04); });
test('the core lies inside the textured wall', () => { for (const p of corePoints()) assert.ok(insideWall(p, 0.03)); });
test('every wall is closed at both ends', () => assert.equal(openEdges(shellAbove(0.12)).length, 0));
test('the barrier is the same as before', () => assert.equal(sha1(roads.CollisionRail), BARRIER_SHA)); // from the code before this task
```

And in `components/game/breakaway/breakaway.test.mjs` (or the existing test file of `cut.ts`): a 20 m stone edge cut with `gapLine` and `DRAWN` leaves, in `Mat_Roadside` and in `Flat`, no triangle with a corner higher than 0.15 m that lies more than 1.5 m inside both ends of the gap and within 0.8 m of the line; the pieces carry the `Mat_Roadside` material; `mend()` gives back the whole index.
- [ ] **Step 2:** Run them. Expected: FAIL, `edgeRuns` missing.
- [ ] **Step 3:** Implement. Joining: `buildRouteRoadside` adds meshes `Edges` (walls and hedges) and `EdgeGround` (paving and turf), both with `onRoad: true`, or the cell builder drops what lies within 0.3 m of the road, and returns `flat`, which `build-world-cells.mjs` distributes to `Flat`.
- [ ] **Step 4:** Change the tests that demand rails everywhere, to these exact demands: posts only where `hasRail`, count within 120 of `length of rail and "today" edges / 9`; no gap over 30 m *inside* a rail run; kerb colours as the table says at 40 places; in `world-cells.test.mjs` `PARTS` gets `KerbPlain: 'Concrete'` and `KERBS` no `plain`, the triangles of `flat` join the expected ones with an entry in `KERBS` for each core colour, and the share of yellow by distance from the toll (197-204) gives way to the table's kerbs. "Nothing stands or hangs within 0.4 m of either pavement" leaves out `EdgeGround` by name; a new test demands that it lies outside the pavement and at most 0.03 m above the shoulder. Run edges, road, roadside, climbRoadside, hedge and breakaway tests, four at a time. Expected: PASS.
- [ ] **Step 5:** Commit `feat(game): stone walls, hedges, parapets and verges along the real road`.

### Task 5: Dividers

**Files:** Create `scripts/scenery/dividers.mjs`, `dividers.test.mjs`; Modify `scripts/climb/road.mjs:394-428`, `climbRoadside.mjs:155-166,220-231`, `scripts/build-climb-forest.mjs:126-160`; Test `road.test.mjs` (wall test), `world-cells.test.mjs`, `climb-forest.test.mjs`.

**Interfaces:**
- Consumes `drawnDivider`, `buildEdges`' `flat` collector, `putHedge`, `putTwinLamp`.
- Produces in `road.mjs`: `wallRuns(): { way: 'up' | 'down', type: DividerType | 'today', from: number, to: number }[]` over the pieces `buildWall` builds (toll piece and the hidden kerb round the guardhouse left out); `buildDividers(mesh, flat, runs)` in `dividers.mjs`; a mesh `MedianRail` in `road.mjs` for the steel of type `rail`, which `build-world-cells.mjs` sends to `Mat_Galvanized steel` beside `roads.Rail` (entry in `PARTS` of `world-cells.test.mjs`). The mesh `Dividers` has `onRoad: true`, or the cell builder drops it; the 0.4 m test leaves it out by name.

Rules:

- `buildWall` leaves out the drawn shape where the type is not `concrete` or "today", and never the solid one. Pieces split at the table's borders only for drawing; `CollisionMedian` keeps today's pieces and stays byte-equal.
- All of it lies within 0.3 m of the wall's middle and below 1.4 m, the solid part:

| Type | Look |
| --- | --- |
| `stone` | `rubble`, 0.56 m wide, 0.85 m high |
| `hedge` | `rubble` 0.56 m wide and 0.5 m high, clipped hedge on it up to 1.3 m, half width 0.27 m |
| `planter` | `rubble` 0.45 m high, uneven low shrubs up to 0.8 m |
| `strip` | Kerb blocks 0.15 m high, `turf` between, shrubs up to 0.8 m so the solid part can be seen |
| `rail` | Steel rail on both faces of one row of posts, 0.75 m high, in `MedianRail`; the posts in tile `metal` |

- Every end, also at a gap or beside "today", is a closed face. Cores in `flat` as in Task 4, here in pieces of up to 6 m, because dividers never break.
- Lamps do not move. `putTwinLamp` gets `low`, the metres its pole goes on below today's foot at 0.6 m: 0.1 for `hedge`, 0.15 for `planter`, 0.45 for `strip` and `rail`, 0 else. Arms, heads and `mesh.lamps` stay as they are, with a test. In the twin lamp test `up > 0.3` becomes `up > 0.1` at `strip` and `rail` only.
- Forest: with a `hedge` or `strip` wall beside it, bushes between the ways keep 0.3 m more from that wall. `betweenWays` itself does not change.

- [ ] **Step 1: Failing tests**

```js
test('the solid wall is the same as before', () => assert.equal(sha1(roads.CollisionMedian), MEDIAN_SHA));
test('dividers stay inside the solid wall', () => { for (const { across, up } of dividerPoints()) { assert.ok(Math.abs(across) <= 0.301); assert.ok(up <= 1.4); } });
test('the solid wall is never invisible', () => { for (let d = WALL.from + 2; d < WALL.to - 2; d += 2) if (isBuiltHere(d)) assert.ok(highestDrawnAt(d, 'up') >= 0.6, `${d}`); });
test('stone and leaves reach the cells', () => { /* build one cell at KM 7.7 */ assert.ok(leafTriangles > 200 && rubbleTriangles > 100); });
test('neighbouring types meet without a gap', () => assert.deepEqual(gapsOver(0.5), []));
```

In `highestDrawnAt` lamps do not count; at `rail` 0.6 m is the top of the steel.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. In `road.test.mjs` the wall test checks `Median*` only where the type is `concrete` or "today", and `CollisionMedian` everywhere as before.
- [ ] **Step 4:** Run dividers, road, climbRoadside, hedge tests. Expected: PASS. **Step 5:** Commit `feat(game): the real dividers between the two ways`.

### Task 6: No invented shops

**Files:** Modify `scripts/scenery/towns.mjs:159-162,202-236`, `scripts/climb/site.mjs:221-231`, `public/models/CREDITS.md:67,96`; Test `towns.test.mjs:111-112,127-138,163-176`, `town-fronts.test.mjs`.

**Interfaces:** Produces `HIDDEN_SHOPS` in `towns.mjs`: `new Set([492076986, 492076987, 492076988, 492076990, 492076991])`, the mapped shops on Jalan Jati 1, 57 to 82 m from the road and hidden behind trees in reality.

- [ ] **Step 1: Failing tests**

```js
test('every building of the towns is a mapped one', () => { assert.deepEqual(buildings.filter(b => !b.mapped), []); assert.equal(buildings.length, 283); });
test('the shops that the real road does not show are left behind trees', () => assert.equal(townFronts(buildings.filter(b => HIDDEN_SHOPS.has(b.id)), heightAt).length, 0));
```

- [ ] **Step 2:** Run `towns.test.mjs`. Expected: FAIL with 29 rows.
- [ ] **Step 3:** Remove `ROWS`, its loop, the two boards only rows used (`restoran`, `kedai`) and code nobody uses any more. `townFronts` skips `HIDDEN_SHOPS`. Mapped buildings do not move: they are placed before the rows today.
- [ ] **Step 4:** Tests: the row test goes; `forecourts.length >= 100` becomes `>= 88` (the 29 of the rows are gone, the 88 of mapped buildings stay); the boards list becomes `['hotel', 'dewan', 'minyak', 'polis']`; the count of shops between KM 7 and 9 stays `>= 15` (22 are left without the hidden ones). In `town-fronts.test.mjs` leave `HIDDEN_SHOPS` out of `roadside` and drop the case of Genting Sempah: no mapped front there faces the road. For Gohtong Jaya `fewest` is the lower of the two printed numbers (19 was measured going up). The 10% limit stays. The share limit of 74% was met only because of the invented rows; a trial without them gave 70% going up. It becomes the share of the same mapped fronts before the change, from Task 1, so that none is hidden more than today. This file runs in Task 7.
- [ ] **Step 5:** Run `towns.test.mjs`: PASS. Correct both lines in CREDITS.md. Commit `feat(game): no invented shop rows at Genting Sempah and Gohtong Jaya`.

### Task 7: Rebuild the world and prove the limits

**Files:** Modify the generated files, `scripts/build-climb-forest.mjs`, `scripts/town-fronts.test.mjs`, `components/game/graphics/Forest.tsx`, `nightLights.ts`, `Sky.tsx` (`?v=`), `scripts/climb-forest.test.mjs:30`, `components/game/README.md:72`.

- [ ] **Step 1:** Run in this order, each `node --experimental-strip-types scripts/<name>.mjs`: `build-billboards`, `build-plants` (again when it says so), `build-climb-forest`, `build-world-cells`, `build-cable-cars` (repeat climb-forest and this until neither changes), `build-ridgelines`, `build-lamps`, `build-skyline`. Then the whole chain again: expected, the second round changes no file.
   Then add to `town-fronts.test.mjs`: from every 25 m between KM 7.5 and 8.3, both ways, at most a quarter of the sight lines to `HIDDEN_SHOPS` are free. When more are, plant a row of tall trees between them and the road in `build-climb-forest.mjs`, within the limits, and run the chain again.
- [ ] **Step 2:** `stage-check.mjs public/maps/genting/world/ tmp/stage1-after.json tmp/stage1-before.json`. Expected: `0 differences`. Any difference is a fault of this stage; find it, do not accept it.
- [ ] **Step 3:** `git diff --stat`: explain in the commit message each changed file that lies outside Tasks 2-6. `environment/cableCarLines.mjs` and `billboardPlaces.mjs` should not change.
- [ ] **Step 4:** Set the forest's file limit to 1.3 MB. Run all tests, four files at a time, in the background; compare with `tmp/stage1-tests-before.txt`. Expected: no new failure. When a limit is broken (8/9 meshes, 120,000 triangles, 95% of plants, download), make walls and hedges cheaper, first fewer hedge faces; do not raise it.
- [ ] **Step 5:** Raise by one each `?v=` whose file changed. Correct the README line on slopes: steeper ground gets rock, and edges come from `roadsideTable.ts`. Commit `feat(game): the world rebuilt with the real roadside`.

### Task 8: Look at it

**Files:** Modify `docs/genting-views/roadside-by-kilometre.md` (new column "Stage 1"), `docs/genting-views/from-above/`, `public/models/CREDITS.md`.

- [ ] **Step 1:** Start the game and take one picture per kilometre from the driving camera at the survey's stop, both ways, by day and by night. Look at each beside the stop's notes. Look for: double walls, floating feet, walls across mouths of roads or lay-bys, lamp posts beside their stone, hedges that flicker.
- [ ] **Step 2:** Look at KM 7.7 and 20.1 on Potato and on High, from 300 m away to close by: no wall pops up. Compare frame time at KM 7.7 and 17.3 with `development`: not clearly worse.
- [ ] **Step 3:** Fix what is wrong, with a test where one can catch it; repeat Task 7 for what changed.
- [ ] **Step 4:** Fill the new column with "fits", "partly (why)" or "stage 2/3/4". List all `assumed` rows in CREDITS.md. Draw the from-above pictures again. Commit `docs: what the real roadside looks like now`.
- [ ] **Step 5:** The owner drives it. Merging and releasing wait for their word.

## Calls made in this plan

1. Footways are about 1 m wide, not 2 to 3 m, because the barrier may not move.
2. A verge above a drop gets a steel rail, so nobody stops at something invisible.
3. At the six waiting places only the way down and the divider wait; the left edge and the slopes going up are built now.
4. A strip gets low shrubs even where the real one is bare, because it is solid.
5. Crash sound stays the same for stone as for steel.
6. Lamps stay where they are. Moving them to the roadside where the middle has no wall comes with those stretches in stage 2.
7. In Gohtong Jaya the test for visible shop fronts is measured against today's mapped shops, because the invented ones lifted its average.
8. Rock and tall walls stand where the survey saw them, but their ends are guessed and marked so.
