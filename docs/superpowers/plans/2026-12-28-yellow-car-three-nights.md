# The Yellow Car: Three Nights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the rough Yellow Car hunt into a finished mode with three nights, saved results, a gentle switch, controller shakes, and the owner's Volkswagen Beetle as the hunter.

**Architecture:** One `Hunter` and one `Scares`, each given a row of a small table (`nights.ts`). Night 2 holds today's numbers and is pinned to a recording of today's behaviour. Results live in a pure module (`huntSaves.ts`); a new menu screen starts a night.

**Tech Stack:** Next.js 16, React 19, React Three Fiber, Three.js 0.182, Zustand, WebAudio, `node --test` with `.mjs` tests that import `.ts` directly.

**Spec:** `docs/superpowers/specs/2026-12-28-yellow-car-three-nights-design.md`

## Global Constraints

- Paths below are relative to `components/game/` unless they begin with `scripts/`, `public/` or `docs/`.
- **Commits need the owner's yes.** Nothing is committed before the owner allows it. Until then, skip the commit steps. Never add a Co-Authored-By line.
- **Do not touch the entrance work of somebody else:** `environment/{downRoute,billboardPlaces,cableCarLines}.mjs`, `environment/entrance.ts`, `graphics/{entranceLights,nightLights}.ts`, `graphics/nightLights.test.mjs`, `world/*`, `README.md`, `public/maps/**`, and `scripts/` except the two new Beetle files.
- Night 2 plays exactly like today. The rules never change: touching ends the run, the high beam works only in front and within 60 m, three flashes.
- The look, sound and loudness of the scares do not change.
- No emoji anywhere. Everything in the game has a real texture. Comments are plain, short, full sentences.
- Reduced motion keeps working: no dips, no blackout of the headlights, no jolt.
- Before any Next.js API is used, read its guide in `node_modules/next/dist/docs/`.
- Tests: `node --no-warnings --test components/game/<folder>/*.test.mjs` from the project root. Types: `npx tsc --noEmit -p .`. Lint: `npx eslint <files>`. Independent suites may run at the same time.

## Review Focus

1. **A finger on "Go again" or "Night 2" starts twice**, because `onPointerUp` and `onClick` both fire. The second call must start the same night, not the one after. (Task 3)
2. **Broken, old or blocked storage:** the game starts with nothing saved, and an escape still opens the next night for this visit. (Task 3)
3. **A locked night is started another way**, by a key or an old state: it must refuse. (Task 3)
4. **Pause after starting from the new screen** must show pause, not the Yellow Car screen left on the stack. (Task 4)
5. **Pause in the middle of a shake or heartbeat:** nothing shakes in pause, and nothing overdue fires at once afterwards. (Task 6)

## Files

| File | Responsibility |
|---|---|
| `hunt/nights.ts` (new) | The numbers that differ from night to night |
| `hunt/huntSaves.ts` (new) | What is kept, which nights are open, and the words for it |
| `hunt/HuntScreen.tsx`, `.module.css` (new) | The Yellow Car screen |
| `hunt/huntShake.ts` (new) | Heartbeats, knocks and the crash as motor strengths |
| `hunt/drivers.mjs` (new, tests only) | Simulated drivers |
| `ui/CarField.tsx` (new) | The car buttons of Home, moved out of `StartScreen.tsx` |
| `scripts/build-beetle.mjs`, `scripts/beetle.test.mjs`, `public/models/beetle-low.glb` (new) | The Beetle |
| `hunt/{hunter,scares,huntControl,HuntDirector,HuntHud,HuntSound,hunterBody,YellowCar}` | Changed |
| `race/useRaceKeys.ts`, `physics/useGamepad.ts`, `models/mergeCar.ts`, `ui/{stage,menuStore}.ts`, `ui/{MenuScreens,StartScreen,PauseMenu}.tsx` | Small changes |

---

### Task 0: Save the rough version (needs the owner's yes)

- [ ] **Step 1: Ask the owner** whether the rough version may be committed on `development`. On no, go to Task 1.
- [ ] **Step 2: Stage only the hunt**

