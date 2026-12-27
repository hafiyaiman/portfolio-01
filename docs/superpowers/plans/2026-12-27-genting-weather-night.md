# Papan Suhu, weather and night: build plan

**Spec:** `docs/superpowers/specs/2026-12-27-genting-weather-night-design.md`
**How:** in this session, test first, one fresh reviewer at the end. Nothing is committed or published until the user says so.

## Global constraints

- The dial and the maps do not change. No emoji. Colours of the menus come from the present theme.
- No new real lights. No new dependency.
- Every rule that can be computed lives in a plain `.ts` file with a test. Components only apply it.
- "Clear day" must give exactly the picture of today: the same numbers from `airAt`.

## Review focus

1. Wrong device clock: the server's `now` corrects it.
2. The tab sleeps for hours: weather and sun catch up smoothly on return, without a jump in the middle of a corner that lasts.
3. The weather answer arrives while driving: kabus changes over a minute.
4. Paused or "Clear day" chosen while driving: the picture is redrawn although frames are on demand.
5. A car parked, on its roof, or leaving through the barrier at the Papan Suhu.

## Tasks

- [x] **1. Server.** `realtime/weatherDesk.ts` (`readForecast`, `WeatherDesk.ask`), `GET /weather` -> `{ now, weather }`.
- [x] **2. Rules.** `components/game/weather/weather.ts`: `parseWeather`, `usualWeather`, `weatherAt`, `temperatureAt`, `kabusAt`, `malaysiaHour`. Table by `scripts/build-usual-weather.mjs`.
- [x] **3. In the game.** `weather/useWeatherStore.ts` (`mode: "real" | "clear"`, saved as `genting_drift_weather`; `follow()` asks at start and every 15 minutes), `weather/scene.ts` (the eased state per frame), `airAt(altitude, view, out, kabus)` where `kabus` of `null` is today's air. Row "Time and weather" in the graphics menu, temperature beside the kilometre, credit.
- [x] **4. Ramp and car park.** The ramp and the paved yard in `environment/hotelDrive.ts`, the screen's place, hedges, bays and tents in `environment/papanSuhu.ts`. Used by pavement, ground, rails, trees, the stray rule, the start point and the models. World cells, plants and forest are made again and the revision numbers raised.
- [x] **5. The screen.** `scripts/scenery/papanSuhu.mjs` for frame, hedge and kerb; `environment/SuhuScreen.tsx` for the picture and the red digits.
- [x] **6. Sun.** `weather/sun.ts`: `sunAt(now)` -> height of the sun, `night` 0 to 1, `dusk` 0 to 1. Tests at the real sunrise and sunset of Genting.
- [x] **7. Night air.** Sky, stars, haze, cloud sea, mist, ridges, fixed reflection sky, sun and sky light follow `night`.
- [x] **8. Night lights.** One shared uniform `uNight`. Lamp pools on the road, lamp heads, window mask from `glass()` in `resort.mjs`, distant towers, car lamps, friends' lamps, signs that shine back in headlights.
- [x] **9. Speed.** The same six places before and after at five levels, noon, night and thick kabus. At most 5% longer slow frames.
- [x] **10. Finish.** Whole suite in parts at once, type check, lint, build, reviewer, pictures at noon, dusk, night and kabus on desktop and phone sizes, README and credits.
