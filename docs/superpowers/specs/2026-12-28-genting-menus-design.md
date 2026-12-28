# Genting Drift menus: home, short pause, Settings and leaderboard

Status: approved by the owner on 28 December 2026. A second reader has checked it against the code. Pictures: `2026-12-28-genting-menus-mockups.jpg` (names and times in them are made up).

## Why

The owner said: the UX does not feel great, everything is in pause, pause feels crowded, settings are hard to find, and the leaderboard is separated by route, car and type.

Measured on 28 December 2026 at 812 x 375, a phone on its side: pause has 38 rows on 6 pages, and at most 4 rows of a page are visible at once. The Drive page alone mixes 10 jobs.

## Who decided what

- **The owner decided:** a home screen, a short pause, one Settings page, a simpler leaderboard ("Home and short pause"). The Race screen shows the route.
- **The owner left to us:** everything else ("you decide based on pro ux"). Those choices are marked **Our call**.

## Goals

1. Anything needed in the middle of a drive is one press after pause, without scrolling on a phone on its side.
2. Each job has one home: racing on Race, the car in Workshop, preferences in Settings, results on Leaderboard.
3. A common setting is at most three presses from driving: pause, Settings, page.
4. Each player sees their own place without searching.
5. Finger, keyboard and controller can all do everything.

## Not in this work

Ghost cars, medals, search in Settings, a reset button for settings, accounts, a friends list, a map as the menu, a new look, cabin or bonnet view. The driving screen's gauges and pads stay as they are.

## What would make it a failure

- A room player must leave the room, or lose their place on the road, to use a menu.
- A setting that exists today is gone.
- A saved result, best time, setting or car is lost.
- Starting a repeat race takes more presses than today from the result card.

## Approaches

1. **Home and short pause. Chosen by the owner.** Fixes the cause and builds on the start screen that exists. Costs: most menu screens change, and the car filter needs a room server update.
2. **Tidy the pause menu only.** Quickest, but racing, workshop and leaderboard stay in pause, which is the complaint.
3. **The Genting map as the menu.** Most character, most work, and small targets are hard on a phone or controller.

## The screens

### 1. Home

The start screen (`ui/StartScreen.tsx`) becomes the hub, reachable from pause.

- The big button: **Drive** ("Free drive from Genting Sempah", or the start point last used). It starts at once.
- When a run is waiting it reads **Continue driving** and goes back to the same place with the same score.
- Below, in two columns: **Race, Friends, Workshop, Leaderboard, Settings**. The car picker, name and footer stay.
- **Our call: Home keeps the run.** It works as the Workshop does today: `park()` keeps the car's place and score, the road is taken down, and `leaveWorkshop()` brings it back. So Home asks nothing in a free drive.
- **Our call: Home keeps the room.** The connection goes on, as in the Workshop. `localStatus()` answers `workshop` on Home too, and the words friends see change from "Workshop" to "In the menus". The protocol does not change.
- **Our call: creating or joining a room goes to the road at once, as today**: creating opens pause on Friends with the link, joining drives off. So on Home in a room there is always a run waiting. Friends then shows the room, the link and **Leave room**. Going to a friend works from the road only; on Home the row says "Continue driving to go to them."
- Changing the car while a run waits puts the new car at the same place, as the Workshop does. In a room the new car is told to the others once the picker has been still for a second, so quick turning does not reach the server's limit.
- **Our call: the Workshop, opened while a run waits,** keeps **Fit & drive**, which goes straight to the road, and leaving without saving goes back to Home.

### 2. Race

One screen, opened from Home and from pause.

