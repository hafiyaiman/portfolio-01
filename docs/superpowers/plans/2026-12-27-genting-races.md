# Genting Races Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Time attack and drift races from Genting Sempah to the resort, alone or with friends in a room, with a shared countdown and result.

**Architecture:** The rules live in one plain class on the room server (`RoomRace`), driven by messages and by the room's alarm. The server sends the whole race after each change. In the game one store holds that same picture for room and solo races, so every screen reads one source. A `RaceRun` object inside the physics step measures progress, points and the finish.

**Tech Stack:** Next.js 16.2.4, React 19, React Three Fiber, Rapier, zustand, Cloudflare Workers with a SQLite Durable Object, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-27-genting-races-design.md`, mockups beside it (screen 3 is version B).

## Global Constraints

- Read the matching guide in `node_modules/next/dist/docs/` before using a Next.js API.
- The meter and the maps do not change. The driving screen stays quiet. No emoji anywhere.
- `PROTOCOL` stays 2 and the 48-byte car packets stay as they are.
- A race adds at most 5% to a driving room's incoming messages: progress goes out every 2 s, never faster.
- No added cost per frame when no race is on. The list redraws at most four times a second.
- Touch targets are at least 44 px. Text contrast is at least 4.5:1, measured.
- Times: 15 s to join, 8 s countdown (3 s alone), 90 s for 50 m of new road, 60 s to reconnect, 3 min (time) or 5 min (drift) after the first finisher, 40 min in all.
- Working files are CRLF and the index is LF. Match the surrounding style: compact lines, comments only for what the code cannot say.
- Work on a new local branch `races` from `development`. Commit there per task, ending each message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push, merge or deploy; the user asks for that.
- Tests: `node --test <file>`. The full suite runs in three parallel groups. Also `npx tsc --noEmit`, `npm run lint`, and `npm run check` in `realtime/`.

## Decisions the spec leaves open

- "With nobody connected, the race is dropped" yields to the 60 s rule: it is dropped once nobody is connected **and** no racer's seat is still held.
- A page still in a race puts the race's id in its `hello`. Without it a racer has reloaded and is out. The present server ignores extra fields in `hello`.
- "New road only" is an allowance in metres: 30 at the start, refilled by 1.5 m for each new metre of road, at most 30. Sliding uses it up by the distance the car moves. Circling therefore stops paying after 30 m.
- A place more than 60 m beyond the farthest valid place is a short cut. This is stricter than passing each kilometre.
- Not now on a controller is L3, and on the result card J / R3 is Race again and N / L3 is Keep driving.

## Review Focus

1. The connection drops while crossing the finish: the finish is sent after reconnecting and still counts. (Tasks 1, 4)
2. A racer has the menu open, or the tab hidden, when the countdown starts: the menu closes and the car is placed once the page runs again, with the clock running. (Task 6)
3. A seat of someone who dropped out goes to a newcomer: the newcomer is never shown as, or treated as, that racer. (Tasks 1, 4)
4. Drift points and S70: a car swapped to the S15 keeps the free-drive score and starts on the grid, not where it was. (Task 6)
5. Eight racers with 16-letter names on a 568 x 320 phone: list, clock, popup and result stay clear of maps, meter and pads. (Tasks 7, 8)

## Files

| File | Responsibility |
|---|---|
| `components/game/multiplayer/raceMessages.ts` (new) | Shared race types, limits, parsing, order of racers |
| `realtime/raceRules.ts` (new) | `RoomRace`: phases, answers, deadlines, checks |
| `realtime/worker.ts`, `realtime/roomRules.ts` | Carry messages, store the race, alarm, held seats |
| `components/game/race/raceRun.ts` (new) | Progress, short cuts, points, finish time |
| `components/game/race/useRaceStore.ts` (new) | The race as this player sees it |
| `components/game/race/raceControl.ts` (new) | Start, join, decline, leave, for rooms and alone |
| `components/game/race/RaceDirector.tsx` (new) | Places the car, says Go, reports; inside `<Physics>` |
| `components/game/race/bests.ts` (new) | Saved bests per car |
| `components/game/race/raceText.ts` (new) | Rows, times and sentences for all screens |
| `components/game/race/RaceHud.tsx`, `RaceHud.module.css` (new) | Popup, countdown, clock, list, result |
| `components/game/race/FinishLine.tsx` (new) | Chequered line and banner |
| `components/game/audio/RaceSound.ts` (new) | Countdown beeps |

---

### Task 1: Race rules for the room server

**Files:**
- Create: `components/game/multiplayer/raceMessages.ts`, `realtime/raceRules.ts`
- Test: `realtime/raceRules.test.mjs`, `components/game/multiplayer/raceMessages.test.mjs`

**Interfaces:**
- Produces, in `raceMessages.ts`:

```ts
export const START_METRES = 60, FINISH_METRES = 13176.95;
export const JOIN_MS = 15_000, COUNTDOWN_MS = 8000, HELD_SEAT_MS = 60_000;
export type RaceKind = "time" | "drift";
export type RacePhase = "joining" | "countdown" | "racing" | "finished";
/** "late": still driving when the race ended. "out": left, stood still or lost the connection. */
export type Outcome = "racing" | "finished" | "late" | "out";
/** `grid` tells racers apart for the whole race. `slot` is null once the seat is given up. `time` in ms. */
export type Racer = { grid: number; slot: number | null; name: string; progress: number; points: number; time: number | null; outcome: Outcome };
/** `closes` and `go` are server clock, unsigned 32 bit. `racers` are in order, best first. */
export type RaceView = { id: number; kind: RaceKind; phase: RacePhase; by: string; closes: number; go: number; racers: Racer[] };
export type RaceRequest =
  | { t: "race-start"; kind: RaceKind } | { t: "race-answer"; id: number; join: boolean } | { t: "race-leave"; id: number }
  | { t: "race-progress"; id: number; metres: number; points: number } | { t: "race-finish"; id: number; time: number; points: number };
