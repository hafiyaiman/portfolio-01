import { inOrder, type EveningRow } from "../components/game/multiplayer/raceMessages.ts";
import type { Entrant, Race } from "./raceRules.ts";

/** By place in a pack race. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Shown besides those who were in the race. */
const OTHERS = 8;

/** What everybody has won in the pack races of a room. `race` is the last one counted. The room forgets it when it is empty. */
export type Evening = { race: number | null; drivers: { token: string; name: string; points: number; added: number }[] };
type Ended = Pick<Race, "id" | "kind" | "phase"> & { entrants: Entrant[] };

/** The score with this race. Told again, or for a race that does not count, it stays the same. A lap alone has nobody to beat. */
export function addEvening(before: Evening, { id, kind, phase, entrants }: Ended): Evening {
  if (kind !== "pack" || phase !== "finished" || entrants.length < 2 || before.race === id) return before;
  const drivers = before.drivers.map(driver => ({ ...driver, added: 0 }));
  inOrder(kind, entrants).forEach(({ token, name, outcome }, place) => {
    const added = outcome === "out" ? 0 : POINTS[place], known = drivers.find(driver => driver.token === token);
    if (known) Object.assign(known, { name, added, points: known.points + added });
    else drivers.push({ token, name, added, points: added });
  });
  return { race: id, drivers };
}

/** As the pages are told, best first. A token would let others take the seat. */
export function eveningOf({ drivers }: Evening, { entrants }: Pick<Ended, "entrants">): EveningRow[] {
  return drivers.map(({ token, name, points, added }) => ({ grid: entrants.find(entrant => entrant.token === token)?.grid ?? null, name, points, added }))
    .sort((a, b) => b.points - a.points || b.added - a.added)
    .filter(({ grid }, place) => grid !== null || place < OTHERS);
}
