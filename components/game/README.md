# Puncak Racing

A driving game combining the original GPX mountain road and Malaysian-style kilometre posts with the user-supplied Maps3D scenery. Units are metres, kilograms, seconds and radians; car-local +Z is forward, +X is left from the chase camera, +Y is up. Positive yaw steers left; right input produces negative yaw. In the world +X is east and -Z is north, as on a map seen from above; `environment/handedness.test.mjs` compares both roads with their mapped sources, so the course cannot turn into its mirror image.

## The route

The road is one route of about 23.3 km. An open climb of about 13.2 km follows the uphill carriageway from Genting Sempah through Gohtong Jaya and joins the start of the closed resort loop, which then repeats. Distances along it are metres from Sempah.

- `environment/track.ts` is the loop, `environment/climb.ts` the climb, and `environment/route.ts` joins them. Use `nearestRoute` to find the road at a position: it counts height, so legs above each other stay apart.
- `environment/climbRoute.mjs` is generated. The line comes from OpenStreetMap, the heights from Terrain Tiles; the last kilometre blends into the loop's GPX heights.
- Restart in the pause menu asks where to begin: Genting Sempah, Gohtong Jaya, Resort loop or Papan Suhu. The choice is saved in the browser, and Drive on Home begins there.
- The Papan Suhu is the big temperature screen at Highlands Hotel. The roads there are named roads in `environment/resortLines.ts`, with their lines from OpenStreetMap: `rampIn` and `rampOut` leave the loop at KM 17.7, `hill` climbs to where it splits into `up` and `down`, one way each, with a planted bed between them; `service` runs behind the hotel. `passage` connects the car park through the hotel to the Resort Hotel roads and the arcade. `roofWest`, `roofEast` and `roofLower` reach the car park's drivable roof. `environment/roofDeck.ts` keeps the deck and its opening separate from the ground below, and parking and recovery use the car's height to choose the level. The elevations are estimates. `scripts/climb/fit-hill.mjs` fits the hill roads to slopes of at most 16%. After changing a hill road or the yard edge, run it and paste its profiles into `HEIGHTS` in `resortRoads.ts`. It also keeps the places where roads meet from twisting so much that a car lifts a wheel. `scripts/climb/beds.mjs` shapes the ground between lanes. Between the lanes and along the way down there is no kerb: the asphalt goes on to the walls (`isPlain` in `road.mjs`). The invisible barriers on the hill are 2.5 m high, so that no car flies onto the lane below. `environment/hotelDrive.ts` holds the paved yard at the top, and `YARD_LINES` the ways round it and its aisles, for the map and the paint. `environment/papanSuhu.ts` holds the screen's place, the hedges, bays, islands, barriers and the footpath to the shops. `scripts/climb/road.mjs` and `ground.mjs` build road and land from them, `scripts/scenery/papanSuhu.mjs` everything that stands there, with leafy hedges and bushes from `hedge.mjs`, the paint, the lower storeys of Genting Grand along the road (`GRAND`) and the walls and grass bank below the west end (`BANK`), and `environment/SuhuScreen.tsx` draws the picture, the numbers and the running text. The board has its real size (`SCREEN`): 16 m wide, its underside above head height, with the red numbers in a box on top. It stands on a paved plaza cut below the land (`PLAZA`, `terraceAt`). The three pictures in `public/maps/genting/suhu/` are views from this game. The landing pad beside the road, with its ramp and guardhouse, is in `scripts/scenery/resort.mjs`. A car may stay there as long as it likes; `RouteTracker` knows these roads and the yard. `physics/climbPhysics.test.mjs` drives all of them, both ways. Distances along the route do not count on them. Reset, coming back from the garage and joining a friend keep the car there, on the ramps from the main road's kerb on (`environment/parkingSpot.ts`); in a race, reset puts it back on the road.
- The car park below that roof can be driven from the bottom to the top. `roofLower` leads into P5, and short ramps of half a storey zigzag up through P4 to P1 to the roof: a split-level car park, whose back strip (`environment/roofStrip.ts`) lies half a storey above the deck on every level. `environment/parkingFloors.ts` holds the layout (levels, ramps, bays, pillars, parked cars, the way through), `parkingModels.ts` builds it, `CarParkLevels.tsx` draws it and gives it colliders. The world files only leave room: `outsideCarpark` in `scripts/climb/tunnels.mjs` cuts the hill out of the building. Seen in a Google Maps photo: the ramp from the deck to the back strip beside the west stair house, and the ramp down at the far end. Made up: the number of floors, their height of 3.6 m, the slopes (15% at most), bays, signs, pillars and cars inside.
- A drift circuit is laid out on the roof with barriers, cones and temporary lines over the parking lines (`environment/circuitLayout.ts`, `RoofCircuit.tsx`). It is made up, after how judged drift tracks work: a run-up, linked bends of alternating direction, zones for the tail on the outside, clips for the nose on the inside, two start boxes and a separate way back to the start.
- Small roads leave the loop at the resort: to the theme park and its roundabout, to SkyAvenue, the First World tunnel, and the underpass below the theme park. `environment/resortLines.ts` has their OpenStreetMap lines, `environment/resortRoads.ts` lays them out (`TUNNELS` says where they are roofed), and `environment/sideRoads.ts` is what the loop and they share. `scripts/climb/road.mjs` builds the asphalt and `scripts/climb/tunnels.mjs` the walls, roofs and openings through the hotel. They are not part of the route: progress and races do not count on them.
- The Genting Sempah toll stands where OpenStreetMap maps it, 2,924 m along the climb. `environment/toll.ts` lays it out: nine lanes for cars going up, a wall, and the way down beside it, which is free. `scripts/scenery/toll.mjs` builds it after photos and films of the real plaza. Between 80 m from Sempah and the last bends before the resort loop a wall divides the climb, as on the real road: two lanes up, two lanes down, twin lamps on the wall and a gap for turning round about every 1.5 km. Widths and most gap places are estimates. The motorcycle lane and the toll's office building are left out. The resort loop is one-way, as on the real mountain: up one road from the join and down the other, both on OpenStreetMap's lines. `drivingFrame` in `route.ts` puts a car on its own side of the wall. The arms open by themselves and nothing is really paid.
- The entrance at Genting Sempah follows Street View of May 2024: the guardhouse on its island between the ways, chains before it, and the wall with the name before a row of pines. `environment/entrance.ts` says where it stands (`ISLAND`, `GUARDHOUSE`, `SIGN`, `lawnAt`), `scripts/climb/entrance.mjs` adds what only the build needs (`CHAIN`, `PINES`), `scripts/scenery/entrance.mjs` builds it. At night `graphics/entranceLights.ts` lights the name and the room behind the panes of the guardhouse, in the material of the toll and without taking a turn from the street lamps; no picture of the real place at night was seen, so that light is made up. It stands about 20 m farther up than the real one, because drivers start at 60 m and would have it behind them. The badge before the name is made up. The old police building on the map (OpenStreetMap way 1030872463) was gone by 2024 and is left out (`GONE` in `scripts/scenery/towns.mjs`).
- The way down has its own line and heights. `environment/downRoute.mjs` is generated from OpenStreetMap's downhill road and Terrain Tiles: `bandAt` is the ground between the ways in metres, `dropAt` how much lower the way down lies. Gaps wider than about 26 m are drawn narrower. The survey has a point about every 30 m, so heights are estimates. A side road passes under the climb in `scripts/climb/underpass.mjs`.

- `LAYBYS` in `environment/toll.ts` lists the places beside the road where cars can stop. Their places and sizes were measured by eye from aerial photos. The one with `bays` stands for a car park that OpenStreetMap maps behind a green strip; here it opens straight onto the road.
- The two cable cars (`environment/CableCars.tsx`) follow OpenStreetMap's lines. A few towers and stations were moved by up to 28 m, listed in `scripts/scenery/cableCarPlaces.mjs`, to stand clear of the game's road and buildings. In a room everyone sees the cabins at the same place.
- 33 billboards stand along the road: 16 face drivers going up and 17 those going down (`down` in the plan), at the bends where four films of the real road show them. One bend at KM 5.1 has three for either way in the films; here it keeps one for each, and the others are spread along the empty road near it. `environment/billboards.ts` lists them, `environment/RoadBillboards.tsx` draws them, and the 18 posters are in `public/maps/genting/billboards/`. To swap a poster, replace its 1024 by 576 picture and raise `?v=` in `RoadBillboards.tsx`. Pictures load within 750 m. `scripts/billboards.test.mjs` checks that plants and other boards keep clear of the view on each board, and that a driver never has more than two to read at once.