```bash
git add components/game/hunt components/game/GameCanvas.tsx components/game/GentingDriftGame.tsx \
  components/game/audio/GameAudio.tsx components/game/environment/RoadBillboards.tsx \
  components/game/graphics/FrameDriver.tsx components/game/graphics/Lighting.tsx components/game/graphics/StreetLamps.tsx \
  components/game/models/VehicleLights.tsx components/game/multiplayer/localCar.ts components/game/multiplayer/localCar.test.mjs \
  components/game/physics/CarController.tsx components/game/race/FinishLine.tsx components/game/race/useRaceKeys.ts \
  components/game/radio/RadioPlayer.tsx components/game/ui/CrashSign.tsx components/game/ui/CrashSign.module.css \
  components/game/ui/PauseMenu.tsx components/game/ui/SimpleGameHUD.tsx components/game/ui/StartScreen.tsx \
  components/game/ui/pauseButtons.ts components/game/ui/stage.ts components/game/weather/useWeatherStore.ts
git diff --cached --stat
```

Expected: no file from the entrance list above. Then `git commit -m "feat(game): rough version of the Yellow Car hunt"`.

---

### Task 1: Three nights in the hunter

**Files:** Create `hunt/nights.ts`, `hunt/drivers.mjs`, `hunt/night2.recorded.json`, `hunt/hunter.test.mjs`, `hunt/balance.test.mjs`. Modify `hunt/hunter.ts`.

**Interfaces — produces:**

```ts
// nights.ts
export type Night = 1 | 2 | 3;
export type NightRules = {
  /** Every wait of the hidden phase is multiplied by this, and is never shorter than `least` seconds. */
  waits: number; least: number;
  /** m/s faster than the player in a lunge, at the start and at the end of the road. */
  faster: [number, number];
  /** Metres behind the player where it sounds the horn and holds its line. */
  line: number;
  /** Share of the passes in which it brakes in front, at the start and at the end. */
  brakes: [number, number];
  /** Share of the other passes after which it comes straight back. */
  returns: number;
  /** Seconds between two scares, from and to. */
  pause: [number, number];
  blackouts: boolean;
};
export const NIGHT_IDS: readonly Night[]; // [1, 2, 3]
export const NIGHTS: Record<Night, NightRules>;
// hunter.ts
constructor(road: Road, chance: () => number = Math.random, night: NightRules = NIGHTS[2])
```

| | waits | least | faster | line | brakes | returns | pause | blackouts |
|---|---|---|---|---|---|---|---|---|
| 1 | 1.7 | 2.4 | 3, 4.5 | 19 | 0.1, 0.3 | 0 | 2, 4 | false |
| 2 | 1 | 0 | 4.5, 6.5 | 16 | 0.35, 0.7 | 0 | 0.3, 0.9 | true |
| 3 | 0.8 | 2.4 | 5, 7 | 15 | 0.45, 0.8 | 0.5 | 0.3, 0.9 | true |

- [ ] **Step 1: Write `drivers.mjs`** from today's simulation, before `hunter.ts` changes. The order of the calls to the random numbers must stay as it is here.

```js
import { FLASHES, HUNT } from './hunter.ts';
import { huntRoad } from './huntRoad.ts';

/** `skill`: slowest extra reaction in seconds. `early`: share of the runs that dodge as soon as it lunges. */
export const DRIVERS = {
  expert: { grip: 5, fastest: 27, skill: 0.3 }, good: { grip: 5, fastest: 27, skill: 0.8 }, new: { grip: 4, fastest: 22, skill: 1.4, early: 0.5 },
  slow: { grip: 2.5, fastest: 18, skill: 1 }, fast: { grip: 8, fastest: 38, skill: 0.8 }, asleep: { grip: 5, fastest: 27, still: true },
};
export const numbers = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const road = huntRoad();
const roads = new Map(), DT = 1 / 60, clamp = (value, most) => Math.max(-most, Math.min(most, value));

/** One run. `newHunter(chance)` makes the car, `onStep(dt, me, hunter)` sees every step. */
export function play(name, seed, newHunter, onStep) {
  const { grip, fastest, skill = 1, early = 0, still = false } = DRIVERS[name];
  if (!roads.has(name)) roads.set(name, huntRoad(grip, fastest));
  const { pace } = roads.get(name), hunter = newHunter(numbers(seed * 77 + 5)), chance = numbers(seed * 31 + 9);
  const me = { at: HUNT.from, aside: 0, speed: 0, facing: 1 };
  let seen = '', wake = 1e9, goal = null, flashSeen = '', flashAt = 1e9, flashes = FLASHES, t = 0;
  while (me.at < HUNT.to && t < 300) {
    t += DT;
    me.speed += Math.max(-7 * DT, Math.min(4.5 * DT, pace(me.at) - me.speed));
    me.at += me.speed * DT;
    const ahead = hunter.at - me.at;
    if (!still && hunter.shown) {
      const near = hunter.way < 0 ? ahead > 0 && ahead < 62 : hunter.phase === 'past' ? hunter.braking && ahead < 20 && ahead > 0
        : (hunter.committed && ahead < 0) || (hunter.phase === 'lunge' && ahead < 0 && seed % 100 < 100 * early);
      const event = `${hunter.phase}${hunter.jumps}${hunter.committed}${Math.floor(t / 12)}`;
      if (near && event !== seen) { seen = event; wake = t + 0.25 + chance() * skill; goal = null; }
      if (t > wake) {
        goal ??= hunter.aside < -1.7 ? 0 : -3.4;
        me.aside += clamp(goal - me.aside, 2.6 * DT);
      }
    }
    hunter.step(DT, me);
    if (!still && flashes && hunter.lit(me) && (hunter.way < 0 || hunter.braking) && Math.abs(hunter.aside - me.aside) < 2.2) {
      const event = `${hunter.phase}${hunter.jumps}`;
      if (event !== flashSeen) { flashSeen = event; flashAt = t + 0.35 + chance() * skill * 1.5; }
      if (t > flashAt && hunter.flash(me)) { flashes--; flashAt = 1e9; }
    }
    onStep?.(DT, me, hunter);
    if (hunter.shown && Math.abs(hunter.at - me.at) < 4.24 && Math.abs(hunter.aside - me.aside) < 1.72) return { won: false, seconds: t, at: me.at, aside: me.aside };
  }
  return { won: me.at >= HUNT.to, seconds: t, at: me.at, aside: me.aside };
}

export const winRate = (name, newHunter, runs = 300) => Array.from({ length: runs }, (_, i) => play(name, i + 1, newHunter)).filter(({ won }) => won).length / runs;
```

