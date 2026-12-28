import { CARS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { huntTime, inWords } from "./huntSaves.ts";
import type { Night } from "./nights.ts";

export type OverButton = "next" | "again" | "leave";
type Result = {
  caught: boolean; night: Night; car: CarId;
  /** Metres that were left, and seconds that it took. */
  left: number; seconds: number;
  newBest: boolean; opened: Night | null; closest: boolean;
  /** The first escape of this night, with any car. */
  firstTime: boolean;
  /** The fastest time with this car. `nearest` is only for a night that was never escaped. */
  best?: number; nearest?: number;
};

/** What the card says when a hunt is over. The first button is also J and R3. */
export function overWords({ caught, night, left, seconds, car, newBest, opened, closest, firstTime, best, nearest }: Result): { title: string; lines: string[]; buttons: OverButton[] } {
  if (caught) {
    const lines = [`${inWords(left)} from the resort.${closest ? " Your closest yet." : ""}`];
    if (!closest && nearest !== undefined) lines.push(`Your closest: ${inWords(nearest)}.`);
    return { title: "It got you", lines, buttons: ["again", "leave"] };
  }
  const fastest = `Your fastest in the ${CARS[car].short}`, lines = [`${huntTime(seconds)}.${newBest ? ` ${fastest}.` : ""}`];
  if (!newBest && best !== undefined) lines.push(`${fastest}: ${huntTime(best)}.`);
  if (opened) lines.push(`Night ${opened} is open.`);
  if (night === 3 && firstTime) lines.push("You survived all three nights.");
  return { title: "You made it", lines, buttons: opened ? ["next", "again", "leave"] : ["again", "leave"] };
}
