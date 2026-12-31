# Car Classes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every car and setup has points and a class (S, A, B, C), time attacks can be Open or for one class, and each class has its own leaderboard.

**Architecture:** One small table of points beside the catalogue is shared by the game and the room server; a test proves it against a formula over the physics figures. Car and setup ("a ride") are sent when a race is joined and stored with the race. The server keeps the best time per ride and works out the class lists in memory.

**Tech Stack:** TypeScript and `.mjs` run with `node --experimental-strip-types`, node:test, React 19 / Next.js, zustand, three.js, Rapier, Cloudflare Durable Objects with SQLite.

**Spec:** `docs/superpowers/specs/2027-01-01-car-classes-design.md`

## Global Constraints

- Work in a new worktree `.claude/worktrees/car-classes`, branch `car-classes`, from `development`. The main checkout has somebody else's uncommitted work, also in `garage/cars.ts`: never touch, stage or stash it. Do not touch the other worktrees or servers that already run.
- Commit on `car-classes` only. No `Co-Authored-By` line. Never push, merge or deploy: the user does or orders that.
- Read the guide in `node_modules/next/dist/docs/` before writing code that uses a Next.js API.
- **How cars drive does not change.** No edit under `components/game/physics/` except new files.
- `PROTOCOL` stays. Every new message field is optional. The server is deployed before the website.
- The room server may not import Three.js or a physics file, also not through another file.
- Old results stay in Open, without class, setup or mode. Nothing is guessed.
- Classes exist for the kind `time` only. Drift, Kelam Kabut, tandem and the yellow car have none.
- The class is always written as a letter. Colour never replaces it. No emoji anywhere.
- Every control has hover, focus, pressed and disabled states, is at least 24 x 24 px, and works by touch, keyboard and controller, as the present menus do.
- Slow commands: run independent test files side by side, at most six at once.

**Test command** (called `T <files>` below): `node --experimental-strip-types --test <files>`
**Type check** (called `TYPES`): `node node_modules/typescript/bin/tsc --noEmit` in the root, and `npx tsc --noEmit` in `realtime/`

## Review Focus

1. The connection drops during a same-class race and the player comes back: they keep their seat, ride and class (Task 4).
2. The player presses Join in the last second and the server has already closed the entry: they are not left in a different car with no word about it (Task 7).
3. A friend on an old page is in the room when a same-class race starts: they are told to reload, and the race does not wait for more than the usual 15 s (Task 4).
4. Someone changes setup in the workshop between joining and Go: the race is driven and counted with the ride they joined with (Task 7).
5. A server that is rolled back and then updated again: blocked and removed players do not come back into the class lists (Task 5).

## Files

| File | Responsibility |
|---|---|
| `components/game/garage/carClass.ts` (new) | Points table, class limits, `Ride`, and everything asked about them. No physics imports |
| `components/game/physics/carPoints.ts` (new) | The formula over the physics figures. Used by tests and scripts only |
| `components/game/physics/classDriver.mjs`, `scripts/class-times.mjs`, `components/game/physics/classTimes.recorded.json` (new) | The timing driver, its command, and its results |
| `components/game/garage/fitCar.ts` | `fitRide` |
| `components/game/multiplayer/raceMessages.ts`, `scoreMessages.ts`, `protocol.ts` | New fields and their parsers |
| `realtime/raceRules.ts`, `roomRules.ts`, `worker.ts` | Entry by class, ride and mode of each entrant |
| `realtime/scoreBook.ts` | Best time per ride, class lists |
| `components/game/race/*`, `ui/stage.ts` | Choosing, starting, joining, result card |
| `components/game/scores/*` | Class switch, rows, result words |
| `components/game/garage/Garage.tsx`, `CarScreen.tsx` | Points beside cars and setups |

---

### Task 1: Measured times, the formula and the final table

**Files:** Create `physics/classDriver.mjs`, `physics/carPoints.ts`, `physics/classTimes.recorded.json` (all in `components/game/`), `scripts/class-times.mjs`, `components/game/physics/carPoints.test.mjs`

**Interfaces:**
- Consumes: `car`, `course`, `dt` from `physics/climbDriver.mjs`; `drivingFrame` from `environment/route.ts`
- Produces: `STRETCHES = [[1000, 4000], [8250, 11250], [11250, 8250]]`; `bestTime(ride, stretch): Promise<{ seconds: number; profile: number[] }>`; `powerOf(ride): number` (PS per tonne at the wheels); `gripOf(ride): number`; `formulaPoints(ride): number` (whole number); `FIT = { scale, base, power, grip }`