- [ ] **Step 2: Record today's behaviour, still before `hunter.ts` changes.** Write `night2.recorded.json`: for the drivers `good` and `new`, seeds 1 to 10, the result of `play`, and in `steps` the hunter's `[phase, at, aside, jumps]` at every 300th step, numbers rounded to 4 places. Make it with a one-off script that is not kept.

- [ ] **Step 3: Write the failing tests**

`hunter.test.mjs`:
- `'the second night is the hunt as it was'`: `new Hunter(road, chance, NIGHTS[2])` and `new Hunter(road, chance)` both give the recording (numbers within 1e-3).
- `'the high beam works only in front and within 60 m'`: hunter `parked` 59 m ahead: `flash` is true and it hides. At 61 m, or 20 m behind, or with `facing: -1` and the car ahead: false.
- `'a change of lanes after the horn is a miss, and standing still is no way out'`: in a lunge from 23 m behind, a player at 20 m/s who moves from 0 to -3.4 at 2.6 m/s once `committed` is true is never touched (`touches` stays false). One who stands is touched. Do it for all three nights. Step only while the phase is `lunge`: it may end in `past` or `tired`, and braking in front afterwards is not part of this test.
- `'nights 1 and 3 never come back sooner than 2.4 s'`: over seeds 1 to 60 of `good`, each time from hidden to shown after the first is at least `2.4 - 1/60`. The first is 9 s in every night (within 1/60).
- `'only the third night comes straight back'`: over the same runs, count passes that end with the car more than 60 m ahead and then `stalk` 45 m behind after 2.4 s (within 2/60). Nights 1 and 2: zero. Night 3: more than 20.

`balance.test.mjs`, 300 runs each:

```js
for (const [name, night, low, high] of [['good', 1, 0.85, 1], ['good', 2, 0.62, 0.82], ['good', 3, 0.24, 0.44], ['new', 1, 0.63, 0.83], ['asleep', 1, 0, 0], ['asleep', 2, 0, 0], ['asleep', 3, 0, 0]])
  test(`night ${night}: ${name} escapes ${low * 100} to ${high * 100}%`, () => {
    const rate = winRate(name, chance => new Hunter(road, chance, NIGHTS[night]));
    assert.ok(rate >= low && rate <= high, `${rate}`);
  });
```

- [ ] **Step 4: Run them.** Expected: FAIL, `nights.ts` is not there.
- [ ] **Step 5: Write `nights.ts` and change `hunter.ts`:**
  - `LINE`, `mix(4.5, 6.5, far)` and `mix(0.35, 0.7, far)` come from the night. Remove the constant.
  - `hide(wait, exact = false)`: the wait is `exact ? wait : Math.max(night.least, wait * night.waits)`. The first wait, `QUIET`, stays 9.
  - Where the lunge turns into `past`: `this.back = !this.blocks && night.returns > 0 && this.chance() < night.returns`. The order matters: Nights 1 and 2 must not use up a random number here. The limit of the phase is 12 when it blocks, 9 when it comes back, else 3.
  - In `past`, before the present end of the phase: when `back` and more than 60 m ahead, `follows = 45` and `hide(2.4, true)`.
