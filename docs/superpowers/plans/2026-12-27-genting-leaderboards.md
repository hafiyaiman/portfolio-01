# Genting leaderboards: implementation plan

**Goal:** a global and a room leaderboard for time attack and drift races.

**Spec:** `docs/superpowers/specs/2026-12-27-genting-leaderboards-design.md`. Built inline, test first, with one fresh review at the end.

**Constraints:** `PROTOCOL` stays. The key is never sent to other players. The server goes live before the website. The dial, the maps and the driving screen stay as they are. No emoji.

## Tasks

1. **Messages** `components/game/multiplayer/scoreMessages.ts`: `ScoreRequest`, `ListReply`, `ScoreNews`, their parsers. `hello` gets an optional `key`; a bad key is ignored, not refused.
2. **Rules** `realtime/scoreRules.ts`: `soonest(metres)` in ms from a table per kilometre (a perfect driver takes 325 s, the table allows 300 s), `possible(from, to)`: not farther than the clock allows, at most 3 km and 30 s of catching up between two reports.
3. **Lists** `realtime/scoreBook.ts` on a small SQL interface, tested with `node:sqlite`: `ResultTable` (one row per key and kind, order kept in memory, equal results by date) and `ScoreBook` (players with number, hidden, blocked; one run in progress per key; owner's commands).
4. **Races in rooms** `realtime/raceRules.ts`: an entrant is `fair` while every report is possible and the finish arrives within 5 s of its own time. `worker.ts`: `Scores` object, `POST /scores`, the room's own list with its 90 days, `{t:"scored"}` to the player.
5. **Owner's command** `realtime/owner.mjs`: list, remove, block, unblock. Needs the secret `OWNER_KEY`; without it these requests are refused.
6. **Game** `components/game/scores/`: `scoreClient.ts` (ask the server), `soloRun.ts` (start at Go, progress per km, finish), `useScoreStore.ts`, `scoreText.ts`. The key lives in localStorage.
7. **Screens:** Leaderboard page in the pause menu and from the start screen, one line on the result card.
8. **Checks:** `realtime/smoke-scores.mjs` on a running server, the game with two players, screens from 568 x 320, the full suite, build, review, README.

## Review focus

- A key or an owner's secret leaking into messages, lists or logs.
- The room's alarm, shared by the race and the 90 days.
- A pause, a hidden page, a reconnect or a slow network during a run.
- Two players with the same name; one key in two tabs.
- Scores failing while a race goes on.