- [ ] **Step 1: Make the worktree** from `development`, as the other worktrees were made (`node_modules` is a junction to the main one). Copy the spec and this plan into it and commit them: `docs(game): design and plan for car classes`. Run the present game and realtime tests once, in parts side by side, and write down any that already fail.

- [ ] **Step 2: Write the driver.** Same line, controls and car as `climbDriver.mjs`, in Sport on a dry road from a standstill. The pace is a speed profile, one value per 5 m, made from the bends ahead with a sideways limit and a braking limit. How it finds a ride's best:
  1. Begin above what any car can hold (sideways 13 m/s2, braking 8 m/s2).
  2. If the car is more than 5 m from the line, leans below `up.y` 0.7, or stands still for 5 s at metre `d`: lower the profile by 6% from 100 m before `d` to `d`, and try again.
  3. The first complete run is the answer. After 60 tries, fail and name the ride and the metre.

- [ ] **Step 3: Write `scripts/class-times.mjs`.** It shares the 45 combinations out over at most eight child processes and prints each as it finishes. `--record` searches and writes seconds and profile of each into the recorded file. Without it, each recorded profile is driven once, and a line is printed for every ride whose total differs from the record by more than 1%, whose formula time is more than 5% off, or whose measured time belongs to another class. It always exits 0 unless a run cannot finish.

- [ ] **Step 4: Record.** Run `node --experimental-strip-types scripts/class-times.mjs --record` in the background: the search may take several minutes.
  Expected: 45 of 45 finish. If one does not, repair the driver, not the car.

- [ ] **Step 5: Write the formula test**

```js
test('power and grip come from the physics figures', () => {
  near(powerOf({ car: 'axia', setup: 'stock' }), 63, 1);
  near(powerOf({ car: 'civic', setup: 'modded' }), 198, 1);
  near(powerOf({ car: 's15', setup: 'drift' }), 270, 1);
  near(gripOf({ car: 's70', setup: 'modded' }), 1.51, 0.01);
  near(gripOf({ car: 's15', setup: 'drift' }), 0.94, 0.001);
});
test('the formula agrees with the recorded times', () => {
  // Fitting again to the record gives the same numbers.
  for (const key of ['base', 'power', 'grip']) near(fitTo(recorded)[key], FIT[key], 0.001);
  assert.equal(Math.max(...RIDES.map(formulaPoints)), 891);
});
```

`near(a, b, by)` is a helper in the test. `fitTo(recorded)` is exported by `classDriver.mjs`: least squares of ln(sum of the three times) on 1, ln(power) and ln(grip).

- [ ] **Step 6: Implement `carPoints.ts`** by the spec's definitions of power and grip: `predicted = exp(base + power * ln(powerOf) + grip * ln(gripOf))`, `points = round(1000 * (scale / predicted) ** 2)`. Choose `scale` so that the best ride has 891 points. Run `T components/game/physics/carPoints.test.mjs`. Expected: PASS.

- [ ] **Step 7: Set the limits** in the widest gaps near 800, 700 and 570, in whole tens. If a class has one car model only, move the nearest limit; if that does not help, use three classes.

- [ ] **Step 8: Commit**, then **STOP. Show the user** the table: ride, three times, formula time, difference, points, class, with every ride marked that is over 5% off or measured in another class. Go on only when the user agrees. The numbers in the tasks below are today's; replace them by the agreed ones.

---

### Task 2: Points and classes for game and server

**Files:** Create `components/game/garage/carClass.ts`, `components/game/garage/carClass.test.mjs`. Modify `components/game/garage/fitCar.ts`

**Interfaces:**
- Consumes: `formulaPoints` (tests only); `SETUPS`, `CarId`, `SetupId`, `Build`, `isCar` from `catalog.ts`
- Produces:

```ts
export type Ride = { car: CarId; setup: SetupId };
export const CLASSES = ["S", "A", "B", "C"] as const;
export type CarClass = (typeof CLASSES)[number];
export const POINTS: { [car in CarId]: Record<Setups[car], number> };
export const LEAST: Record<CarClass, number>;            // { S: 800, A: 700, B: 570, C: 0 }
export const RIDES: readonly Ride[];                     // cars in the order of SETUPS
export const pointsOf: (ride: Ride) => number;
export const classOf: (ride: Ride) => CarClass;
export const isClass: (value: unknown) => value is CarClass;
export const readRide: (car: unknown, setup: unknown) => Ride | null;
export const ridesIn: (cls: CarClass | null) => Ride[];  // null: all
export const nearestRide: (ride: Ride, cls: CarClass | null) => Ride;
export const rideOf: (build: Build) => Ride;
export const rideText: (ride: Ride) => string;           // "A 720"
// fitCar.ts
export function fitRide(ride: Ride): boolean;            // whether anything changed
```

- [ ] **Step 1: Write the tests**

```js
test('the table is what the formula gives', () => {
  for (const ride of RIDES) assert.equal(pointsOf(ride), formulaPoints(ride), `${ride.car} ${ride.setup}: write ${formulaPoints(ride)} in carClass.ts`);
  assert.equal(RIDES.length, 15);
});
test('a class begins at its least points', () => {
  assert.equal(classOf({ car: 'civic', setup: 'modded' }), 'S');
  assert.equal(classOf({ car: 's70', setup: 'modded' }), 'A');
  assert.equal(classOf({ car: 's70', setup: 'stock' }), 'B');
  assert.equal(classOf({ car: 'axia', setup: 'stock' }), 'C');
  for (const cls of CLASSES) assert.ok(new Set(ridesIn(cls).map(({ car }) => car)).size > 1, cls);
});
test('the nearest ride is the same one, then the same car, then the first that fits', () => {
  assert.deepEqual(nearestRide({ car: 'myvi', setup: 'modded' }, 'B'), { car: 'myvi', setup: 'modded' });
  assert.deepEqual(nearestRide({ car: 'myvi', setup: 'modded' }, 'C'), { car: 'myvi', setup: 'stock' });
  assert.deepEqual(nearestRide({ car: 'axia', setup: 'stock' }, 'S'), { car: 's15', setup: 'modded' });
  assert.deepEqual(nearestRide({ car: 'axia', setup: 'stock' }, null), { car: 'axia', setup: 'stock' });
});
test('only rides that exist are read', () => {
  assert.equal(readRide('axia', 'drift'), null);
  assert.equal(readRide('toString', 'stock'), null);
  assert.deepEqual(readRide('s15', 'drift'), { car: 's15', setup: 'drift' });
});
test('the room server gets no physics', () => {
  // Follows the relative imports of carClass.ts as text.
  assert.ok(!importsOf('carClass.ts').some(file => /physics|three|cars\.ts/.test(file)));
});
```

- [ ] **Step 2: Run, see it fail, implement, run again:** `T components/game/garage/carClass.test.mjs`. Expected: PASS.
- [ ] **Step 3: `fitRide`.** `fitCar(car)` stays and becomes `fitRide` with that car's saved setup. `fitRide` saves car and setup in one go and rebuilds the car on the spot, also when only the setup differs. Test beside the present ones in `changeCar.test.mjs`: same car with another setup rebuilds once and returns true; the same ride does nothing and returns false.
- [ ] **Step 4: Commit** `feat(game): points and a class for every car and setup`

---

### Task 3: What the messages carry

**Files:** Modify `raceMessages.ts`, `scoreMessages.ts`, `protocol.ts` in `components/game/multiplayer/`. Test: `raceMessages.test.mjs`, `scoreMessages.test.mjs`, `protocol.test.mjs`

**Interfaces:**
- Consumes: `Ride`, `CarClass`, `isClass`, `readRide`
- Produces:

```ts
// raceMessages.ts
export const MODES = ["arcade", "sport", "pro"] as const;       // easiest first
export type Mode = (typeof MODES)[number];
export const isMode: (value: unknown) => value is Mode;
export const easiest: (a: Mode | null, b: Mode) => Mode;
// Racer:       car?: CarId; setup?: SetupId; mode?: Mode        (mode once finished)
// RaceView:    cls?: CarClass                                   (none: Open)
// race-start:  cls?: CarClass; car?: CarId; setup?: SetupId
// race-answer: car?: CarId; setup?: SetupId
// race-finish: mode?: Mode
// scoreMessages.ts
// list:        cls?: CarClass        start: setup?: SetupId      finish: mode?: Mode
// ScoreRow:    setup?: SetupId; mode?: Mode
// ListReply:   classes?: true        (this server knows classes)   cls?: CarClass (whose lists these are)
// ScoreNews counted: inClass?: { cls: CarClass; global: Standing | null; room: Standing | null }
// protocol.ts
// hello:       classes?: true        welcome: classes?: true
```

