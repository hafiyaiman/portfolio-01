# Malaysian Weather and Times of Day: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every time of day and Malaysia's weather in Puncak Racing, with wet roads that are slippery everywhere and wet results on lists of their own.

**Architecture:** One value, `Skies` (cloud, rain, wet, storm, haze, mist), is worked out from the player's choice, the server's answer or the race. Light, sky, road shader, rain, sound and grip all read it. Dry and wet results are separate boards; the server alone decides which one a run belongs to.

**Tech Stack:** Next.js 16, React Three Fiber, three 0.182, Rapier, zustand, Web Audio, Cloudflare Worker with Durable Objects, node:test.

**Spec:** `docs/superpowers/specs/2026-12-28-malaysian-weather-design.md`

## Global Constraints

- Paths are under `components/game/` unless they start with `realtime/`.
- With Afternoon and Clear the game looks as the clear day does now. On a dry road every car drives exactly as now, to the last digit.
- No new dependencies. No new downloads above 200 KB. `PROTOCOL` stays 3. Existing storage keys, web addresses and saved results stay valid.
- Everything drawn has a real texture; no plain coloured shapes. No real logos. No emoji.
- Touch targets at least 44 px, text contrast at least 4.5:1, movement only without `prefers-reduced-motion`.
- The road can still be made out 120 m ahead: fog density never above `KABUS` (0.0118).
- Clear weather at most 2% slower than before; slowest frames in a storm at most 10% longer than thick kabus takes now.
- **No commits, no push, no deployment** until the user asks. Commits never carry a Co-Authored-By line. Each task ends with green tests instead of a commit.
- Never stop the server on port 3000 and never use the user's browser tab; check in a tab of your own.

**Checks after every task** (repo root, in parallel): the game and server tests (`node --test` on every `*.test.mjs` in `components/game` and `realtime`), `npx tsc --noEmit`, `(cd realtime && npm run -s check)`, `npx eslint components/game realtime`. Expected: 0 failures, only the 2 old warnings in `CustomMountain.tsx`.

## Review Focus

1. The weather answer lacks rain, or holds a gap or nonsense: dry road, no error, the rest of the weather still counts. (Task 1)
2. The page is hidden for an hour in the rain and comes back: the road has the wetness of now, without a jump in grip while the car moves. (Tasks 2, 6)
3. A player changes the weather in Settings in the middle of a race: the race's road does not change. (Tasks 2, 11)
4. A page from before this change is in a room when a wet race starts: it stays in the room, is not entered, and nobody waits longer than the 15 seconds. (Task 10)
5. A new page meets a server that knows no wet lists: a wet run is never counted as dry. (Task 12)

## Files

| New file | Responsible for |
|---|---|
| `weather/rain.ts` | Rain strength from millimetres, wetness from the rain timeline |
| `weather/skies.ts` | `Skies` of a choice, of the real weather and in a race |
| `weather/times.ts` | The instant and sun for a chosen time of day |
| `physics/roadGrip.ts` | Grip from wetness, and how fast it may change |
| `environment/roofs.ts` | Whether a place is under a tunnel or the toll roof |
| `graphics/wetRoad.ts` | Shader parts and uniforms of the wet road |
| `graphics/Rain.tsx`, `graphics/rainDrops.ts` | Falling rain |
| `effects/Spray.tsx` | Spray behind cars |
| `audio/WeatherSound.ts`, `audio/rainMix.ts` | Rain, muffling, thunder |
| `weather/lightning.ts` | When it flashes and when the thunder follows |

---

## Stage 1: Time and sky

### Task 1: Rain, cloud and haze from the server

**Files:** Modify `weather/weather.ts`, `realtime/weatherDesk.ts`; test `weather/weather.test.mjs`, `realtime/weatherDesk.test.mjs`

**Interfaces produced:**
- `type RainStep = { at: number; mm: number; storm: boolean }` (`at` in ms, the end of 15 minutes; `mm` fell in them)
- `Weather` gains `cloud: number | null` (percent), `rain: RainStep[]`, `dust: number | null` (PM2.5)
- `readForecast(answer: unknown, dust: number | null): Weather | null`; `readDust(answer: unknown): number | null`
- `new WeatherDesk(saved, forecast, now, save, air)`, where `air: () => Promise<unknown>`