export function inOrder<T extends Racer>(kind: RaceKind, racers: T[]): T[];
export function mostPoints(metres: number): number; // 60 * (1.5 * metres + 60)
export function parseRaceRequest(value: Record<string, unknown>): RaceRequest | null;
export function parseRace(value: unknown): RaceView | null;
```

- Produces, in `raceRules.ts` (all times are `Date.now()`; every method returns whether something changed):

```ts
export type Entrant = Racer & { token: string; mark: number; markAt: number; lostAt: number | null };
export type Race = { id: number; kind: RaceKind; phase: RacePhase; by: string; closes: number; go: number; ends: number; entrants: Entrant[]; declined: string[] };
type Seated = { token: string; slot: number; name: string };
export class RoomRace {
  constructor(race?: Race | null);
  readonly race: Race | null;
  start(kind: RaceKind, by: Seated, everyone: Seated[], now: number): boolean;
  answer(id: number, who: Seated, join: boolean, everyone: Seated[], now: number): boolean;
  leave(id: number, token: string, now: number): boolean;
  progress(id: number, token: string, metres: number, points: number, now: number): boolean;
  finish(id: number, token: string, time: number, points: number, now: number): boolean;
  lost(token: string, everyone: Seated[], now: number): boolean;
  /** `raceId` is what the page says it is still in. */
  back(token: string, raceId: number | null, now: number): boolean;
  tick(everyone: Seated[], now: number): boolean;
  held(now: number): { token: string; slot: number }[];
  next(): number | null; // earliest moment tick() has something to do
  view(): RaceView | null;
}
```

- [ ] **Step 1: Write the failing tests for `RoomRace`.** Helper `seats(n)` gives `{ token: "t0", slot: 0, name: "P0" }` and so on. One test each:

```js
test('a race closes joining after 15 s and goes 8 s later', …)      // phase joining; tick(15_000) -> countdown, go === 23_000; tick(23_000) -> racing
test('joining closes at once when everyone has answered', …)        // three seats, one join, one decline at 4000 -> countdown, go === 12_000
test('alone in a room it does not wait', …)                         // start with one seat -> countdown, go === 8000
test('the first of two starters counts', …)                         // second start() returns false, race.by stays "P0"
test('a new race needs the old one to be finished', …)              // false while racing, true when finished, and id grows by 1
test('a newcomer keeps joining open, and one who leaves does not', …)
test('time attack is ordered by time, then late by distance, then out', …)
test('drift is ordered by points, a late driver among finishers, out last', …)
test('equal drift points: the earlier finisher is first', …)
test('ends 3 min after the first finisher in time attack, 5 min in drift', …)
test('ends 40 min after Go when everyone keeps moving', …)
test('ends as soon as nobody is racing', …)
test('less than 50 m of new road in 90 s is out, 50 m starts the 90 s again', …) // counted from Go
test('a lost racer has 60 s, keeps the seat, and may finish on returning', …)    // held() lists it; back(token, id) then finish() true
test('returning without the race id is out', …)
test('a racer who is out has no slot', …)                           // view().racers[i].slot === null after leave
test('impossible numbers change nothing', …)                        // finish with time < 130_000, time > now - go + 2000, points > mostPoints; progress above FINISH_METRES or falling
test('progress before Go, and from someone who did not join, changes nothing', …)
test('dropped when nobody is connected and no seat is held', …)     // lost at 0 with everyone [] -> kept; tick([], 60_000) -> race null
test('joining with nobody left in it is dropped', …)                    // the starter leaves before anyone joined -> race null
test('next() names the earliest deadline', …)
```

- [ ] **Step 2: Run them.** `node --test realtime/raceRules.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `RoomRace`.** Quickest valid time is `(FINISH_METRES - 84) / 100` seconds. `progress` keeps the larger of old and new metres and points, and moves `mark` when 50 m have been gained. A `finish` sets progress to `FINISH_METRES`. Progress starts at `START_METRES`. The race id starts at 1 and is one more than the last race kept in this room.
- [ ] **Step 4: Write and pass the message tests**: `FINISH_METRES` is within 0.01 of `CLIMB_LENGTH`; `parseRace(JSON.parse(JSON.stringify(view)))` equals a view with eight 16-letter names; its JSON is shorter than 2000 characters; NaN, a negative id, an unknown kind or outcome, nine racers and a missing name each give null.
- [ ] **Step 5: Run both files.** Expected: PASS. Commit `feat(rooms): rules for races`.

