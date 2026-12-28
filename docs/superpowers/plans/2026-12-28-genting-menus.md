# Genting Drift Menus Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A home screen that keeps the run, a one-press pause menu, one Settings screen, a Race screen with the route on a map, and one leaderboard with a car filter.

**Architecture:** A small store holds a stack of menu screens, so Home and pause open the same components. One key and controller hook serves them all. The room server gets a second table with the best result per car; answers stay readable for old pages, and new pages work with an old server.

**Tech Stack:** Next.js 16, React 19, zustand 5, CSS modules, Cloudflare Durable Objects (SQLite), `node --test` with TypeScript stripping.

**Spec:** `docs/superpowers/specs/2026-12-28-genting-menus-design.md`, pictures `2026-12-28-genting-menus-mockups.jpg`. Read both first.

## Global Constraints

- Paths below are under `components/game/` unless they start with `realtime/` or `docs/`.
- `PROTOCOL` does not change. The room server is deployed before the site, and only when the owner asks.
- **Do not commit, push or deploy unless the owner asks.** Never add a co-author line. Each task ends with its checks instead of a commit.
- Another session may work in this folder. Change only files named here. `world/blockedTrees.ts` is not ours. Never stop the server on port 3000.
- No emoji, no new dependencies, no new colours or fonts. Reuse the classes of `ui/menu.module.css`.
- Every setting of today stays. Saved builds, bests, name, route, volumes and graphics keep their storage keys.
- Targets at least 44 px, text contrast 4.5:1, state never by colour alone, motion only under `prefers-reduced-motion: no-preference`.
- At 812 x 375 pause does not scroll. Times keep today's form, `09:41.2`.
- Read the guide in `node_modules/next/dist/docs/` before using a Next.js API not already used in the file.
- Tests: `node --test "realtime/*.test.mjs" "components/game/**/*.test.mjs"`. Types: `npx tsc --noEmit` and `npm run check` in `realtime/`. Lint: `npx eslint components/game realtime`.

## Review Focus

1. **Esc or Start closes a menu and the same press opens pause again**, because driving keys listen too. Expected: one press, one step. Test in Task 4.
2. **A car changed on Home and a race joined within the same second.** The server must know the new car before the answer. Test in Task 3.
3. **The site is new and the server old, or the other way round.** No car switch, no error, all-cars list as today. Test in Task 2.
4. **A race is asked while a name or an invite link is being typed.** J and N stay letters. Test in Task 9.
5. **A run waiting on Home while the room is lost, full or left.** Continue driving still works, alone. Test in Task 3.

## Files

| File | Job |
|---|---|
| `realtime/scoreBook.ts`, `realtime/worker.ts` | best per car, `car` in lists |
| `multiplayer/scoreMessages.ts`, `scores/scores.ts` | the messages and the client |
| `ui/stageStore.ts` (new) | the `useStage` store alone, so `connection.ts` can read it without a circle |
| `ui/stage.ts` | what moves between Home and the road |
| `ui/menuStore.ts` (new) | which screen is open, and Back |
| `ui/useMenuKeys.ts` | keys and controller of every menu |
| `ui/RowList.tsx` (new) | rows with help, from `PauseMenuView.tsx` |
| `ui/SettingsScreen.tsx`, `ui/settingsRows.ts` (new) | Settings |
| `ui/FriendsScreen.tsx` (new), `ui/friendsRows.ts` | Friends |
| `race/RaceScreen.tsx`, `race/RouteMap.tsx`, `race/raceChoice.ts` (new) | Race |
| `scores/LeaderboardScreen.tsx`, `scores/boardView.ts` (new) | Leaderboard |
| `ui/PauseMenu.tsx`, `ui/pauseButtons.ts`, `ui/RestartSign.tsx` (new) | pause |
| `ui/startNames.ts` (new) | the names of the start points, without loading the route |
| `race/RaceInvitation.tsx` (new) | the strip on menu screens |
| `ui/MenuScreens.tsx`, `ui/Screens.module.css` (new) | shows the open screen; styles moved from `RacingPauseMenu.module.css` |
| Deleted in Task 8 | `RacingPauseMenu.tsx`, its CSS, `PauseMenuView.tsx`, `race/raceRows.ts`, `scores/boardRows.ts`, `ui/startPointRow.ts` and tests that only cover them |

