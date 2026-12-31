# Workshop in the Papan Suhu car park

Status: approved by the owner on 29 December 2026. Date: 29 December 2026. Size: a large project, in three parts.
Pictures: `2026-12-29-papan-suhu-workshop-desktop.jpg` and `-phone.jpg`. They are drawn over the game as it is today, so the place in them is still the old one, and the car is brightened by hand to stand in for the work lamps. `-roads.jpg` shows the real roads over today's game.

## Why

The owner wants the workshop to look like a Japanese car park meet: their reference shows a tuned car in a bay at night, icons along the top, buttons at the lower left and right, and a dark panel of facts. The place is to be our own Papan Suhu, and it is to look like the real one.

## Who decided what

**The owner:**
- The workshop is in the Papan Suhu car park, styled like the reference picture.
- It has the same time, rain and kabus as the road.
- It is a scene of its own that loads only the real car park. The driving code stays almost untouched.
- The place follows the real one: a Google 360 view from May 2024 (3.4238019, 101.7921758, at the car park's IN barrier) and an aerial picture on which the owner marked the parking, the screen and Genting Grand.
- **The road past Genting Grand must be there too**, marked on a second aerial on 29 December.
- **All the roads on a third, wider aerial must be exactly the real ones**, also 29 December: "still not same as the road here, please follow exactly same".
- "I want exactly same." This is the rule for every choice below: where the real place shows how something is, build that, and leave nothing visible out for ease.
- From an earlier design: no parked cars, and no real adverts or logos. Everything has a real texture, never a plain colour.

**How we read the aerial, to be confirmed:** the red scribble over Genting Grand means "this building belongs here, curved round the end of the car park", so it is rebuilt, not removed.

Everything marked **Our call** was not discussed.

## Goals

1. Someone who knows Genting recognises the place at once from the driver's seat and in the workshop.
2. The car leads the picture. Its paint can be judged at any hour, also at night in the rain.
3. Every car, setup, paint and part that can be chosen today can still be chosen, with a finger, keys or a controller.
4. The car can be worked on before the surroundings have loaded.

## Not in this work

New parts, paints or cars, money, points or levels from the reference, walking about, other players in the workshop, a new look for the other menus, the shops and interiors of the hotels.

## What would make it a failure

- A saved build, a waiting run, the score or the room is lost by opening the workshop.
- It takes so long to open on a phone that people stop using it.
- Driving through the car park becomes slower than today.
- The main road, its spawn places or any race changes.

## Approaches

1. **A scene of its own from the same map files. Chosen by the owner.** Same place, sky, rain and lamps as the road, and the run stays parked as today. Costs: a first visit from Home downloads the area (map cells within 100 m are 4.4 MB on disk, within 400 m 9.4 MB, shared trees and textures about 8 MB). The road uses the same files afterwards.
2. A camera view inside the driving world. No change of scene from pause, but the car must leave its place, rooms must be told, and Home would start the whole drive.
3. A small separate copy of the car park. Quickest to load, but a second version of the place to keep.

## Part 1: the real roads

Compared by laying OpenStreetMap's lines (read 29 December 2026) over the game from straight above. Letters are those in `-roads.jpg`; numbers are OpenStreetMap way ids, whose points give the line.

| | Real road | In the game today | Change |
|---|---|---|---|
| | The main road (602900841, -842, -843) | Fits | None |
| A | The way up from the main road: a lane in (696872674) and a lane out (1213541839) that meet in one road (606528423), then **two separate one-way roads, each with its own hairpins**, one up (606528426) and one down (606528415), a short link between them (606528424), a service lane (606528427), and the piece at the car park's end (602900834) | One wide road with one pair of hairpins, on another line | Rebuild as the real ones. The single road goes |
| B | Along the screen and on to First World (35799720) | Fits | Edges and crossings only |
| C | Along the front of Highlands Hotel (602900835, 694036096), and the arrival lane under its porch (1213633498, -499, -500) | One sheet of asphalt; no arrival lane | Own road between its kerbs, and the lane under the porch |
| D | Two roads between the car park and Genting Grand (504352705, 176115694) with their links (176115685, 694036097, 694036098) | Missing | Build |
| E | From there **through the passage under the hotel** (504352706, 504352707) to the roads at Resort Hotel and the theme park (504352704, 694036100, 694036101, 694036102, 1213633501, -502, -503) | Missing | Build, with the passage open through the building, joined to the game's arcade and theme park roads |
| F | Three ways onto the big roof car park: at the junction (175769640), beside the screen's road (694036138), and from the foot of the hairpins (1213658550) | Missing; the roof is only seen | Build, and make the roof's deck drivable |
| G | The staff housing road behind the hill (694482616, 849896776, 606528419, 606528412) | Missing | Build, joined to the main road at both ends |
| H | The old road to the north with its open lot (1214369449, 505021857, 1213541840) | Missing | Build the lot and the road as far as the aerial shows it; a barrier closes it there |
| P | The aisles inside the car park (602900839, 602900840, 176115688, 176115677, 176115693) | Other rows | Lay the aisles on these lines, bays on both sides after the aerial |

- **The new roads are real roads.** A car drives on all of them. Recover car, parking next to a friend, wet asphalt, lamps, tyre sound and the map know them. They belong to no race.
- Lanes are as wide and as separate as in reality. A one-way road is one or two lanes, not a widened two-way road. **Our call:** arrows are painted as in reality, but nothing stops a car going the other way.
- Lines follow OpenStreetMap to within 1 m where the ground allows. The aerial decides widths, islands, crossings and where the map has nothing. Where a building in the game stands on a real road, **the building moves or is cut, not the road**.
- Heights are not in the map. They are fitted between places where roads meet, as was done for the small roads, and are estimates. No road is steeper than 16 percent.
- In and out of the car park: the way in is at the Genting Grand end, on the aisle from the 360 view's spot (921.5, -1499.9); ways out follow the gaps in the aerial. Both can be driven both ways.
- Restart at Papan Suhu stays on the main road before the junction. Parking next to a friend must find free places on the new roads and in the new bays.
- Land, trees and hedges beside the old ramp are laid anew.

**What is known for the builder**
- `hotelDrive.ts` holds one ramp and one sheet of yard. `resortRoads.ts` holds any number of named roads as lines with heights, with junction mouths and tunnels, and `scripts/climb/road.mjs` and `ground.mjs` lay asphalt and land from both. The new lanes fit the second kind. All of them are 9.5 m wide today; real single lanes need a width of their own.
- Every place on the map has one road height. That is enough everywhere here except the roof car park (F), whose deck lies over ground: it needs a deck of its own that the land below does not follow.
- **The Genting Grand side is a dig.** Where roads D run, the land lies 5.6 to 12.6 m above the car park (measured with `readGround()`, 11 to 26 m outside the yard). It is cut down to the car park's plane, with a wall where the cut ends. `ground.mjs` levels land only within 16 m of a side road, `resort.mjs` lets walls reach new ground only within 20 m, and `world-cells.test.mjs` and `resort.test.mjs` forbid the change until they are widened for exactly this area.
- All asphalt is made in `scripts/climb/road.mjs` as Pavement, or it does not shine in the rain and a test fails.
- The order of the build scripts is in `components/game/README.md`: plants, climb forest, world cells, cable cars, lamps, skyline, then the `?v=` numbers. All of it runs, or old trees, lamps and hotels stay behind. The plant script draws from one random stream, so trees taken out here must not shift those along the rest of the road: filter at the end.
- `parkingSpot.ts`, `track.ts`, `routeMap.ts`, `StreetLamps.tsx` and `build-plants.mjs` read these files, so they learn the new roads from them. The tests of the old ramp's line, the yard's outline and the rows describe the old place and are rewritten for the real one; those of slope, steps, gaps and clear asphalt stay and cover the new roads too.

## Part 2: the real place

It is one place: the road gets it too. Compared from the same spot in the same five directions, and from above:

| Real place | In the game today | Change |
|---|---|---|
| Highlands Hotel: a clean white tower with grey-framed windows and grey gables, set back behind a low white and grey front with dark strip windows; a wide porch with arches, a big grey-edged gable and gold letters | A flat cream and green block right at the car park, with a small porch | The tower already stands about 19 m behind; the block in front of it is about 28 m high and hides it. Lower that block and restyle both: wide porch, white and grey, gold "HIGHLANDS HOTEL" |
| Genting Grand curves round the end: white rounded tower with rows of balconies, a low white front with grey bands and dark glass, a brown porch of tall pointed gables, flagpoles | The tower stands behind a slope of red earth and big round trees | Rebuild the side that faces the car park, with the pointed porch. The slope goes |
| Between Genting Grand and the car park, from the junction at the post office round to the junction at Highlands Hotel: **a road along the car park with yellow crossings, and a second one along the front of Genting Grand**, with an oval garden between them: clipped trees, a waist-high wall of rubble, palm-like shrubs | The slope, a hedge and trees. The car park's asphalt ends there | Roads D of part 1, with crossings, arrows and kerbs, and the garden between them |
| The car park is an island: hedges all round it, a road round the outside | One sheet of asphalt with the road; hedges only between some rows | Close the hedges round it, leaving the way in and out |
| More bays: rows on both sides of each aisle, and five or more rows at the Genting Grand end | Fewer rows, and an empty end | Lay out the rows after the aerial |
| Way in: "IN", an arrow and "ZONE" on the asphalt, an orange ticket box, a red and white arm, a tall brown sign, striped posts, green bins, a yellow warning sign | Nothing | Build them. The arm stands open. Words of our own in place of the resort's name |
| Tall hedges with flowers and round clipped tops; black and yellow kerbs inside, black and white along the outer road; wide yellow bars across the road | Lower plain hedges; black and yellow everywhere | Follow the photo |
| Slim dark lamps with two arms in a V, one row after another | Grey lamps, fewer | Dark ones, placed after the photo. They burn at night |
| Two big dark conifers, one right of the screen and one at the junction; open sky over the screen | Pale round trees crowd the screen | Clear the round trees near the screen, plant the two conifers |
| Patched asphalt with stains and worn lines | Even asphalt | Patches, stains and worn paint |
| First World's coloured front and the white shell roof behind | Already there | Check only |

- **The food tents go. Our call:** the aerial has them, the 360 view does not, and the owner said to follow the 360 view. They also stand where the way in is.
- **The Papan Suhu itself stays as it is.** Its place already fits the aerial.
- Sizes come from OpenStreetMap, the aerial and the photos, and are estimates where nothing gives a measure. Google's pictures are looked at, never copied into the game or this repository.
- Hedges, walls, posts and the ticket box stop a car. The ways in and out are wide enough for a car sliding at walking pace.
- Only about 2.4 m lie between the hotel's wall and the asphalt today, so the wide porch needs room: the hotel's front is cut back there, and the test that pins its outline is changed for this building only.
- One list of solid things (posts, ticket box, walls, hedges) serves the scenery, the collisions and the search for a free place, so that nobody is put inside one, or on the other side of a hedge from their friend. Openings are at least 6 m between hedges.
- New surfaces use tiles in the picture that `papanSuhu.mjs` already paints from. A new material would cost one draw call per map cell, and those near the screen may have nine at most.
- Other nearby 360 views may be used to see what this one hides.

## Part 3: the workshop

**The scene**
- The car stands backed into a bay on the screen's side of the car park, nose to the aisle, so its front looks at the camera and the Papan Suhu stands behind its left shoulder. The bay is chosen so the screen is 25 to 35 m away and its red number is not covered by the icons.
- Drag, pinch, the wheel or the right stick turn and zoom the camera. It never goes through the ground, a hedge or the car.
- Choosing a part turns the camera to it: rear parts show the back, skirts the side. A drag always wins, and with reduced motion it jumps. **Our call.**
- **Two work lamps on stands** beside the bay, lit when it is dark. Without them the car is nearly black at night: that was seen in the game, not guessed. They stand out of the first view, throw warm white light on the car and a pool on the asphalt.
- The bays next to it are empty. No parked cars.
- The time and weather are those of the road, including a time or weather the player has chosen in Settings. Rain falls, the car gets wet, the ground shines.

**The screen**, in the look of the reference: near-black glass, white slabs with black words, vermilion for what is chosen. The typefaces and the vermilion are the game's own. Only the workshop gets this look; `Board` and the other menus stay.

| Where | What |
|---|---|
| Top left | PAPAN SUHU, and a white label WORKSHOP |
| Top right | The time at Genting, the temperature on the board, and the weather in a word or two |
| Top middle | One icon per category: Car, Setup, Paint, and for the S15 the eight body parts. A part's icon is a small car with that part in vermilion. The open one is a vermilion square with its name below. Q and E, or LB and RB, go through them |
| Lower left | The choices of that category as slabs, the fitted one vermilion with the word "Fitted". Paints show their colour. Setups and engines keep their line of explanation |
| Right | Facts of the car: maker, engine, drive, setup, paint, and today's notes (no drift setup, look only, your run goes on) |
| Lower right | Original build, Leave without saving, and the main button: Save car, or Fit & drive when a run waits |
| Bottom | Which keys do what. Hidden on touch screens |

- What each button does is unchanged.
- On a phone on its side the facts are hidden, the icons lie in one row, and the choices scroll with a fade that shows there is more. Original build moves to the end of the choices. The notes move to the top of the choices, so nobody loses them. Upright: the facts are hidden too, car above, choices below, icons scroll sideways.
- Every target is at least 44 px, words are at least 4.5:1 on what is behind them at noon and at night, the focus ring is white with a dark edge, and nothing is told by colour alone. Icons have names for screen readers.

**Loading**
- The car appears first, on dark ground with the workshop's lamps, and everything can be chosen. Then the car park fades in, then hills and trees. If the place cannot load, the workshop goes on with the car alone and keeps trying.
- The view distance is the player's own, but never more than 400 m. **Our call.**
- Leaving frees all of it. The old picture's memory is given back about half a second after a switch, so the workshop's place, and the road after it, begin loading only then, behind the car or the loading sign. Peak memory is measured.

**What is known for the builder**
- `StreamedWorld`, `Lighting`, `Rain`, `StreetLamps` and the reflections find their place through `carBody` and need a Rapier world. A still body in the bay lets most of them be used. It is taken away only if it is still the workshop's own.
- `FrameDriver` must not judge the speed in the workshop, or loading there lowers the player's graphics for the road.
- `StreetLamps` lights the six lamps nearest to a point 45 m ahead of the camera. In the workshop they are chosen round the car, or the light on it changes as the camera turns. The two work lamps exist from the start with no strength by day, on layers 0 and 1, without shadows. How strong they must be is decided after the lamps are right.
- View distance comes from the global settings. The workshop needs its own limit, for example through a React context that `useQuality()` reads.
- Only map cells try again by themselves. A failed material, forest or lamp file stops the whole game today, so the place gets its own boundary, with the car outside it.
- `CarModel` with `build` (the workshop's car) takes no live reflection, does not get wet and casts no shadow. It needs all three, on its own copies of the shared materials.
- Home's car (`CarStage` without `build`) keeps its studio.
- The `pack-race` branch changes `GameCanvas.tsx`, `Lighting.tsx`, `nightLights.ts` and `worldMaterials.ts`. Touch these as little as possible. It does not change the map files.

## How we know it is right

- The map lines are laid over the finished game from above again, and every road A to H and P is on its line. Every one is driven from end to end in both directions by the game's own physics, without a jump, a gap or a wall.
- The game is photographed from the 360 view's spot in the same five directions, and from above, and put beside the real pictures for the owner.
- The workshop is photographed at noon, dusk, night, in heavy rain and in kabus, on a desktop, a phone on its side and upright, with all six cars.
- Every choice is made once with keys and once with a finger; save, leave, and Fit & drive from pause keep build, place, score and room.
- The gates of the scenery and the game's tests pass. In the car park on Medium, triangles and draw calls grow by no more than 15 percent, and the frame time by no more than 1 ms on the owner's computer. If the real place does not fit in that, what is far from the roads is simplified first, never the roads, the screen, or the two hotel fronts. **Our call.**
- Time until the car can be worked on, and until the place is there, is measured and reported. It has not been measured on a real phone yet. Aim: the car in 3 seconds and the car park in 10 on a mid-range phone with 4G; if missed, phones load a shorter distance. **Our call.**

## Order

1. Roads, because land, hedges, bays and buildings stand on them. A, C, D, P first, then E and F, then G and H. The owner sees each group from above beside the aerial before the next.
2. The place around them.
3. The workshop. Its screen can be built beside parts 1 and 2; its bay and camera are set when the new bays are there.