- [ ] **Step 1: Measure today's speed first.** With `__GAME_PERF__.glide` on Potato, Low, Medium, High and Ultra: clear day, and thick kabus at night (`pretend(21, 1)`), same place and speed, three runs each. Keep the numbers in the plan's workspace; Task 14 compares with them.
- [ ] **Step 2: Write failing tests**
  - `parseWeather` of an answer without the new fields gives `cloud: null, rain: [], dust: null`.
  - A step with `mm: -1`, `mm: 500`, a text or a missing `at` empties `rain` only; `top` and `foot` survive.
  - `readForecast` with `precipitation` `[0, 0.5]` at the top and `[0.2, 0.1]` at the foot gives `mm` `[0.2, 0.5]`: the wetter place counts. Codes 95, 96 and 99 give `storm: true`, 80 does not.
  - The desk asks for dust at most once in 60 minutes, for the forecast at most once in 15, and a failing dust service leaves the forecast untouched.
  - A desk saved by the older server (no `rain`) opens.
- [ ] **Step 3: Run** `node --test components/game/weather/weather.test.mjs realtime/weatherDesk.test.mjs`. Expected: the new tests fail.
- [ ] **Step 4: Implement.** Add `cloud_cover` to `current` and `&minutely_15=precipitation,weather_code&past_minutely_15=8&forecast_minutely_15=14` to `FORECAST`. Dust: `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=3.4224&longitude=101.7929&current=pm2_5&timeformat=unixtime`. Accept `mm` 0 to 100, `dust` 0 to 2000, at most 40 steps.
- [ ] **Step 5: Run the same tests.** Expected: pass. Then the checks after every task.

### Task 2: One value for all weather

**Files:** Create `weather/rain.ts`, `weather/skies.ts`, tests `weather/rain.test.mjs`, `weather/skies.test.mjs`

**Interfaces:** Consumes Task 1's `Weather`. Produces:
- `rainOf(mmPerHour: number): number`; `rainAt(steps: RainStep[], now: number): { rain: number; storm: number }`; `wetnessAt(steps: RainStep[], now: number): number`
- `type Skies = { cloud: number; rain: number; wet: number; storm: number; haze: number; mist: number | null }`, all 0 to 1. `mist: null` means today's fixed fine day
- `type WeatherChoice = "real" | "clear" | "cloudy" | "kabus" | "drizzle" | "heavy" | "storm" | "haze"`
- `type Road = "dry" | "wet"`
- `skiesOf(choice: WeatherChoice, live: Weather, now: number, height: number, race: Road | null): Skies`

- [ ] **Step 1: Write failing tests**
  - `rainOf(0) === 0`, `rainOf(0.05) === 0`, `rainOf(1)` within 0.3 to 0.4, `rainOf(8) === 1`, `rainOf(80) === 1`.
  - `wetnessAt`: no steps gives 0. After an hour of drizzle (0.25 mm per step) 0.45 to 0.6. After an hour of 3 mm per step above 0.95. 25 minutes after heavy rain stops 0.3 to 0.45, after 2 hours below 0.02. Two calls with the same steps and `now` give the same number.
  - The chosen ones:

    | Choice | cloud | rain | wet | storm | haze | mist |
    |---|---|---|---|---|---|---|
    | clear | 0 | 0 | 0 | 0 | 0 | null |
    | cloudy | 1 | 0 | 0 | 0 | 0 | 0.1 |
    | kabus | 0.6 | 0 | 0 | 0 | 0 | 0.9 at the top, 0.45 at Sempah |
    | drizzle | 0.9 | 0.3 | 0.5 | 0 | 0 | 0.35 |
    | heavy | 1 | 0.85 | 1 | 0 | 0 | 0.45 |
    | storm | 1 | 1 | 1 | 1 | 0 | 0.5 |
    | haze | 0.2 | 0 | 0 | 0 | 0.85 | 0 |

  - Real: `haze` is 0 up to 55, 1 from 200. `mist` is `kabusAt(...)`, plus up to 0.4 while the road is wet and it no longer rains. More than 3 hours after the answer: `rain`, `wet`, `storm`, `haze` are 0.
  - Race `"dry"` with every choice: `rain`, `wet` and `storm` are exactly 0, the rest as chosen. Race `"wet"`: `wet` is exactly 1, `rain` at least 0.85, `cloud` 1, `haze` 0; `storm` only when the player's own weather has it.