- [ ] **Step 1: Write the tests.** One round trip for each new field, and:

```js
assert.equal(parseRaceRequest({ t: 'race-start', kind: 'time', cls: 'X' }), null);
assert.equal(parseRaceRequest({ t: 'race-start', kind: 'drift', cls: 'A', car: 's15', setup: 'drift' }), null);   // time only
assert.equal(parseRaceRequest({ t: 'race-start', kind: 'time', cls: 'A' }), null);                                // a class needs a ride
assert.equal(parseRaceRequest({ t: 'race-answer', id: 1, join: true, car: 'axia', setup: 'drift' }), null);
assert.deepEqual(parseRaceRequest({ t: 'race-start', kind: 'time' }), { t: 'race-start', kind: 'time', route: 'full', road: 'dry' });
assert.equal(easiest('pro', 'arcade'), 'arcade');
assert.equal(easiest(null, 'pro'), 'pro');
assert.equal(parseScoreRequest(JSON.stringify({ t: 'list', key, car: 's15', cls: 'A' })), null);                  // one or the other
assert.equal(parseScoreRequest(JSON.stringify({ t: 'list', key, cls: 'Z' })), null);
```

  Messages, views and replies without any new field parse exactly as before (the present tests stay unchanged). A row with an unknown `mode` or `setup` is read without it, so a later server does not empty the list. The longest possible `race` and `welcome` messages stay below 4096 characters: eight racers with 16-letter names and all fields.

- [ ] **Step 2: Fail, implement, pass:** `T components/game/multiplayer/raceMessages.test.mjs components/game/multiplayer/scoreMessages.test.mjs components/game/multiplayer/protocol.test.mjs`
- [ ] **Step 3: Commit** `feat(game): messages carry class, setup and handling mode`

---

### Task 4: Races of one class on the room server

**Files:** Modify `realtime/raceRules.ts`, `realtime/roomRules.ts`, `realtime/worker.ts`. Test: `realtime/raceRules.test.mjs`

**Interfaces:**
- Consumes: Tasks 2 and 3
- Produces (new arguments last, so that present calls stay valid):

```ts
start(kind, by, everyone, now, route?, road?, entry?: { ride?: Ride; cls?: CarClass }): boolean
answer(id, who, join, everyone, now, ride?: Ride): boolean
finish(id, token, time, points, now, mode?: Mode): boolean
fairResult(token): { kind; route; road; result; car?: CarId; setup?: SetupId; mode?: Mode } | null
```

`Race` gets `cls?`, `Entrant` gets `car?`, `setup?`, `mode?`, `Seat` and `Seated` get `classes?: true`.

- [ ] **Step 1: Write the tests**
  - `'only cars of the class may start and join'`: `start(..., { ride: S70 modded, cls: 'A' })` is true. With `ride: axia stock, cls: 'A'` it is false and there is no race. `answer` with a class B ride, or with none, is false, and the player can still answer with a class A ride until the entry closes.
  - `'an open race takes every car, also from an old page that names none'`
  - `'an old page is told to reload for a race of one class'`: `viewFor` gives `by: 'Reload to join. Ali'` without `cls`. Entry closes after `JOIN_MS` as always (Review Focus 3).
  - `'who comes back has the same seat and ride'`: `lost`, then `back` within `HELD_SEAT_MS`; `car`, `setup` and `cls` are unchanged in `view()` and in a race restored from `saved` (Review Focus 1).
  - `'the result has the ride of the entry and the mode of the finish'`
  - `'a pack race sends no rides'`: `view()` has no `car`, `setup` or `mode`, which keeps its long message short.
- [ ] **Step 2: Fail, implement, pass:** `T realtime/raceRules.test.mjs realtime/roomRules.test.mjs`. The class check belongs to `canDrive` (page knows classes) and to the entry (`classOf(ride) === cls`).
- [ ] **Step 3: Worker.** Pass the new fields through in `hearRace`, `join` and `score`. `score` uses the entrant's car, and `carIn(build)` only where the entrant has none. The welcome says `classes: true`.
- [ ] **Step 4:** `TYPES`, then commit `feat(realtime): races for one class`