---

### Task 1: The best result in each car, on the server

**Files:** Modify `realtime/scoreBook.ts`, `realtime/worker.ts`. Test `realtime/scoreBook.test.mjs`.

**Interfaces**
- Produces: `ResultTable.lists(viewer, hidden?, shown?, route?, car?: CarId): ScoreLists`; `ScoreBook.list(key, route?, car?)`; `Scores.list(key, route, car?)`; `Room.scores(viewer, blocked, route, car?)`.
- `ScoreList` gains `of?: number` and `near?: ScoreRow[]`: the player's row with up to two above and two below, in order, only when that row is outside `rows`. `own` stays for older pages.

- [ ] **Step 1: Write the failing tests** (helpers `open`, `race`, `keyOf` exist in the file)

```js
const inCar = (book, car, viewer = 'nobody') => book.list(keyOf(viewer), 'full', car).global.time.rows.map(({ place, name, result }) => `${place} ${name} ${result}`);

test('each car keeps its own best, and the list of all cars stays as it was', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1);
  race(book, 'Ali', 600_000, 2, { car: 'myvi' });
  race(book, 'Ali', 590_000, 3, { car: 'myvi' });
  race(book, 'Ali', 595_000, 4, { car: 'myvi' });
  race(book, 'Mei', 580_000, 5, { car: 'myvi' });
  assert.deepEqual(inCar(book, 'myvi'), ['1 Mei 580000', '2 Ali 590000']);
  assert.deepEqual(names(book), ['1 Ali 480000', '2 Mei 580000']);
  assert.deepEqual(inCar(new ScoreBook(sql), 'myvi'), ['1 Mei 580000', '2 Ali 590000'], 'after a sleep');
});

test('results from before are in the list of their car, and looking writes nothing', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1, { car: 's70' });
  sql('DELETE FROM car_results');
  const again = new ScoreBook(sql);
  assert.deepEqual(inCar(again, 's70'), ['1 Ali 480000']);
  assert.equal(sql('SELECT * FROM car_results').length, 0);
  race(again, 'Mei', 500_000, 2);
  assert.equal(sql('SELECT * FROM car_results').length, 2);
});

test('a better result that an older server stored counts for its car', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1);
  sql('UPDATE results SET result = 470000');
  assert.deepEqual(inCar(new ScoreBook(sql), 's15'), ['1 Ali 470000']);
});

test('names, hiding, blocking and removing reach the lists of the cars', () => {
  const { book } = open(), number = name => book.list(keyOf('x'), 'full', 'myvi').global.time.rows.find(row => row.name === name)?.number;
  for (const [i, name] of ['Ali', 'Mei', 'Siti'].entries()) { race(book, name, 480_000 + i, i); race(book, name, 600_000 + i, i, { car: 'myvi' }); }
  book.race({ key: keyOf('Ali'), name: 'Ali B', kind: 'time', car: 's15', result: 700_000 }, 9);
  book.show(keyOf('Mei'), false);
  assert.deepEqual(inCar(book, 'myvi'), ['1 Ali B 600000', '2 Siti 600002']);
  book.owner({ act: 'remove', number: number('Siti'), kind: 'time', route: 'full' });
  assert.deepEqual(inCar(book, 'myvi'), ['1 Ali B 600000']);
  book.owner({ act: 'block', number: number('Ali B'), route: 'full' });
  assert.deepEqual(inCar(book, 'myvi'), []);
});

test('a player below the 50 sees who is around them, and how many there are', () => {
  const { book } = open();
  for (let i = 1; i <= 60; i++) race(book, `P${i}`, 400_000 + i * 1000, i);
  const { time } = book.list(keyOf('P55')).global;
  assert.deepEqual([time.rows.length, time.of, time.own.place, time.near.map(({ place }) => place)], [50, 60, 55, [53, 54, 55, 56, 57]]);
  assert.deepEqual(book.list(keyOf('P60')).global.time.near.map(({ place }) => place), [58, 59, 60]);
  assert.equal(book.list(keyOf('P50')).global.time.near, undefined);
});
```

  Also extend 'a room list needs no players table': after `table.clear()` the list of `s15` is empty too, in memory and after loading again.