- [ ] **Step 2: Run them.** Expected: fail, modules missing.
- [ ] **Step 3: Implement.** `rainOf = min(1, sqrt(rate / 8))`, 0 below 0.1 mm/h. `wetnessAt` walks the timeline from its beginning in steps of one minute: target `min(1, 0.2 + rain)` while it rains, else 0; 5 minutes to wet, 25 minutes to dry (time constants). Keep the last result for the same steps and the same 5 seconds.
- [ ] **Step 4: Run them.** Expected: pass.

### Task 3: Two settings

**Files:** Create `weather/times.ts`, `weather/times.test.mjs`; modify `weather/useWeatherStore.ts`, `ui/graphicsRows.ts`, `ui/settingsRows.ts`, `graphics/PerfProbe.tsx`, `environment/SuhuScreen.tsx`; test `weather/useWeatherStore.test.mjs`, `ui/settingsRows.test.mjs`, `graphics/graphicsRows.test.mjs`

**Interfaces produced:**
- `type TimeChoice = "real" | "dawn" | "morning" | "noon" | "afternoon" | "sunset" | "night"`; `instantOf(choice: TimeChoice, now: number): number`
- Store: `time: TimeChoice`, `choice: WeatherChoice`, `setTime`, `setChoice`; `mode` and `setMode` go
- `gentingNow(): number` gives the chosen instant; new `serverNow(): number` is always the real one, for rain and races
- `skiesNow(height: number, race: Road | null): Skies`; `temperatureNow(height: number): number`
- `timeRow(...)`, `weatherRow(...)`; probe `pretend(hour, kabus, choice?)`

- [ ] **Step 1: Write failing tests**
  - `instantOf`: dawn and sunset give a sun height between 0 and 3 degrees, dawn before noon and sunset after, for 21 March, 21 June and 28 December. Morning is 09:00, noon 13:15, afternoon 16:00, night 22:00 in Malaysia, all on the day of `now`.
  - Saved `genting_drift_weather` = `clear` without `genting_drift_time` gives Afternoon and Clear. `real` gives real and real. An unknown text gives real.
  - Settings, Driving shows "Time" with 7 values and "Weather" with 8, in the order of the spec, with the words of the spec.
  - `temperatureNow` with a chosen time uses the usual temperature of that hour, 3 degrees lower with full rain.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** New key `genting_drift_time`. Help texts: Time real "The hour at Genting now. Only on your screen.", chosen "It stays this time. Only on your screen."; Weather real "Genting as it is now, rain and all. In a free drive it also changes your grip.", chosen "Only for you. In a free drive it also changes your grip, in a race never."
- [ ] **Step 4: Run.** Expected: pass. In the browser, at 1280x720 and 667x375, both rows turn with mouse, keys and touch.

### Task 4: The sun moves

**Files:** Modify `weather/sun.ts`, `graphics/lightingSettings.ts`, `graphics/Lighting.tsx`, `graphics/Sky.tsx`, `graphics/nightLights.ts`; test `weather/sun.test.mjs`, `graphics/lightingSettings.test.mjs`

**Interfaces produced:** `SunState` gains `azimuth: number` (degrees from north, clockwise); `sunDirection(state: SunState, out: Vector3): Vector3`; `shadowFrame(direction: Vector3): { snap(target: Vector3, texel: number, out: Vector3): Vector3 }` replaces the fixed axes of `snapToTexel`; `sunlight.direction` is the shared vector of now.

- [ ] **Step 1: Write failing tests**
  - On 28 December the sun is in the east (azimuth 90 to 130) at 09:00 and in the west (230 to 270) at 17:00.
  - The game's axes: the direction of azimuth 0 points the way from Genting Sempah to the resort, which lies north of it (`climbFrame(0)` against `climbFrame(CLIMB_LENGTH)`).
  - Time Afternoon gives exactly `SUN_DIRECTION`, because Afternoon with Clear is today's picture.
  - The light never comes from below 10 degrees. As night comes it swings to `SUN_DIRECTION` as the moon, and between two moments a minute apart it never turns more than 6 degrees (it has about 48 minutes for the way from the west to the moon).
  - `shadowFrame(SUN_DIRECTION).snap` gives what `snapToTexel` gives now, for five places.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** Move the light in steps of half a degree so shadows stand still between them. `skyPixels` takes the direction. `daylightStep` also counts steps of 10 degrees of sun, so the fixed reflections are made again at most every 40 minutes. The hills' baked shade stays.