---

### Task 5: Class lists on the server

**Files:** Modify `realtime/scoreBook.ts`, `realtime/worker.ts`. Test: `realtime/scoreBook.test.mjs`

**Interfaces:**
- Produces:

```ts
export type Result = { ...; setup?: SetupId | null; mode?: Mode | null };   // also RaceResult
ResultTable.lists(viewer, hidden?, shown?, route?, inCar?, road?, cls?: CarClass): ScoreLists
ResultTable.classStanding(board, key, cls, result, hidden?): Standing      // called after put()
ScoreBook.list(key, route?, car?, road?, cls?): ListReply                  // with classes: true, and cls when asked
ScoreBook.start(key, kind, car, now, route?, road?, setup?)
ScoreBook.finish(key, id, name, time, points, now, mode?)
```

Storage: table `setup_results (kind, key, car, setup, number, name, mode, result, at, PRIMARY KEY (kind, key, car, setup)) WITHOUT ROWID`, for boards of kind `time` only. `results`, `route_results` and `car_results` get nullable columns `setup` and `mode`, `runs` gets nullable `setup`. Add a column only where `pragma_table_info` does not list it.

- [ ] **Step 1: Write the tests**
  - `'a time counts in Open and in its class'`: Ali in the S70 Modded, 500 s, and in the Axia Stock, 560 s. Open: one row, 500 s. Class A: 500 s. Class C: 560 s. Class S: none.
  - `'one row for each player and class'`: S70 Modded 500 s and X50 Modded 490 s give one row in A, 490 s in the X50.
  - `'a car that changes class takes its results along'`: `lists` reads the class through `classOf` each time. Prove it with a table whose class rule is given in the constructor: `new ResultTable(sql, classOf)`.
  - `'old results stay in Open and get no class'`: open a database written by the present code (its `CREATE TABLE` statements and three rows are in the test as text). All three are in Open, with neither `setup` nor `mode`; every class list is empty.
  - `'opening twice changes nothing'`: a second `ScoreBook` on the same database has the same lists.
  - `'a result carries its mode'`, and a better time in another mode replaces it.
  - `'hidden, blocked and removed players leave the class lists'`, also after opening again. A row in `setup_results` whose player is no longer in the main list of that board is not shown (Review Focus 5).
  - `'a run alone counts in its class'`, and one started without a setup counts in Open only.
  - `'drift results have no class'`
- [ ] **Step 2: Fail, implement, pass:** `T realtime/scoreBook.test.mjs realtime/scoreRules.test.mjs`
- [ ] **Step 3: Worker.** `answer` passes `cls`, `setup` and `mode`. Both `scores` methods take `cls`. `ScoreNews.inClass` is filled for a run alone and for a race in a room, where the room's place comes from its own table.
- [ ] **Step 4: On a local server** (`npx wrangler dev` in `realtime/`, own port), prove that the column check works in a real Durable Object: a run alone with `setup` and `mode`, then `list` with its class shows it. Extend `realtime/smoke-scores.mjs` with that run and `realtime/smoke-race.mjs` with a same-class race that refuses one car. Run both side by side.
- [ ] **Step 5:** `TYPES`, commit `feat(realtime): a leaderboard for each class`

---

### Task 6: The mode of a run, and own bests for each setup

**Files:** Modify `race/raceRun.ts`, `race/RaceDirector.tsx`, `race/raceControl.ts`, `race/bests.ts`, `scores/scores.ts`. Test: `raceRun.test.mjs`, `bests.test.mjs`, `scores.test.mjs`

**Interfaces:**
- Produces: `RaceRun.mode: Mode | null` and `RaceRun.noteMode(mode: Mode): void`; `readBests(car, route, road, setup?: SetupId): Bests`; `keepBest(car, kind, route, road, result, setup?: SetupId): boolean`; `followSolo(run, ride: Ride, name)`

- [ ] **Step 1: Write the tests**
  - `noteMode` counts from Go to the finish only: `pro` before Go, then `sport`, then `arcade`, then `pro` gives `arcade`. After the finish nothing changes.
  - `keepBest('myvi', 'time', 'full', 'dry', 500_000, 'stock')` keeps it for the car and for the setup. A slower Modded time then is a best of its setup, and `keepBest` still returns false, since the return value stays about the car.
  - A best saved before this change is returned without a setup, and not with one.
  - `followSolo` sends `setup` at the start and `mode` at the finish.