- **Event:** Time attack or Drift race.
- **Route:** left and right through the five routes. **A map shows the whole road faintly and the chosen route in yellow, with Start and Finish marked**, drawn from the real road. Beside it: from where to where, and the length.
- **Car:** left and right through the six cars, with each car's saved setup. **Our call: the choice counts only when Start race is pressed.** Back changes nothing. Drift race allows only the S15, so the row then reads "S15" and says why; turning back to Time attack shows the car chosen before. After a race the player keeps the car they raced in, as today. The question "Switch to the S15?" goes away, because the row has said it.
- **Your best** in this car, and the fastest result of everyone. When the leaderboard cannot be reached the second line is left out; starting never waits for it.
- **Start race**, and **Leaderboard**, which opens on this route and event.
- In a room Start race asks the others to join, as today, and a line says so. While others race, the button reads "Wait for the race to end".
- From Home, Start race loads the road and goes to the start line. **Our call: in a room the others are asked only when the road and the car are there,** because the room's countdown does not wait for a slow phone. If someone else has started a race meanwhile, their invitation is shown instead. In a free drive a race ends that run's place on the road, as today.
- The map: `routeMap.ts` gets a function for the part of the climb between two metres; `RACE_ROUTES` has `begin` and `end`. Start and Finish have words, not only colours. The words are also in the text beside the map, so the map is hidden from screen readers.

### 3. Pause

A big **Resume** and up to six buttons, no pages, no scrolling.

| When | Buttons after Resume |
|---|---|
| Free drive | Race, Restart, Recover car, Friends, Settings, Home |
| Race alone | Restart race, Recover car, Leave race, Settings |
| Race in a room | Recover car, Leave race, Friends, Settings |
| Asked to a race | **Join race** leads, Resume comes next, then as in a free drive |

- **Our call: Race is in pause too.** Friends in a room start races from the road, and going through Home would be slower.
- **Restart** opens a small sign: the start point (left and right), **Restart** and **Cancel**. It warns when a drift score would be lost. This is the only place for the start point, and it applies only when Restart is pressed. So the question "Start a new run?" after Resume goes away.
- **Restart race** begins the same event, route and car again at once. Not in a room, where it would be unfair.
- **Leave race** asks first, as today.
- An invitation link still opens pause first, on Friends, as today.
- Esc, Start on a controller and the pause button open it; Esc, B and Start close it. R still recovers the car.
- **Friends** is today's Friends page on a screen of its own, with Back. The field for a friend's invite link moves here from "Play online", and shows only outside a room.

### A friend asks for a race while a menu is open

**Our call:** every menu screen except the Workshop shows a strip at the top: who asks, the race, the seconds left, **Join** and **Not now**. J and N, or the stick presses on a controller, answer it from any screen, but not while typing. It never takes the focus by itself. In pause, Join race also leads, as in the table. Join closes the menu; from Home it loads the road first, and the driver may start late if the phone is slow. Today someone in a menu sees this only in pause, and the others wait up to 15 s for them. The Workshop stays as today.

### 4. Settings

One screen with four pages, opened from Home and pause. Driving is new; Graphics, Sound and Controls are today's three. Back returns to where it was opened. Every change counts at once and is remembered as today; the camera alone lasts only for the visit, as today. Handling must be read when the game opens, not when the driving screen first shows, or Settings on Home would show the wrong level.

