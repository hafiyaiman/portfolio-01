# Stage 1 measurements

Machine: RTX 5060 Ti, 144 Hz display, Windows 11. Canvas 1920x1080, device pixel ratio 1. Browser pane visible.

## Before (old world and old car, development server, 2026-12-24)

| Route position | Triangles | Draw calls | FPS | p99 ms |
| --- | --- | --- | --- | --- |
| 250 m | 8,202,043 | 277 | 121.4 | 20.8 |
| 2500 m | 13,716,147 | 570 | 132.7 | 14.1 |
| 5000 m | 3,939,651 | 502 | 143.3 | 7.2 |
| 7500 m | 5,593,885 | 305 | 141.3 | 13.8 |

Glide from 250 m at 50 m/s for 20 s: 95.6 FPS, p95 20.9 ms, p99 34.6 ms, longest 41.9 ms.

Driving with handbrake turns for 20 s, straight after loading: 113.5 FPS, p99 20.9 ms, longest 63 ms, 3 frames over 50 ms.
The same drive again: 131 FPS, p99 14.1 ms, longest 28 ms, none over 50 ms.

The 194 ms freeze seen earlier did not recur in these runs. Its cause is not established.
A run taken while the browser pane was hidden was discarded: hidden pages are throttled to about one frame a second.

## After (production build, 2026-12-24)

Highest triangles / draw calls seen in 30 samples at each stop, all passes included. Adaptive resolution off.

| Preset | Budget | 250 m | 2500 m | 5000 m | 7500 m |
| --- | --- | --- | --- | --- | --- |
| Potato (dev server) | 0.3 M / 100 | 0.21 M / 82 | 0.27 M / 99 | 0.11 M / 89 | 0.17 M / 79 |
| Low (dev server) | 0.7 M / 150 | 0.33 M / 86 | 0.50 M / 125 | 0.18 M / 108 | 0.27 M / 85 |
| Medium | 1.5 M / 220 | 0.71 M / 152 | 1.17 M / 207 | 0.46 M / 139 | 0.66 M / 123 |
| High | 3 M / 300 | 1.67 M / 156 | 2.19 M / 235 | 1.14 M / 158 | 1.35 M / 154 |
| Ultra | 5 M / 400 | 2.16 M / 193 | 3.09 M / 310 | 1.28 M / 199 | not valid, pane hidden |

- Ultra at 7500 m on the development server: 1.66 M / 215.
- First load on Medium: 9.3 MB in total, 7.9 MB of it maps and models.
- JavaScript heap: 101 MB before and 112 MB after 26 stops round the whole loop.
- The car landed with four wheels on the ground at all 26 stops (every 400 m).

### Work per frame (final production build)

The browser pane was hidden, which caps a page at about 30 FPS, so real frame rates could not be read. Instead each frame's work was timed: scripts plus a wait for the graphics card to finish. 9 s glides at 50 m/s, 1920x1080, about 280 frames each. At 30 FPS each frame also does about four physics steps instead of one or two, so these figures lean high.

| Preset | From | Median ms | p95 | p99 | Longest |
| --- | --- | --- | --- | --- | --- |
| Medium | 1800 m | 9.0 | 12.7 | 14.7 | 15.9 |
| High | 1800 m | 9.0 | 13.7 | 16.2 | 17.5 |
| High | 2300 m | 9.2 | 12.7 | 16.5 | 55.7 |
| Ultra | 1800 m | 9.2 | 12.9 | 16.0 | 17.9 |

60 FPS needs 16.7 ms. One frame of 55.7 ms went over the 50 ms limit; its cause is not known.

### Not verified

- Frame rate with the page visible on the final build. On the development server High gave 141-144 FPS in one run and 98-111 in another; the difference is not explained.
- The cause of the 194 ms freeze seen before stage 1. It did not recur.
- Physics agreement between 30 FPS and Unlimited in the running game (covered only by the frame clock tests).
- Low-end laptops, real phones, controllers.

## Decisions made while building

- work in place on development, no worktree — user said "build it here", nothing may be committed, and the dev server and generated assets live here — cost: changes sit uncommitted beside the user's own files
- checkpoints replace commits; final review reads git diff against 61aa091 plus untracked files — user has not asked for commits — cost: no per-task history
- build tasks 1-10 module code through parallel workflow agents instead of inline — user said "use ultracode" — cost: more tokens; interface mismatches surface at integration
- main session owns GameCanvas.tsx, CarController hold gate, SilviaModel env map wiring, browser checks and baseline — avoids two agents editing one file or sharing one browser — cost: agents cannot confirm visuals
- scripts/lib/glb.mjs extracted first as its own step — tasks 6, 8 and 9 all need it — cost: none expected, output must be byte-identical
- worldGround lives in components/game/world/ground.ts, body ref in components/game/physics/carBody.ts — keeps CarController free of streamer imports — cost: two tiny files
- layer 1 marks objects live reflections may draw; components read useQuality().shadows to set castShadow — contract the plan left open — cost: easy to change
- car hold is its own tested class physics/groundHold.ts and waits one extra step after ground is ready — Rapier raycasts see new colliders one step late — cost: 8 ms longer hold
- forest uses new far models, 48 m cells and shorter near/mid distances; only nearest detail casts shadows — agent measured plan values over budget — cost: appearance only
- distant trees no longer use tropical-trees-low.glb (its crowns had lost nearly all leaves) — cost: none known
- four resort facade materials merged into one tinted one — draw call limit — cost: window tint slightly off
- engine block hidden at every car detail when a bonnet is fitted — not visible from chase camera — cost: emptier bay on a rolled car
- quality judged on longest animation-frame gap, not rendered interval — frame limits not dividing the refresh rate would look slow — cost: slowness may be under-reported at low limits
- frames after any gap over 250 ms advance 1/60 s — cost: a long stall slows game time
- tsconfig allowImportingTsExtensions on — needed for node tests of runtime modules — cost: none if next build passes
- reflections wait for the first shadow map — drawing before it was a WebGL error (315 at startup) — cost: static sky a frame longer
- forest cells 32 m; near/mid 0/35, 0/60, 0/80, 20/130, 30/200 — over budget at 2500 m before; Potato showed giant leaves up close — cost: appearance at a distance
- reflections draw their own light trees within 80 m and nothing past 300 m, instead of all far trees — cheaper, and nearby trees were missing — cost: distant hills absent from reflections
- guardrails drawn only where full-detail terrain is (250-350 m) — draw budget — cost: rails appear at that distance

## Known small problems, not fixed

- a car held mid-drive keeps its last speed, sound, wheel spin and smoke
- Auto forgets levels that were too slow after a Workshop visit
- below 4 FPS neither Auto nor adaptive resolution reacts
- a display rate that drops mid-drive is only noticed at the next pause