- [ ] **Step 6: Run them.** Expected: PASS. Tried on a copy: good 94 / 72 / 37%, new 73% on Night 1, asleep 0% everywhere. When a number is outside its limits, the code is wrong, not the limit.
- [ ] **Step 7: Commit** `feat(game): three nights for the Yellow Car`

---

### Task 2: Scares for each night, and gentle ones

**Files:** Modify `hunt/scares.ts`. Create `hunt/scares.test.mjs`.

**Interfaces — consumes:** `NIGHTS`, `play`, `road`, `numbers`. **Produces:** `constructor(road: Road, chance: () => number = Math.random, night: Pick<NightRules, "pause" | "blackouts"> = NIGHTS[2], gentle = false)`.

- [ ] **Step 1: Write the failing tests.** Each plays seeds 1 to 60 of `good` in all three nights and steps `Scares` in `onStep`.
  - `'the last 1.6 s before a visit are left alone'`: while the hunter is hidden and `calm < 1.6`, no new phantom appears, `knocks`, `breaths` and `blackouts` do not rise, and `phantom` is null or has `lights: "off"`.
  - `'the first visit comes out of silence'`: before `hunter.jumps` is 1, nothing at all comes.
  - `'the first night has fewer scares and no blackout'`: `blackouts` is 0 in Night 1 and above 0 in Night 2, and Night 1 has fewer scares in all than Night 2.
  - `'gentle leaves out the hard ones'`: with `gentle`, over all nights: no phantom with phase `mirror` or `block`, no knock, no blackout. `eyes` and breaths still come.