- Kilometre posts count from 0 at Sempah through the join and round the loop.
- A car more than 60 m from the road for 2.5 s, or 25 m below it, is put back on its road with the score kept. So is a car lying still for 4 s, outside the barriers. After a start or a recovery the brakes hold until the first input.
- On Arcade and Sport a car knocked onto two wheels by a wall or kerb comes down again: `sidePoint` in `physics/vehicle.ts` moves the side force of the tires up to the middle of the mass as the inner wheels lift, so that it steers but tips no further. Pro leaves this off, and a hard crash can still turn any car over. `physics/rollover.test.mjs` checks every car.
- A hit at 120 km/h or more that takes at least 20 km/h off the car breaks the divider, if the ground behind it drops 3 m or more (`breakaway/rule.ts`). The car flies on into the gaung. Tunnels, the middle divider, the resort's hill roads and the car park stay solid, and nothing breaks in a race, tandem, hunt or room. Reset mends the divider and leaves a memorial with the car's name and speed beside the road; the newest five stay until the game is closed. With `?perf`, `__GAME_PERF__.crash(distance, side, kmh)` throws the car at the divider.
- After an accident the car cannot drive away from (`physics/crashWatch.ts`: a second on the side or roof, or 2.5 s of gas without getting 1 m away) `ui/CrashSign.tsx` tells a joke from `physics/crashJokes.ts` and offers a button that does what R does. It goes when the car is reset or gets 4 m away on its wheels.
- Which buildings are mapped, interpreted or invented is listed in `public/models/CREDITS.md`.

## Rendering and the graphics settings

**Settings**, then **Graphics**, sets the quality (Auto, Potato, Low, Medium, High, Ultra); **Advanced** there sets each option by itself. Settings are saved in the browser under `genting_drift_graphics`. Auto starts at Medium and moves with the measured frame time; adaptive resolution lowers the drawing resolution first. The preset table is `PRESETS` in `graphics/quality.ts`.

- `graphics/FrameDriver.tsx` draws every driving frame. The Canvas must stay on `frameloop="never"` while driving and `"demand"` while paused, with `dpr={0}`; anything else overrides the frame limit or the resolution.
- From effects Medium up, `graphics/picture.ts` keeps the picture as light (HDR) and develops it last: ambient occlusion, light in the air, bloom, exposure, the film curve, a light grade, drops on the lens, motion blur and edge smoothing (`graphics/pictureShaders.ts`). At Low and Potato everything is drawn straight to the screen, as before. `graphics/PictureView.tsx` tells it where the car and its lamps are. Shaders for a texture differ from those for the screen, so whoever compiles ahead uses `forPicture`, and a shader with colours of the screen ends with `asSeen` (`graphics/film.ts`). What lies over the picture, like the mirror of a hunt, goes into `overlays`.
- `graphics/airFog.ts` changes the fog of three.js for all materials: the haze is warm towards a low sun and blue behind one, mist lies low, clouds cast drifting shadows, and the headlights have the pattern of real ones. Without the picture it is exactly three's fog.
- What the picture is drawn with (`shown` in `graphics/useGraphicsStore.ts`, read with `useQuality`) may be behind the settings: during a drive and in its pause `FrameDriver.tsx` first builds the shaders of a chosen level beside the present one (`graphics/rehearsal.ts`), as Auto does. Something whose shaders depend on the quality takes part with `useRehearsal`; otherwise the picture stands still when they are first drawn.
- `graphics/Lighting.tsx` owns fog, lights, shadows and reflections. Objects on layer 1 appear in the car's live reflections.
- `world/StreamedWorld.tsx` loads the course in 192 m cells around the car, for drawing and collision. The car is held still (`physics/groundHold.ts`) while the ground under it is loading.
- `scripts/climb/road.mjs` makes the pavement, lines, kerbs and rails of the climb and the loop from one code path. The loop is 12 m wide (`ROAD_WIDTH` in `environment/track.ts`): three 3.4 m lanes, or two 3.5 m lanes with wide shoulders past the hotel at KM 17.7-17.9 and at KM 19.2-19.6 (`THREE_LANES`), with dashed lane lines and solid edge lines. The divided climb has 4.1 m more on each side (`SPLIT` in `environment/toll.ts`) and yellow and black kerbs above the toll. `course.glb` still holds the old 18 m road, which is not used.
- `world/mergeGround.ts` joins the ground meshes of each drawn cell to save draw calls. Drawing keeps a cell for 40 m past its limit, collision for 100 m.
- `world/Forest.tsx` draws every tree from a fixed set of instanced meshes. Distances per level are `VEGETATION` in `world/forestCells.ts`.
- `models/mergeCar.ts` merges the selected parts into few meshes. The workshop still shows the full, unmerged car.

The scenery is generated, and no Blender or paid tool is needed. `Sky.tsx`, `Mist.tsx` and `Lighting.tsx` in `graphics/` draw the sky, the ridges, the cloud sea and the hill mist. `world/worldMaterials.ts` paints the road and the ground. `world/Forest.tsx` draws the rainforest from `forest.json`, `plants.bin` and `climb-forest.bin`. Slopes, walls, hedges, Malay signs, lamps and the resort come from `scripts/scenery/`.

Regenerate the derived files after changing their source, in this order:

| Source | Command | Output |
| --- | --- | --- |
| the loop's GPS file, once after importing it | `node scripts/level-loop.mjs`, then `node scripts/optimize-game-assets.mjs` | `environment/gentingRoute.mjs`, and the ground, buildings and trees around the loop. The file's heights made slopes of up to 47%; this limits them to about 14%. The real heights may differ by some metres. |
| the levelled loop, once | `node --experimental-strip-types scripts/ease-junction.mjs` | `environment/gentingRoute.mjs`: one wide bend at KM 19.2, where the GPS file has a hook through a junction |
| `scripts/data/climb-map.json`, `climb-heights.bin.br` | `node --experimental-strip-types scripts/climb/build-route.mjs` | `environment/climbRoute.mjs` |
| `scripts/data/climb-map.json`, `climb-heights.bin.br`, climb route | `node --experimental-strip-types scripts/climb/build-downhill.mjs` | `environment/downRoute.mjs` |

| `environment/billboards.ts`, climb route and ground | `node --experimental-strip-types scripts/build-billboards.mjs` | `environment/billboardPlaces.mjs`; run the two forest scripts after it |
| `build-rainforest.mjs` | `node --experimental-strip-types scripts/build-rainforest.mjs` | `scenery/rainforest.glb` |
| climb route and ground, `environment/roadsideTable.ts`, `scenery/*.mjs`, `rainforest.glb`, `course.glb`, `forest.json` | `node --experimental-strip-types scripts/build-plants.mjs` (twice when it says so; with `--hill` after a change by the Papan Suhu, which leaves all plants more than 150 m from it as they are) | `scenery/plants.bin`, `world/blockedTrees.ts` |
| the same | `node --experimental-strip-types scripts/build-climb-forest.mjs` (with `--hill` after a change by the Papan Suhu; without it one tree more or less there moves the plants along the whole climb) | `scenery/climb-forest.bin` |
| climb route and ground, `environment/roadsideTable.ts`, `course.glb`, `scenery/*.mjs` | `node --experimental-strip-types scripts/build-world-cells.mjs` | `public/maps/genting/world/` |
| `build-ground-texture.mjs` | `node scripts/build-ground-texture.mjs` | `scenery/ground.webp` |
| `scripts/data/cable-cars.json`, `scenery/cableCarPlaces.mjs`, world cells, forest | `node --experimental-strip-types scripts/build-cable-cars.mjs` | `environment/cableCarLines.mjs`: where the towers of both cable cars stand and how high they are. The forest keeps clear of the ropes: when this file changed, run `build-climb-forest.mjs` and this one again until neither does |
| `scripts/data/genting-heights.bin.br` | `node --experimental-strip-types scripts/build-ridgelines.mjs` | `scenery/ridges.bin`, `scenery/wisps.json` |
| climb route and ground, `environment/roadsideTable.ts`, `scenery/*.mjs` | `node --experimental-strip-types scripts/build-lamps.mjs` | `scenery/lamps.json` |
| `scenery/resort.mjs`, `course.glb` | `node --experimental-strip-types scripts/build-skyline.mjs` | `scenery/skyline.bin` |
| `tropical-trees.glb`, `course.glb` | `node scripts/optimize-game-assets.mjs` | laptop and low models, only for the older `BlenderMountain.tsx` |
| the `-low.glb` files of the road cars, `PARKED_MODELS` in `environment/parkingFloors.ts` | `node --experimental-strip-types scripts/build-parked-cars.mjs` | `public/models/parked.glb`, the cars in the bays of the car park |
| `silvia-s15.glb`, `silvia-customization.glb` | `node scripts/build-car-lods.mjs` | `silvia-drive-medium.glb`, `silvia-drive-low.glb` |

