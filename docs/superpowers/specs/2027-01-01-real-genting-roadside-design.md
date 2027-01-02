# The real Genting beside the road

Status: approved by the owner on 1 January 2027. Nothing is built yet.

## Intent

Players who know Genting say the game's road does not look like it. They are right: of 79 stretches compared, 1 fits,
31 fit partly, 46 do not and 1 could not be judged. This changes what stands beside the road, and where the way down
runs, until somebody who drives up there recognises each place.

The weak spots named by the owner: the whole road, especially Gohtong Jaya and the resort loop.

## Sources

| Source | What it settles |
| --- | --- |
| [roadside-by-kilometre.md](../../genting-views/roadside-by-kilometre.md) | What stands left, right and in the middle, by kilometre. Called "the list" below |
| [survey-records.json](../../genting-views/survey-records.json) | The full notes, with the coordinates of every Street View stop |
| [side-roads.md](../../genting-views/side-roads.md) | Every mapped road that leaves the route: 102, of which the game has 6 |
| [from-above/index.html](../../genting-views/from-above/index.html) | Twelve places from above, real beside game |
| `scripts/data/climb-map.json` | The mapped road up, road down and building outlines along the climb |
| `public/maps/genting/blender/course.glb` | The building outlines along the loop, as nameless `building_<number>` parts |

**Positions come from coordinates, never from the aerial photo or a KM label.** The photo is shifted by up to about 45 m
on the steep slopes. Recorded GPS drives (2023 to 2026) and Street View's own positions follow the mapped roads, mostly
within a few metres. KM labels in the notes can be off by 0.2 km: the escape ramp listed at KM 20.4 is at game KM 20.62.

## Goals

- Every stretch has the edge, divider and slope that the list gives for it.
- Nothing invented stands beside the road where the list shows something else.
- Every mapped side road is there. One that is not finished ends at a barrier, not at a wall of trees.
- Gohtong Jaya has its whole roundabout, with the way down on its real line, and the castle.
- The resort loop has its landmarks: covered walkway, bridges, hotel arches, petrol station, bus park, escape ramps, gate.
- Everything looks like real material: stone, leaves, stained concrete. No plain coloured boxes.

## Not goals

- Moving the road up or the resort loop. Both already lie on the real road.
- Changing the roof circuit, the car park, the Papan Suhu or the small resort roads.
- Showing roadworks, cranes and hoardings that were there only for a time.
- The inside of buildings.

It has failed if the uphill or loop races change, if a phone runs clearly worse than today, if a car can get stuck or is
put back while driving the real road, or if something guessed is presented as real.

## What the owner decided

1. The way down may move to its real place.
2. The whole road is done, in stages.
3. All places where the way down moves go live in one release, so its leaderboards start again only once.
4. The loop road was to move too. That was agreed on a wrong reading of the aerial photo; the road is already right, so
   it stays.
5. What is not confirmed is researched first.
6. Everything in the game is textured.
7. All roads are in the game, the roundabout above all. A road that is not complete yet gets a barrier.

## Approaches

| Approach | For | Against |
| --- | --- | --- |
| **A. One table for the whole road, built in stages (chosen)** | One source for edges, dividers and slopes; each stage can be seen and judged | The full picture comes only after stage 4 |
| B. Gohtong Jaya and the loop first, by hand | The two weakest places improve soonest | The rest stays wrong; hand-placed parts would be redone later |
| C. Build the whole road again from new map data | Cleanest result | Risks the uphill road, races and results that are right today; longest wait |

For the way down, three ways were compared. Widening today's sideways offset cannot work: on the inside of the bends at
Gohtong Jaya, KM 0.9, 2.8 and 10.8 the offsets cross each other. Giving the whole way down its own line would replace
13 km that is mostly right. **Chosen: its own line only where the ways part, today's offset everywhere else.**

## The table

One data file, readable by the game and by the build scripts, holds rows of `from`, `to`, `side` and type, for the climb
and the loop. It is filled in from the list. Between two surveyed stops a type runs to the middle.