- [ ] **Step 2: Fail, implement, pass.** `RaceDirector` calls `noteMode` with the present `assistLevel` in each frame before `control.report(run)`. The setup's best is stored under the key `myvi:stock` beside `myvi`. `race-finish` carries `run.mode`.
- [ ] **Step 3: Commit** `feat(game): a run remembers its handling mode`

---

### Task 7: Choosing a class, and joining in a car that fits

**Files:** Modify `race/raceChoice.ts`, `race/raceControl.ts`, `race/useRaceKeys.ts`, `race/useRaceStore.ts`, `race/raceText.ts`, `race/RaceScreen.tsx`, `race/RaceInvitation.tsx`, `race/RaceHud.tsx`, `race/answerInMenu.ts`, `ui/stage.ts`, `ui/stageStore.ts`, `multiplayer/connection.ts`, `multiplayer/useRoomStore.ts`, `garage/Garage.tsx`. Test: `raceChoice.test.mjs`, `raceControl.test.mjs`, `raceKeys.test.mjs`, `raceText.test.mjs`, `answerInMenu.test.mjs`

**Interfaces:**
- Consumes: `fitRide`, `nearestRide`, `ridesIn`, `rideOf`, `classOf`
- Produces:

```ts
export type RaceChoice = { kind: RaceKind; car: CarId; setup: SetupId; road: Road; cls: CarClass | null };
export function chooseClass(cls: CarClass | null): void;     // moves car and setup to nearestRide
export function turnCar(by: 1 | -1): void;                   // only cars with a ride in the class; keeps the setup if it fits
export function turnSetup(by: 1 | -1): void;                 // only setups in the class
export function startRace(kind, route, road, cls?: CarClass | null): "started" | "needs-s15" | "needs-class" | "busy" | "offline";
export function answerRace(join: boolean, ride?: Ride): void; // replaces switchCar
// useRaceStore: offer: Ride | null        the ride this player would join in
export function turnOffer(by: 1 | -1): void;
// useRoomStore: classes: boolean          the room's server knows classes
export type RaceWish = { ...; cls?: CarClass | null };
popupText(race, now, own: Ride, offer: Ride)
```

- [ ] **Step 1: Write the tests**
  - `chooseClass('C')` with the Myvi Modded selects the Myvi Stock. `turnCar` in S goes between S15 and Civic only. `chooseClass(null)` changes nothing else. A drift race always has `cls: null`.
  - `startChosen` fits car and setup, on the road and from Home, and passes the class on.
  - `offer` when an invitation arrives: the own ride where it fits, else `nearestRide`. For drift: the S15 with its saved setup, as now. `turnOffer` goes through `ridesIn(cls)` and round.
  - Join sends the ride of the offer and fits it in the same press: `J`, `R3`, and the button.
  - `popupText`: own ride fits: `join: "Join"`. Otherwise `join: "Join in the Myvi Modded"`. Title: `"Ali wants to race: Time attack, class B"`; Open leaves the class out.
  - Entry closed before the answer arrived (Review Focus 2): when the race goes on without this player, the ride from before the press is fitted again, and `news` in the room store says `"The race began without you."`
  - `raceAgain` after a same-class race asks for the same class, and fits the nearest ride first where needed.
  - With `useRoomStore.classes` false, `cls` is always null and neither class nor ride is sent.
- [ ] **Step 2: Fail, implement, pass:** `T` with the five files.
- [ ] **Step 3: The ride is fixed from joining to the end of the race** (Review Focus 4). `changeCar` already refuses while waiting and racing. Refuse saving another car or setup from the workshop in the same two states, with the notice `"Your car is fixed until this race is over."`; paint, parts and plate may be saved. Test in `changeCar.test.mjs`.
- [ ] **Step 4: Race screen.** Rows in this order: Route, Class, Car, Setup. Class values: `Open to all`, `Class S` to `Class C`, with no Class row for drift or where the server is known not to have classes. The car shows its points: `Proton S70 R3 · A 720`. The line about the own best uses the setup's best in a class and the car's best in Open. The small leaderboard asks for the class.
- [ ] **Step 5: Invitation,** on the road and in menus: Join, a second button `Other car` where the class has more than one ride and the own ride does not fit, and Not now. On the road it is reached by touch and by the key `K`; not by a controller, whose D-pad can steer. A controller player joins in the offered car, or turns through the others in the menu.
- [ ] **Step 6: Look at it** in the browser at 1280 x 720 and 568 x 320, by mouse, keyboard and touch: all rows fit, nothing overflows, each control changes something. Then `TYPES`, and commit `feat(game): race open to all or in one class`