- [ ] **Step 2: Run** `node --test realtime/scoreBook.test.mjs`. Expected: the five new tests fail.
- [ ] **Step 3: Implement in `ResultTable`.**
  - `CREATE TABLE IF NOT EXISTS car_results (kind, key, car, number, name, result, at, PRIMARY KEY (kind, key, car)) WITHOUT ROWID`, same column types as `results`.
  - The constructor loads it, then compares every row of `results` and `route_results`: one that is missing or better than its car row goes into memory and into an `unsaved` list. The next `put` writes `unsaved` first. No list request writes a result.
  - `put` keeps today's return value and updates the car row by the same `isBetter`. Renaming, `remove` and `clear` cover the new table.
- [ ] **Step 4: Pass `car` through `ScoreBook.list`, `Scores.list` and `Room.scores`** in `worker.ts`. A room without results answers `{ rows: [], own: null, of: 0 }` for both kinds.
- [ ] **Step 5: Run** the realtime tests and `npm run check`. Expected: 0 fail, no type errors.

### Task 2: Asking for a list of one car

**Files:** Modify `multiplayer/scoreMessages.ts`, `scores/scores.ts`, `realtime/worker.ts`. Test `multiplayer/scoreMessages.test.mjs`, `scores/scores.test.mjs`.

**Interfaces**
- Consumes: Task 1.
- Produces: request `{ t: "list"; key; route; room?; car?: CarId }`; `loadScores(room: string | null, route: RouteId, car?: CarId)`; `fetchList(room, route, car?): Promise<ListReply | null>`, which does not touch the store (for the result card).

- [ ] **Step 1: Write the failing tests**
  - `parseScoreRequest` keeps `car: "myvi"`, returns null for `car: "bus"`, and accepts a list without `car`.
  - `parseListReply` accepts today's answer unchanged (`of` and `near` undefined) and an answer with both; it returns null when `near` holds a broken row or `of` is not a whole number of 0 or more.
  - `loadScores(null, "full", "myvi")` sends `car`; two calls that differ only in `car` clear the old list; `showMe` loads the same car again.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** `loaded` and `looksAt` in `scores.ts` include the car. `answer()` in `worker.ts` passes `request.car`.
- [ ] **Step 4: Run** the full tests and both type checks. Expected: 0 fail.

### Task 3: Home keeps the run and the room

**Files:** Create `ui/stageStore.ts`. Modify `ui/stage.ts`, `multiplayer/connection.ts`, `ui/friendsRows.ts`, `GentingDriftGame.tsx`, `race/RaceDirector.tsx`. Test `ui/stage.test.mjs`, `multiplayer/connection.test.mjs`, `ui/friendsRows.test.mjs`.

**Interfaces**
- Produces, in `stageStore.ts`: `useStage` with `{ stage; joining: boolean; waiting: boolean; wish: RaceWish | null }`, `type RaceWish = { kind: RaceKind; route: RouteId }`.
- Produces, in `stage.ts`: `goHome(): void`, `continueDriving(): void`, `driveToRace(wish: RaceWish): void`; today's exports stay, `useStage` is re-exported.
- `friendsRows(room, copying, actions, places, locked?, onRoad = true)`.

