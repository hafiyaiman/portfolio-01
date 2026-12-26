# Genting Races: Time Attack and Drift

Date: 2026-12-27
Status: approved by the user on 2026-12-27
Size: a project

## Intent

Friends in a room can already cruise together. Races give them something to win: who reaches the resort first, or who drifts best on the way up. Mockups: `2026-12-27-genting-races-mockups.jpg`, beside this file. Nobody in the room is ever forced in or made to wait.

## Decided by the user

- Two events: **time attack** (fastest time) and **drift** (most points).
- Start at Genting Sempah, finish at the resort.
- Starting a race sends everyone in the room a popup to join. Those who join are moved to the start line and a countdown runs.
- Someone who arrives while a race is running free drives and can join the next one.
- While racing, the screen shows time, distance to go and a small list of everyone (mockup B).
- The room server runs the race.
- From before: the meter and the maps do not change, and the driving screen stays quiet.

Shown to the user as proposals, without objection: 15 seconds to join; anyone may start; recovering costs time; an S70 must be swapped for an S15 for a drift race; solo runs with saved bests; at most four list rows on a phone; "did not finish" for those who leave; a race ends some minutes after the first finisher.

## Goals

- Everyone sees the same countdown and the same final order.
- A race survives any player leaving, including the one who started it.
- Joining takes one press by touch, keyboard or controller, without stopping the car.

## Not included

Collisions, other routes, laps, public leaderboards, prizes, ghosts of earlier runs, spectating, protection against modified games.

## What would make this a failure

- The popup or list covers the road, the maps, the meter or the touch pads.
- A dropped phone or a parked player holds the room up.
- Points are won by spinning in circles instead of driving up the mountain.

## Approaches

1. **The room server runs the race (chosen).** It keeps the entrants, the moment of Go, the results and the end. A dropped starter changes nothing. Server and website both have to be deployed.
2. The starter's game runs it and the server passes messages on. Less server code, but the race ends when that phone loses its signal, and a race lasts about ten minutes.
3. Spare bits in the car packets, without a server change. Ruled out: no room for finish times and results.

In all of them each game measures its own time and points. That is fine among friends.

## The race

**Route.** From the Genting Sempah start (60 m along the route) to the end of the climb, where the resort loop begins (`CLIMB_LENGTH`), about 13 km.

**Phases on the server**

| Phase | Lasts | What happens |
|---|---|---|
| none | | Anyone who is driving or in the pause menu can start a race of either kind. Two at the same moment: the first counts, the second player gets the popup. |
| joining | 15 s, or until everyone has answered | Popup for everyone else. The starter is in already. People in the workshop see it when they come back, if there is still time. |
| countdown | 8 s | Entrants are moved to the start. The first 5 s cover loading the ground there, then 3, 2, 1, Go. |
| racing | see "How it ends" | Newcomers and those who declined free drive. |
| finished | | The result stays available until the next race starts or the room empties. |

If only the starter is in, the race runs anyway.

**Start line.** Two columns of four, 8 m apart, in the order people joined, on the uphill side of the road. The last row is at the 60 m start point and the front row 24 m ahead. Cars pass through each other, so a tight grid is harmless. Everyone's time runs from Go. Engines can be revved during the countdown, but the car is held. This is a new hold: `GroundHold` stops the engine and the controls as well. The timer cannot be beaten by an early start.

**A car whose ground has not loaded at Go** is held by the present `GroundHold` until it has, and its clock runs. The same goes for an S15 that is still loading after a switch.

**Time** is the shared server clock from Go to the moment the car crosses the finish. It is shown to a tenth and compared in milliseconds.

**Drift points** use the present scoring. During a race they start at zero and count only on road the car has not covered yet in this race, with 30 m of tolerance. Circling in one place therefore earns nothing after a moment. The free-drive score is put aside and comes back after the race.

**Short cuts.** The car must pass each kilometre in order. One that falls or cuts to a higher leg sees "Missed a part of the road" and its progress stands still. *Recover car* then puts it back at the farthest place it reached properly.

**What is locked during a race:** restart, change of start point, going to a friend, and starting another race. *Recover car* stays. The workshop, and leaving the room, ask first and then mean "did not finish". The pause menu gains "Leave race". Pausing does not stop the clock in a room.

**The S70 in a drift race.** Its driver's popup says it cannot score drift points and offers *Switch to S15 and join*. That puts them in the S15 with its last build. The car is built only once per drive today, so this rebuilds it as leaving the workshop does. The car stays an S15 afterwards. A starter in an S70 gets the same choice in the menu before a drift race is opened.

**How it ends**