- [ ] **Step 4: Run, then look:** pictures at Sempah, Gohtong Jaya and the resort for all seven times on Potato, Medium and Ultra. Expected: long shadows in the morning, short at noon, a low warm sun in the west at sunset, Afternoon as before.

### Task 5: Cloudy skies

**Files:** Modify `graphics/lightingSettings.ts` (`airAt`), `graphics/Lighting.tsx`, `graphics/Sky.tsx`, `weather/scene.ts`; test `graphics/lightingSettings.test.mjs`, `weather/scene.test.mjs`

**Interfaces:** Consumes `skiesNow`. Produces `airAt(altitude, viewDistance, out, skies: Skies | null, daylight)`, `Air` gains `cover: number`; `Scene.follow(target: Skies, seconds, jump: boolean)` and `Scene.now: Skies`, eased over about a minute; uniforms `uCover`, `uGloom`.

- [ ] **Step 1: Write failing tests**
  - `skies` null or Clear gives the same numbers as now at seven heights and all view distances.
  - More cloud: less sun, more even light, density unchanged. Rain 1: density at most 0.0118 and at least 0.007. By day the haze colour of a storm is darker than that of heavy rain, and that darker than cloudy. By night rain and storm never make the haze brighter than thick kabus does.
  - `Scene` covers 95% of a change in 60 to 90 seconds, jumps when told to, and after an hour hidden stands at once at the new value.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** In the sky shader `uCover` closes the present cumulus into one sheet with its own relief from `uNoise`, never a flat grey. A choice in Settings and the start or end of a race jump; everything else eases.
- [ ] **Step 4: Run, then look:** Cloudy at noon, sunset and night at three places.

---

## Stage 2: Rain and wet roads

### Task 6: Grip

**Files:** Create `physics/roadGrip.ts`, `physics/roadGrip.test.mjs`; modify `physics/vehicle.ts`, `physics/s15Physics.ts`, `physics/frontDrive.ts`, `physics/CarController.tsx`; test `physics/setups.test.mjs`, `physics/climbPhysics.test.mjs`

**Interfaces produced:** `gripOf(wet: number): number`; `class RoadGrip { grip: number; follow(wet: number, seconds: number, standing: boolean, race: Road | null): number }`; `Vehicle.surface = 1`.

- [ ] **Step 1: Write failing tests**
  - `gripOf(0) === 1`, `gripOf(0.5) === 0.9`, `gripOf(1) === 0.75`, straight lines between.
  - `RoadGrip`: while moving it changes at most 0.05 per second, standing still at once. In a race it is exactly 1 or exactly 0.75 from the first step at the start line.
  - Dry: all setups of all six cars, driven for 60 simulated seconds with a fixed input, end at the very same place and speed as before the change (record the numbers before touching the physics).
  - Wet: braking from 100 km/h takes 1.2 to 1.6 times the dry distance for every car; the fastest steady bend is slower; no car spins by itself at steady steering with Arcade.
  - Arcade, wet, all six cars: the existing driver of `climbPhysics.test.mjs`, slowed to 85%, drives the climb up and down without touching a barrier.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** `surface` multiplies the tyres' grip in both models wherever `setup.grip` and the handbrake's 0.42 are read, including the steering limits, so the driving aids know the road. Tune only 0.9 and 0.75 if a wet test cannot be met, and record it as a ruling.
- [ ] **Step 4: Run all physics tests.** Expected: pass, dry numbers identical.

### Task 7: The wet road

**Files:** Create `graphics/wetRoad.ts`, `environment/roofs.ts`, tests for both; modify `world/worldMaterials.ts`, `graphics/nightLights.ts`, `graphics/StreetLamps.tsx`, `graphics/plainShading.ts` if needed; test `world/worldMaterials.test.mjs`