### Task 2: The room server runs races

**Files:**
- Modify: `components/game/multiplayer/protocol.ts` (message types, both parsers), `realtime/roomRules.ts` (`takeSeat`), `realtime/worker.ts` (`Room`), `realtime/smoke.mjs`
- Test: `components/game/multiplayer/protocol.test.mjs`, `realtime/roomRules.test.mjs`, new `realtime/smoke-race.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces: `ClientMessage` gains `RaceRequest` and `hello.race?: number`. `ServerMessage` gains `{ t: "race"; race: RaceView | null }` and `welcome.race: RaceView | null` (missing means null, for the old server). `takeSeat(seats, token, held: { token: string; slot: number }[] = [])`.

- [ ] **Step 1: Write failing tests.** `takeSeat`: a held seat goes back to its own token with `replaces: false`; a newcomer skips it; seven seats and one held is full for a newcomer. Protocol: every `RaceRequest` survives the parser; `hello` without `race` still parses; a `welcome` without `race` gives `race: null`; an unreadable `race` makes the message null.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement both, run again.** Expected: PASS.
- [ ] **Step 4: Wire `Room`.** Load `new RoomRace(this.ctx.storage.kv.get("race"))` as a field.
  - After any change: store it, send `{ t: "race" }` to everyone seated, and set the alarm if none is pending or the pending one is later than `next()`. A pending earlier alarm stays; `alarm()` calls `tick` and sets the next one. This keeps storage writes low.
  - Progress is stored and sent on at most every 2 s; other changes at once.
  - `join`: pass `held(now)` to `takeSeat`, call `back(token, hello.race ?? null, now)`, put `view()` in the welcome.
  - `leave`: call `lost`, except when the socket is replaced by the same token.
  - `race-start` and `race-answer` also use the `profiles` allowance. A race message with a wrong id or phase is ignored, not refused.
- [ ] **Step 5: Write `smoke-race.mjs`** against `ws://localhost:8787`: A starts, B joins, C declines, all see `countdown` with the same `go`; D arrives and gets the race in `welcome`; B's socket is closed and reopened with the race id and still has its slot; A leaves and the race goes on; B reopened without the id is out and the race is `finished`. Then a second race can start. Give `smoke.mjs` one more line: a `welcome` has `race: null`.
- [ ] **Step 6: Run** `npm run check`, then `npx wrangler dev` in the background and both smoke files, a minute apart because of the visitor limit. Expected: "all checks passed" twice. Commit `feat(rooms): the room server runs races`.