- [ ] **Step 1: Write the failing tests**
  - `goHome()` from the road: stage `start`, `waiting` true, the game paused, score and `resumeAt` kept, room status unchanged.
  - `continueDriving()`: stage `drive`, `waiting` false, not paused, score kept. The same after `leaveRoom()` and with the status `reconnecting` or `full`.
  - `localStatus()` is `"workshop"` while the stage is `start`; going Home in a room sends one state with that status.
  - Three car changes within a second on Home send one `profile`, 1000 ms after the last. `sendRace(...)` with one pending sends `profile` first, then the race message.
  - `driveToRace` alone starts the race at once. In a room it sets `wish` and sends nothing yet.
  - The rows of friends with `onRoad = false` are unavailable with the help "Continue driving to go to them." The words for the status `workshop` are "In the menus" and "Ali is in the menus. You can go there once they drive again."
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** `goHome` uses `park(carPlace.read())`, as `openGarage` does. `continueDriving` uses `leaveWorkshop()`. `watch()` in `connection.ts` also follows `useStage`. On the road profile changes go out at once, as today.
- [ ] **Step 4: Fulfil the wish** in `RaceDirector`: when `localCar.ready`, the car exists and `worldGround.ready` is true there, clear `wish` and call `startRace`. Any answer but `"started"` only drops it: the invitation or the connection sign is already on the screen.
- [ ] **Step 5: Read the handling level at the start.** Move `initAssistFromStorage()` from `SimpleGameHUD` to the first effect of `GentingDriftGame`.
- [ ] **Step 6: The Workshop and Home.** From Home with a run waiting, `Garage` gets `driving`: Fit & drive saves and calls `continueDriving()`, leaving returns to Home. `Garage` therefore takes `onLeave` and `onDrive` in place of `onClose`.
- [ ] **Step 7: Run** the full tests and types. Expected: 0 fail.

### Task 4: One set of keys for all menus

**Files:** Create `ui/menuStore.ts`, `ui/RowList.tsx`, `ui/Screens.module.css`. Modify `ui/useMenuKeys.ts`. Test `ui/menuStore.test.mjs`, `ui/menuKeys.test.mjs`.

**Interfaces**
- `type Screen = "race" | "friends" | "settings" | "leaderboard" | "restart"`; `useMenu` with `{ stack: Screen[] }`; `openScreen(screen)`, `backScreen(): boolean` (false at the bottom), `closeScreens()`.
- `useMenuKeys(root, back?, { page?: (by: 1 | -1) => void, recover?: () => void })`.
- `menuKey(event: { key; repeat; inField; modified }): { do: "go"; way: Direction } | { do: "back" } | { do: "page"; by: 1 | -1 } | { do: "recover" } | { do: "swallow" } | null`, a plain function that the hook uses.
- `RowList({ rows, label, notice? })`; `type MenuRow` is today's `PauseRow`, moved here.
- Marks in the page: `data-item` can be reached, `data-first` starts, `data-stepper` around a value whose two buttons carry `data-turn="-1"` and `data-turn="1"`.

- [ ] **Step 1: Write the failing tests**
  - Stack: opening Race, then Leaderboard, then Back gives Race; Back at the bottom returns false; opening the screen that is on top does not add it twice.
  - `menuKey`: arrows and WASD go; Q, E, PageUp, PageDown change page; Escape goes back; R recovers; Enter with `repeat` is swallowed; in a field only Escape, ArrowUp and ArrowDown do something, and `j`, `w`, `q`, `r` return null. With Ctrl, Alt or Meta held (`modified`) it always returns null, so Ctrl+R still reloads.
  - One Escape while paused, with the hook's listener and `listenToKeys()` both on `window`: the game is running afterwards, whichever was added first.
  - The same for one press of Start, with the hook's `poll` and the one of `useGamepad` in either order. Closing by Start therefore waits until the button is let go.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.**
  - The listener is on `window` in the capture phase and stops only the keys it acts on, so fields keep the others.
  - Left and right on an item inside `data-stepper` press its `data-turn` button; otherwise they move by `nearest`.
  - Controller: today's behaviour, plus LB and RB for pages. Start closes the menu on the road and is Back on Home. A button held from the screen before does nothing.
  - When the focused element disappears, focus goes to the row `keepSelection` picks, or to `data-first`.
