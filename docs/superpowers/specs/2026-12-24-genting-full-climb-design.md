# Genting Drift: smooth, tunable, and the full climb

Date: 2026-12-24
Status: Approved by the user on 2026-12-24. "Decided" items were chosen by the user; "My call" items are proposals.

## 1. Intent

The user asked for the drift game to be smooth, to have graphics options like Berkelana (https://berkelanagame.com/), and to have scenery that feels Malaysian and follows the real geography of Genting Highlands.

Success: you start near Genting Sempah in the jungle, climb real hairpins through Gohtong Jaya into the mist, and arrive at the resort skyline without a loading screen or visible hitch, on whatever machine you have.

## 2. Decisions

Decided by the user:
- Build the full climb, not only the existing resort loop.
- One continuous road joining the climb to the loop.

My call (the start point, default frame limit, car detail, invented buildings and phone scope are new in this document; the rest were stated in conversation without objection):
- Same road width on the climb as on the loop. Changed by the user on 2026-12-25 from 18 m to 12 m, with two lanes and one dashed line, to match the real road.
- Follow the real uphill carriageway only; no separate downhill carriageway.
- Save OpenStreetMap road data and public NASA SRTM height data into the project.
- Delivery order: smoothness and graphics menu, then scenery on the loop, then the climb.
- Phones: touch controls and the menu must work, but phone frame rate is best effort and reported as untested. Desktop and laptop are the performance targets.
- "Smooth" means frame rate and frame pacing. Steering, tyre and camera behaviour stay as they are.

## 3. What exists today

Measured 2026-12-24 on an RTX 5060 Ti, dev server, 900x949 canvas, using short runs near the spawn point:
- Average 135-143 FPS on a 144 Hz display; one idle run averaged 82 FPS. While driving, p95 frame time was 13.8 ms, i.e. missed refreshes.
- About 7 million triangles and 240-250 draw calls per frame.
- The car alone is about 388,000 triangles and 114 draw calls; each wheel is about 48,000 triangles.
- One 194 ms main-thread stall while driving. Its cause is not yet known.
- The physics step publishes to the game store 120 times a second.

Structure:
- `BlenderMountain.tsx` is the active world. `course-laptop.glb` (21 MB, 270 meshes, 1.37 M triangles) is loaded whole. `Terrain` alone is 560,638 triangles in one mesh, so it cannot be culled. Pavement, shoulder and terrain are also one collision mesh each.
- 24,772 trees in 192 m cells: full detail within 280 m, simplified to 800 m. Detailed trees are roughly 2,000-6,000 triangles each. These are likely the largest share of the 7 million.
- No shadows, sky or distant ridges. Flat-colour ground. Exponential fog, with the camera far plane at 750 m.
- `track.ts` already supports open and closed routes, but only one route at a time.
- `KilometrePosts.tsx` exists but the active world does not mount it.
- The pause menu (`RacingPauseMenu.tsx`, `PauseMenuView.tsx`) has Drive, Controls and Audio sections built from cycler rows, with keyboard and controller navigation.
- The loop comes from a user-supplied GPX: 10.1 km, 1,271-1,718 m elevation.

## 4. The real route

Verified against OpenStreetMap and SRTM on 2026-12-24:
- "Genting Sempah - Genting Highlands Highway", uphill direction, runs from the Genting Sempah interchange (about 3.350, 101.783) through Gohtong Jaya (about 3.398, 101.769).
- It reaches the existing loop at 3.41039, 101.78387, within 12 m of the loop's start point. That is about 15.6 km from the southernmost mapped point.
- Sampled elevation runs from about 560-640 m around Sempah to about 1,290 m at the join.

The first kilometres loop back on themselves through the Sempah interchange, with overlapping ramps. **My call:** start just after the road leaves the interchange for the last time (near 3.352, 101.783). This avoids stacked bridges and leaves about 13.2 km of climb, so about 23 km in total with one lap of the loop.

Fit, checked against the mapped line: the tightest bend after the start has a radius of about 15 m, so 18 m of pavement does not fold over itself. The closest separate legs are about 23 m apart centre to centre, roughly 11 km up, which leaves about 5 m for barriers and a retaining wall. Keep the real alignment and the 18 m width. If a spot still does not fit, narrow the road locally to no less than 12 m before moving the centreline, and never move it more than 5 m. Record every exception. Legs at different heights must stay separate; the loop's existing blending of nearby pavement heights must not pull them together.

Topology: an open climb ends at the loop's start; the loop then repeats. From the join you can keep lapping, or turn around and drive back down. The join must be open pavement with no barrier across any of its legs. The lower end is closed by a barrier with a turnaround area.

Elevation: SRTM reads about 11 m above the GPX at the join. The GPX is authoritative on the loop, and the climb's offset is blended out over its last kilometre. Smooth the climb so the road has no steps or spikes from 30 m data. The road grade must stay drivable in the existing physics from a standing start. Terrain follows the road shelf near the road and SRTM away from it, matching the loop's terrain at their boundary.

## 5. Goals

### 5.1 Smoothness
- Find the cause of the 194 ms stall and fix it, rather than hiding it.
- Split the world into sections that load ahead of the car and unload behind it, for both rendering and collision. Loading must not produce a frame over 50 ms on the reference PC.
- Collision must always be ready before the car can reach it, at any speed the car can achieve and in both directions. If it is not, hold the car safely instead of letting it fall.
- Publish HUD telemetry at most once per rendered frame. Physics stays at 120 Hz with unchanged handling.
- Rendering budgets at the default view, any point on the route. They count everything drawn in a frame, including the car and shadow passes:

| Preset | Triangles per frame | Draw calls |
|---|---|---|
| Potato | 0.3 M | 100 |
| Low | 0.7 M | 150 |
| Medium | 1.5 M | 220 |
| High | 3 M | 300 |
| Ultra | 5 M | 400 |

- The car needs lower-detail versions for driving, merged to cut draw calls, with garage parts, paint and lamps still correct. The garage always shows the full model. At High and Ultra the driving car must look the same as today from the chase camera; at Potato and Low visible simplification is acceptable.
- On the reference PC with the frame limit at Unlimited, at High, 1080p, production build: p99 frame time at or below 16.7 ms over a full climb and lap.
- Low-end laptop frame rate cannot be proven on the reference PC. Budgets are the proxy; the result must be reported as untested on weak hardware until someone tries it.

### 5.2 Graphics menu
A new Graphics section in the existing pause menu, using its cycler rows, keyboard and controller navigation and visual style. Changes apply immediately, without restarting the run, and persist in local storage. Invalid or missing saved values fall back to Auto.

| Setting | Options |
|---|---|
| Preset | Auto, Potato, Low, Medium, High, Ultra, Custom |
| Frame limit | Match display, 30, 45, 60, 90, 120, Unlimited |
| Adaptive resolution | On, Off |
| Resolution scale | 50-110% in 5% steps |
| View distance | 250, 400, 650, 1100, 1800 m |
| Vegetation | Potato, Low, Medium, High, Ultra |
| Shadows | Off, Basic, Medium, High, Ultra |
| Reflections | Static, Basic, Medium, High |
| Effects (smoke, mist) | Low, Medium, High |
| Show FPS | On, Off |

- Auto is the default. It starts at Medium, watches frame time while driving and moves between presets with enough delay that it does not flicker between two. It never changes a preset the user picked.
- Changing any individual quality setting switches the preset to Custom. Frame limit, adaptive resolution and Show FPS are independent of presets.
- Default frame limit is Match display. Berkelana defaults to 60, but 60 divides unevenly into a 144 Hz screen and would look less smooth than today. Physics speed must be identical at every frame limit.
- Left out from Berkelana's list: traffic detail (we have no traffic) and motion blur.

### 5.3 Malaysian highland scenery
Take Berkelana's readable, slightly stylised look as the reference for mood, not its assets or code.

- **Ground and jungle:** varied ground cover instead of flat green, dense layered rainforest at the road edge (canopy, tree ferns, shrubs, grass), and continuous canopy on far slopes.
- **Depth:** a real sky, layered blue-green ridgelines from actual terrain where data covers it, and mist that thickens with altitude, clearest at Sempah and heaviest near the resort. Mist must not hide the next corner.
- **Light:** warm tropical daylight low down, cooler and softer at the top, with sun shadows. One daytime setting.
- **Roadside:** W-beam barriers, concrete and grid-reinforced cut slopes with drainage and moss in place of plain grey walls, roadside drains, black-and-yellow corner chevrons, the existing Malaysian kilometre posts mounted along the whole route, and Malay road signs in the JKR style (place names, KURANGKAN LAJU, sharp-bend warnings).
- **Real places, where the map puts them:** Genting Sempah at the start, Gohtong Jaya town (about 50 buildings are mapped, including the Tan Sri Lim Goh Tong Memorial Hall, Hotel Seri Malaysia and the Arulmigu Sri Maha Kaaliamman temple; use those footprints first, then fill gaps along the road with plausible shophouses), then the existing Chin Swee pagoda, First World towers and resort buildings. The resort skyline should be visible from parts of the upper climb where real sightlines allow.
- Building shapes outside the current map extent are interpretations from footprints, not replicas, and some town buildings are invented. The credits must say so.
- Kilometre numbering starts at 0 at the lower start and continues to the join and round the loop.

### 5.4 Start point and HUD
- The Drive section offers a start point: Genting Sempah (default), Gohtong Jaya, or Resort loop. Restart returns to the chosen start.
- In-place reset recovers to the nearest road section, including at the join.
- The minimap shows the whole route, and the route label names the current area.
- The credits line includes OpenStreetMap contributors and SRTM.

## 6. Non-goals

Traffic, other cars, weather simulation, night driving, radio, multiplayer, the downhill carriageway, the Batang Kali road, new car physics, and surveyed accuracy.

## 7. What would make this a failure

- It looks better but drives worse, or feels different to steer.
- Visible pop-in of road, barriers or collision ahead of the car.
- A graphics menu whose settings have no visible or measurable effect.
- Generic scenery: if the signs and buildings were hidden, it should still read as Malaysian highland rainforest.
- The existing loop gets worse, or its tests are dropped to make the new world pass.

## 8. Approaches considered

1. **One continuous, section-loaded road (chosen by the user).** Full Sempah-to-resort drive; sections also address today's whole-world cost. Costs more work: the loop must be split and the join made invisible.
2. **Two separate maps.** Simpler and leaves the loop alone, but adds a loading screen and loses the full drive.
3. **Extend today's single file.** Ruled out: 21 MB for 10 km already, and it would worsen loading and smoothness.

## 9. Delivery stages

Each stage is playable, and shown to the user before the next begins.

1. **Smooth and tunable.** Split the existing loop into sections, fix the stall and telemetry, add the Graphics menu.
2. **Looks like Genting.** The section 5.3 scenery on the loop, at every preset within budget.
3. **The full climb.** Route and terrain data, climb sections, Gohtong Jaya, the join, start points, minimap.

## 10. Checks

- Existing physics, road, boundary and scenery tests keep passing. Road, barrier and clearance checks extend to the climb and the join.
- Automated: settings persistence and preset logic; section selection along the route in both directions; no gap in road or collision between adjacent sections; grade and smoothness limits on the climb.
- In the browser: each preset measured against its budget at Sempah, Gohtong Jaya, the join, Chin Swee and First World; a full climb-and-lap frame-time recording; screenshots at each location; physics speed compared at 30 and unlimited FPS.
- The Graphics section is reachable and usable by keyboard, controller and touch.

## 11. Constraints

- Next.js in this repository differs from common versions: read `node_modules/next/dist/docs/` before writing Next.js code.
- Keep React Three Fiber, Rapier and Zustand. Blender 5.1 is installed for asset work.
- Generated assets come from repeatable scripts in `scripts/`, with sources and licences recorded beside the existing references. New textures must be CC0 or authored here.
- Initial download before driving should not exceed today's (about 24 MB of map and trees plus the car).
- No commits or pushes unless the user asks.

## 12. Left to the builder

Section size and file format, terrain and foliage detail techniques, shadow and reflection techniques, how the frame limit is implemented, Auto's exact thresholds, which tools generate the climb, sign placement, and code structure.