### Task 3: Measuring a run

**Files:**
- Create: `components/game/race/raceRun.ts`, `components/game/race/bests.ts`
- Test: `components/game/race/raceRun.test.mjs`, `components/game/race/bests.test.mjs`

**Interfaces:**
- Produces:

```ts
export class RaceRun {
  constructor(kind: RaceKind, from: number);
  readonly farthest: number; readonly points: number; readonly missed: boolean;
  /** ms from Go, or null before the finish. */
  readonly time: number | null;
  /** After each look at the route. `elapsed` is ms from Go, `speed` in m/s. */
  follow(distance: number, speed: number, elapsed: number): void;
  /** One physics step of sliding: its points, and the metres the car moved. */
  slide(points: number, metres: number): void;
}
/** The run being driven, read by the physics step. Null when free driving. */
export const activeRun: { current: RaceRun | null };
export type Bests = { time?: number; drift?: number };
export function readBests(car: CarId): Bests;
/** True when it is a new best. */
export function keepBest(car: CarId, kind: RaceKind, result: number): boolean;
```

- [ ] **Step 1: Write failing tests:** driving 60 to the finish in 7 m steps finishes once; crossing 3.5 m past the line at 35 m/s with `elapsed` 200_000 gives `time` 199_900; a jump of 61 m sets `missed` and `farthest` stays, going back clears it; driving backwards changes nothing; points before Go (`elapsed` < 0) and after the finish do not count; sliding 200 m on one spot counts 30 m worth of points; sliding uphill on new road counts all of it, also on a path 1.4 times as long as the road. Bests: lower time wins, higher drift wins, kept per car, storage that throws or holds rubbish gives `{}`. Key `genting_drift_bests`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** A slide longer than the allowance left counts in proportion.
- [ ] **Step 4: Run.** Expected: PASS. Commit `feat(game): measure progress, drift points and time of a race`.

### Task 4: The race in the game's state

**Files:**
- Create: `components/game/race/useRaceStore.ts`, `components/game/race/raceControl.ts`
- Modify: `components/game/multiplayer/connection.ts` (`receive`, `connect`, `end`), `components/game/multiplayer/useRoomStore.ts` only if a type needs it
- Test: `components/game/race/raceControl.test.mjs`, `components/game/multiplayer/connection.test.mjs`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces:

```ts
export const useRaceStore: UseBoundStore<StoreApi<{
  race: RaceView | null;
  /** This player's `grid`, or null when not in the race. Kept while the connection is lost. */
  own: number | null;
  answered: boolean; resultOpen: boolean; newBest: boolean;
}>>;
export const ownRacer: (state) => Racer | null;
export const isRacing: () => boolean;        // own racer, countdown or racing, outcome "racing"
export const canStart: () => boolean;        // no race, or finished
export function elapsed(): number;           // ms from Go, negative before it
export function startRace(kind: RaceKind): "started" | "needs-s15" | "busy" | "offline";
export function answerRace(join: boolean, switchCar?: boolean): void;
export function leaveRace(): void;
export function report(run: RaceRun): void;  // progress every 2 s; finish at once and until the server shows it
export function closeResult(): void;
// connection.ts
export function sendRace(message: RaceRequest): void;
export function receiveRace(race: RaceView | null): void; // in raceControl.ts, registered with connection to avoid a circle
```

