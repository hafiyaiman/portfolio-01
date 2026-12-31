import type { Racer, RaceView } from "../multiplayer/raceMessages.ts";
import { isSolo } from "../race/useRaceStore.ts";
import type { News, PackId } from "./packMessages.ts";
import type { Warning } from "./warning.ts";

export const PACK_NAMES: Record<PackId, string> = { turbo: "Turbo", payung: "Payung", teh: "Teh tarik", kabus: "Kabus", monyet: "Monyet", durian: "Durian" };
/** What it does, in a few words. */
export const PACK_HELP: Record<PackId, string> = {
  turbo: "Pushes your car for 2 seconds.",
  payung: "An umbrella that stops one hit.",
  teh: "Spills tea behind you. Whoever drives in slides.",
  kabus: "Mist round the car ahead.",
  monyet: "A monkey steals a pack for you.",
  durian: "Rolls to the car ahead and spins it round.",
};
export const TAILWIND = "Tailwind";
const NOBODY = "No one to hit", BROUGHT = "Monyet brought a Turbo";
const AIMED: readonly PackId[] = ["kabus", "monyet", "durian"];

type Names = (grid: number) => string;
/** The drivers of a race by their place on the grid. Who practises alone has only the dummy to hit. */
export const namesOf = (race: RaceView | null): Names => grid => race?.racers.find(racer => racer.grid === grid)?.name ?? (race && isSolo(race) ? "the dummy" : "Somebody");

/** What one of the news says to this driver. Null when it is about others. */
export function newsText({ what, pack, by, to }: News, own: number, names: Names): string | null {
  const name = PACK_NAMES[pack], sent = by === own;
  if (!sent && to !== own) return null;
  switch (what) {
    case "hit": return by === to ? `Your own ${name} got you` : sent ? `${name} hit ${names(to!)}` : `${names(by)}'s ${name} got you`;
    case "blocked": return "Blocked!";
    case "stole": return sent ? `You have ${names(to!)}'s ${name}` : `${names(by)} has your ${name}`;
    case "dodged": return sent ? `${name} missed ${names(to!)}` : "Dodged!";
    // A Turbo is no pack that travels: it is what the monkey brings when it finds nothing to take.
    case "gone": return !sent ? null : pack === "turbo" || to === null ? BROUGHT : `${names(to)} is gone`;
    case "late": return sent ? "Too late" : null;
    case "nobody": return sent ? NOBODY : null;
  }
}

/** What is on its way to this driver. */
export const warningText = ({ pack, by }: Pick<Warning, "pack" | "by">, names: Names) => `${PACK_NAMES[pack]} from ${names(by)}`;

/** Beside the pack that is held: who would be hit. */
export const aimText = (pack: PackId, aim: number | null, names: Names) => (!AIMED.includes(pack) ? null : aim === null ? (pack === "monyet" ? "brings a Turbo" : NOBODY) : `to ${names(aim)}`);

/** "3 of 8" for a driver still on the road. Null alone, or before the referee has seen the car. */
export function placeText(order: readonly number[], racers: readonly Pick<Racer, "grid" | "outcome">[], own: number): string | null {
  const at = order.indexOf(own), count = racers.filter(({ outcome }) => outcome !== "out").length;
  return at < 0 || count < 2 || racers.find(({ grid }) => grid === own)?.outcome !== "racing" ? null : `${racers.filter(({ outcome }) => outcome === "finished").length + at + 1} of ${count}`;
}