Raise the `?v=` number where the scenery or car file is loaded after regenerating it. World cells carry their own revision.

Slopes beside the climb are limited to about 60 degrees in `scripts/climb/ground.mjs`. Beside the loop, ground steeper than 52 degrees gets a rock face by itself; beside the climb rock stands only where the table has a row. Edges, kerbs, dividers and the kind of each slope come from `environment/roadsideTable.ts`. `WORLD_CELLS=<folder>/` points `climb-cells.test.mjs` and `climbPhysics.test.mjs` at cells built somewhere else.

Rebuild everything from the plants down after changing the climb's route, its ground or `environment/roadsideTable.ts`; the tests compare the files with fresh ones.

`/game?perf` adds `window.__GAME_PERF__` with `sample()`, `record(seconds)`, `teleport(distance)` and `glide(from, speed, seconds)`. Distances are metres from Sempah; a negative speed drives downhill. Keep the page visible while timing: browsers slow hidden pages down. Budgets and results are in the three `genting-stage-*-measurements.md` files in `docs/superpowers/plans/`.

The frame order is physics/interpolation at priority -3, follow camera at -2, then OrbitControls at -1. This keeps the camera attached to the current rendered car position at high speed. HUD writes are coalesced to one browser frame, and skid buffers upload only modified segments (including wrapped ranges), rather than the full trail on every change.

## Earlier hybrid terrain

The earlier `HybridMountain.tsx` environment combines `MountainRoad.tsx` pavement, shoulders, lane markings, barriers and Malaysian-style kilometre posts with imported terrain, buildings and trees. `track.ts` retains the original 10.1 km GPX road, spawn and recovery positions with +X east and -Z north. The imported scenery is converted into those coordinates offline. Terrain blends to the old road shelf within 65 m, with full adjustment within 16 m; buildings move vertically as rigid objects and trees follow their ground anchors. Original Maps3D pavement is hidden to avoid overlapping roads. This is a playable hybrid rather than unmodified surveyed scenery.

`node --experimental-strip-types --test components/game/physics/roadPhysics.test.mjs components/game/physics/hybridRoad.test.mjs` checks road suspension contacts, imported scenery clearance across the loop and tree placement. `/game/route-preview` inspects the unmodified import, not the blended driving environment. See `scripts/GENTING-ALIGNMENT.md` for asset regeneration and limitations.

## Structure

```text
app/
  layout.tsx                      Existing fonts and global Tailwind styles
  game/page.tsx                   Server route and game metadata
components/game/
  GentingDriftGame.tsx            Client boundary, lazy canvas, error boundary
  GameCanvas.tsx                  R3F canvas and fixed-step Rapier world
  camera/
    CarOrbitCamera.tsx            Car-following 360-degree orbit, zoom and recenter
    lookAround.ts                 Drag to look around while the car stands; swings back behind it
    DriftCamera.tsx               The drift styles in the game; the files it is made of are beside it
    OnboardCamera.tsx             Bonnet, Bumper and Cockpit, fixed to the car (places in onboardShots.ts)
    cameraModes.ts                All cameras, in the order of the button
    useCameraStore.ts             The camera chosen, kept in the browser
  graphics/                       Settings, frame pacing, lighting, performance probe
  world/                          Streamed course cells and the forest
  models/
    CarModel.tsx                  Cached editable GLB parts and animated wheels/lights
    VehicleLights.tsx             Headlight beams, brake glow and reversing illumination
    prepare-silvia.mjs            Assemble/optimize the user-supplied source kit
    preview-silvia.mjs            Offline front/rear geometry previews
    silvia.test.mjs               Asset scale, wheel pivot and credit validation
  audio/
    GameAudio.tsx                 Gesture unlock, pause/visibility and cleanup
    RoomSound.ts, hearing.ts      Own horn; friends' horns, engines and tires by distance, side and speed
    VehicleSound.ts               Layered procedural Web Audio mixer
    AudioControls.tsx             Sound toggle and master volume
    useAudioStore.ts              Audio status and session preferences
    transmission.ts               Gear choice: automatic, or manual with neutral and reverse
    powertrain.ts                 RPM and automatic gear hysteresis
    powertrain.test.mjs            RPM and gear-boundary regression tests
  environment/
    track.ts                     The closed resort loop: spline and road-strip geometry
    climb.ts, climbRoute.mjs     The open climb from Genting Sempah
    route.ts                     Both as one distance, start points, area names
    MountainRoad.tsx              Trimesh road, barriers, forest, mist, lamps
  physics/
    CarController.tsx            Dynamic chassis, suspension, tire forces, camera
    driveDirection.ts            Brake-before-reverse selector and pedal arbitration
    driveDirection.test.mjs       Forward/reverse safety and coasting checks
    driftMath.ts                 Pure slip, grip and scoring functions
    driftMath.test.mjs            Physics-math regression tests
    roadPhysics.test.mjs          Real Rapier raycast and road geometry smoke test
    useDrivingInput.ts           Keyboard and pointer input, focus cleanup
  stores/
    useGameStore.ts               Telemetry, score, pause and reset
  ui/
    SimpleGameHUD.tsx            Minimal racing HUD, live GPX minimap, the pause button
    menu.module.css, Board.tsx   The shared look of every menu
    menuStore.ts, MenuScreens.tsx  Which screen is open, and the screens above Home or pause
    MenuScreen.tsx, RowList.tsx  The sign every screen stands on, and rows to choose or turn
    PauseMenu.tsx, SettingsScreen.tsx, FriendsScreen.tsx, RestartSign.tsx, LeaveSign.tsx
    menuKeys.ts, useMenuKeys.ts  Keyboard and controller for every menu
    ControllerTest.tsx           Live view of the connected controllers
    GameHUD.tsx                  Retained legacy HUD, not used
```

## Vehicle model

### Garage

**Front fenders** offers five matched left/right pairs: original flared (214/219), two slim variants (215/220 and 216/221), and two dark-finish variants (217/222 and 218/223). **Widebody** swaps the complete roof/rear-quarter shell: original (103), wider rear arches (104), or slimmer arches (105). Each selection hides the corresponding original meshes, including shell trim, to prevent overlapping panels. Names describe the source geometry rather than verified aftermarket brands. Paint follows body-colored panels; dark variants retain their trim finish. Track width, wheel offset and collision geometry remain unchanged. Saved builds without these categories retain the original panels. The alternate asset now contains 34 meshes, approximately 1.47 MB.

Rear-wing choices include five source designs (low lip, raised wing and three GT wings) plus None. The base GT wing (source 47) is managed by the same exclusive selection as the alternatives. Trunk choices are original lid (11), smooth lid (10), or deliberately exposed frame (9). Existing saved builds default to the original trunk. The exporter derives base-asset ownership automatically to avoid duplicate meshes; the updated alternate asset is approximately 0.99 MB.