**Interfaces produced:** `underRoof(x: number, y: number, z: number): boolean` (tunnels by `inTunnel`, the toll by `CEILING`); `wetUniforms = { uWet, uRain, uWetSky, uWetHorizon, uRainTime, uTails }`, where `uTails` holds four red lights as x, y, z, strength; `WET_ROAD` (shader text).

- [ ] **Step 1: Write failing tests.** `underRoof`: true in the middle of both tunnels and at the toll booths, false 30 m outside each and on a bridge above. The shader of every ground material still has all its markers, and `uWet` in it. The tunnel material has no `uWet`.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.**
  - Asphalt: colour down to 0.55 of the dry one, roughness to 0.3. Puddles where the wheel tracks and the edges are (`worn`, `grime`, `tone`), from wetness 0.6, roughness 0.05. Grass and soil 0.8 of the dry colour. Dry under the toll roof.
  - Mirror of the sky: reflected view direction between horizon and sky colour, by Fresnel. At night the lamps, the toll's ceiling, the Papan Suhu and up to four pairs of tail lights as long streaks towards the viewer.
  - Rain rings on puddles from Medium up. Potato and Low: the darker colour and one simple mirror term, without puddles and rings.
- [ ] **Step 4: Run, then look:** damp and wet at noon and night, at the toll, in a tunnel, at Gohtong Jaya, on Potato, Medium and Ultra. Expected: no seams at the join or the toll's edge, road markings readable, no flicker while driving.

### Task 8: Falling rain, spray and wet cars

**Files:** Create `graphics/rainDrops.ts`, `graphics/rainDrops.test.mjs`, `graphics/Rain.tsx`, `effects/Spray.tsx`; modify `graphics/lightingSettings.ts` (`EFFECTS`), `graphics/Lighting.tsx`, `models/CarModel.tsx`, `multiplayer/remoteModel.ts`, `GameCanvas.tsx`

**Interfaces produced:** `EFFECTS[level].rainDrops` = 600, 1800, 3600; `rainGeometry(count: number): BufferGeometry`; `streak(fall: number, speed: number): number` (metres).

- [ ] **Step 1: Write failing tests.** The geometry has the wanted number of drops inside a box of 30 x 18 x 30 m, the same each time. `streak` grows with speed and stays between 0.25 and 2.5 m. Every quality level has a number of drops.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** One draw call. The box follows the camera and wraps in the vertex shader; drops lean against the car's motion and a light wind, thin out with `uRain`, take the colour of the air, and are gone when the camera is under a roof. Nothing is drawn below rain 0.02. Rain is behind glass and in front of the sky.
  - Spray (Medium and up): soft puffs with the smoke's texture behind the wheels of the own car and of friends nearer than 60 m, from 30 km/h and wetness 0.4.
  - Wet cars: paint a little darker, smoother, with drops from the noise texture, for the own car and friends. Potato and Low: smoother paint only.
  - With reduced motion: a quarter of the drops, no spray.
- [ ] **Step 4: Run, then look:** drizzle and heavy rain, by day and night, standing and at 120 km/h, at 1280x720 and 667x375. Read the console: no errors, no shader warnings.

### Task 9: Sound and the driving screen

**Files:** Create `audio/rainMix.ts`, `audio/rainMix.test.mjs`, `audio/WeatherSound.ts`; modify `audio/useAudioStore.ts`, `audio/GameAudio.tsx`, `ui/settingsRows.ts`, `ui/SimpleGameHUD.tsx`; test `audio/carVolumes.test.mjs`, `ui/settingsRows.test.mjs`

**Interfaces produced:** `rainMix({ rain, wet, speed, roof }): { patter: number; roar: number; tyres: number; cutoff: number }`; `useAudioStore.weather` with `setWeather`, key `genting_drift_rain`; `wetWords(grip: number): string`.