- [ ] **Step 4: Build `RowList`** from the row markup of `PauseMenuView` with its styles, help line, field and `aria-live` rules.
- [ ] **Step 5: Run** the full tests. By hand: the start screen and the Workshop still work with keys and a controller.

### Task 5: Settings

**Files:** Create `ui/SettingsScreen.tsx`, `ui/settingsRows.ts`. Modify `ui/graphicsRows.ts`, `ui/StartScreen.tsx`. Test `ui/settingsRows.test.mjs`, `graphics/graphicsRows.test.mjs`.

**Interfaces**
- `SETTINGS_PAGES = ["Driving", "Graphics", "Sound", "Controls"] as const`; `type SettingsRows = Record<SettingsPage, { rows: MenuRow[]; more?: { label: "Advanced" | "More"; rows: MenuRow[] } }>`.
- `SettingsScreen({ onBack }: { onBack: () => void })`.

- [ ] **Step 1: Write the failing test** with these exact labels

| Page | rows | more |
|---|---|---|
| Driving | Handling, Camera, Time and weather | |
| Graphics | Quality, Frame limit, Show FPS | Advanced: Adaptive resolution, Resolution scale, View distance, Vegetation, Shadows, Reflections, Effects |
| Sound | Sound, Volume, Radio, Radio volume | More: Engine volume, Tyre volume, Friends' sound |
| Controls | Keyboard, Controller, D-pad steering, Vibration, Adaptive triggers | |

  Also: Keyboard is absent on touch without a controller; every one of these labels exists exactly once.
- [ ] **Step 2: Run it.** Expected: fail.
- [ ] **Step 3: Implement.** Move the row code out of `RacingPauseMenu`, with its help texts and the controller test. The page last used lives in a module variable. Back on an Advanced list goes to the page, then out.
- [ ] **Step 4: Use it on the start screen** in place of `RacingPauseMenu`.
- [ ] **Step 5: Check** at 812 x 375 and 1280 x 720 that every row changes its setting and is kept after a reload (the camera is not, as today). Run the full tests.

### Task 6: Friends and Race

**Files:** Create `ui/FriendsScreen.tsx`, `race/RaceScreen.tsx`, `race/RouteMap.tsx`, `race/raceChoice.ts`. Modify `ui/routeMap.ts`, `ui/StartScreen.tsx`. Test `race/raceChoice.test.mjs`, `ui/routeMap.test.mjs`.

**Interfaces**
- `routePart(from: number, to: number): string` and `overviewAt(metres: number): Point` in `routeMap.ts`.
- `type RaceChoice = { kind: RaceKind; car: CarId }`; `shownCar(choice): CarId` (`"s15"` for drift); `startChosen(choice, route): "started" | "busy" | "offline"`.
- `useRaceChoice`: a store with the `RaceChoice`, so that looking at the leaderboard and coming back keeps it. `openRace()` in `raceChoice.ts` sets its car to the player's own, keeps the last event, and opens the screen.
- `RaceScreen({ onBack })`, `FriendsScreen({ onBack })`.
- Consumes: `driveToRace` (Task 3), `RowList` and `openScreen` (Task 4), `fetchList` (Task 2).

