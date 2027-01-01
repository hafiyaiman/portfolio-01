# Car classes: fair races and leaderboards

Status: approved by the user on 2027-01-01, and the class table after the measurement. Size: a medium project.

## Why

The seven cars go from 68 to 320 PS, and any of them can join any race. The leaderboard ranks an Axia against a Civic Type R. Whoever picks the strongest car has the advantage. With classes like those in Forza Horizon, a race is won by driving, and a slow car has a list it can lead.

## Decided by the user

- Every car gets a class, as in Forza Horizon.
- There are both **Open** races and **same-class** races.
- The leaderboard is made fair in the same way.
- Arcade, Sport and Pro drivers share one list, with the handling mode shown beside the name.
- The class comes from a **points formula**.

Everything else here is a proposal. The ones worth checking are under "My calls".

## Goals

- A player sees the class and points of a car before choosing it.
- A same-class race contains only cars of that class.
- Each class has its own time list, global and room. Open keeps every result there is today.
- A new car gets its points from its own figures.

## Not included

Tuning parts that change the points, making cars in a class equally fast, handicaps, matchmaking, classes for drift races, Kelam Kabut, tandem or the yellow car, and proof against a changed game.

## What would make it a failure

- Old results disappear or are put in a class by guessing.
- Joining a friend's race takes so long that the 15 seconds run out.
- An open page from before the update stops working.
- A car changes how it drives because of its class.

## Points and classes

A car's figures and its setup together give its points, since Modded has far more grip than Stock.

    predicted time = 313.43 s / sqrt(points / 1000)
    ln(predicted time) = 6.4626 - 0.1015 ln(power) - 0.2296 ln(grip)

- **power**: the highest power that reaches the wheels, in PS per tonne with the driver. For front-driven cars that is the peak of torque times engine speed, times `efficiency`. For the S15 it is the peak of `turboEngine` at full boost up to 7600 rpm, times the `power` of the setup, times 0.88.
- **grip**: the mean of front and rear tire grip, times the Sport value of `cornering`. The S15 Drift has no such value, so 1.

| Class | Points | Cars (points) |
|---|---|---|
| **S** | 800 and up | S15 Modded (891), Civic Modded (867) |
| **A** | 710 to 799 | Civic Stock (779), S70 Modded (759), X50 Modded (748), S15 Stock (732), S15 Drift (725) |
| **B** | 640 to 709 | Myvi Modded (705), Saga Modded (696), S70 Stock (685), X50 Stock (675), Axia Modded (671) |
| **C** | below 640 | Myvi Stock (632), Saga Stock (621), Axia Stock (591) |

The user agreed to this table on 2027-01-01, knowing that the measured times alone would put S15 Stock in B, Myvi Modded in A and Myvi Stock in B. The times behind it are in `components/game/physics/classTimes.recorded.json`.

### Where the first numbers came from

This is the first, rougher measurement, before the step below replaced it.

All 15 combinations were driven by a simple simulated driver in the game's own physics, on a dry road in Sport, over metres 1000 to 4000 and 8250 to 11250 of the climb. The formula was fitted to the sum of both times.

| | Measured (s) | Formula (s) | Off by |
|---|---|---|---|
| Civic Modded | 226.3 | 231 | +2.0% |
| S15 Modded | 229.1 | 228 | -0.6% |
| S70 Modded | 245.1 | 253 | +3.4% |
| X50 Modded | 252.8 | 256 | +1.1% |
| S15 Drift | 258.1 | 271 | +5.0% |
| Myvi Modded | 260.8 | 266 | +2.0% |
| Civic Stock | 264.4 | 252 | -4.6% |
| Saga Modded | 269.6 | 268 | -0.5% |
| S70 Stock | 273.6 | 276 | +0.9% |
| X50 Stock | 279.6 | 279 | -0.4% |
| Axia Modded | 281.6 | 275 | -2.4% |
| S15 Stock | 283.0 | 265 | -6.4% |
| Myvi Stock | 286.2 | 291 | +1.8% |
| Saga Stock | 296.8 | 295 | -0.6% |
| Axia Stock | 306.1 | 306 | -0.1% |

These are a first order, not a final one. The driver stays within 5 m of its line and often fails at the limit, most of all in Stock cars and the S15 Drift. No downhill or wet road is in the numbers: a downhill stretch was tried, but most Stock cars ran wide in one bend.

**First step of the build:** improve that driver until every combination finishes both stretches and one downhill stretch at its own best pace, fit the three numbers of the formula again, and set the limits between classes in the widest gaps near those above. The user sees the final table before the rest is built.

- **Downhill counts.** Two of the five routes go down and share these classes. The three stretches are about equally long and count alike: the formula is fitted to the sum of their times. The 215 s is then replaced so that the fastest combination keeps its 891 points.
- **The formula decides the class.** There are no exceptions set by hand. The step is done when every combination finishes all three stretches and the formula is fitted. Any combination that is more than 5% off, or whose measured time belongs to another class, is marked in the table the user sees. On the first numbers that is Civic Stock: its time is worth 661 points, class B, and the formula gives 726, class A.
- **No class may hold only one car model.** If one does, the nearest limit moves. If that does not help, there are three classes.

## What the player sees