- [ ] **Step 1: Write failing tests.** No rain and a dry road: all levels exactly 0. More rain is louder. Under a roof the cutoff falls below 900 Hz and patter below a third. `tyres` needs speed and wetness. `wetWords(1) === ""`, `wetWords(0.99) === ""`, `wetWords(0.9) === ", wet road"`. "Rain and thunder" stands under Sound, More, and is remembered.
- [ ] **Step 2: Run, see them fail. Step 3: Implement** with filtered noise from one looping buffer of 4 seconds, made in the game, through `sound.output`, so mute, pause and the volume count.
- [ ] **Step 4: Run, then drive** into a tunnel in heavy rain: sound muffles, no click. The line reads "KM 9.7, 15 °C, wet road" and fits at 640x360.

---

## Stage 3: Wet races

### Task 10: The room's race has a road

**Files:** Modify `multiplayer/raceMessages.ts`, `multiplayer/protocol.ts`, `multiplayer/connection.ts`, `realtime/raceRules.ts`, `realtime/worker.ts`; test `realtime/raceRules.test.mjs`, `realtime/roomRules.test.mjs`, `multiplayer/*.test.mjs`, `realtime/smoke-race.mjs`

**Interfaces produced:** `Road` moves to `raceMessages.ts` (`skies.ts` imports it from there); `isRoad(value): value is Road`; `RaceView.road`, `Race.road`; `race-start` gains `road`; `hello` gains `wet?: true`, `Seat.wet?: true`; `Seated.wet?: boolean`; `RoomRace.start(kind, by, everyone, now, route, road)`; `fairResult` gains `road`.

- [ ] **Step 1: Write failing tests**
  - `race-start` and a race without `road` read as dry; `road: "snow"` is refused.
  - Wet race, a seat without `wet`: its join counts as "not now", it never enters, it may answer again after a reload, and joining closes after 15 seconds at the latest.
  - A seat without `wet` cannot start a wet race. Dry races: everything as before for old and new pages.
  - A race saved without `road` opens as dry.
  - `viewFor(view, wet: boolean)`: for a page without `wet` in a wet race that is still joining, `by` is `Reload to join. ${by}`, so its invitation reads "Reload to join. Hafiy wants to race: Time attack". For everyone else it is unchanged.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.**
- [ ] **Step 4: Run,** and extend `smoke-race.mjs` with one wet race between a new and an old page. Expected: pass against a local server that you start and stop yourself.

### Task 11: The Race screen and the road in a race

**Files:** Modify `race/RaceScreen.tsx`, `race/raceChoice.ts`, `race/raceControl.ts`, `race/raceText.ts`, `race/bests.ts`, `race/useRaceStore.ts`, `multiplayer/raceRoutes.ts`, `ui/stage.ts`, `weather/useWeatherStore.ts`, `graphics/Lighting.tsx`, `physics/CarController.tsx`; test the files beside them