| Page | Rows | Behind "Advanced" or "More" |
|---|---|---|
| Driving | Handling, Camera, Time and weather | |
| Graphics | Quality (today's Preset), Frame limit, Show FPS | Adaptive resolution, Resolution scale, View distance, Vegetation, Shadows, Reflections, Effects |
| Sound | Sound, Volume, Radio, Radio volume | Engine volume, Tyre volume, Friends' sound |
| Controls | Keyboard, Controller, D-pad steering, Vibration, Adaptive triggers | |

- It opens on Driving the first time, and afterwards on the page last used in this visit.
- **Our call:** Keyboard stays hidden on a touch screen without a controller, as today.
- "Advanced" and "More" open a second list in the same place, with Back. That is the deepest level.
- Rows keep today's design: up and down choose, left and right change, one line of help below. LB, RB, Q and E change page.

### 5. Leaderboard

One screen. The left side chooses, the right side shows.

- **Route**, then three switches: **Time / Drift**, **All cars / this car**, and in a room **Everyone / This room**.
- Opens on the route and event last raced or chosen, All cars, Everyone. "This car" is the player's current car, or the one chosen on Race when opened from there. Drift hides the car switch, because only the S15 scores.
- Up to eight players: all of them. More: the top three, a gap, then two above and two below the player. **Show all** gives the first 50. A player without a result, or in the first six, sees the first eight.
- Each row: place, name, car, result, distance to the row above. The player's row is marked with an edge, not only a colour. Under the list: "7th of 23. 4.4 s behind Farah." Times keep today's form, 09:41.2.
- Empty: "No times in the Myvi yet. Set the first one." with a **Race** button.
- Trouble: today's words, with **Try again**.
- **Show my results** (hide me from everyone) stays, as a small button at the bottom.

### 6. After a race

The result card (`race/RaceHud.tsx`) also shows the player's place with the player above and below, and how far ahead the next one is. **Our call, which list:**

- The run is the player's best in any car: the list of all cars.
- Only their best in this car: the list of this car, headed "In the Myvi".
- Neither: one line, "Your best in the Myvi is still 09:41.2, 3rd of 9", without rows.

The card asks for the list after the server has counted the run, so the finish answer does not change. With an older server it shows today's line.

Buttons: **Race again**, **Change car or route** (opens Race) and **Keep driving**. Race again stays one press. In a room the places of that race stay first, and the leaderboard line stays one line, as today.

When the server does not count a run, today's reason is shown instead of the rows.

## The room server

Today one row is kept per player, route and event: the best, with its car.

- **New table `car_results`**, one row per player, route, event and car. `results` and `route_results` stay untouched, so an older server can still be brought back.
- **Filled once** from the existing rows, since each is also that player's best in that car. The fill happens when the next result is stored, never while a list is loaded. Until then a list for one car is worked out from the existing rows in memory. Runs in other cars that were not a best were never kept, so those lists start incomplete. The page does not claim otherwise.
- Rooms get the same table for their own lists, and forget it with the rest after 90 days.
- Names, hiding, blocking and removing by the owner must work on this table as on the others.
- `list` may carry `car`. The answer adds `of` (how many) and `near` (two above and two below, when the player is outside the 50). Both are optional when read, so a new page works with an older server: it then shows All cars only.
- **Deploy the room server first, then the site.**
- Loading a list must not write results to storage. (Creating empty tables when a room wakes, as today, is fine.) The free daily allowance stays the limit it is today.

## How the code changes

`RacingPauseMenu.tsx` has 603 lines and does every page. It is split, and each screen gets a file of its own:

- **Navigation:** a small store says which screen is open and where Back goes. Opening from Home or from pause gives the same components.
- **One hook for keys and controller** used by all these screens: rows, button grids, left and right to change, pages, Back. `useMenuKeys.ts` is the beginning of it. The care taken today stays: keys do not reach the car, a held Enter does not press twice, focus never gets lost, typing a name does not steer.
- **Row builders** (`graphicsRows`, `friendsRows`, `raceRows`, `boardRows`) stay plain functions with tests, regrouped.
- Styles stay in `menu.module.css`; no new colours or fonts.

Left to the builder: file names, the exact form of the store and hook, and the order of steps.

## Checks

- Unit tests: pause buttons for every case in the table, every setting of today still on a page, the part of the road for each route, which leaderboard rows are shown, the new table (fill, best per car, rename, hide, block, remove, 90 days), old and new answers.
- By finger, keyboard and controller: every screen from Home and from pause, and Back from each.
- At 667 x 375, 812 x 375, 375 x 812 and 1280 x 720, and with text enlarged: nothing cut off. Pause does not scroll on a phone on its side. Targets at least 44 px, contrast 4.5:1.
- In a room with two players: Home and back, starting a race from pause and from Home, being asked to a race on every screen, turning quickly through the cars, leaving.
- Today's tests, both type checks, lint and the release build.
- The frame rate while driving is the same as before.

## Research behind it

Kept after a second reader checked the sources. Several rest on forum posts or search summaries, so they guide and do not prove.

- Restart in pause: its absence in Mario Kart World was criticised, and an update added it for single player.
- Short settings lists: Android's guide calls more than 10 to 15 items overwhelming. Apple advises putting options that belong to a task on that task's screen.
- Hidden menus are used less and slow people down (Nielsen Norman Group, 179 people, websites rather than games).
- Leaderboards: Meta advises always showing the player's own row with those above and below. Players of Forza and EA Sports WRC ask for a filter by car.
- Keyboard and controller: Xbox accessibility guideline 112 asks that every menu works with buttons alone and always has a way back.
