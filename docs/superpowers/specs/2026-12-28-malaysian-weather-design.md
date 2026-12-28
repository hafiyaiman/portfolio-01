# Every time of day and all of Malaysia's weather

Status: waiting for the user's approval. Size: a project, built in four stages.
It extends `2026-12-27-genting-weather-night-design.md` and replaces two of its rules: rain is now included, and weather now changes grip.

## Why

The game follows Genting's real clock, temperature and kabus, but it never rains, storms, clouds over or gets hazy, and nobody can choose the hour. Rain is what people know best about driving up to Genting.

## Decided by the user

- "Implement all the time and weather in Malaysia."
- Rain makes the road slippery everywhere, races included, and wet times get lists of their own.
- Standing wishes: everything in the game looks like a real material; no real logos; the driving screen stays quiet; the menus stay simple; nothing is published before the user says so.

Everything below that is not in this list is a proposal.

## Goals

- When it rains at Genting, it rains in the game, and it feels like it: the car slides sooner and brakes later.
- Anyone can choose any time of day and any weather in two steps from Settings.
- A race is fair: everybody in it has the same road.
- Phones that run the game well now still do.

## Not included

Snow, floods and landslides; wind that pushes the car; weather that differs along the road, apart from what altitude already does; rain tyres; a view from inside the car, which the game does not have, and so drops on the windscreen; moon phases; a forecast.

## What the player sees

### 1. Weather

| Weather | Look and sound | Road |
|---|---|---|
| Clear (cerah) | As the clear day now | Dry |
| Cloudy (mendung) | Closed grey sky, soft light, weak shadows | Dry |
| Kabus | As now | Dry |
| Drizzle (gerimis) | Fine rain, grey sky, quiet patter | Damp |
| Heavy rain (hujan lebat) | Thick rain, short sight, spray behind cars, loud rain | Wet |
| Thunderstorm (ribut petir) | Heavy rain, very dark sky, lightning, thunder some seconds later | Wet |
| Haze (jerebu) | Brown-grey air, dull orange sun, far hills gone | Dry |

- **After rain** is not a choice. It happens by itself: the road dries slowly and kabus rises from the forest.
- **A wet road** is darker and shinier, with puddles in the wheel tracks and at the edges. Lamps, headlights, brake lights and lit signs shine in it at night.
- **The car** gets wet too: darker, shinier paint with drops on it.
- **Under a roof**, in the tunnels and at the toll, no rain falls, the road looks dry and the rain sounds muffled. Grip stays as it is outside, because the tyres are still wet and grip may not jump at speed.
- **Lightning** is a soft glow in the clouds, never a white screen, at most one flash in five seconds. Players who ask their device for less motion get thunder without flashes.

### 2. Time of day

Real time, dawn (subuh), morning, noon, afternoon, sunset (senja), night. Dawn and sunset are placed by that day's real sun, not by a fixed hour. A chosen time stands still.

Today the sun always hangs in the same place, so morning, noon and afternoon would look the same. The sun will now move: low in the east in the morning with long shadows, overhead at noon, low in the west before sunset. Light, shadows, sky and reflections follow it. Only the shading of the far hills stays as it is, since it is stored in their file. Afternoon with Clear looks exactly like the clear day now.

### 3. Settings, Driving

The row "Time and weather" becomes two:

- **Time:** Real time, Dawn, Morning, Noon, Afternoon, Sunset, Night.
- **Weather:** Real Genting, Clear, Cloudy, Kabus, Drizzle, Heavy rain, Thunderstorm, Haze.

Both begin at the real one. They work separately, so real weather at a chosen hour is possible. Whoever had "Clear day" gets Afternoon and Clear, which looks as it does now.

A choice is for one's own game only, also in a room. It changes one's own grip in a free drive, never in a race.

### 4. On the road

The quiet line that shows "KM 17.3, 15 °C" adds "wet road" while grip is reduced. Nothing else is added.

### 5. Races

- The Race screen gets one more switch, **Road: Dry / Wet**. It opens on what the road is like now; a damp road counts as wet.
- Whoever starts the race chooses for everybody. The invitation says "wet road".
- The road stays the same from the start line to the finish, whatever the real weather does. In a dry race no rain falls; in a wet race it rains for everybody. The time of day stays each player's own.
- In a wet race everyone has exactly the same grip, whether their screen shows heavy rain or a thunderstorm.
- After the race the weather goes back to the player's own setting.

Without this switch people would have to wait for real rain to try the wet lists.

### 6. Leaderboard

One more switch, **Dry / Wet**, beside the route, event and car switches. It opens on Dry, or on Wet after a wet race. Every result so far counts as dry. The player's own best times are also kept separately.

## Rules