- [ ] **Step 2: Run them.** Expected: FAIL on the first night and on gentle.
- [ ] **Step 3: Implement.** `pause()` is `from + (to - from) * chance()`. `able()` is false for `blackout` when the night has none, and for `blackout`, `mirror`, `block` and `knock` when gentle. `stirs()` hears only breaths when gentle.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): scares for each night, and gentle ones`

---

### Task 3: What is kept, and starting a night

**Files:** Create `hunt/huntSaves.ts`, `hunt/huntSaves.test.mjs`, `hunt/huntControl.test.mjs`. Modify `hunt/huntControl.ts`, `hunt/HuntDirector.tsx`, `hunt/HuntHud.tsx`, `race/useRaceKeys.ts`.

**Interfaces — produces:**

```ts
// huntSaves.ts, no React and no store
export type HuntSaves = { escaped: Night[]; best: Partial<Record<Night, Partial<Record<CarId, number>>>>; nearest: Partial<Record<Night, number>>; gentle: boolean };
export function readHunt(): HuntSaves;                      // key "genting_hunt_nights"
export function writeHunt(saves: HuntSaves): void;          // blocked storage is ignored
export const isOpen: (saves: HuntSaves, night: Night) => boolean;
export const furthest: (saves: HuntSaves) => Night;         // the last open one
export function withEscape(saves: HuntSaves, night: Night, car: CarId, seconds: number): { saves: HuntSaves; newBest: boolean; opened: Night | null };
export function withCaught(saves: HuntSaves, night: Night, left: number): { saves: HuntSaves; closest: boolean };
export function nightState(saves: HuntSaves, night: Night, car: CarId): string;
export function huntTime(seconds: number): string;          // 178.41 is "2:58.41"
// huntControl.ts: the store loses `best` and gains
night: Night; saves: HuntSaves; opened: Night | null; closest: boolean;
export function startHunt(night?: Night): boolean;          // without one, the same night again
export const goAgain: () => boolean;                        // startHunt(opened ?? night)
export function setGentle(on: boolean): void;
```

- [ ] **Step 1: Write the failing tests**

`huntSaves.test.mjs` (fake `localStorage` as in `race/bests.test.mjs`):
- Nothing kept: only Night 1 is open. `withEscape(…, 1, 's15', 178.41)` gives `opened: 2`, `newBest: true`. The same again with 180 gives `opened: null`, `newBest: false`. With `'myvi'` and 200: `newBest: true`. After Night 3: `opened: null`.
- `withCaught(…, 1, 640)`: `closest: true`. Then 900: false. Then 500: true. After an escape of that night, 10: false.
- Given saves are not changed in place.
- Rubbish (`'{'`, `'5'`, `'null'`, `'{"escaped":[9,"1"],"best":{"1":{"s15":-3,"tank":5}},"nearest":{"1":"x"},"gentle":"yes"}'`) reads as nothing kept. A `localStorage` that throws does too, and `writeHunt` does not throw.
- `nightState`: `"Escape Night 1 to open"`, `"Not escaped yet"`, `"Not escaped yet. Closest: 640 m"`, `"Your fastest: 2:58.41 in the S15"`, and `"Escaped. No time in the Myvi yet"`. Use `huntTime` and `CARS[car].short`.
- `huntTime`: 178.41 is `"2:58.41"`, 190.02 is `"3:10.02"`, 59.999 is `"1:00.00"`. It rounds to hundredths first. `formatTime` of `race/raceText.ts` stays as it is: the races use it and it cuts to tenths.

`huntControl.test.mjs` (globals as in `ui/stage.test.mjs`):
- `'a locked night does not start'`: `startHunt(2)` is false and `view` stays `off`.
- `'the night that has just opened is next, once'`: `startHunt(1)`, `endHunt("escaped")`: `opened` is 2. `goAgain()` twice in a row: `night` is 2 both times.
- `'an escape without storage still opens the next night'`: `setItem` throws; `startHunt(2)` is true after the escape.
- `'the time belongs to the car that was driven'`: `useGarageStore` build `myvi`, `hunt.seconds = 200`, escape: `saves.best[1].myvi` is 200.
- `'gentle is remembered'`: `setGentle(true)`, then `readHunt().gentle` is true.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `endHunt` uses `useGarageStore.getState().build.car` and `hunt.left`, updates `saves` in the store, then writes. `startHunt` sets `opened: null, closest: false`. The old key `genting_hunt_best` is not read. Remove "ROUGH VERSION" from the comment.
  - `HuntDirector` makes `new Hunter(road, Math.random, NIGHTS[night])` and `new Scares(road, Math.random, NIGHTS[night], saves.gentle)`.
  - `useRaceKeys.ts`: yes calls `goAgain`, no calls `leaveHunt`.
  - `HuntHud.tsx` handed `startHunt` straight to `onClick`, which would now pass the event as a night. Use arrow functions. Read the best time from `saves.best[night]?.[car]` until Task 5 changes the card.
- [ ] **Step 4: Run** the hunt and race suites, tsc and eslint. Expected: PASS, no output.
- [ ] **Step 5: Commit** `feat(game): the nights open one after another`

---

### Task 4: The Yellow Car screen

**Files:** Create `hunt/HuntScreen.tsx`, `hunt/HuntScreen.module.css`, `ui/CarField.tsx`. Modify `ui/menuStore.ts`, `ui/MenuScreens.tsx`, `ui/StartScreen.tsx`, `ui/stage.ts`. Test `ui/stage.test.mjs`.

**Interfaces — consumes:** Task 3. **Produces:** `Screen` gains `"hunt"`; `driveToHunt(night: Night): boolean`; `CarField({ className }: { className?: string })`; `HuntScreen({ onBack }: { onBack: () => void })`.

- [ ] **Step 1: Write the failing tests** in `ui/stage.test.mjs`:
  - `'a night drives off and leaves no menu behind'`: `openScreen('hunt')`, `driveToHunt(1)` is true, the stage is `drive`, the stack is empty, `useHuntStore` has `night: 1`.
  - `'a locked night, and a night in a room, stay in the menu'`: `driveToHunt(2)` is false and the stage and stack are unchanged. The same for night 1 with `useRoomStore` status `joined`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement `driveToHunt`:** `startHunt(night)`, then `closeScreens()`, then `drive(false)`.
- [ ] **Step 4: Move `CarField`** to its own file, still with the classes of `StartScreen.module.css`. Home gives it its place on the page through `className`, so that the new screen can put it in its own layout. Home must look the same as before.
- [ ] **Step 5: Build the screen** with `MenuScreen` (`size="wide"`, title "Yellow Car", about "Reach the resort before it reaches you.").
  - Three buttons with `data-item`, in order. Each shows its name, its line and `nightState(...)`:
    - "The first night": "It is out there."
    - "The second night": "It hunts you."
    - "The last night": "It does not leave. A faster car helps."
  - `furthest(saves)` leads: larger, `menu.primary`, `data-first`. A locked night has `aria-disabled`, the lucide `Lock` icon (`aria-hidden`) and its words; pressing it does nothing.
  - Pressing an open night calls `driveToHunt(night)`. When that is false because of a room, `openScreen("friends")`.
  - Under the nights: `Switch` with label "Scares" and the options "Full scares" and "Gentle scares", with a line below it: "Gentle: no blackouts, knocks or shrieks, and nothing jumps out at you." Then `<CarField />`.
- [ ] **Step 6: Open it from Home.** The button "Yellow Car" does `openScreen("hunt")`; in a room it stays "Yellow Car: alone only" and opens Friends.
- [ ] **Step 7: Run** the ui suite, tsc and eslint. Expected: PASS.
- [ ] **Step 8: Look** at 800 x 360, 375 x 812 and desktop: nothing is cut off, the leading night is seen first, Tab and arrow keys reach every control, the focus is visible, Back returns to the "Yellow Car" button of Home, changing the car changes the times.
- [ ] **Step 9: Commit** `feat(game): a screen for the Yellow Car, with its three nights`

---

### Task 5: Cards, pause and gentle sound

**Files:** Modify `hunt/HuntHud.tsx`, `hunt/HuntHud.module.css`, `hunt/HuntSound.ts`, `ui/PauseMenu.tsx`. Create `hunt/huntWords.ts`, `hunt/huntWords.test.mjs`.

**Interfaces — produces:** `overWords({ caught, night, left, seconds, car, newBest, opened, closest, firstTime, best, nearest }): { title: string; lines: string[]; buttons: ("next" | "again" | "leave")[] }`, so that the words are tested without a browser. `firstTime` is true on the first escape of this night; add it to the store in `endHunt`.

- [ ] **Step 1: Write the failing test** `'what the card says'`:

| Case | title | lines | buttons |
|---|---|---|---|
| Caught, closest | It got you | "640 m from the resort. Your closest yet." | again, leave |
| Caught, not closest, never escaped | It got you | "900 m from the resort.", "Your closest: 640 m." | again, leave |
| Caught, escaped before | It got you | "900 m from the resort." | again, leave |
| First escape of Night 1 | You made it | "2:58.41. Your fastest in the S15.", "Night 2 is open." | next, again, leave |
| Later escape, slower | You made it | "3:10.02.", "Your fastest in the S15: 2:58.41." | again, leave |
| First escape of Night 3 | You made it | "2:58.41. Your fastest in the S15.", "You survived all three nights." | again, leave |

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** Move `inWords` into `huntWords.ts`. Times are written with `huntTime`; `HuntHud` no longer uses `formatTime`.
  - The first button is primary and carries J or R3; "Keep driving" carries N or L3. `next` reads "Night 2" or "Night 3" and calls `goAgain`; `again` calls `startHunt(night)`.
  - The status line for screen readers also says which night opened.
  - The card before the start is headed "Night 1", "Night 2" or "Night 3", with "Reach the resort before it reaches you." below. Night 3 adds "When it passes you, it may come straight back."
  - Pause: `about` is "The Yellow Car, Night 2". "Start again" calls `startHunt()`.
  - `HuntSound`: with `saves.gentle`, `stab` is never called, also not for the real car.
- [ ] **Step 4: Run** the hunt and ui suites, tsc and eslint. Expected: PASS.
- [ ] **Step 5: Look** at every card at 800 x 360 and desktop. Three buttons must fit without covering the words.
- [ ] **Step 6: Commit** `feat(game): results and pause for each night`

---

### Task 6: Heartbeats in the hands

**Files:** Create `hunt/huntShake.ts`, `hunt/huntShake.test.mjs`. Modify `hunt/huntControl.ts`, `hunt/HuntDirector.tsx`, `hunt/HuntSound.ts`, `physics/useGamepad.ts`.

**Interfaces — produces:**

```ts
// huntControl.ts: `hunt` gains, and keeps between runs like `knocks`
beats: number; beat: number;   // counts heartbeats, and how strong the last one was, 0 to 1
// huntShake.ts
export class HuntShake { step(seconds: number, now: { beats: number; beat: number; knocks: number; caught: boolean }): number } // strength 0 to 1
```

- [ ] **Step 1: Write the failing test** `'what the hands feel'`, in steps of 0.035 s:
  - A new beat of 0.8 gives two pulses: from 0 to 0.09 s and from 0.17 to 0.26 s, at 0.6 times the beat; nothing between or after.
  - A new knock gives pulses of 0.09 s at 0, 0.21 and 0.5 s, strength 0.8.
  - `caught` turning true gives 1 for 0.9 s, once.
  - The first call takes the counters as they are and gives 0. Counters that rose by 5 give one pattern, not five. A step longer than 0.1 s counts as 0.1 s.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Move the timing of the heartbeat from `HuntSound` to `HuntDirector`, in game time, with the same numbers: it beats when `dread >= 0.3` or in the hush, `fear = max(dread, hush ? 0.32 : 0)`, and the next follows after `1.05 - 0.6 * fear` seconds. `HuntSound` plays a beat when `hunt.beats` has changed, and takes over the counter without playing while its context sleeps, as it does for `knocks`. The three dying beats after a crash stay in `HuntSound`.
  - `useGamepad.ts`: in `dispatchHaptics`, when `isHunting()`, `strongMagnitude` is at least the result of `HuntShake.step`. Nothing is stepped in pause, because the poll returns before that. Vibration off in Settings already skips the call.
- [ ] **Step 4: Run** the hunt, physics and audio suites, tsc and eslint. Expected: PASS.
- [ ] **Step 5: Check in the browser** that the heart still beats when the car is near, stops in pause, and does not double afterwards. Feeling it needs a person with a controller.
- [ ] **Step 6: Commit** `feat(game): the controller shakes in a hunt`

---

### Task 7: The Beetle

The owner's file is `68_vw_beetle_bumblebee_skin_gmod.glb`: "68 VW Beetle Bumblebee Skin GMOD" by Pipogame, CC BY 4.0. It already has a worn, dirty yellow paint as a texture. The original stays outside the project and is never changed.

**Files:** Create `scripts/build-beetle.mjs`, `scripts/beetle.test.mjs`, `public/models/beetle-low.glb`. Modify `models/mergeCar.ts`, `models/mergeCar.test.mjs`, `hunt/hunterBody.ts`, `hunt/HuntDirector.tsx`, `hunt/YellowCar.tsx`, `public/models/CREDITS.md`.

**Interfaces — produces:** `HUNTER: Car` in `hunt/hunterBody.ts` in place of `HUNTER_CAR`. It is not in `CARS`, so nobody can choose it.

**Measured in the original** (metres, nose towards -z): front axle z -1.1185, rear axle 1.117, tyre radius 0.2945, tyre centres 0.6205 to each side, headlights at y 0.557 and z -1.605. The real wheelbase is 2.4 m, so everything is scaled by 1.0735.

- [ ] **Step 1: Write the failing tests**
  - `mergeCar.test.mjs`, `'a material with a picture keeps its place on it'`: two meshes with a `map` and `uv` merge into one geometry whose `uv` holds both in order. Without a `map` there is no `uv`.
  - `scripts/beetle.test.mjs`, loading the file as `scripts/car-models.test.mjs` does. First set `globalThis.self = globalThis` and `globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })`: without them `GLTFLoader` cannot open a file with pictures in Node.
    - Nodes "Body" and "Wheel". Body and four wheels together have at most 34,000 triangles. The file is smaller than 1.5 MB. A wheel is at most three meshes.
    - Lamp roles are exactly `head` and `tail`. The heads lie in front (z > 0) and the tails behind. No head is higher than 0.72 m above the road, and no tail is within 0.05 m of the middle. There is a transparent material without a role.
    - The paint and the wheel have a `map`. No node name contains "cockpit".
    - Size of the Body: 1.45 to 1.65 m wide, 4.0 to 4.2 m long. The wheel has a radius within 0.006 of `HUNTER.spec.radius`, and its outer side faces +x, as `wheelMatrix` expects.
    - `buildRemoteBody` gives four meshes; the paint has a `map` and a `uv`, also when see-through.
    - Its lowest point, standing on its wheels, is not below the road.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: `mergeCar.ts`:** copy `uv` when the material of the batch has a `map`. Nothing changes for the cars there are, which have none.
- [ ] **Step 4: Write `scripts/build-beetle.mjs <beetle.glb> [--out=file]`** with `scripts/lib/glb.mjs` and `sharp`.
  - Leave out every mesh whose name begins with `cockpit`. Nothing is modelled behind the windows of the game's cars, so the glass is dark and solid.
  - Place on the car: `x' = -1.0735 x`, `y' = 1.0735 y`, `z' = -1.0735 (z + 1.1185) + 1.392`, and turn the normals the same way (a half turn, no mirroring).
  - `skin` becomes the material "Beetle paint" with its picture as JPEG, 1024 pixels, quality 85, roughness 0.62, metalness 0.1.
  - `chrome` gets metalness 0.95 and roughness 0.3. `nodamage` and `undercarriage` become dark trim, `black` is rubber.
  - Lamps, by place in the original, with the values of `head`, `tail` and `lens` in `scripts/build-cars.mjs`:
    - `lights` in front (z < 0), up to y 0.70: `role: "head"`.
    - `lights` in front, above y 0.70: the indicators on the wings. Dark orange trim, no role, no light.
    - `lights` behind, within 0.05 of the middle: the lamp of the number plate. Trim, no role, no light.
    - `lights` and `tlights` behind, the rest: `role: "tail"`.
    - `tlights` in front: the clear glass over the headlights, `lens`, no role. `buildRemoteBody` needs one transparent mesh without a role; with none it throws.
  - Wheel: only the triangles with x > 0 and z < 0, moved so that the hub (0.6205, 0.2945, -1.1185) lies at 0, then scaled, not turned. Tyre, wheel with its picture, and chrome.
