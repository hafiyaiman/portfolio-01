# The Yellow Car: three nights

Status: approved by the owner on 28 December 2026. Three fresh readers have checked it against the code. The Beetle was added after the approval. Date: 28 December 2026. Size: medium.
Builds on the rough version in `components/game/hunt/`, committed together with it.

## Why

The rough version works: you are hunted up the mountain at night and it is frightening. As a mode it is not finished:

- It starts too hard. A simulated new player wins 19% of runs.
- After one escape there is little left to do.
- It has no tests of its own, and nobody has checked it on a real phone.

## Who decided what

**The owner:**
- The Yellow Car hunts you. Touching it ends the run.
- The high beam works only on a car in front. From behind, you change lanes as it lunges.
- The scares stay as they are.
- Three nights: an easy one, the present one and a hard one. No online list.
- After the approval: the owner has a model of a Volkswagen Beetle. It takes the place of the Saga as the Yellow Car.

Everything marked **Our call** below was not discussed and can be changed.

## Goals

1. A new player who reads the instructions escapes the first night within a few tries.
2. Night 2 plays exactly like the present version.
3. Night 3 is hard for a good player, but fair: every visit comes after at least 2.4 seconds without the car, and with today's warnings.
4. There is always a next thing to try: a night to open, then a time to beat with each car.
5. It works with keyboard, controller and fingers.

## Not in this work

An online list, a shared hunt each night, playing it in a room, new roads, new cars to drive, rain or wet roads in the hunt, a story, medals.

## What would make it a failure

- Night 1 is so gentle that it is not frightening.
- Night 3 kills without a warning the player could have acted on.
- Night 2 feels different from the version the owner approved.
- A phone that drives well at night stutters in the hunt.

## Approaches

| | For | Against |
|---|---|---|
| **A. One hunter, with a small table of numbers for each night (chosen, our call)** | Night 2 keeps today's numbers, so it cannot drift. One set of rules to test. | Nights differ in numbers and one new behaviour, not in whole new rules. |
| B. A separate hunter for each night | Each night could be very different. | Three sets of rules to balance and fix, and the player relearns each time. |
| C. One difficulty slider | Least work. | No goal and nothing to open. This was not what the owner picked. |

## The three nights

Same road (9.38 km to 13.176 km from Genting Sempah), same three flashes, same dark.