Use **Garage / customize** in `/game` to enter the body shop. The garage has an orbitable 3D preview, front/rear bumper variants, bonnet variants (including exposed engine), side skirts, rear wings, six paint finishes and a colour of the player's own (`garage/PaintMixer.tsx`). Part names such as "Street 01" are neutral UI labels, not verified aftermarket brands. Geometry comes from the user's source kit, not generated substitute bodywork.

Selections preview immediately. **Fit & drive** saves a validated build in browser local storage; **Cancel / back** discards the preview. Both put the car back where it was on the route, standing still, with the score kept. Driving controls/audio are unmounted inside the garage. Saved selections survive resets and reloads; storage-blocked browsers retain the selection only for the session. These changes are cosmetic and do not alter collision geometry, aero or performance.

Options may bring small parts that fit nothing else, such as fog lamps, badges or a wing's brake light. Saved builds and friends' rooms store option positions, so new options go at the end of a list.

`garage/catalog.ts` maps categories to source IDs; `garage/useGarageStore.ts` owns saved builds; `garage/Garage.tsx` is the lazily loaded workshop. `CarModel.tsx` shares the same part-selection logic between the preview and driving scene and clones paint materials to avoid altering the loader cache. `public/models/silvia-customization.glb` adds approximately 1.6 MB of alternate parts without replacing the base GLB. Regenerate with `node --experimental-strip-types components/game/models/prepare-customization.mjs C:/Users/USER/Downloads/nissan_silvia_200sx_s15.glb`.

The visible car is the user-supplied Nissan Silvia 200SX S15 by ZapupaNekra (CC BY 4.0). Its source was an exploded parts/variant kit with a single generic material. `models/silviaParts.mjs` is the part map: what each kit part is, its material, how it is split and how far lighter cars may simplify it. The kit holds several versions of most parts in one place, for a coupe and a convertible, so a part that is not in the map is not exported, and `silviaParts.test.mjs` checks that no build draws one surface twice. `prepare-silvia.mjs` exports the default car and `prepare-customization.mjs` the other workshop parts. The resulting `public/models/silvia-s15.glb` is approximately 4.8 MB versus the 31.3 MB original. No external model service is contacted at runtime.

Parts remain separately named under `Body/Panels`, `Body/Chassis`, `Body/Headlights`, `Body/Taillights` and `Body/ReverseLights`, with original source part IDs in userData. This preserves the structure needed for a future customization UI; the game does not yet include that editor. Chassis/frame and wheel-well parts are restored. Light covers are transparent with separate bulbs/LEDs behind them. Headlights cast real forward spotlights; tail lamps glow continuously and brighten on braking; the third brake light, high in the middle of every car but the Beetle (role `brake`), is dark until the driver brakes; reverse LEDs and a rear spotlight activate when gear is -1 (displayed as R). Mutable light materials are cloned so resetting one car does not mutate the GLTF cache.

The body uses +Z forward and is scaled to the supplied stock exterior dimensions. Its ground plane is offset by -0.55 m relative to the physical center of mass. Wheels use the supplied axle tracks, wheelbase and 205/55 R16 radius. Scene transforms are cloned per reset; cached geometries/materials are shared. Creator/source/license and modification notes are in `public/models/CREDITS.md` and linked from the pause menu.

To regenerate from the original supplied file:

```sh
node --experimental-strip-types components/game/models/prepare-silvia.mjs "C:/Users/USER/Downloads/nissan_silvia_200sx_s15.glb"
```

Then run `prepare-customization.mjs` the same way, `node scripts/build-car-lods.mjs`, and raise the `?v=` numbers in `garage/cars.ts`.

## Menus

The start screen, settings, pause menu, workshop, controller test and error page share one look: a racing poster in vermilion, night ink, cream paper and lamp yellow. `ui/menu.module.css` holds the colours, type sizes and controls (`.theme` is set once in `GentingDriftGame.tsx`), and `ui/Board.tsx` is the board they are written on. Slabs lean, words do not. Cream marks the open page, yellow the chosen row and the main button. Buttons are at least 44 px high. The letters are Dela Gothic One for names and Barlow Semi Condensed for the rest (`ui/fonts.ts`), served with the site.

`ui/Poster.tsx` is the mountain behind the start screen, the first load and the error page. Its ridges and the road on them come from the real route: run `node components/game/ui/import-poster.mjs` after the route changes.

Home (`ui/StartScreen.tsx`) and pause (`ui/PauseMenu.tsx`) are short lists of buttons. Race, Friends, Settings and Leaderboard are screens of their own that open from both. Pause also has Recover car, Restart, the Workshop, which swaps the car on the spot with the place, the score and the room kept, and Summons once a speed camera has caught the player. In a race there is no Workshop, as its result counts for the car it began in. The screen Change car (`garage/CarScreen.tsx`) is still there, but no button opens it. `ui/menuStore.ts` keeps them in a stack, so Back always returns to where the player came from, with the focus on the button that was used. Home keeps the run waiting until the player continues it.

All menus use `ui/menuKeys.ts`: arrows, the D-pad or the left stick move to the nearest `[data-item]`, `[data-first]` has the focus at the start, left and right turn a `[data-stepper]`, Q/E or LB/RB change the page of Settings, Escape or B goes back, and Start drives on. When someone asks for a race, `race/RaceInvitation.tsx` shows a strip on every menu except the workshop: J or R3 joins, K takes another car that fits the class, N or L3 declines.

The start screen and the workshop show the player's own car live (`garage/CarStage.tsx`), so a new car needs no picture. The start screen uses the same model file as the road, which is then already there when the drive begins.

## Home screen app

`public/genting-drift.webmanifest` makes `/game` an app of its own on a phone's home screen. It is the only way to hide Safari's bars on an iPhone, which has no fullscreen for pages; `HomeScreenTip.tsx` says so there. The game reaches under the notch, so anything pinned to an edge must sit inside a container that uses `--safe` from `GentingDriftGame.tsx`. There is no service worker: the game needs a connection. The icons are drawn by `node scripts/build-game-icons.mjs` from `ui/badgeArt.ts`, the club badge that `ui/Logo.tsx` also shows on Home with the name across it; low windows get the same parts side by side.

## Online rooms

`realtime/` is a Cloudflare Worker, deployed on its own with `npx wrangler deploy`. A room holds eight people. `MOST_ONLINE` in `realtime/wrangler.jsonc` limits everyone in all rooms together, to protect the free daily allowance; further players are told the servers are busy and can drive alone. `realtime/smoke.mjs` and `realtime/smoke-cap.mjs` check a running server.

## Races

On one of five routes between Genting Sempah and the resort, as a time attack or for drift points. The Race screen (`race/RaceScreen.tsx`) chooses the event, route, class (see Car classes), car and setup and shows the route on a map; nothing counts before Start race. Alone it starts at once. In a room it asks everyone first: 15 s to answer, 8 s to load the start line and count down, then Go. Those who decline or come later drive on freely.