**Interfaces produced:** `BoardId` gains wet boards: `` `${RaceKind}@${RouteId}~wet` ``; `boardOf(kind, route, road: Road = "dry")`, `routeOf`, new `roadOf(board): Road`, `BOARDS` holds 20; `RaceChoice.road`; `startRace(kind, route, road)`; `readBests(car, route, road)`, `keepBest(car, kind, route, road, result)`; `roadInRace(state): Road | null` (from the countdown until the player's result is closed or they are out).

- [ ] **Step 1: Write failing tests**
  - The ten dry board names are the same texts as now. `kindOf`, `routeOf`, `roadOf` undo `boardOf` for all 20.
  - `openRace` chooses Wet when `wetnessAt` or the choice gives at least 0.4, else Dry. A road that the player switched stays while the screen is open.
  - A wet best does not touch the dry best, and saved bests are still read.
  - The invitation reads "Sempah to the resort, wet road. Starts in 12 s".
  - Changing Time or Weather in Settings during a race changes neither `roadInRace` nor the grip. After it the road is the player's own again, over some seconds while the car moves.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** `Switch label="Road"` with Dry and Wet under Event. The fact line shows the fastest of that road. If the room's server answers a wet start with a dry race, the race is dry for everybody, which is already right by itself.
- [ ] **Step 4: Run, then look** at 1280x720, 667x375, 640x360 and 390x844: nothing new scrolls that did not before, focus moves through the switch with keys and controller.

### Task 12: Wet lists

**Files:** Modify `multiplayer/scoreMessages.ts`, `realtime/scoreBook.ts`, `realtime/worker.ts`, `realtime/owner.mjs`, `scores/scores.ts`, `scores/useScoreStore.ts`, `scores/boardView.ts`, `scores/LeaderboardScreen.tsx`; test the files beside them and `realtime/smoke-scores.mjs`

**Interfaces produced:** `list`, `start` and `owner` requests gain `road: Road` (dry when absent, refused when unknown); `ListReply.road?: Road` and the answer to `start` gains `road`; `ResultTable.lists(viewer, hidden, shown, route, inCar, road)`; `ScoreBook.start(key, kind, car, now, route, road)`; `useScoreStore.roads: boolean` (the server knows wet lists).

- [ ] **Step 1: Write failing tests**
  - Existing rows of `results`, `route_results` and `car_results` stay where they are and read as dry. Wet ones go to `route_results` and `car_results` under their own board name, so no table changes.
  - A wet run and a dry run of one player stand on two lists; removing one leaves the other; blocking removes both; a rename changes both.
  - The road of a run is the one it was started with. A finish cannot change it.
  - Client: a wet start answered without `road: "wet"` sends no finish, and the card says it could not be counted. A list answered without `road` hides the Dry / Wet switch.
  - `boardEmpty` for wet: "No wet times yet. Finish a wet race to be the first."
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** The switch stands beside Event. It opens on the road of the race just driven or chosen on the Race screen, else Dry.
- [ ] **Step 4: Run,** and `smoke-scores.mjs` with a wet run against a local server.

---

## Stage 4: Storms and haze

### Task 13: Lightning, thunder and jerebu

**Files:** Create `weather/lightning.ts`, `weather/lightning.test.mjs`; modify `graphics/lightingSettings.ts`, `graphics/Lighting.tsx`, `graphics/Sky.tsx`, `audio/WeatherSound.ts`; test `graphics/lightingSettings.test.mjs`

**Interfaces produced:** `flashAt(now: number, storm: number): { light: number; azimuth: number }`; `thunderAt(now: number): { id: number; at: number; far: number } | null`. Both follow from the server's clock, so friends see the same flash.

- [ ] **Step 1: Write failing tests**
  - Over a simulated hour at storm 1: two flashes are never nearer than 5 seconds, on average one in 12 to 25 seconds, `light` rises and falls over 0.3 to 0.8 seconds and has one peak each. Storm 0 gives none.
  - Thunder follows its flash by 1 to 9 seconds, quieter and duller the later.
  - With reduced motion `light` is always 0 and the thunder stays.
  - Haze 1: haze colour brown-grey, sun orange and at most 0.45 of the clear one, density at most 0.0118, `clarity` near 0. Haze 0 changes nothing.
- [ ] **Step 2: Run, see them fail. Step 3: Implement.** The flash lights the clouds round its direction with their own relief, and the fill light by at most a third of its daytime strength. Thunder is made from the noise buffer of Task 9.
- [ ] **Step 4: Run, then look and listen:** storm at noon and at night, haze at noon and at sunset, on Potato and Ultra.

### Task 14: Prove it

- [ ] **Step 1: Speed.** Repeat Task 1's measurements in clear weather and in a storm at night. Expected: clear at most 2% slower, the slowest frames of a storm at most 10% longer than thick kabus before. If not: spray goes first, then puddles; measure again.
- [ ] **Step 2: Pictures** of six places (Sempah, the toll, Gohtong Jaya, a tunnel, the Papan Suhu, the resort) in all seven weathers by day and by night, 1280x720 and 667x375, on Medium, and the storm also on Potato. The numbers and names on the driving screen are readable in the brightest and the darkest.
- [ ] **Step 3: Drive** the full climb and the full downhill in the wet by hand with the S15 and the Myvi: hard, but fair.
- [ ] **Step 4: Two pages in one local room:** same rain, a dry race in the rain, a wet race on a clear day, each result on its own list.
- [ ] **Step 5: Everything:** the checks after every task, `npx next build`, `npx wrangler deploy --dry-run` in `realtime`, both smoke tests.
- [ ] **Step 6: One fresh review** of the whole change with this plan, the spec and the Review Focus. Fix what is important, tests first.
- [ ] **Step 7: Show the user** pictures and the measured numbers. Update the credits line only if the haze service asks for other words than "Weather: Open-Meteo". Publish only when the user says so: room server first, then the site.