- [ ] **Step 1: Write the failing tests**
  - For every route `routePart(begin, end)` starts at `overviewAt(begin)` and ends at `overviewAt(end)` within 0.1, and each of its points is within 0.6 of `overviewPath`; `descent` begins where `full` ends, within 1.5.
  - Turning to drift shows the S15, turning back shows the car from before, and the saved build is untouched until `startChosen`.
  - `openRace()` forgets a car that was only looked at; opening the leaderboard and going back does not.
  - `startChosen` saves the car, keeps each car's setup and the paint, rebuilds the car on the road only when it differs, and closes the menus. `"busy"` and `"offline"` save nothing.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement the functions**, then `RouteMap`: `overviewPath` faint, the part in `--pick`, "Start" and "Finish" as words beside their dots, `aria-hidden`. `RaceScreen` is loaded with `next/dynamic`, so the road's points stay out of the first page load.
- [ ] **Step 4: Build `RaceScreen`** as in pictures 2: event switch, Route and Car steppers, one line with way, length and the fastest of everyone (left out while loading or failed), your best from `readBests(car, route)`, **Start race** (`data-first`), **Leaderboard**. In a room: "Your friends are asked to join." While others race the button reads "Wait for the race to end" and is unavailable. Drift explains: "Only the S15 scores drift points."
- [ ] **Step 5: Build `FriendsScreen`** from the Friends page and `JoinForm`, which shows only with the status `solo`. The name is set in one place. Driving off once joined moves here.
- [ ] **Step 6: Put Race and Friends on the start screen**, in place of Play online. Check a race alone from a fresh load, for all five routes. Run the full tests.

### Task 7: Leaderboard

**Files:** Create `scores/LeaderboardScreen.tsx`, `scores/boardView.ts`. Modify `scores/scoreText.ts`, `ui/StartScreen.tsx`. Test `scores/boardView.test.mjs`.

**Interfaces**
- `boardView(list: ScoreList, all: boolean): (ScoreRow | "gap")[]`; `gapText(kind, row, above?): string`; `standingText(list, kind): string`; `boardMessage(now)` and `boardEmpty(now)` move here from `boardRows.ts` with their words; their `now` gains `car: CarId | null`.
- `LeaderboardScreen({ onBack })`. Route from `useRaceStore`, event from `useRaceChoice`. "This car" is `shownCar(choice)` when `"race"` is below it in the stack, otherwise the player's car.

- [ ] **Step 1: Write the failing tests**

```js
const row = (place, you) => ({ place, name: `P${place}`, number: place, car: 's15', result: 480_000 + place * 1000, ...(you && { you: true }) });
const list = (of, own) => { const rows = Array.from({ length: Math.min(50, of) }, (_, i) => row(i + 1, i + 1 === own)); return { rows, own: own > 50 ? row(own, true) : null, of, ...(own > 50 && { near: [own - 2, own - 1, own, own + 1, own + 2].filter(p => p <= of).map(p => row(p, p === own)) }) }; };
const places = (...args) => boardView(...args).map(entry => (entry === 'gap' ? '-' : entry.place));

test('few players are all shown, many as the first three and those around you', () => {
  assert.deepEqual(places(list(8, 7), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 7), false), [1, 2, 3, '-', 5, 6, 7, 8, 9]);
  assert.deepEqual(places(list(23, 1), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 6), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 23), false), [1, 2, 3, '-', 21, 22, 23]);
  assert.deepEqual(places(list(23, 0), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(80, 60), false), [1, 2, 3, '-', 58, 59, 60, 61, 62]);
  assert.equal(places(list(80, 60), true).length, 56);
});
```

  Also: an answer without `of` and `near` still gives a view; after a gap the first row has no distance; times give `+4.4`, drift `-1,200`; `standingText` gives "7th of 23. 1.0 s behind P6." and "1st of 23."; `boardEmpty` with a car gives "No times in the Myvi yet. Set the first one."
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement**, then the screen as in picture 5: the route stepper and up to three switches left, an `ol` right, the own row with an edge, "You" and `aria-current`. The car switch is hidden for drift and when the answer has no `of`. "Show all", "Show my results", "Try again" and **Race** on an empty list are `data-item` buttons. The list scrolls by keys and controller.
- [ ] **Step 4: Use it on the start screen.** Check at 812 x 375 against `npx wrangler dev` in `realtime/` on a free port, with 0, 5 and 60 invented players. Run the full tests.