- [ ] **Step 5: Describe the car** in `hunterBody.ts`: `HUNTER` is `CARS.saga` with `maker: "Volkswagen"`, `name: "Beetle"`, `short: "Beetle"`, all three `files` lists `["/models/beetle-low.glb?v=1"]`, `paint: "Beetle paint"`, `beam: { y: 0.6, z: 1.91 }`, and `spec` with `wheelbase: 2.4, frontTrack: 1.332, rearTrack: 1.332, radius: 0.316, frontWeight: 0.42`. The paint colour is now a tint over the picture: start with `#d8cdb8`. Use `HUNTER` in `HuntDirector.tsx` and `YellowCar.tsx`.
- [ ] **Step 6: Build the file, run the tests**, the models, multiplayer and hunt suites, `scripts/car-models.test.mjs`, tsc and eslint. Expected: PASS.
- [ ] **Step 7: Look** at it in a hunt: standing in the other lane, in the mirror, passing, see-through close to the camera, and on the caught screen. It must read as yellow in the dark, its lamps must sit where the glare is, the wheels must turn the right way and touch the road. Compare the frame rate with the Saga on the same place.
- [ ] **Step 8: Credits.** Add to `CREDITS.md`, below the other cars: title, creator (https://sketchfab.com/joseclaudio162001), source (https://sketchfab.com/3d-models/68-vw-beetle-bumblebee-skin-gmod-c0755aa173044afbaf2998ba389d4461), licence CC BY 4.0 with its link, the changes made here, and that the creator does not endorse them. The file also holds uncommitted lines of the entrance work: commit only this part of it (`git add -p`).
- [ ] **Step 9: Commit** `feat(game): the Yellow Car is an old Beetle`

The touch box of the rules (`WIDE`, `LONG` in `hunter.ts`) stays as it is. The Beetle is about 15 cm narrower than the box and as long, so a touch can come a hand's width early. Changing it would change Night 2.

---

### Task 8: Phones, a last look, and the notes

**Files:** Modify `hunt/mirror.ts` and `hunt/YellowCar.tsx` only if the budget is missed. Modify the spec and `docs/puncak-racing-game-design.md`.

- [ ] **Step 1: Measure here first.** With `/game?perf`, a phone-sized view and the level Low, compare `__GAME_PERF__` on the same stretch at night with and without a hunt. This only finds big mistakes; a computer is not a phone.
- [ ] **Step 2: The owner measures on a real phone:** Settings, Show FPS on, a fixed quality level, Adaptive resolution off. Drive free at night, then hunt, on the same place. The hunt must show at least 87% of the frames per second.
- [ ] **Step 3: Only if it is missed:** draw the picture of the mirror at 0.6 of its pixels on Low and Potato. The box on the page keeps its size, and the size of the lamps (`uTall`) follows the smaller picture. If that is not enough, draw it 12 times a second instead of 15. Measure again.
- [ ] **Step 4: Play through in the browser** with keyboard, touch and reduced motion: Home, Night 1, caught, again, escape, Night 2 opens, pause, start again, leave, Home, times shown. Then once with Gentle scares. Afterwards remove `genting_hunt_nights` and reset the size of the view.
- [ ] **Step 5: Run every suite of the game,** `scripts/beetle.test.mjs`, tsc, eslint and `npx next build`. Expected: no failure.
- [ ] **Step 6: Bring the notes up to date:** what was measured, and what differs from the spec.
- [ ] **Step 7: Commit** `docs(game): the Yellow Car's three nights`
- [ ] **Step 8: Before release,** a person plays three runs with headphones, one of them on a phone and one with a controller.