- **The room server runs the race** (`realtime/raceRules.ts`, kept in the room's storage and woken by its alarm). Each game measures its own time and points and reports them every 2 s; the server checks them, orders the drivers and ends the race: when everyone is done, 3 minutes after the first finisher (5 in a drift race), or after 40 minutes.
- Out of the race: who leaves, covers less than 50 m of new road in 90 s, or stays disconnected for 60 s. The seat is kept for that minute. In a drift race those still driving at the end keep their points.
- `race/raceRun.ts` follows one car. A jump of more than 60 m ahead is a missed part of the road: nothing counts until the car is recovered to where it left it. Drift points count on new road only, so circling earns nothing.
- **Routes** (`multiplayer/raceRoutes.ts`): Full climb, Half climb (Sempah to Gohtong Jaya), Resort sprint (Gohtong Jaya to the resort), Full downhill (`descent`, the resort to Sempah) and Short downhill (`downhill`, the resort to Gohtong Jaya). Progress in a race is counted in metres that begin at `START_METRES` on every route, so the server and the lists need no direction; `placeOf` turns it into a place on the road. A message without a route means the full climb. A page from before the routes would race the wrong road, so rooms ask it to reload (`PROTOCOL`).
- To add a route on the climb, add it to `ROUTE_IDS` and `RACE_ROUTES`; `raceRoutes.test.mjs` checks its grid, finish and limits.
- `race/useRaceStore.ts` holds the race as the server tells it, `race/raceControl.ts` is what the player does and the clock, `race/RaceDirector.tsx` puts the car on the grid, holds it (`physics/startHold.ts`) and reports, `race/RaceHud.tsx` is everything on the screen. Best results are kept on the device, for each car and for each of its setups (`race/bests.ts`).
- `race/FinishLine.tsx` stands at the end of the route only for those in the race. Its shape is in `race/finishShape.ts`; where a wall divides the road it crosses the driver's side only.
- Only the S15 scores drift points, so the driver of any other car is offered it.
- J or R3 joins and races again; K takes another car that fits the class; N or L3 declines and closes the result.
- With `?perf`, `window.__RACE__` starts and inspects races.

`node realtime/smoke-race.mjs ws://localhost:8787` races four drivers on a running server. **Deploy the room server before the website:** an older server closes the connection of a game that sends race messages.

### Police Chase

Open **Online Room → Police Chase** to set up a pursuit with the friends already in your room. The existing invite code works for every mode. Everyone Is Wanted and Team Escape can also run in a one-driver room. Cops vs Robbers requires at least two drivers.

The existing room socket carries player telemetry, pursuit traffic and collision impulses. The Worker validates telemetry and decides captures, escapes and winners. Its pursuit code shares the site's road geometry, so install the repository's dependencies as well as the dependencies in `realtime/` when building the Worker. Deploy the updated Worker before the site.

## Pack races

Kelam Kabut: one lap of the resort loop for up to eight friends, who take packs on the road and use them on each other. It opens from Fun Play (`packs/PackScreen.tsx`), which hosts a room for friends or starts a practice lap alone. For fun only: no leaderboard, no best time.

- **The rules** are all in `PackGame` (`packs/packRules.ts`), which knows neither network nor graphics. The room server runs one for each race and sends its whole state (`PackView`, `packs/packMessages.ts`) after each change, so a lost message does no harm. Alone, the page runs one itself (`packs/packControl.ts`), with a straw dummy ahead to hit (`packs/dummy.ts`).
- **The numbers** are in the table `PACK` in the same file: how long an umbrella holds, how wide tea spills, how long a driver is safe after a hit. `TABLE` below it says who gets which pack, in percent by place. **Tune there.** The server has its own copy of both, so a change needs the server and the site.
- **Where packs lie:** `packs/packRows.ts`, in metres after the start line. The line itself is `LOOP_LINE` in `multiplayer/raceRoutes.ts`. **A change of the loop moves both:** set them again and run `packRows.test.mjs` and `raceRoutes.test.mjs`.
- **What a hit does to a car** happens only in that driver's own game: `packs/packDrive.ts` (Turbo, tailwind, tea, the spin) and `graphics/thickMist.ts`. The driver's game tells the server when it drives into tea or whether a durian met it; without a word within a second the durian hits.
- **The cars** are equally fast and steer like go-karts in this mode only (`packs/levelled.ts` and its test). They push each other softly (`packs/bump.ts`), each game only its own car.
- **What is seen:** `packs/PackField.tsx` and `packs/drawThings.ts` draw it, the models and their painted pictures are in `packs/models`. `packs/PackHud.tsx` is the button, the warnings and the news.
- **The evening's score** (`realtime/evening.ts`) adds up points by place until the room is empty.
- A page from before pack races stays in its room, is told "Reload to join.", and hears nothing else of them.

`node --experimental-strip-types realtime/smoke-packs.mjs ws://localhost:8787` drives eight in a race on a running server, in about three minutes. A number after the address makes the line that many ms slower each way. **Deploy the room server before the website:** an older server does not know these races.

## Tandem drift

Two cars slide door to door on the roof circuit (Fun Play, Tandem drift). A pair is two runs: the player chases a computer driver, then leads it. With a friend from the online room the one who asked leads first.

- `tandem/judge.ts` scores both cars together. What counts is how close they are while both slide; angle counts less. A build-up from 1 to 3 grows while that lasts. Zones and clips add a little. A spin ends the build-up, not the run.
- Computer drivers are computed, not simulated: `driftCar.ts` holds them to what the S15 did in tests, `leader.ts` and `chaser.ts` drive. `levels.ts` has the targets (`TARGETS`) and how close counts as full while the player leads (`GOALS`). The targets were set from simulated runs, not from people.
- `nudge.ts` is the bump of touching doors: at most 0.9 m/s per touch, never into something solid. Each browser moves its own car only.
- `tandemPhysics.ts` runs inside the car's physics step, so a pause stops everything. `TandemDirector.tsx` places the cars and draws the computer's one as a room mate in seat 7.
- With a friend, `tandemMessages.ts` packs a message into as many bytes as a car's packet. The room server passes it on unread and needs no change. Both browsers judge from the same packets.
- Changing the layout: raise `LAYOUT_VERSION` in `tandemLine.ts`. Old points are dropped and pages of different versions do not pair up.
- Beaten drivers and best points are in `localStorage` (`genting_tandem`). With `?perf`, `window.__TANDEM__` starts and inspects runs.

## Car classes

Every car has points for each of its setups, and the points give the class. A time attack is open to all or for one class, and each class has its own leaderboard. The other events have no classes. Body parts, paint, livery and plate do not count.

The points come from what the car is in the physics (`physics/carPoints.ts`), for a dry road in Sport:

    seconds = exp(6.4626 - 0.1015 ln(power) - 0.2296 ln(grip))
    points  = 1000 (313.43 / seconds)^2

`power` is the highest power at the wheels in PS per tonne with the driver. `grip` is the mean grip of the front and rear tires, times what Sport adds in bends. `seconds` stands for three stretches of the climb together, one of them downhill. The four numbers are fitted to the times of a simulated driver, so that the best ride has 891 points.

The Satria came later and has its points from the same four numbers: the fit was kept, so no other car moved. Both its axles together get the whole power, and its grip is the mean of all four tires like that of the others. The formula does not know that four driven wheels pull away better.

| Class | Points | Cars |
|---|---|---|
| S | 800 and up | S15 Modded 891, Civic Modded 867, Satria Tarmac 852 |
| A | 710 to 799 | Satria Gravel 782, Civic Stock 779, S70 Modded 759, X50 Modded 748, S15 Stock 732, S15 Drift 725 |
| B | 640 to 709 | Myvi Modded 705, Saga Modded 696, S70 Stock 685, X50 Stock 675, Axia Modded 671 |
| C | below 640 | Myvi Stock 632, Saga Stock 621, Axia Stock 591 |

- **One table for game and server:** `POINTS` and `LEAST` in `garage/carClass.ts`, as plain numbers. The room server bundles that file, so it may import no physics and no Three.js.
- **The formula decides,** without exceptions by hand. By its time alone S15 Stock would be in B, Myvi Modded in A and Myvi Stock in B; the user has agreed to that. Satria Tarmac would stay in S, but with 900 points ahead of the S15.
- `node --experimental-strip-types scripts/class-times.mjs` drives every car and setup at its recorded speeds (`physics/classTimes.recorded.json`) in about half a minute. It warns when a time has changed, is more than 5% off the formula or belongs to another class, and never fails for that. With `--record` it searches for the best speeds again and writes the file, with `--add` only for rides that are not in it.
- **A new car, or one that drives differently:**
  1. Add the car to `garage/catalog.ts` and `garage/cars.ts`, its physics to `SHARED` in `physics/carPoints.ts`, and any number for each of its setups to `POINTS`. Two tests count the rides (17 now): `garage/carClass.test.mjs` and `physics/carPoints.test.mjs`.
  2. Run `scripts/class-times.mjs --add`. It finds the times of the new rides only and keeps the others and `FIT`, as was done for the Satria; `physics/carPoints.test.mjs` leaves such a car out when it fits again. To fit anew with every car, run it with `--record` instead and copy the `FIT` it prints to `physics/carPoints.ts`.
  3. Run `garage/carClass.test.mjs`. It names the number to write in `POINTS`, one at a time; copy it until the test passes. `physics/carPoints.test.mjs` checks the rest.
  4. Run `scripts/class-times.mjs` once more and look at its warnings. A new `FIT` moves the other cars too. If a class is left with one car, move the limit in `LEAST` to the next wide gap.
- **Stored results move with their car.** The server keeps the best time of each player for each car and setup (table `setup_results`) and works out the class lists from it. Older results have no setup, so they stay in Open.
- **Deploy the room server before the website.** An older server knows no classes. In a room the page then hides them; alone the Race screen still offers Class, and the list of a class cannot be loaded. An older page can join open races, and is told to reload for one of a class.

## AWAS cameras

Two speed cameras stand on the straight at Gohtong Jaya, the longest of the route, one for each way (`awas/awasRule.ts`). They work in a free drive only, alone or with friends: every race and mode puts them to sleep (`mayCatch` in `awas/awasControl.ts`).

- `AwasWatch` keeps the top speed from the sign to the camera. Above 60 km/h the camera flashes and the player gets a summons. Turning round or being put elsewhere starts again.
- `awas/samanPhoto.ts` draws the scene once more from the pole, in the way the present quality draws, and `awas/samanImage.ts` adds the black strip of a real AWAS picture and a bar with the name and link of the game. That bar also says that it is no real summons, and the serial number begins with PR. Keep both: the picture is made to be shared.
- The player shares or saves it from the notice while driving, or from pause as long as the page is open. It is made on the device and sent nowhere.
- The list "AWAS" of the leaderboard has the fastest speed of each player (table `speeds`), on every route and in every car, without classes. Hiding, blocking, removing and a new name reach it together with the race lists. The server cannot see the car, so it only refuses speeds above `MOST_KMH`. A new car or a stronger part needs a look at that table; `awas/awasRule.test.mjs` compares it with the engines.

## Leaderboards

A global list and one for each room, both for time attack and drift races on every route: one row for each player, with the best result and its car. The leaderboard opens from Home and from the Race screen, with one choice each for the event, the route, the class of a time attack, all cars or one car, and everyone or this room. Times show the handling mode, the setup and, in the open list, the class. Results from before the classes have none of these. The result card says where a run stands, in its class first, and who is next to beat.

The server also keeps the best result per car (table `car_results`), and sends the number of drivers (`of`) and the rows around the player (`near`). **Deploy the server before the site.** A new page on an older server shows all cars only.

- **Who is who.** `ownKey()` in `multiplayer/connection.ts` makes a long random key once and keeps it in the browser. Only the server ever gets it. Others see the name, and a short number where a list has the same name twice.
- **The server** (`realtime/`): `Scores` in `worker.ts` holds everyone's results (`scoreBook.ts`), and each `Room` keeps the results of its own races until 90 days after the last one. The game asks with `POST /scores` (`multiplayer/scoreMessages.ts`); results of races in rooms go from the room itself.
- **What counts.** The server follows every run with its own clock: races in rooms by their reports every 2 s, runs alone by a word at Go, at each kilometre and at the finish (`scores/scores.ts`). A run must be possible at every report: `scoreRules.ts` has a table of the soonest a perfect driver could be at each kilometre, 5:00 for the whole road. **Change that table when the road changes.** A paused run, or one the server did not see from start to finish, stays a best result on the device only.
- **Routes** are kept in the column `kind` as a `BoardId`. The full climb is `time` and `drift` in the table `results`, as before there were routes; the others, such as `time@downhill`, are in `route_results`, so an older server can still be brought back. The owner's commands take `ROUTE=downhill`.
- Someone who changes the game's code can still send a believable result, so the owner has commands: `node realtime/owner.mjs list`, `block <number>`, `unblock <number>`, `remove <number> [time|drift]`. They need the same secret `OWNER_KEY` on the server (`npx wrangler secret put OWNER_KEY`) and in `realtime/.owner.vars`, which git ignores. Without the secret on the server they are refused.

`node realtime/smoke-scores.mjs ws://localhost:8787` checks a running server in about seven minutes. Set `OWNER_KEY` for a server that people use, so that it takes its own players off the list. **Deploy the room server before the website.**

## Radio

Live stations in a wide ring over the road, after GTA. E and Q turn it, X or square on a controller, and the button beside Pause opens it to tap a station. Station and volume are also in Settings under Sound. It is off until the player turns it on, and it is remembered.

- `radio/stations.ts` is the list. The browser plays each stream straight from the broadcaster, so nothing goes through our servers, and the broadcaster sees the listener's address as with any player. None of the stations has given permission: Astro and Media Prima write that their sound may only be used through their own site or app, and RTM's radio site says nothing about it. **If a station asks, take its line out.**
- The logos in `public/radio` come from Wikimedia and belong to the stations: white in the ring, in their own colours when chosen. Most of RTM's are marked there as copyrighted.
- On a small screen the ring is one row to swipe.
- `radio/tuner.ts` waits a moment before loading, looks for a lost station again after 3, 10 and 30 seconds, and lets go of the stream when the radio is off, the sound is muted or the page is hidden. A stream is about 30 MB an hour.
- **Engine volume** and **Tyre volume**, on the same page, are for the player's own car (`engineOut` and `tireBus` in `audio/VehicleSound.ts`). They are remembered.
- An iPhone ignores the radio volume, because Apple leaves that to the buttons on the phone.

Four suspension rays originate at chassis-local wheel mounts and exclude the chassis collider. The wheel visuals follow suspension travel and have no rigid colliders. The 1,240 kg chassis remains fully dynamic, with explicit mass properties and chassis/roof impact colliders. No roll or pitch locks are used.

At each fixed 1/120-second physics step, `physics/s15Physics.ts` runs the shared game/test simulation:

1. Raycast along negative chassis-up, up to suspension rest length plus tire radius.
2. Compute compression `x = restLength - (hitDistance - wheelRadius)` and contact velocity `vContact = vCOM + omega cross contactOffset`.
3. Compute spring load with separate compression/rebound digressive damping, progressive bump stops and paired axle anti-roll forces. Apply the resulting normal force at each contact point.
4. Project steered wheel-forward onto the road tangent plane. Compute `alpha = atan2(vLateral, max(abs(vLongitudinal), 1.5))`.
5. Use a continuous saturating brush-style lateral curve with gradual high-slip falloff. Rear handbrake grip blends toward 0.42 rather than changing abruptly.
6. Integrate wheel rotational inertia and longitudinal slip implicitly; rear drive torque uses the six supplied gear ratios and 3.692 final drive. Combine longitudinal/lateral forces with a friction circle. Apply `impulse = force*dt` at each contact.
7. While the driver counter-steers toward momentum, add bounded steer assistance and a damped yaw torque. Linear velocity is never rotated or overwritten to fake drift.

Tune the `S15` configuration in `physics/s15Physics.ts`. Supplied specifications: 1,240 kg, 2.525 m wheelbase, 1.470/1.460 m tracks and 0.31595 m tire radius. CG height (0.55 m), 54% front balance, inertia, engine torque curve, reverse ratio and tire parameters are calibration estimates, not measured OEM data. The 58,840/49,033 N/m front/rear effective wheel rates approximate a 6/5 kgf/mm setup assuming unit motion ratio; actual suspension geometry requires measured motion ratios. This is an arcade approximation, not a validated full Pacejka or multi-link simulation. Automatic shifting has RPM hysteresis and a 450 ms cooldown with a short torque cut. Live sound uses the same physics RPM/gear telemetry; the older standalone audio/powertrain helpers are not used by the controller.

`s15Physics.test.mjs` exercises the actual Rapier controller: static load/ride height, both-direction 108 km/h steering reversals, acceleration/braking/reverse, grip continuity and sixth gear. These flat-ground checks do not replace mountain-road play-testing or establish real-car fidelity.

## Scoring and state

Chassis slip is signed yaw relative to momentum: `beta = atan2(dot(v,right), dot(v,forward))`. Valid drifts require at least three grounded wheels, forward travel, speed above 8 m/s and 12-70 degrees of slip. Points integrate `speed * multiplier * dt * 10`. Multiplier rewards angle and sustained duration, capped at 6x. Leaving the valid range resets the duration bonus; earned points remain until reset.

Physics calls `useGameStore.setState` directly. The HUD uses an imperative subscription to update text, while React subscribes only to pause/reset. This avoids rerendering the scene or HUD on every physics tick. Score is session-only.

The active HUD follows the supplied racing-game reference: compact route information at top-left, drift points at top-center from the first points on, a transparent north-up GPX minimap at bottom-left and a white RPM dial with cyan gear indicator and km/h speed at bottom-right. Physics publishes car position and heading for the map. Garage, handling, audio, camera and controller tools are in Settings. Touch pads (`ui/TouchPads.tsx`, drawn with the thin lines, yellow and red of the dial: steering for the left thumb; gas, brake and handbrake for the right) appear only for coarse-pointer devices. A thumb can slide from one pad to the next and keeps its pad when it drifts off the edge (`ui/padUnder.ts`). Look back and the radio stand in one row with pause. Settings, Controls, Touch layout opens `ui/TouchEditor.tsx`, where a player drags the map, the dial and every button except pause, changes their size, and makes all of them fainter. `ui/touchLayout.ts` holds the rules and `stores/useTouchLayout.ts` keeps the layout on this device, as parts of the screen; until something is moved, the places come from `SimpleGameHUD.module.css`. A new touch button needs an entry in `CONTROLS`, after which layouts saved before it go back to the usual places. Long presses open no browser menu there; the centre of the screen stays clear on desktop.

## Weather and night

- The room server asks Open-Meteo for the weather at the top and at Genting Sempah (`realtime/weatherDesk.ts`, `GET /weather`), and every player gets the same answer. Without it `weather/usualWeather.ts` gives what is usual for the month and hour; `scripts/build-usual-weather.mjs` makes that table.
- `weather/weather.ts` turns it into temperature by altitude and kabus from 0 to 1. `weather/scene.ts` eases both over time, `weather/sun.ts` gives night and dusk from the real sun in Genting. "Time" and "Weather" in Settings choose another hour or another sky, on this device only.
- `graphics/lightingSettings.ts` mixes the colours of the air for day, dusk, night and kabus. `graphics/nightLights.ts` holds the lamps: `scripts/build-lamps.mjs` writes where every lamp's head hangs to `scenery/lamps.json`, and materials passed to `lightByLamps` are lit by the six nearest. Run it after the world cells.
- Nothing in the game may be a plain coloured shape. `graphics/weathering.ts` gives grain, stains, cracks, chipped paint and rust to whatever only has a colour, read from `ground.webp`. World materials get theirs in `world/worldMaterials.ts` (`WEAR`); a new object with a material of its own uses `weatherLit(material, ground, "paint")`, which also lets lamps light it.
- The toll is lit at night after photos of the real one: `TOLL_SIGNS` in `graphics/nightLights.ts` makes its signs shine, and `CEILING` is the light of the white lamps under its roof. The card brands on the lane boards (`LANE_CARDS` in `scripts/scenery/signs.mjs`) are jokes, not real brands.
- `weather/rain.ts` makes rain strength from millimetres an hour and the wetness of the road from the last hours of rain, so every player finds the same road. `weather/skies.ts` turns the real weather or a choice into clouds, rain, wetness, storm, haze and kabus. Haze comes from the dust that Open-Meteo reports. Storms bring lightning (`weather/lightning.ts`), at the same moment for everyone, and none for players who ask their device for less motion.
- Street lamps light every place by its own lamps, wherever the camera looks (`graphics/lampMap.ts`): one texture holds all lamps and, for each square of ground, the numbers of those that reach it. Only the mirror of a wet road and the glow in the air use the few lamps ahead of the camera (`uLamps`). Lamps glint in paint and asphalt, and the player's car throws a shadow under them (`carShade` in `graphics/nightLights.ts`).
- Water on a car is drawn in its material (`graphics/wetCar.ts`): beads that grow and slide off steep panels, and drops that run down with a wet trail. Down is the world's down, so they follow a car that leans. On wheels they only sit, and with reduced motion none moves.
- Rain is drops (`graphics/Rain.tsx`, `graphics/rainDrops.ts`), each with a place, size, speed and drift of its own, because evenly spread drops of one speed show rows that repeat, a wet mirror and puddles in the asphalt (`graphics/wetRoad.ts`), spray (`effects/Spray.tsx`), splashes where drops land and off the tyres (`effects/Splashes.tsx`), the tracks of the tyres in the water (`effects/Wake.tsx`) and sound (`audio/WeatherSound.ts`). Under the toll and in tunnels (`environment/roofs.ts`) no rain falls. From effects Medium up the wet road mirrors the picture before the present one (`wetSeen` in `wetRoad.ts`): what is outside that picture cannot be mirrored, and there the road shows the sky.
- "Conditions" in Settings sets time and weather together, from `CONDITIONS` in `ui/graphicsRows.ts`. A new choice comes over some seconds: the sun wanders there and `weather/scene.ts` eases the rest.
- A wet road has less grip (`physics/roadGrip.ts`). `physics/wetClimb.test.mjs` drives the whole road in the wet, up and down; `WET_CARS` names the cars, all of them after a change to any. **A race is dry or wet for everyone, as chosen on the Race screen,** whatever the sky does, and wet results are on lists of their own (`time@full~wet`, `time@downhill~wet`; `ROAD=wet` for the owner's commands).
- With `?perf` in the address, `__GAME_PERF__.pretend(hour, kabus, choice)` stops the clock at an hour with that much kabus, and `__GAME_PERF__.park(x, z, bearing)` puts the car anywhere on asphalt.

## Visuals and controls

Exponential distance fog approximates altitude mist; from effects Medium up the light of the sun, the lamps and the car is also followed through the air in short steps. Light is scattered once only. No remote models or textures are required. Pixel ratio is capped at 1.5, with six non-shadowed streetlights. Large production maps should instance vegetation/barriers and add light-distance culling.

- W/up: drive forward; hold S/down to brake, then reverse once stopped; A/D or left/right: steer.
- A car slower than 0.8 m/s with no pedal or handbrake touched is held by its parking brake (`parkingBrake.ts`) until the driver uses one again; steering alone does not release it.
- The reverse lamps are a weak, 12 m glow in the shader of the road and scenery (`graphics/nightLights.ts`), so no light is added and the headlights do not change in reverse.
- Opposite-pedal direction changes require speed below 0.65 m/s for 0.3 seconds. W brakes when reversing, then selects forward. Both pedals together brake. Reverse drive tapers to zero at 8 m/s; downhill rolling can exceed this drive limit.
- H (LB on a controller, a pad on touch screens in a room): horn. In the Civic with the Polis livery a tap goes from the roof lights to lights and siren to off, and holding it is the horn. The lit half of the bar is one blue light in the shaders of everything around it (`graphics/beaconCast.ts`), for the two police cars nearest to the camera.
- F (pressing the left stick on a controller, a pad on touch screens): a tap goes from normal headlights to high beam to off, holding it flashes.
- Space: rear handbrake; Escape: pause; R: put the car back on the road where it is. The full restart is in the pause menu and asks first. In a menu, R does this in pause only.
- Pointer controls support simultaneous steering and throttle.
- V, Y on a controller and a button on touch screens step through the cameras in `camera/cameraModes.ts`: Behind the car, Close chase, Bonnet, Bumper, Cockpit, five drift styles, and Free. The choice is kept in the browser, except Free. C puts the camera at its place at once. In Free, drag or swipe to turn and scroll or pinch to zoom (4-18 metres).
- Bonnet and Bumper are fixed to the car (`OnboardCamera.tsx`) at the places in `onboardShots.ts`; its test holds them against the models, so a new car or part that blocks the view fails there. With reduced motion their horizon stays level. During a hunt, a fall or a spin by a pack the camera behind the car takes over.
- Cockpit (`cockpit/`) follows Bumper in cars that have one, which `cockpits.ts` lists; only the S15 so far. `loadCockpit.ts` fetches the interior the first time it is chosen, and the view is Bonnet until `CockpitModel.tsx` says it is ready, also when the download fails. From the driver's seat the car's smoked glass and plain cabin are hidden. `dressCockpit.ts` gives the materials, dials, needles and screen. For another car: list its parts as in `cockpitParts.mjs`, write its file with nodes named like the S15's, add a line to `cockpits.ts` and its credit to `public/models/CREDITS.md`; `cockpit.test.mjs` then checks that its driver sees the road and the dials.
- The drift styles follow the way the car goes, not its nose, and stand on the side that the nose points to, where the flank shows. `slideReader.ts` reads the slide from the body, `driftShots.ts` says where each style stands, `driftRig.ts` moves the camera there on springs, `clearView.ts` keeps it out of walls, ground and car, and `roadsideShots.ts` directs Replay. Only `DriftCamera.tsx` knows the scene. During a hunt, a fall, a spin by a pack, or without room, `CarOrbitCamera.tsx` has the camera (`cameraCharge.ts`). Rails and buildings share one collision mesh, so what is hit counts as a rail when the way 3.2 m above the road is free.
- Losing focus pauses the simulation and clears input.

The model-loading Suspense fallback uses a static status message, deliberately avoiding Drei's global `useProgress` subscription: loader-start events can publish while `useGLTF` renders and cause a cross-component render-update warning.

Run with `npm run dev`, then visit `/game`. Use pnpm 10 for dependency installs to match the existing lockfile/store; the machine's pnpm 11 tries to migrate node_modules.

## Vehicle audio

The engine now uses a tuned SR20DET-inspired torque/boost calibration: 1.0 bar target, progressive spool above 2,100 RPM, approximately 370 Nm at full boost near 4,500 RPM, and a 7,500 RPM torque cut. These are game tuning values, not stock specifications or a measured dyno map. Boost increases rear-wheel drive torque and drops on lift/shift; airborne unloading reduces the boost target. `Telemetry.boost` is gauge pressure in bar. The turbo whistle follows this pressure, and boosted throttle lifts/forward gear changes trigger descending, slowing "stu-tu-tu" filtered-noise pulses. This is synthesized flutter, not a recording of an actual SR20DET or a recommendation for real turbo hardware.

Press a driving key, touch the game, or click Enable sound to unlock Web Audio. Sound on/off and the volume are in Settings under Sound. Preferences are session-only. No microphone, downloads, or audio dependencies are needed.

`VehicleSound` synthesizes the engine with a custom combustion waveform at its firing frequency (`RPM / 30` for four cylinders), a crank-frequency bass layer, mechanical harmonics, filtered intake noise, a resonant exhaust path, subtle detuning and a short reflected exhaust sound. Load opens the exhaust filter and adds intake/turbo sound. Gear changes briefly cut exhaust volume and trigger a shift transient; high-RPM throttle release triggers blow-off hiss and exhaust crackles. Grounded tire-contact slip controls filtered tire scrub and squeal. Road/wind noise follows speed. The HUD displays the same RPM and gear that drive the audio.

Gain and pitch changes are smoothed; a compressor controls transient peaks. Pausing/muting fades the master and cancels transients. Hidden tabs suspend audio, and the next gesture resumes it. Reset clears queued pops. Unmount stops all sources and closes the AudioContext. Physics and audio read/write Zustand without React frame-by-frame renders.

These are procedural sounds, not recordings of a specific car. Recorded on/off-load RPM loops and tire recordings would be needed for a car-specific, production-realistic sound. Audition the mix on speakers and headphones when tuning the gain/filter constants. Browser audio cannot be judged from type checks alone.

Web Audio references: [custom periodic waveforms](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/createPeriodicWave), [gesture-based audio activation](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices).

Validation commands:

```sh
node --experimental-strip-types --test components/game/physics/driftMath.test.mjs
node --experimental-strip-types --test components/game/physics/roadPhysics.test.mjs
node --experimental-strip-types --test components/game/audio/powertrain.test.mjs
node --test components/game/models/silvia.test.mjs
node --experimental-strip-types --test components/game/physics/driveDirection.test.mjs
node node_modules/typescript/bin/tsc --noEmit
npm run build
```

API references: [Rapier scene-query filtering](https://rapier.rs/docs/user_guides/javascript/scene_queries_filters/), [R3F Rapier physics hooks](https://pmndrs.github.io/react-three-rapier/functions/useBeforePhysicsStep.html).

## The cars

`garage/cars.ts` lists everything that differs from car to car: files, sizes, engine, physics class, HUD lamps and sound. Everything else reads from it.

- **Nissan Silvia S15** (`physics/s15Physics.ts`): rear-wheel drive. Setups: Drift (the usual one, made to slide), Stock (250 PS, road tires) and Modded (soft tires, stiff springs).
- **Proton S70 R3** (`physics/s70Physics.ts`): front-wheel drive, 1.5 turbo (181 PS, 290 Nm, seven gears). It understeers and scores no drift points. Setups: Modded for Genting (the usual one: soft tires, stiff springs, limited-slip differential) and Stock. The engine and aids are the same in both. Off the gas the gearbox keeps its gear; driven lightly it changes up early. Anti-lock brakes, brake force distribution, stability and traction control and hill hold work as on the real car; Pro handling turns stability and traction control off. Lane keeping, blind spot warning and automatic emergency braking are left out.

- **Proton Saga, Proton X50 Flagship, Perodua Axia G and Perodua Myvi** (`physics/malaysianCars.ts`): front-wheel drive, like the S70, each with its own engine, gears, weight and size. The Axia is the lightest and slowest, the X50 the heaviest and tallest. Power, torque and size are published figures; gears, balance and tracks are estimates.

All cars with driven front wheels share `physics/frontDrive.ts`. `setupsFor` there scales the two setups of the S70 to the weight and size of each car.

- **Proton Satria Neo S2000** (`physics/satriaPhysics.ts`): the rally car, with four driven wheels (`rear` in `physics/frontDrive.ts` is the share of the rear axle), a 2.0 without a turbo (270 PS, 250 Nm) and six gears. Setups: Gravel (the usual one) and Tarmac. It scores no drift points. Its rev counter goes to 9,000 rpm. The torque curve, gears, balance and tracks are estimates. Rebuild the model with `node --experimental-strip-types scripts/build-satria.mjs <the downloaded .glb>`; its pictures are made by `scripts/cars/satriaPictures.mjs`.

Every car has number plates with the player's own text, or none when it is empty. `models/numberPlate.ts` builds them where `plates` in `garage/cars.ts` says, one front place for each front bumper of the S15; the Civic has them in its model. It also has a livery (`LIVERIES` in `garage/catalog.ts`). `models/livery.ts` draws both in the shader of the paint, so changing them needs no new model and a friend's car no extra draw call. The livery is a digit of the build code; the plate is a field of its own beside it (`plate` in `multiplayer/protocol.ts`), which only a room server from after this change passes on. The roof bar, the plates and the letters on the windows are parts that only some builds show (`CIVIC_PARTS`). Rebuild the pictures with `scripts/build-civic-liveries.mjs`.

`SETUPS` in `garage/catalog.ts` lists the setups of each car, and the numbers are in `S15_SETUPS` and `setupsFor`. Drift needs driven rear wheels (`physics/setups.test.mjs` checks it). A setup never changes the car's size. Friends are told of it only by a race, whose class depends on it. The horsepower, tire and spring figures of the setups are estimates, not measured cars.

Real tire grip feels stubborn on this road, so in Sport and Arcade every setup except Drift corners 15 to 38 per cent harder, eases the engine off while the steering is held over at speed, never turns the front wheels further than their tires can use, and takes half a second to reach full steering. Pro keeps the real grip.

All share `physics/vehicle.ts` (suspension and road contact). A friend's car travels as a digit code (`garage/buildCode.ts`) whose first digit is the car, which the room server passes on unread. It lets 16 digits through, and an S15 in a colour of the player's own uses them all.

The bodies, except the S15, are converted by `scripts/build-cars.mjs` from originals kept outside this repository. `scripts/cars/<car>.mjs` says what each original material and lamp is. Rebuild one with `node --experimental-strip-types scripts/build-cars.mjs <car> <car.kn5>`, raise its version in `garage/cars.ts` and run `scripts/car-models.test.mjs`. It leaves out the original number plates and prints their places for `garage/cars.ts`. A friend's car is only loaded when somebody in the room drives it.