1. **Workshop and Change car.** Class and points stand beside the car, such as "A 759", and beside each setup, so choosing Stock or Modded shows what it does to the class.
2. **Race screen, time attack.** A new row, **Class**: Open, S, A, B, C. It begins on Open. The Car row stays, and a **Setup** row joins it. With a class chosen, both rows offer only what fits. If the player's car does not fit, the nearest choice is selected: the same car in another setup, else the first car that fits. The small leaderboard beside it shows the chosen class.
3. **Drift race.** No Class row: only the S15 scores points there. The Setup row stays.
4. **Invitation.** It names the class: "Ali: class B, Full climb". Whoever fits presses Join as today. Otherwise the button names a car that fits, "Join in the Myvi Modded", as drift races do now with the S15, and a second button turns through the others. One press is always enough to join.
5. **During a race and on the result card.** The class letter stands beside each name. In an Open race the first over the line wins, whatever the class. The result card also shows the handling mode of everyone who finished, where it is known.
6. **Leaderboard, Time.** A **Class** switch: Open, S, A, B, C. It opens on the class of the race just driven, or on the choice of the Race screen, else on Open. The present "All cars / this car" switch works within Open only. Rows show the mode beside the name and the setup beside the car. In Open they also show the class.
7. **Old results** stay in Open, without class, setup or mode, because none of these was saved.
8. **After a run:** "Class B: 3rd. Global: 41st." The class comes first.

The class is always written as a letter. Colour may support it and never replaces it.

## Rules

- A class belongs to car and setup together. Body parts, paint and plate do not count.
- **Same-class race.** Whoever starts it must fit the class themselves. The server refuses anyone who does not.
- **Fixed for the race.** Car and setup are those the player joined with. They cannot be changed until the race is over for them.
- **Mode.** It can still be changed on the road, as now. A result carries the easiest mode used between Go and the finish: Arcade before Sport before Pro.
- **Where a time counts.** Every counted time goes into Open and into the list of its class, on the same route and the same dry or wet road. That holds alone and in a room, in Open and same-class races.
- **One row for each player** in each list, with their best result there.
- **If a car's points change later**, its results move to the new class by themselves.
- **Hiding, blocking and deleting** a player covers the class lists too.
- **Own bests on the device** are also kept for each setup. Those from before stay as the best of the car, and are shown only in Open.

## Trust

The server can check that a claimed car and setup fit the class. It cannot see how the car really drives, so a changed game could claim Stock and drive Modded. That is the same trust as in the car today. The checks for impossible times stay as they are, and the owner can still remove a result.

## Approaches

| | For | Against |
|---|---|---|
| Measured list: each combination timed and put in a class by hand | Closest to what wins on this road | Every new car must be timed |
| **Points formula (chosen by the user)** | A new car has its class at once, and the number says something in the garage | An estimate: up to 6.4% off the measured times, so it has to be checked against them |
| All cars in a class made equally fast | The fairest | Dropped: the cars would lose their character |

## How it is built

- **One table for game and server.** The physics files load Three.js, which the room server must not bundle. So the points stand as plain numbers in one small file beside `garage/catalog.ts`, for each car and setup, with the limits of the classes. A test works out the formula from the physics figures and fails when a number differs. It names the right one.
- **A slower test** drives the combinations and warns, without failing, when a car's measured time no longer fits its class or is more than 5% off.
- **What the server is told.** At present it knows the car from the build code, and never the setup. These fields are new:
  - `race-start`: the class, or none for Open; car and setup
  - `race-answer`: car and setup
  - `race-finish`: the mode
  - `start` of a run alone: the setup; `finish`: the mode
  - `list`: the class
  - `RaceView`: the class; car and setup of each racer, and the mode once finished
  - `ScoreRow`: setup and mode
  - `ScoreNews`: the standing in the class, global and room
- The car and setup of an entrant are stored with the race. The result uses them, not the build at the moment of the finish.
- **Storage.** A new table holds the best time of each player for each board, car and setup, with the mode. The lists of the classes are worked out from it in memory, so moving a car to another class needs no change to stored results. The present tables get empty columns for setup and mode and are otherwise untouched.
- **Old pages.** All new fields are optional and `PROTOCOL` stays. A page says in `hello` that it knows classes, as it does for wet roads. An older page can join Open races, and is told to reload for a same-class race. Its results have no setup, so they count in Open only.
- **Old server.** If its answer has no class, the page hides everything that needs one, as it does now for wet roads.
- **The server is deployed before the website.**

## How we know it works

- Unit tests: points of all combinations, class limits, refused entries, a car changed after joining, the easiest mode, one row for each player and class, a car that moves to another class, old rows, old pages, an old server, hiding and deleting.
- Against a local server: a run alone, an Open race with two classes, and a same-class race where one player has to change car.
- By eye at 1280 x 720 and on phones held sideways from 568 x 320, by touch, keyboard and controller: Race screen, invitation, result card, leaderboard, workshop.
- Then the same against the live server, with the test results deleted afterwards.

## My calls

1. Four classes, with the limits above until the better measurement.
2. Open is the default everywhere, so nothing changes for who does not care.
3. In an Open race there is one winner, and no separate winner for each class.
4. A result carries the easiest mode used, and the mode is not locked during a race.
5. A car taken to join a race stays the player's car afterwards, as with the S15 today.
6. Drift races have no classes, but their new results show the mode too.
7. The formula always decides, also where a measured time disagrees. Such cars are shown to the user before the rest is built.
8. Downhill counts as much as each climbing stretch.

## Left to the builder

File layout, names, exact wording, how the class letter looks within the present menu style, and which key or button turns through the cars on an invitation.