| What | Types |
| --- | --- |
| Edge | steel rail, rubble stone wall, stone wall with hedge, concrete parapet (plain or stained), yellow and black barrier, kerb with footway, plain verge |
| Divider | concrete wall, stone wall with clipped hedge, low planter, planted strip, flexible posts, steel rail, none |
| Kerb | yellow and black, black and white, plain, none |
| Slope | green bank, low stone wall with green bank, tall stone wall, rock, anchored concrete |

- A stretch the survey could not see takes its neighbour's type and is marked `assumed` in the table.
- Every metre of the loop has a left and a right edge. Every metre of the climb has an outer and an inner edge for each way.
  Where the ways lie together, the two inner edges are one divider or a named opening.
- Where the ways lie apart with land between them, there is no divider. Each way then has its own inner edge with a type
  from the same table and a solid barrier, so no car gets onto the land between.
- Flexible posts give way and cars can drive through them. Every other divider type is solid.
- The invisible barrier behind the edge stays exactly where it is, also on a plain verge. Cars stop where they stop today,
  except at the mouths of side roads.
- Where both ways share one narrow wall (such as KM 4.1-4.35 and 7.5-8.3) a stone wall with hedge must fit in today's wall
  and its collision: slim stones with a narrow hedge on top. The road is not narrowed for it.
- The table also says which lamps a stretch has: twin on the divider, single at the edge, or none.
- Walls and hedges use rubble and leaf pictures in the roadside picture that exists. No new material is added, because
  63 of the world's cells are already at their limit.
- A plain, cheap form of each wall is kept for the distance, so walls do not pop up in front of the driver.

## Side roads

[side-roads.md](../../genting-views/side-roads.md) lists all 102, from motorway links to hotel driveways, with their
coordinates.

- **Each one gets a real mouth** in the main road: asphalt, kerbs, lines and a gap in the edge.
- **Short roads and links are whole.** Those up to about 60 m, and the links between the two ways, can be driven from end
  to end, in the real direction of travel.
- **Longer roads can be driven for at least 60 m,** farther where the first bend that hides the end comes later. There a
  striped barrier with a road closed sign stands across the road, solid, with room to turn a car round before it. Beyond
  it the road is still drawn until it is out of sight.
- A road can be finished later by moving its barrier. Nothing else has to change for that.
- They work like the small resort roads today: no race progress on them, reset keeps the car there, and a parked car is
  left alone.
- In every race their mouths are closed with the race barriers, so race lines and results stay fair.
- The two at KM 0 stay closed as today, because they lead off the start of the map.
- They come with their area: Gohtong Jaya (KM 7 to 9.3) in stage 2, the loop in stage 3, the rest of the climb in stage 4.
  Until then a side road looks as it does today.

## The stages

Each stage is finished, checked and can be released by itself.

### Stage 1: the whole roadside

- Edges, kerbs, slopes and dividers from the table, over the whole road.
- All 29 invented shop rows go, with their forecourts. Mapped shops stay where they are; trees hide those that cannot be
  seen from the real road (KM 7.5 to 8.3).
- Framed concrete slopes go everywhere except the two real ones: the toll (KM 2.90 to 3.04) and KM 20.1 to 20.2. Both are
  drawn smooth with anchor heads, without raised beams. Loop ground too steep for plants gets rock.
- The ground and everything a car can hit stay as they are.
- The places where the way down moves are left as they are until stage 2, so nothing is built twice.
- Where the real road has no divider, today's wall stays until stage 2, because that changes how races are kept fair.

### Stage 2: the way down and Gohtong Jaya

The way down moves at all these places together:

| KM | Widest real gap | In the game now |
| --- | --- | --- |
| 0.8-1.15 | 78 m | 10-28 m |
| 2.75-3.0 | 47 m | 8-25 m |
| 5.05-5.1 | 31 m | 19-23 m |
| 6.35-6.5 | 54 m | 34 m |
| 8.3-8.8 | 130 m | 14-31 m |
| 10.7-10.9 | 46 m | 11-17 m |

Gaps are from middle to middle. KM 5.1 and 6.4 may be reached with a wider offset if that comes within 5 m of the
mapped line; the other four need their own line. At the toll the plaza stays as it is and the line joins it.

Everywhere else the way down stays where it is, usually within 5 m of the map. Two larger differences stay on purpose:

- **KM 12.9 to 13.18:** the real ways lie about 13 m apart with planter boxes between them; the game has one shared road.
  Both downhill races start there and the climb meets the loop there, so splitting it would change the uphill road, the
  finish of the full climb and the loop's start.
- **KM 0 to 0.25:** up to 16 m, at the entrance, which was built from Street View with its own layout.

- **The moved road** is as wide as the way down is today, about 10 m, with its own surface, lines, edges, ground and
  colliders, and joins the old line without a step or kink. The road up does not change by a millimetre.
- **Driving there is ordinary driving.** A car on it is on the road: it is not put back, reset returns it to the same way,
  and the map, signs, camera and kilometres know the road.
- **Distance** stays in metres of the road up, as everywhere in the game. Each point of the moved road has its matching
  metre, which always moves forward smoothly. The Race screen shows the length really driven.
- **Roundabout at Gohtong Jaya:** the way up runs along its west side and the way down along its east side, one-way, as
  in reality. **The whole ring can be driven, round and round,** with the joining pieces in the north and south, so a free
  driver can turn back here. All its side roads have their mouths.
- **The road from Batang Kali** already passes under the climb and comes up inside the ring. It now joins the ring, and
  can be driven through the underpass to a barrier at its far end.
- **The island** is ordinary land with grass and trees. The mapped toll roof stands over the Batang Kali road, where the
  map has it, without working barriers.
- **In races** barriers close the ring's joining pieces and side roads, so each way has one clear line.
- **Castle:** the long yellow mock castle stands between the two ways on its mapped outline (KM 8.7), solid, with the
  gatehouse on the left near KM 8.8. At most one of the two ways may be shifted for it, only the way down, and by no more
  than 5 m. On the mapped line the castle would reach about 1.5 m into the road.
- **Also here:** town sign, bus shelter, garden centre near KM 7.8 on the downhill side, low brown gallery near KM 7.2.
- **No divider** where the real road has none: KM 0.3-0.5, 8.9-9.1, 11.3-11.6, 11.8-12.05 and 12.3, and flexible posts
  near KM 10.05. Free drivers can cross on these stretches, as on the real road. Where today's two ways lie at different
  heights there, they are brought level or a planted strip stays. Reset puts a car back on the side it was driving on,
  never facing the traffic. In every race on the climb these stretches are closed with the race barriers.
- **KM 1.8-2.1** keeps its strip and gets hatching and posts: the picture shows hatching, but the map has the ways 13 to
  27 m apart there.
- **Openings for turning round.** Today's wall has eight; seven are estimates. The mapped one at KM 2.75 stays, joined to
  the moved line. Those at KM 0.47, 8.9 and 11.5 become part of the undivided stretches. Those at KM 1.44, 4.7, 7.5 and
  9.9 close, and openings come where the survey saw them: KM 3.35, 5.8 and 10.3. The red pipe gates at the first two
  stand open. All are closed in races, as today.

### Stage 3: the resort loop

| KM | What |
| --- | --- |
| 15.9-17.3 | Covered walkway with red struts on tall piers, drawn finished; glass bridge at KM 16.3; second crossing near KM 16.8 |
| 17.1-17.3 | Stepped concrete planters with hedges |
| 17.6-17.7 | Round arches along the rear of the hotel, red pipework, hatched parking |
| 18.1 | Enclosed concrete footbridge |
| 19.1-19.2 | Petrol station with canopy on the left, at the survey's point 3.42248, 101.79831; palms on a kerbed island beside the road near 3.42300, 101.79839, because the road does not bend for a roundabout |
| 19.2-19.4 | Row of low stalls with grey pyramid roofs, on the right, on the loop model's own outlines; any that are missing are placed from the survey's coordinates and marked assumed |
| 19.5 | Bus park with parked coaches, leaving the small road there open |
| 19.6-19.7 | Large black pipe along the left |
| 20.6, 21.4 and 22.5 | The three mapped escape ramps: gravel bed, signs, a barrier at the mouth |
| 21.56 | Chinese gate straight ahead, on the outside of the left hairpin, facing the driver. It stands over a mapped side road (KM 21.54), which can be driven through the gate to its barrier |

### Stage 4: the rest of the climb