### Task 8: Pause

**Files:** Create `ui/PauseMenu.tsx`, `ui/pauseButtons.ts`, `ui/RestartSign.tsx`, `ui/MenuScreens.tsx`, `ui/startNames.ts` (`START_NAMES`, from `startPointRow.ts`). Modify `ui/SimpleGameHUD.tsx`, `ui/stage.ts`, `race/RaceDirector.tsx`, `GentingDriftGame.tsx`. Delete the files listed above. Test `ui/pauseButtons.test.mjs`, `stores/startPoint.test.mjs`.

**Interfaces**
- `type PauseButton = "resume" | "join" | "race" | "restart" | "restart-race" | "recover" | "leave" | "friends" | "settings" | "home"`.
- `pauseButtons({ view, solo }: { view: RaceScreenView | null; solo: boolean }): PauseButton[]`, the first one leads. `RaceScreenView` is today's type `RaceScreen` in `useRaceStore.ts`, renamed so that it does not clash with the component.
- `MenuScreens({ root, onBack })` shows the top of the stack, or `root`.

- [ ] **Step 1: Write the failing test**

| view | solo | buttons |
|---|---|---|
| null or `result` | any | resume, race, restart, recover, friends, settings, home |
| `racing` | true | resume, restart-race, recover, leave, settings |
| `racing` or `waiting` | false | resume, recover, leave, friends, settings |
| `asking` | false | join, resume, race, restart, recover, friends, settings, home |

  Also: turning the start point in the restart sign changes nothing until Restart; Cancel keeps the run and its start point; Restart begins at the chosen one.
- [ ] **Step 2: Run it.** Expected: fail.
- [ ] **Step 3: Implement** as in pictures 3. The header shows the event and route, or "Free drive" with the car and the score. Leaving a race asks with today's words. The restart sign adds "Your drift score will be lost." only when there is a score. **Restart race** is `leaveRace()`, then `startRace` with the same event and route. Resume closes the stack. R recovers the car on the pause screen only.
  `RaceDirector` sets the event in `useRaceChoice` when it puts the car on the line, so the leaderboard opens on the event last raced, also after an invitation.
- [ ] **Step 4: Open the right screen.** An invitation, `hostOnline` and `joinOnline` open Friends on top of pause. Any other pause opens at the buttons.
- [ ] **Step 5: Delete the old menu** and move over the tests whose behaviour lives on. `grep -rn "RacingPauseMenu\|PauseMenuView\|raceRows\|boardRows\|startPointRow" components` finds only this plan's replacements.
- [ ] **Step 6: Check** with finger, keyboard and controller at 667 x 375 and 812 x 375: no scrolling, every button works, one press of Esc or Start closes. Run the full tests.

### Task 9: A race asked while a menu is open

**Files:** Create `race/RaceInvitation.tsx`. Modify `race/useRaceKeys.ts`, `ui/MenuScreens.tsx`, `ui/StartScreen.tsx`. Test `race/raceKeys.test.mjs`.

**Interfaces**
- `answerInMenu(code: string, inField: boolean): boolean`: J or N, true when it answered.
- `RaceInvitation()` shows nothing unless `viewOf` is `"asking"`.

- [ ] **Step 1: Write the failing tests:** J joins and N declines while paused and on Home; both do nothing in a field or when nobody asks; joining from Home sets the stage to `drive`, closes the menus and sends the answer; a car that cannot drift joins in the S15.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** The strip uses `popupText`, is a `role="status"` for its first line only, and never takes focus. Its two buttons are `data-item`. Controller: right stick yes, left stick no. The answer goes out at once, then the road loads.
- [ ] **Step 4: Check with two browser windows** on every screen from Home and from pause. The strip covers no button at 812 x 375. The Workshop stays without it. Run the full tests.