| | Night 1 | Night 2 | Night 3 |
|---|---|---|---|
| Feel | It is out there | It hunts you (today's version) | It does not leave |
| Time between visits | 1.7 times as long | as today | 0.8 times as long |
| Faster than you in a lunge, start to end of the road | 3 to 4.5 m/s | 4.5 to 6.5 m/s | 5 to 7 m/s |
| Horn sounds, and it holds its line, at | 19 m behind | 16 m | 15 m |
| Brakes in front of you after passing | 10 to 30% of passes | 35 to 70% | 45 to 80% |
| Comes straight back | never | never | half of the passes in which it does not brake |

**Comes straight back** is what is new to fear in Night 3. It shoots past and disappears in the dark ahead, with its lamps off as in every pass without braking, so nothing gives away that it will return. Once it is 60 m ahead it is hidden, and 2.4 seconds later it is behind you again, 45 m away. For this pass alone, the limit of 3 seconds becomes 9, so that it can get that far. The roll is made once per pass, at the moment it passes.

"Time between visits" multiplies every wait of the hidden phase except two: the first, which is 9 seconds in every night, and the 2.4 seconds above.

**No short waits in Nights 1 and 3 (our call).** Today it can return after only 1 or 2 seconds, for example when you drive past the parked car. In Nights 1 and 3 no wait is shorter than 2.4 seconds, so the 2.2 seconds of quiet are always whole. Night 2 keeps its short waits, because it must stay as it is.

### Expected results

Simulated drivers, 300 runs each, made with changed copies of the present `hunter.ts`. They show how the nights compare. They are not a forecast for real people.

| Escapes | Night 1 | Night 2 | Night 3 |
|---|---|---|---|
| Expert | 97% | 96% | 91% |
| Good | 94% | 72% | 37% |
| New | 73% | 19% | 4% |
| Slow car | 88% | 46% | 7% |
| Fast car | 93% | 88% | 66% |
| Asleep (never reacts) | 0% | 0% | 0% |

- "Comes straight back" hardly changes the odds. Measured before the 2.4 second limit was added, a good player won 34% with it and 32% without.
- Without the car that drives at you, Night 1 would give a new player 97%. That is too safe, so it stays.
- In Night 3 a slow car wins 7%. The night's screen says that a faster car helps. **Our call:** we do not adjust the hunter to the car.

### Scares

The scares themselves, their loudness and their look do not change. **Our call:** only how often they come differs.

- Night 1: a pause of 2 to 4 seconds between two scares, and no blackout.
- Nights 2 and 3: as today. Night 3 has shorter gaps, so fewer fit into each one.

**Gentle scares (our call).** A switch on the night's screen, off at first and remembered. On, there is no blackout, no car filling the mirror, no car in the other lane, no knock and no jolt, and the shriek is off. The quiet, the horn, the warnings and the hunter stay the same, so a result counts the same. Being caught looks and sounds the same too. Reduced motion keeps working as now, on its own.

## What the player sees

1. **Home.** The "Yellow Car" button opens a new screen instead of starting at once. In a room it stays "Yellow Car: alone only" and opens Friends, as now.
2. **The Yellow Car screen.** One line: "Reach the resort before it reaches you." Below it the three nights, each with its name, one line about it, and a state in words: "Your fastest: 2:58.41 in the S15", "Not escaped yet" or "Escape Night 1 to open". The furthest open night leads: it is larger and has the focus. Below them the switch "Gentle scares" and the car that will be driven, with the previous and next car buttons that Home has. They change the car in place. The times shown are those of the car that is chosen.
3. **Locked nights** can be focused and read, but not started. The lock is shown by an icon and by words.
4. **Before the start** the card of today, headed "Night 1", "Night 2" or "Night 3". Night 3 adds: "When it passes you, it may come straight back."
5. **After an escape** the card says the time, whether it is the fastest with this car, and, the first time, "Night 2 is open". Only on the escape that opens a night is that night the first button, followed by "Go again" and "Keep driving". After every other escape "Go again" is first and "Keep driving" second. The first escape from Night 3 says "You survived all three nights."
6. **After being caught** the first button is "Go again", for the same night. It also says how close this was compared with the best try: "640 m from the resort. Your closest yet."
7. **Pause.** "Start again" restarts the same night. The rest is as now.

J and N, R3 and L3 answer the card: yes is the first button, no is "Keep driving". On the card with three buttons, a controller reaches "Go again" through pause, "Start again".

Names of the nights, **our call**: "The first night", "The second night", "The last night".

## The Beetle

The owner's file is "68 VW Beetle Bumblebee Skin GMOD" by Pipogame on Sketchfab, licence CC BY 4.0, which its own data names. The game may use it when it is credited.

- It already has a worn, dirty yellow paint. The game keeps that picture, darkened a little.
- Only the outside is used, at the size of a real Beetle. The original file stays out of the project.
- Nobody can choose it as their own car.
- **Our call:** the touch box of the rules stays as it is. The Beetle is about 15 cm narrower, so a touch can come a hand's width early. A new box would change Night 2.

## What is kept

On this device only, under one new key: which nights were escaped, the fastest time for each night and car, the shortest distance left for each night, and the gentle switch. An escape counts as 0 m left, so "Your closest yet" never appears for a night that was already escaped.

- A night opens when the one before it was escaped, with any car.
- Broken or missing data counts as nothing kept. It never stops the game.
- The rough version's single best time (`genting_hunt_best`) is ignored, because the mode was never released.

## Controller

With vibration on in Settings, the controller also shakes: a short double thud with each heartbeat when the car is near, three knocks with the knock, and one long shake when it catches you. Nothing shakes in pause. With Gentle scares on, there is no shake for the knock.

## Phones

- The budget: in the hunt, frames may take at most 15% longer than free driving at night on the same place, phone and graphics level.
- The mirror is the first suspect because it draws the road a second time. On the Low and Potato levels it is already drawn only 15 times a second, against 24 on the others. If the budget is missed, it is drawn with fewer pixels first, and only then less often, never below 12 times a second. It is never removed, because watching it is part of the rules.
- The browser on this computer can only show the phone layout. **The owner checks the budget on a real phone**: in Settings switch Show FPS on, choose a fixed quality level and switch Adaptive resolution off. Then compare the hunt with free driving at night on the same place. The hunt must show at least 87% of the frames per second of free driving. If both stand at the frame limit, the budget is met.

## How it is built

- **`nights.ts`** (new): the table above, as plain numbers, and nothing else.
- **`hunter.ts`**: takes a night. Every number that differs comes from it. The rules, phases and touch test do not change.
- **`scares.ts`**: takes the pause, whether there are blackouts, and the gentle switch.
- **`huntSaves.ts`** (new): reads and writes what is kept, and says which nights are open.
- **`huntControl.ts`**: `startHunt(night)`, remembers the night, and loses the words "ROUGH VERSION".
- **`HuntScreen.tsx`** (new): the Yellow Car screen, a normal screen of the menu.
- **`HuntHud.tsx`**, **`useGamepad.ts`**, **`useRaceKeys.ts`** (J, N, R3 and L3), **`stage.ts`** (starting from Home), **`StartScreen.tsx`**, **`MenuScreens.tsx`**, **`menuStore.ts`**, **`PauseMenu.tsx`**: the small changes named above.

The entrance of Genting Sempah is being changed by somebody else in the same folder. This work does not touch those files.

## How we know it works

1. **Rules:** touching ends the run; the high beam drives it away only in front and within 60 m; a lane change after the horn is missed; standing still is no way out.
2. **Night 2 is today's version:** the same random numbers give the same run as the present `hunter.ts`, step by step.
3. **Quiet:** in all three nights, no scare begins or shows light in the last 1.6 seconds before a visit, also when it comes straight back. Two things of today's version may remain: a standing car with its lamps out, and the end of a breath that began while it still followed. In Nights 1 and 3 every visit comes after at least 2.4 seconds hidden.
4. **Balance:** the simulated drivers, which are only in a temporary folder now, move into the project and become a test with fixed random numbers. It fails when a night leaves these limits. Good driver: Night 1 at least 85%, Night 2 62 to 82%, Night 3 24 to 44%. New driver on Night 1: 63 to 83%. A driver who never reacts wins no night.
5. **Saves:** opening nights, times for each car, broken data.
6. **Looked at in the browser:** the screen, all cards and both switches, at 800 x 360 and on a desktop, with keyboard, controller and touch, and with reduced motion.
7. **By a person, before release:** three runs with headphones, one on a phone.

## Left to the builder

Layout and spacing of the screen within the game's present menu style, exact wording of small texts, how the simulated drivers are shared between the test and the tool, the strength of each shake.

## Order

1. Commit the rough version on its own, when the owner says so. Files are picked one by one, because the folder also holds the entrance work.
2. The table of nights and the tests for the rules, quiet and balance.
3. Saves and the Yellow Car screen.
4. Cards, pause, Gentle scares and the controller.
5. Phone check, and changes to the mirror if needed.

## As built (28 December 2026)

Built. What differs from the text above, or was decided on the way:

- **View (asked for by the owner while playing).** The mirror hid the road ahead. In a hunt the camera now stands 0.7 m lower and looks a little higher, and the mirror is smaller: 40% of the width up to 380 px, on low screens 32%. Calculated for ten screen sizes, it covers the road 40 to 150 m ahead at no more than 2% of the places on the road, and only at one size (1024 x 500). Free driving and races keep their camera.
- **The mirror looks from behind the player's own car.** Before, it stood inside the boot of the longer cars and showed black on sharp bends.
- **The Beetle** has 27,190 triangles and 615 KiB. Its paint is a little darker and duller than planned, because the clean wings looked new. Its windows reflect more, because they looked like holes in the dark.
- **The hunt waits for the Beetle** before the time to read runs out, and taps on the result card wait as long as the keys do.
- **A pause ends every shake** of the controller.

**Measured on the computer** at 844 x 390, level Low, at KM 9.4 at night, middle frame: free 3.6 ms, hunt 4.1 to 4.2 ms. A frame in which the mirror is drawn has 742,000 triangles against 382,000. This finds only big mistakes: the 87% on a real phone is still open.

**Known and left as it is:**

- Somebody who uses only a controller hears nothing until the first click or key. This is so in the whole game.
- Points for drifting in a hunt count in the free drive score.
- Time and weather can be changed in pause, but show only after the hunt.

**Still to be done by a person:** the phone budget, three runs with headphones, and a real controller.