- Premium outlet building in its grey and red, its tall stone wall, and the bridge at KM 10.55. The billboard that stands
  on the bridge's place moves.
- Wall, gate and side halls of the memorial park at KM 9.2; coach park and terraced hill near KM 10.7.
- Conifer rows, palms and round trees where the list names them.
- A second pass over every row that is still "Partly" or "No".

## Races and leaderboards

Only the two downhill races use the moved road.

- **Full downhill and Short downhill get new, empty leaderboards** in the release of stage 2: time attack and drift, dry
  and wet, all classes. Their names on screen stay the same.
- Old downhill results stay stored, are never mixed with new ones and are not shown. Removing a player also removes their
  old results. Best results kept on the player's device start again for these two races.
- All uphill and loop leaderboards go on untouched.
- The way down becomes about 350 m shorter on the full downhill and about 180 m on the short one (estimates).
- The limits for impossible times are worked out again for the new way down. An honest run with the fastest car must count.
- Whenever a release changes what a car can hit or where a road runs (stages 2, 3 and 4), website and room server go live
  together and old open pages are asked to reload, so nobody meets a car that drives through a wall. Stage 1 does not.
- The speed camera list goes on as it is. If a camera's own stretch moves, that camera moves with its road.

## Rules for every object

- Each has a note: coordinates, source with its year, whether its place and its look are seen, mapped or assumed, and how
  far it was moved. Assumed ones are listed in `public/models/CREDITS.md`.
- **No real logos or brand names.** The petrol station, outlet mall and hotels get our own lettering in similar colours and
  place. Place names on road signs are fine.
- What the survey could not confirm stays plain or is left out. The Chin Swee gateway near KM 14.8 gets a last look for
  its place before stage 3; without an answer it is left out.
- Anything over the road leaves at least 5.2 m. New buildings and structures a car could
  reach are solid and do not break.
- Stone walls and parapets at the edge break in a very fast crash by the same rule as the steel rail, in pieces of their
  own material. Dividers in the middle never break.
- Plants, signs and lamps keep clear of every new object. Lamps stand on the divider where it can carry them and at the
  roadside elsewhere.

## Limits

- At most 8 drawn meshes in a world cell, 9 where a cell already has that.
- At most 120,000 roadside triangles within 350 m.
- Plants stay within 95% of today's budget on every quality level.
- First download before driving at most 12 MB (4.4 MB today).
- Before stage 3, the area at the Papan Suhu is measured on Potato and Low: it is probably already near its limit. If it
  is over, it is made lighter first.
- No budget is raised without asking the owner. One exception is planned: the file for the climb's forest may grow from
  1.01 to 1.3 MB, because the removed shops and slopes leave land to plant.

## How each stage is checked

- The automatic tests pass. Tests that demand the invented things (shop rows, concrete grids, visible shop fronts, one
  continuous divider) are changed to demand what the list says; no other test is loosened.
- Tests are added for: the table covering every metre, roads with their own line lying within 3 m of the mapped line (5 m
  more beside the castle; the joins are left out), both downhill races counting to the finish, every open stretch and
  side road closed in a race, clear height, every row of side-roads.md having its road, and the hunt staying possible on
  the undivided stretches.
- Files that should not change are compared before and after: the road up in every stage, the loop road in every stage.
- The same view as the list's Street View stop is compared for at least one place per kilometre, day and night, both ways.
- The list gets a new column with the result, and the from-above pictures are drawn again.
- The owner drives it. People who know the road are the last judge; no test can decide whether it feels like Genting.

## Before building

- The race barriers and wrong-way warning are on `main` and, as the same code, uncommitted here. `main` is merged into
  `development` first. The other uncommitted work is left alone.
- The uncommitted film uses the loop from KM 13 on. New objects in stage 3 may stand in its camera's way; its shots are
  looked at again then.
- The survey files in `docs/genting-views` go into git, because the table is made from them.
- Each map script is run once untouched, to prove it still gives today's files.

## Left to the builder

- The names and shape of the data, and which scripts are split.
- Exact wall heights within the range the list gives, and the size of pictures.
- How the moved road is joined to tracking, ground and lines, as long as the behaviour above holds.
- Which plain building near KM 19.1, if any, gives way to the petrol station.
- The order of work inside a stage.