### Task 10: Home

**Files:** Modify `ui/StartScreen.tsx`, `ui/StartScreen.module.css`, `GentingDriftGame.tsx`. Test `ui/stage.test.mjs`.

- [ ] **Step 1: Write the failing test:** `homeLead({ waiting, startPoint })` in `stage.ts` gives `{ title: "Drive", text: "Free drive from Genting Sempah." }` with the name of the chosen start point (`START_NAMES` from Task 8), or `{ title: "Continue driving", text: "Your place and score are kept." }`.
- [ ] **Step 2: Run it, implement it, run it again.** Expected: fail, then pass.
- [ ] **Step 3: Lay out Home** as in picture 1: the lead over two columns, then Race, Friends, Workshop, Leaderboard, Settings. In a room a line shows `roomBadge`. The view comes from `useMenu`, and Back focuses the button that was used.
- [ ] **Step 4: Connect Home in pause** to `goHome()`.
- [ ] **Step 5: Check** at 667 x 375, 812 x 375, 375 x 812 and 1280 x 720. Drive, collect a score, go Home, change the car, continue: same place, same score, new car. Do it again in a room with a second window: the friend reads "In the menus", then sees the car again. Run the full tests.

### Task 11: After a race

**Files:** Modify `race/RaceHud.tsx`, `race/RaceHud.module.css`, `scores/scores.ts`, `scores/scoreText.ts`. Test `scores/scoreText.test.mjs`.

**Interfaces**
- `resultStanding({ news, kind, car, result, all, inCar }): { heading: string | null; rows: ScoreRow[]; line: string } | null`, where `all` and `inCar` are `ScoreList | null`.

- [ ] **Step 1: Write the failing tests**
  - Global `improved`: rows are the player's neighbours in `all`, one above and one below, and the line is "Next to beat: Farah, 4.4 s ahead."; in first place it is "Nobody is faster."
  - Not improved, but the player's row in `inCar` has exactly this result: the neighbours of that list, heading "In the Myvi".
  - Neither: no rows, "Your best in the Myvi is still 09:41.2, 3rd of 9."
  - Not counted, hidden, a room race, or lists that are missing or have no `of`: exactly today's `scoreLine`.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement.** After a counted run alone, fetch the list for all cars when it improved, otherwise the list of the car. One request for each finished run. Show nothing of a list that arrives after another race began.
- [ ] **Step 4: Lay out the card** as in picture 6. Buttons: **Race again** (one press, J), **Change car or route** (pauses and opens Race), **Keep driving** (N). In a room the places of the race stay first.
- [ ] **Step 5: Check** a new best, a slower run and a first run in another car against the local server. Run the full tests.

### Task 12: The whole

**Files:** Modify `README.md`, `realtime/smoke-scores.mjs`.

- [ ] **Step 1: Extend `smoke-scores.mjs`:** ask for a list with `car`, and expect `of`. Run it against a local server.
- [ ] **Step 2: Old and new together:** the new page against the server of `main` in a temporary worktree (no car switch, no error), and the page of `main` against the new server.
- [ ] **Step 3: Every way in and out:** each screen from Home and from pause, Back from each, with finger, keyboard and controller, at the four sizes and at 200 % text. Measure target sizes and contrast on the page and report the numbers.
- [ ] **Step 4: Count presses:** Restart is 2 from driving, a common setting at most 3, a repeat race 1.
- [ ] **Step 5: Frame rate:** `?perf`, the same drive before and after. Expected: no lower beyond normal variation. Report both.
- [ ] **Step 6: README:** the menu section, the leaderboard section (cars, the new table, server first), the file list, the keys.
- [ ] **Step 7: Run** the full tests, both type checks, lint, `npx next build` and `npx wrangler deploy --dry-run`. Report the real output.
- [ ] **Step 8: Fresh review** of the whole change against the spec, then fix what it finds. Then ask the owner about committing and publishing.
