# Leaderboards: global and room

Status: approved by the user on 2026-12-27. Size: medium.

## Why

Races give friends something to win once. A leaderboard gives everyone a reason to come back and try again, also when nobody else is online.

## Decided by the user

- Two leaderboards: **global** and **room**.
- Everyone has an ID, so that two people with the same name are not mixed up.
- Runs driven alone count on the global leaderboard.

## Goals

- Each leaderboard has two lists: **Time attack** (fastest first) and **Drift race** (most points first).
- A player stands once in each list, with their best result and the car used.
- A finished race shows the player's new place at once.

## Not included

Logins, moving an ID to another device, weekly or monthly lists, separate lists for each car, prizes, replays, full protection against changed games.

## What the player sees

1. **Leaderboard page** in the pause menu, and a Leaderboard button on the start screen. Two switches at the top: Global or Room, and Time attack or Drift race. Room is there only while in a room.
2. **A row:** place, name, car, result. The player's own row is highlighted. The global list shows the best 50; a player further down sees their own place under the list.
3. **Same names:** a number is added only where a list has the same name twice, as in "Ali #4821".
4. **Result card:** one line after a finished race, such as "Global: 12th. Room: 2nd", or "Your best is still 9:41.2, 12th".
5. **Show me on the global leaderboard:** a row on the page, on at first. Turning it off removes the player's results from the global lists. The page says that the name is visible to everyone.
6. **Empty, loading and failed** each have their own words, with a way to try again.
7. The driving screen, the dial and the maps do not change.

## Rules

- **Which runs count.** Only finished runs from Sempah to the resort, by the present race rules.
- **Room list.** Races driven in that room. It belongs to the room's link and is deleted 90 days after the last race there.
- **Global list.** Races in any room, and runs alone.
- **Runs alone are timed by the server too.** The game tells the server when a run starts and when it ends. Pausing stops the game's clock but not the server's, so a run with a pause is saved as the player's own best only. The result card says so.
- **No connection at the start or the end:** the run is saved as the player's own best only, and the card says so.
- **Best results already on a device** are not added, because the server did not see them.
- **Equal results:** the one who did it first is ahead.
- **A changed name** shows on the global list after the player's next counted run.

## The ID

- The game makes a long random key once and keeps it in the browser. It is sent only to the room server and never shown to others.
- The server gives each new key a short unique number, the "#4821" others may see.
- Cleared browser data or another device means a new player.

## Unfair results

- The server refuses times faster than the route allows, times that do not fit its own clock, and more drift points than the road can give.
- Runs alone report their progress about once per kilometre, and jumps that no car can make are refused.
- Someone who changes the game's code can still send a believable result. The owner can delete a result, or block a player's ID, with a command on their own computer.
- Added after approval, when the user asked to block cheaters: no run is faster than a perfect driver could be on this road, checked at every kilometre and at the finish. A blocked ID leaves the lists and its later runs do not count. Someone can still come back with a new ID.

## Approaches

| | For | Against |
|---|---|---|
| **A. The present room server stores the lists (chosen)** | It already runs the races, so results in rooms need no extra trust. No new service or account. | Uses the same free daily allowance as the rooms. |
| B. A separate database (Neon) behind the website | Easy to look into by hand. | A second service to keep alive, and the room server must pass every result on to it. |
| C. A ready-made leaderboard service | Little to build. | Another company holds the names, and results from rooms could not be checked. |

A was approved with this design.

## How it is built

- A new Durable Object, `Scores`, holds players, results and runs in progress. There is one for all players. It keeps the order in memory, so reading a list costs no storage.
- `Room` keeps its own list in its own storage and passes finished results on to `Scores`. If that fails, the race is not disturbed.
- Requests beside the room connection: read a list, start a run, report progress, finish a run, hide or show me. The same rules for allowed pages and requests per minute apply as for rooms.
- The key travels in the present `hello` as an optional field. `PROTOCOL` stays, so open pages go on working.
- **The server is deployed before the website.**
- When the free allowance of the day is used up, driving and own bests go on, and the page says that the leaderboard is back tomorrow.

## How we know it works

- Unit tests for the rules above: order, one row per player, equal results, paused runs, refused results, same names, hiding, deleting.
- Against a local server and then the live one: a run alone, a race of two in a room, and a room that empties and fills again.
- Screens at 1280 x 720 and on phones held sideways from 568 x 320, with 50 rows and 16-letter names, by touch, keyboard and controller.
- Test results are deleted from the live lists afterwards.

## Left to the builder

File layout, names, exact wording and animation within the present menu style.
