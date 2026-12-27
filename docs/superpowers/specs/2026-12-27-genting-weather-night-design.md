# Papan Suhu, real weather and real night

Status: approved by the user on 2026-12-27. Size: a project, built in three stages.

## Why

The road is real, but the mountain always has the same afternoon. People go up to Genting for the cold, the kabus and a photo at the temperature screen. The game should have that place, and feel like Genting does at this moment.

## Decided by the user

- Add the place in the TikTok (https://www.tiktok.com/@ciksya10/video/7490194034401627410), so that people can lepak there: the "Papan Suhu", a giant screen with the temperature in red on top, in front of Highlands Hotel.
- Follow Genting's temperature in real time, or a prediction from real data.
- When it is cold there is more kabus.
- Real night too, not only daytime.
- Standing wishes: the dial and the maps do not change, and the driving screen stays quiet.

## Goals

- Someone who has been there recognises the spot.
- At 11 pm in Malaysia the game is dark, about 15 °C at the top and usually misty. At noon it is bright, about 20 °C and usually clearer.
- Everyone in a room has the same weather and the same time of day.
- Phones that run the game well now still do.

## Not included

Rain and wet roads, moving clouds by wind, moon phases, walking out of the car, choosing any hour by hand, weather that changes grip, Genting's own adverts or logos.

## What the player sees

### 1. The Papan Suhu, above KM 17.7

Changed on 27 December: the first place, a lane beside the hairpin at KM 17.3, was wrong. The user saw it. Google Maps has the board as "Big Screen (SUHU)" at 3.4241694, 101.7918431, and a photo taken in the car park shows it.

- The real way in: a ramp leaves the loop at KM 17.7, climbs about 46 m through its hairpins and comes out below the screen.
- The open car park between Highlands Hotel and Genting Grand, with the roads round it: rows of white bays between hedges, yellow crossings, slim lamps, food tents, and the porch of Highlands Hotel. A full room of eight fits many times.
- The screen stands behind a hedge on the north side and looks south over the car park, with the red numbers on top.
- The screen shows three pictures of our own in turn, a few seconds each. No fast flashing. With reduced motion it shows one.
- The red numbers show the temperature there, in whole degrees.
- "Papan Suhu" is a new start point beside Genting Sempah, Gohtong Jaya and Resort loop.
- Outlines and roads are from OpenStreetMap. The rows, the screen's size and the way it looks are by eye. The credits file says so.

### 2. The temperature

- Warmer at Sempah, colder on the way up. The usual difference is about 6 °C.
- Shown on the sign, and as a few quiet characters in the line that already shows the kilometre: "KM 17.3, 15 °C".
- "Weather: Open-Meteo" joins the map credits, with a link. Their licence asks for it.

### 3. Kabus

- Thicker when it is humid, colder than usual for that hour, or the cloud is low. The top gets much more of it than Sempah.
- On a clear dry day the upper mountain is clearer than now. At Sempah it cannot be clearer, because the haze hides the edge of the drawn world. In the thickest kabus the road can still just be made out 120 m ahead, enough to brake for the next corner, and everything beyond about 170 m is gone.
- It changes slowly, over about a minute, never in a jump.

### 4. Day and night

- Follows the real sun in Malaysia: sunrise and sunset around 7 am and 7 pm, with dawn and dusk between.
- At night: dark blue sky with stars where it is clear, dark hills, lit hotel windows and signs, lamps with pools of light on the road, the car's headlights, red tail lights, glowing lights on friends' cars, and the Papan Suhu as the brightest thing around.
- Never fully black. Without lamps the edge of the road, the bends and the signs are still visible.
- Lamps already stand along the whole route. At the toll, the lay-bys, the towns, the Papan Suhu and the resort all of them burn. In the forest between, some stretches are dark.

### 5. One setting

Graphics menu, **Time and weather**: "Real Genting" (at first) or "Clear day", which is the present look. It is only for one's own screen. Most people play in the evening, so someone with a dim phone needs a way back to daylight.

## Rules

- **Where the weather comes from.** The room server asks Open-Meteo for two places, the top and Sempah, at most once in 15 minutes for all players together. The game asks the room server when it starts and then every 15 minutes. No player's address reaches the weather service.
- **When it fails.** The last answer is good for three hours. After that, or without a connection, the game uses the usual temperature, humidity and low cloud of that hour, from a small table made from a year of Genting's data. Nothing is shown as an error.
- **It is a model, not the real sign.** The numbers can differ by some degrees from the screen on the mountain.
- **Time** is Malaysia's, wherever the player is.
- **Races and leaderboards** do not change. Weather and night change only what is seen.
- **Free use.** Open-Meteo is free for a site without advertising or subscriptions.

## Speed

- Lamps, windows and the screen do not become real lights. Their glow is painted into the materials that are drawn already. The only real lights are the ones there now: the sun, the sky light and the player's own two headlights.
- Potato and Low keep the headlights, the lamp pools and the lit windows, without halos and stars.
- Measured before and after on the same places at every graphics level, by day, by night and in thick kabus. The slowest frames may take at most 5% longer than now. If they do not fit, glow is removed before anything else.

## Approaches

| | How | For | Against |
|---|---|---|---|
| **A. Painted glow (chosen)** | One "world state" of time and weather drives the fog, sky, sun and materials that exist | Fast on phones, little to download, changes smoothly | Lamps do not light passing cars exactly |
| B. Real lamps | A real light at each lamp near the car | Light falls on everything | Too slow on phones |
| C. A second set of night textures | Baked night versions of the world | Prettiest standing still | Much larger download, no dusk, everything is baked twice |

For the weather, asking from each player's browser would be simpler, but players would see different weather and their addresses would go to another company.

The user chose the version with real night. Approach A is my proposal, approved with this document.

## Stages

1. **Weather:** the server's answer, the table of usual weather, temperature, kabus and the setting.
2. **Papan Suhu:** the car park, screen, numbers and start point.
3. **Night:** sun and sky, windows, lamps, friends' lights, the glowing screen.

Each stage is tested and shown in pictures. They are published together, when the user says so.

## Checks

- Tests for the fog and sun rules, the table, a weather service that is down, slow or answers nonsense, and time zones.
- Cars can enter, park, stand still and leave the car park without being put back on the road.
- Pictures of six places at noon, dusk, night and in thick kabus, on desktop and phone sizes.
- Text on the driving screen stays readable against the brightest and darkest picture.

## Left to the builder

Exact formulas, colours, how the glow is stored in the materials, how the server keeps the last answer, the three pictures, and the number of stars.

## Settled after a check against the code

These are my calls. They change nothing the user decided.

- The real ramp is a pair of one-way lanes. In the game it is one road with both ways, with wider bends. The car park is one even slope.
- The start point is on the loop just before the ramp, like the other start points. Everyone starts there and drives up.
- A car may stand still in the car park as long as it likes. The rule that puts strays back learns about this place.
- Players who come back download the scenery once more, because the car park changes it.
- Distant towers get lit windows of their own kind, since they are too small to have real ones.
- The hills keep the shade of the present sun. At dusk and night the light is too soft for that to show.
- There is no phone here to measure with. Speed is compared before and after on this computer, at every graphics level.