- **Grip.** A wet road has about three quarters of the dry grip, a damp one about nine tenths. The exact values are found by driving all six cars up and down. On a dry road every car drives exactly as now, to the last digit.
- **It must stay drivable.** On a wet road, with the "Arcade" handling, a careful player can still drive the full climb without touching a barrier.
- **Slow changes.** Rain, light and grip change over about a minute, never in a jump, except when a player chooses a setting or a race begins or ends. Grip never changes at once while the car moves: a race begins at a standstill, and afterwards the road changes over some seconds.
- **Rain** comes from the same service as now, Open-Meteo, asked by the room server once in 15 minutes for all players. There is one rain and one wetness for the whole road, from whichever of the two places has more; only kabus and temperature differ with height. The answer holds the rain of the past and the coming hour with its times, and every game reads it by the server's clock, so friends in a room have the same road to within about a minute.
- **Haze** comes from Open-Meteo's separate air quality service (fine dust, PM2.5), asked at most once an hour. Ordinary air shows nothing; it begins at about 55 µg/m³ and is thickest from about 200.
- **When a service fails,** the last answer holds for three hours. After that there is no rain and no haze, only the usual kabus of that hour. No error is shown.
- **Sight.** In the worst weather the road can still just be made out 120 m ahead, as in the thickest kabus now.
- **Temperature.** A chosen time uses the usual temperature of that hour, a few degrees lower in rain. The Papan Suhu shows it.
- **Old pages.** Someone whose page is older than this change stays in the room and can race in the dry, but cannot start or join a wet race, since their car would keep its dry grip. They are asked to reload.
- **Checks against cheating** stay as they are. The server records whether a run was started as wet, and that alone decides its list.

## Speed

- Rain is one mesh moved by the graphics card, not thousands of objects. The wet look is part of the road's present material; there is no second drawing of the scene as a mirror.
- Potato and Low get thinner rain, a darker shiny road, and neither spray nor drops on the car.
- Measured before and after at every graphics level, in clear weather and in a storm at night. Clear weather may not become slower at all beyond 2%; the slowest frames in a storm may take at most 10% longer than thick kabus does now. If that does not fit, spray goes first, then puddles.
- No new downloads above 200 KB. Rain and thunder are made by the game's own sound code, as the engine is, with one volume row, "Rain and thunder", in Settings, Sound.

## Approaches

| | How | For | Against |
|---|---|---|---|
| **A. One world state (chosen)** | Rain, wetness, cloud and haze join the kabus and sun values that already drive the fog, sky, light and materials; the physics reads the same wetness | One truth for picture, sound and grip; changes smoothly; cheap | The materials of the road get more complicated |
| B. Ready-made scenes | Each weather is a fixed set of colours and effects | Simple to tune | No in-between, so no real weather that comes and goes |
| C. Real mirrors and volumetric clouds | Second drawing of the scene, ray-marched clouds | Prettiest | Far too slow on phones |

A is my choice: the present weather already works this way, and the other two rule out either real weather or phones.

For the wet lists, the alternative to a switch on the Race screen was to let the real weather decide. Then a list would only fill when it rains, and the road could change in the middle of a race.

## Stages

1. **Time and sky:** the two settings, the moving sun, cloudy sky, chosen hours.
2. **Rain and wet roads:** rain, wet look, sound, grip, roofs, free drive.
3. **Wet races:** the switch, the invitation, the server, the wet lists.
4. **Storms and haze:** lightning, thunder, haze.

Each stage is tested and shown in pictures. They are published together, when the user says so.

## Checks

- Tests for the weather rules, a service that is down or answers nonsense, drying, grip on a dry road being unchanged, everyone in a race having the same road, wet and dry results staying apart, and old and new versions meeting.
- All six cars driven up and down on dry, damp and wet roads by the existing physics tests.
- Pictures of six places in every weather by day and by night, at desktop and phone sizes.
- Text on the driving screen stays readable in the brightest and the darkest weather.
- Not possible here: a real phone. Speed is compared on this computer at every graphics level.

## Left to the builder

Formulas, colours, the number of drops, how wetness reaches the road's material, how roofs are recognised, message fields, and how the server stores the wet lists without touching the present results.

## Settled after a check against the code

A fresh reader compared this document with the game. These are my calls; they change nothing the user decided.

- No cabin view exists, so the drops are on the car instead of on a windscreen.
- The sun moves, or three of the chosen times would look the same.
- One rain for the whole road. Rain at the resort and a dry Sempah would be truer, but grip that changes with height is hard to read while driving.
- Roofs change picture and sound only, not grip.
- Friends in a free drive share the road to within about a minute; in a race, exactly.
- A damp road makes the Race switch open on Wet.