- Time attack: ordered by time.
- Drift: ordered by points. Equal points: the earlier finisher.
- The race ends when every entrant has finished or left, or 3 minutes after the first finisher in time attack and 5 minutes in drift, and after 40 minutes in any case.
- Someone still driving at the end "did not finish". In a drift race their points so far count, so that a slow, sideways driver is not punished for arriving late. They are placed among the others by points.
- **Standing still.** A racer who covers less than 50 m of new road in 90 seconds, whether parked, paused or in another app, "did not finish". They can go on free driving. One idle player therefore never blocks the next race.
- **A lost connection** has 60 seconds to come back while the page is still open. The game goes on from the car's present place. The room keeps the seat for that time, which is new: today a seat is free as soon as the connection closes. A newcomer to a room of eight may therefore read "full" for up to a minute. Entrants are known by their token, not their seat number. After 60 seconds, or after reloading the page, the player "did not finish".
- **Points of those who drop out do not count.** Leaving, standing still or losing the connection for good puts a driver below everyone who finished or was still racing at the end. Otherwise someone could score on the best corners and quit.
- Only finished runs can become a saved best.
- With nobody connected, the race is dropped.

**Alone.** The same events are available without a room. The countdown is 3 s after the car is placed. No server is involved, pausing stops the clock, and the best time and best drift score are kept on the device, for each car. A race in a room also improves these bests.

## The screens

As in the mockups, in the existing look. Everything is reachable by keyboard and controller, and touch targets are at least 44 px.

1. **Starting.** Pause menu, Drive page: rows "Time attack" and "Drift race", with the best result as the note. In a room the help says that friends are asked to join.
2. **Popup.** Top centre, over free driving: who, which event, seconds left, *Join* and *Not now*. Keys: J joins, N declines; controller: D-pad right and left would steer, so the right stick press (R3) joins and ignoring it declines. The car can be driven the whole time. The countdown of seconds is not read out each second to screen readers.
3. **Countdown.** A large 3, 2, 1, Go above the car, with a short beep on each and a higher one on Go, through the existing sound settings.
4. **Racing.** Time (or points in a drift race, with the time small) at the top centre, distance to go below. The list stands under the place name at the left: place, name, and the gap in metres, or points in a drift race. Up to eight rows on a computer. On a phone at most four: the leader, the one ahead, you, the one behind. The normal drift points display is hidden during a time attack. The toll notice moves out of the list's way.
5. **Result.** Opens for each driver on finishing and fills in as others arrive: place, name, time or points, "did not finish", and "1.2 km to go" for those on the road. *Race again* opens joining for the same event and is available once the race has ended; until then it says what it waits for. *Keep driving* closes it. The car rolls on behind it and is not moved.
6. **Free drivers** see "Race running" beside the number of drivers, nothing more.

The finish is marked on the road with a chequered line and a banner across it. The maps are not changed.

## Messages

Everything is added to the present JSON messages. Car packets and `PROTOCOL` stay as they are.

- From players: start (event), join, decline, leave, progress (farthest valid place, and points in a drift race; every 2 s), finish (time, points).
- From the server: the whole state of the race after each change, and in the welcome for someone who arrives or returns. It holds the event, phase, end of joining, moment of Go, entrants with their latest progress, points and results, and the final order.
- The list and its gaps use the reported progress, not the car packets, which would show a driver who cut a corner as leading. Progress of others is passed on at most every 2 s.
- The server checks every message: right phase, an entrant, sensible numbers, and no time faster than the route allows at 100 m/s.
- An open page from before this update ignores race messages, so its driver just free drives. **The server is deployed before the website**, because the present server closes a connection that sends a message it does not know.

The room sleeps between messages, so the race is kept in the room's storage and its deadlines use the room's alarm. It is deleted when the room empties. No names are stored beyond the race.

## Constraints

- Free daily allowance of the server: a race may add at most 5% to the incoming messages of a driving room.
- No added cost per frame when no race is on. The HUD list redraws at most four times a second.
- The present limits on frame time stay valid with a full room at the start line.

## How we know it works

- Unit tests for the race rules on the server (each phase, two starters, leaving, returning, time limits, order) and in the game (progress, short cuts, points on new road only, list rows).
- A run against a local server with several players, including one who drops and returns and one who arrives late.
- The same check on the live site after deployment, with two players.
- Screens rendered on phones held sideways from 568 x 320 to 932 x 430, and at 1280 x 720, with nothing overlapping. Tested with eight racers and 16-letter names.

## Left to the builder

File layout, names, the look of the banner, the exact sounds, animation, and wording within the present style.