- [ ] **Step 1: Write failing tests:** a welcome with a race that is `joining` leaves `answered` false; own racer is found by slot while the race is `joining`, then stays the same `grid` even if the seat goes to somebody else; `hello` carries the race id after a lost connection and not after a fresh page; a finish while the socket is closed is sent after the welcome; progress is sent at most every 2 s; an S70 gets `needs-s15` for drift and `started` for time; while `reconnecting` it is `offline`; leaving the room clears the race; alone, `elapsed()` stands still while paused and `document.hidden`, and a finish makes a `finished` race with one racer.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** In a room `elapsed()` is `since(serverClock.now(net.now()), race.go)`. Alone, the store holds a `RaceView` with id 0 that `raceControl` changes itself, and the clock adds up `net.now()` only while driving. A finished run calls `keepBest`.
- [ ] **Step 4: Run both files.** Expected: PASS. Commit `feat(game): race state for rooms and solo`.

### Task 5: Holding the car, the grid and the S15 switch

**Files:**
- Create: `components/game/physics/startHold.ts`
- Modify: `components/game/physics/placeCar.ts`, `components/game/physics/CarController.tsx:215-352`, `components/game/stores/useGameStore.ts`
- Test: `components/game/physics/startHold.test.mjs`, `placeCar.test.mjs`, `components/game/stores/workshop.test.mjs`

**Interfaces:**
- Produces:

```ts
export const startHold: { on: boolean };
/** Pins a car on the start line. Its engine, wheels and suspension go on working. */
export class StartHold { step(body: Body): void; release(): void }
export function gridPlace(grid: number): { distance: number; aside: number }; // distance 84 - 8 * Math.floor(grid / 2), aside -1.6 or 1.6
export function placeCar(distance, speed, direction?, jump?, aside?: number): void; // metres to the driver's right
// useGameStore
rebuildCar: (place: RoutePlace | null) => void; // like park(), but keeps driving and adds 1 to resetId
```

- [ ] **Step 1: Write failing tests:** held for 960 steps with full throttle in the Rapier setup of `s15Physics.test.mjs`, the S15 and the S70 each move less than 1 cm and rpm rises above 2000; released, both drive off; all eight grid places are on the uphill pavement (height from `climbSurfaceAt` within 0.3 m of the road, each side at least 1 m inside its edge), and no two are closer than 3 m; `rebuildCar` keeps the score and the place and raises `resetId`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `StartHold` remembers x and z at its first step, then after each `v.step` puts them back and sets horizontal speed and turning to zero; the height is left to the springs. In `CarController`, while `startHold.on`: direction is forward, gear 1, brake input is ignored. After `tracker.follow` call `activeRun.current?.follow(distance, v.forwardSpeed, elapsed())`. Where the score is added: with an active run call `slide(score.points, v.speed * dt)` and leave `state.score` alone.
- [ ] **Step 4: Run these files and `routeTracker`, `s15Physics`, `s70Physics` tests.** Expected: PASS. Commit `feat(game): a start line that holds the cars`.

### Task 6: Running a race on the road

**Files:**
- Create: `components/game/race/RaceDirector.tsx`, `components/game/race/raceSteps.ts`, `components/game/race/FinishLine.tsx`, `components/game/audio/RaceSound.ts`
- Modify: `components/game/GameCanvas.tsx`, `components/game/audio/GameAudio.tsx`, `components/game/stores/useGameStore.ts` (`resetInPlace`), `components/game/multiplayer/teleport.ts`, `components/game/GentingDriftGame.tsx` (`openGarage`)
- Test: `components/game/race/raceSteps.test.mjs`

**Interfaces:**
- Consumes: Tasks 3 to 5.
- Produces: `nextStep(now: { race, own, placedFor: number | null, carReady: boolean, groundReady: boolean, elapsed: number }): "wait" | "place" | "hold" | "drive" | "free"`, and `countdownSign(elapsed: number): "3" | "2" | "1" | "Go" | null` ("Go" from 0 to 1000 ms, digits from -3000).

