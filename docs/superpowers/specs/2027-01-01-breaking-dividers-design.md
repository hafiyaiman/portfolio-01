# Breaking dividers and the RIP memorial

Status: approved and built on 1 January 2027.

## Intent

A really fast crash into a divider should be a moment to remember, not just a stop. The divider breaks, the car flies
into the gaung, and a small RIP memorial stands beside the road where it went over.

## Goals

- It can happen anywhere on the mountain road that has a divider with a drop behind it.
- It is rare: only a very fast, hard hit does it.
- It looks real: the pieces and the memorial have real materials, no plain coloured shapes.
- No freeze at the moment of the crash.

## Not goals

- Dividers that bend or dent from smaller hits.
- Damage to the car's body.
- Friends seeing each other's broken dividers or memorials.

It has failed if an ordinary scrape breaks a divider, if a break gives an advantage in a race, or if the car can get
stuck somewhere it cannot be reset from.

## What the player said

- The divider breaks when the car is too fast, and the car goes flying into the gaung.
- An RIP sign, beside the road.
- It breaks anywhere, but only when the car is very fast.
- Other hard crashes may still turn the car over.

Everything below is a proposal.

## When it breaks

All of these must be true:

1. The car was doing at least **120 km/h** just before the hit.
2. The hit takes at least **20 km/h** off it in one physics step, so a scrape does not count.
3. The ground behind the divider drops at least **3 m**.
4. It is a divider on the mountain road. Tunnels, buildings, the middle divider, the resort's hill roads (another lane
   runs below them) and the car park roof stay solid.
5. The player is driving alone and freely: no race, tandem or hunt, and no friends in the room.

Measured on 1 January 2027 with 432 simulated reckless drives of up to 14 s on the shipped road: 708 divider hits, 43 of
them at 120 km/h or more, and 9 of those also lost 20 km/h or more. The drop rule makes it rarer still. The Saga and
Axia reached at most 109 km/h at a hit in those drives, so in them it will be very rare.

Drops, measured every 10 m on both sides of the road: about 41% of the roadside has a barrier with 3 m or more behind
it, 15% has 8 m or more, and 1.6% has more than 20 m.

## What happens

1. The divider opens around the hit, in what is drawn and in what the car collides with. The first draft said about 6 m;
   built, it is 6 to 21 m, longer for a flatter hit, because the car also moves along the road while it goes out and
   would run into the end of a short gap.
2. The car keeps most of the speed it had before the hit, with a small lift, and flies out. From there the normal
   physics carries it, tumbling included.
3. Up to 12 broken pieces, dust and sparks fly off. The pieces are cut to the kind of barrier that stood there, in its
   own material. They touch nothing and fade after some seconds.
4. The camera follows the car down.
5. When the car lies still, or after 8 s, the usual Reset button appears without a joke. The rule that brings a car back
   after a fall of 25 m, and the ones for a car far off the road, wait until then. Reset works at any time.
6. Reset puts the car back on the road. The divider is whole again.

## The memorial

- It appears on reset, on the verge beside the place where the car went over, facing the road and never in a lane.
- A weathered wooden marker on a small stone base with flowers. It reads RIP, the car's name and its speed at the hit.
- The car drives through it without a bump.
- It stays until the game is closed. The five newest are kept.

## Approaches

- **Open the barrier where it is hit (chosen).** Works everywhere and leaves the map files alone. The map must change at
  the moment of the crash, and the edges of the gap are rougher.
- **Prepared sections at chosen places.** They look best, but the player learns the places, and the map must be rebuilt.
- **Let the car pass through a divider that still stands.** Rejected: it looks fake.

## How it fits the game

- Dividers are part of each 192 m map cell (`Col_Rail` for collision, steel and concrete meshes for drawing). A break
  leaves the triangles near the hit out of the cell's index lists, and reset puts the originals back.
- Rebuilding one cell's divider collision took 0.4 ms for a typical cell, 1.2 ms or less for 95% of them and 13 ms once
  in 147, measured in Node on this computer. It has to be measured again in the game.
- The solver has already stopped the car when the hit is noticed, so the speed from before that step is kept and given
  back.
- Shaders for the pieces and the memorial are prepared while loading, or the first crash would freeze.
- The rule for breaking is a function of its own, without Rapier or React, so it can be tested.

## Checks

- Tests for each condition above, on both sides of its limit.
- Simulated drives on the shipped road: nothing breaks below 120 km/h, in tunnels or in a race, and the car always goes
  out through the gap.
- Reset after a break: the divider stops a car at the same place again.
- In the game: the longest frame at a first crash, on the lowest and highest graphics levels, and screenshots of the
  gap, the pieces and the memorial by day and by night.
- The existing tests for physics, races and map cells still pass.

## Left to the builder

The exact lift and how much speed is kept, the look of the pieces and the memorial, sounds from those the game has, and
how the camera eases on the way down. Reduced motion keeps the camera calm.