---

### Task 8: Class and mode on the result card and the leaderboard

**Files:** Modify `race/raceText.ts`, `race/RaceHud.tsx`, `scores/scores.ts`, `scores/useScoreStore.ts`, `scores/scoreText.ts`, `scores/boardView.ts`, `scores/LeaderboardScreen.tsx`, their `.module.css`. Test: `raceText.test.mjs`, `scoreText.test.mjs`, `boardView.test.mjs`, `scores.test.mjs`

**Interfaces:**
- Produces: `fetchList(room, route, car?, road?, cls?: CarClass)` and `loadScores(...)` likewise; `useScoreStore.classes: boolean | null` (null until the server has said so); `MODE_TEXT = { arcade: "Arcade", sport: "Sport", pro: "Pro" }`; `listRows` and `resultRows` rows get `cls: CarClass | null` and `mode: Mode | null`

- [ ] **Step 1: Write the tests**
  - `scoreLine`: with `inClass`, the class is first: `"Class B: 3rd. Global: 41st."`, in a room `"Class B: 3rd. Global: 41st. Room: 2nd."`. A class best that was not beaten: `"Your best in class B is still 08:20.0, 3rd. Global: 41st."`. Without `inClass`, every line is as before.
  - `resultStanding` for a run alone uses the class list, with the heading `"Class B"`, and today's lists where there is none.
  - `boardEmpty` in a class: `"No times in class C yet. Finish a time attack in a class C car to be the first."`
  - `fits`: an answer that does not repeat the asked class is not shown as that class, and sets `classes: false`.
  - A row without setup and mode has empty text there, not "undefined".
- [ ] **Step 2: Fail, implement, pass.**
- [ ] **Step 3: Leaderboard screen.** Switch **Class** with Open, S, A, B, C, for time only, hidden when `classes` is false. It begins on the class of the race just driven, else on that of the Race screen, else on Open. The switch for one car is shown in Open only. A row has place, driver with the mode in small type, car with setup, result and gap; in Open also the class letter.
- [ ] **Step 4: Race HUD.** The class letter stands beside each name in the list while driving, only where the race is Open and has more than one driver. The result card shows letter and mode for everyone who finished.
- [ ] **Step 5: Look at it** at 1280 x 720 and 568 x 320 with 50 rows, 16-letter names and rows without mode. Check in the browser: focus ring visible, text contrast at least 4.5:1 measured in the browser. `TYPES`, commit `feat(game): leaderboards for each class, with the handling mode`

---

### Task 9: Points in the workshop, and everything together

**Files:** Modify `garage/Garage.tsx`, `garage/CarScreen.tsx`, `components/game/README.md`

- [ ] **Step 1: Workshop.** `Option` shows `rideText` beside each car (with its saved setup) and beside each setup. The facts beside the car get a row `Class`, `A 720`.
- [ ] **Step 2: Change car.** The help line of each car names it: `Proton, 181 PS / 290 Nm, 7-speed dual clutch. Modded setup, A 720.`
- [ ] **Step 3: README.** A section "Car classes": the formula, the table, what to do for a new car (record its times, copy the number the test names), `scripts/class-times.mjs`, and server before website.
- [ ] **Step 4: Together, on a local server with two browser pages:** a run alone; an Open race with a class S and a class C car; a race in class B where the second player has to take another car; the leaderboard afterwards, global and room, Open and B; and an old page (the build of `development`) in the same room.
- [ ] **Step 5: All tests,** in parts side by side, `TYPES`, `npm run lint`, `npm run build`, and `scripts/class-times.mjs` without `--record`. Compare failures with those written down in Task 1.
- [ ] **Step 6: Commit** `feat(game): show points and class in the workshop`, then hand over. Deploying the server, then the site, and the check against the live server with its test results deleted afterwards need the user's word.