- [ ] **Step 1: Write failing tests for `nextStep` and `countdownSign`:** a racer in `countdown` is placed once per race id; one whose page was hidden until 20 s after Go is still placed and then drives; without a car it waits; an S15 still loading after a switch is placed when ready; own outcome `out` or `finished` gives `free`; at -3001 there is no sign, at -3000 "3", at 0 "Go", at 1000 none.
- [ ] **Step 2: Run, implement, run.** Expected: FAIL, then PASS.
- [ ] **Step 3: Build `RaceDirector`**, a component without output that returns early when there is no race.
  - `place`: `setPaused(false)`, `keepRun()`, `placeCar(...gridPlace(grid))` with `jump`, `notifyCameraReset()`, `startHold.on = true`, new `RaceRun`. Alone, the 3 s start once the ground is ready.
  - `drive`: release the hold. `free`: `activeRun.current = null`.
  - Each frame while driving: `report(run)`.
- [ ] **Step 4: Lock what the spec locks.** During a race `teleportTo` returns false. `resetInPlace` with `missed` places the car at `farthest` instead. `openGarage` during a race leaves it first (the question is asked in Task 8).
- [ ] **Step 5: `FinishLine`** at `FINISH_METRES`: two rows of chequers across the uphill side, 3 cm above the surface, and a banner with "FINISH" on two posts at least 5.5 m above the road, posts outside the pavement. At most 2 draw calls, shown within 420 m. Colours from `ui/menu.module.css`.
- [ ] **Step 6: `RaceSound`**: 440 Hz for 120 ms on 3, 2 and 1, 880 Hz for 350 ms on Go, through the output that volume and mute already control.
- [ ] **Step 7: Check in the browser** with `?perf`: start a solo race from the console through `__RACE__` (set only with `?perf`), see the car held and revving, Go, then `teleport` in steps of 50 m to the finish and read the result from the store. Look at a screenshot of the start line and of the finish by day. Expected: time within 0.2 s of a stopwatch in the page. Commit `feat(game): races run on the road`.

### Task 7: Words and rows for the screens

**Files:**
- Create: `components/game/race/raceText.ts`
- Test: `components/game/race/raceText.test.mjs`

**Interfaces:**
- Produces:

```ts
export function formatTime(ms: number): string;                      // "04:12.6", cut off, not rounded
export function listRows(race: RaceView, own: number, most: 4 | 8): { grid: number; place: number; name: string; detail: string; you: boolean }[];
export function resultRows(race: RaceView, own: number | null): { grid: number; place: number | null; name: string; detail: string; you: boolean }[];
export function resultTitle(race: RaceView, own: number): string;     // "You won", "You came 2nd", "You did not finish"; alone "Finished", "New best time", "New best score"
export function popupText(race: RaceView, now: number, drifts: boolean): { title: string; text: string; join: string };
export function toGo(metres: number): string;                        // "7.4 km to go", under 1 km "850 m to go"
```

- [ ] **Step 1: Write failing tests with this exact copy:** title "Ali wants to race: Time attack" or "... Drift"; text "Sempah to the resort. Starts in 12 s"; in an S70 for drift the text is "The S70 cannot score drift points. Starts in 12 s" and the button "Switch to S15 and join"; otherwise "Join". List detail "+180 m" ahead, "-90 m" behind, nothing for you, "12,480" points in drift, the time for one who has finished, "Out". With `most` 4 and you 6th of 8: places 1, 5, 6, 7; you 1st: 1, 2, 3, 4; you last: 1, 6, 7, 8. Result details "08:41.2", "1.2 km to go", "Did not finish"; a late drift driver shows points and "Did not finish"; an out racer has no place.
- [ ] **Step 2: Run, implement, run.** Expected: FAIL, then PASS. Commit `feat(game): words and rows for races`.

### Task 8: The screens

**Files:**
- Create: `components/game/race/RaceHud.tsx`, `components/game/race/RaceHud.module.css`, `components/game/race/useRaceKeys.ts`
- Modify: `components/game/ui/SimpleGameHUD.tsx`, `SimpleGameHUD.module.css` (toll place), `ui/RacingPauseMenu.tsx`, `ui/friendsRows.ts` (`roomBadge`), `physics/useGamepad.ts`
- Test: `components/game/ui/hud.test.mjs`, `components/game/ui/friendsRows.test.mjs`, new `components/game/race/raceKeys.test.mjs`

**Interfaces:**
- Consumes: Tasks 4, 6 and 7. `useRaceKeys` exports `raceKey(code: string): boolean`, used by the keyboard listener and by `useGamepad` (buttons 11 and 10 as `KeyJ` and `KeyN`).

- [ ] **Step 1: Write failing tests:** J joins and N declines only while a popup or a result is open, and never while a field has focus or the menu is open; the badge reads "3 drivers, race running" for someone not in the race; during a race the Drive page has "Leave race" and neither "Restart run", "Start point" nor the race rows; Friends rows for going to a friend are unavailable with the help "Finish or leave the race first."; while a race is joining and not answered, the Drive page starts with "Join race".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Pause menu.** Drive page, after "Recover car": "Time attack" (note: best time) and "Drift race" (note: best score). Help alone: "Genting Sempah to the resort, against the clock." and "Genting Sempah to the resort, for the most drift points." In a room add " Your friends are asked to join." During someone else's race both are unavailable: "Wait for the race to end." With an S70, "Drift race" asks first: title "Switch to the S15?", text "The S70 cannot score drift points.", rows "Switch and start" and "Keep the S70". Workshop, "Leave race" and leaving the room during a race ask: title "Leave the race?", text "You will not finish it.", rows "Keep racing" and "Leave race".
- [ ] **Step 4: `RaceHud`** in the places of the mockups, reusing the tokens and button classes of `ui/menu.module.css`.
  - Clock and points are written with `writeText` on the HUD's interval; the list renders at most every 250 ms.
  - The normal score is hidden during a race. In a drift race the points use the same style as the score, with the time small below.
  - The popup and the result are `role="status"` regions that say their title once; the seconds are `aria-hidden`. Neither takes focus. Buttons show J and N as hints only without touch.
  - "Missed a part of the road. Recover the car to go on." stands where the toll notice does and wins over it.
  - *Race again* reads "Race again" when `canStart()`, otherwise "Waiting for the others" and is unavailable.
  - Four rows with `(pointer: coarse)` or a height under 500 px, else eight. Long names end with an ellipsis.
  - No motion except a 150 ms fade, none with reduced motion.
- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Render and look.** With eight made-up racers with 16-letter names, screenshots of popup, countdown, racing (both kinds), missed road and result at 568x320, 667x375, 740x360, 844x390, 896x414, 932x430 with touch, and 1280x720. A script checks that no race element meets the map, meter, pads, pause button or credits (the result card may cover the horn), that targets are at least 44 px, and contrast against the lightest and darkest road picture. Every button is pressed by touch, keyboard and a simulated controller. Expected: no overlap, all pass. Commit `feat(game): race screens`.

### Task 9: Two players, speed, and the README

**Files:**
- Modify: `components/game/README.md`

- [ ] **Step 1: Race with two browser windows and a script player** on local wrangler: popup, both held on the grid, same "Go" within 100 ms by the server clock, list gaps, one closes and reopens the connection, one finishes, the other is late, a third arrives mid-race and free drives, then *Race again*. Expected: both windows show the same final order.
- [ ] **Step 2: Count messages** over 60 s of racing against 60 s of free driving. Expected: at most 5% more.
- [ ] **Step 3: Measure frames** with `?perf` at the start line with seven bots at High, 1080p, and free driving without a race before and after this branch. Expected: within the limits of the README, and no measurable change without a race.
- [ ] **Step 4: Run everything:** the full suite in three groups, `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run check` and both smoke files. Expected: all pass.
- [ ] **Step 5: README:** a "Races" section with the rules, the new files, J / N / R3 / L3, and that the room server must be deployed before the website. Commit `docs(game): races`.

## Going live (only when the user asks)

1. Deploy the room server, run `smoke-race.mjs` against it, and check that the present website still works with it.
2. Merge to `main` and push, which deploys the website.
3. Race once on the live site with two players.
