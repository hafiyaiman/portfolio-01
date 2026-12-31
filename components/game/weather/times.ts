import { sunAt } from "./sun.ts";

const HOUR = 3_600_000, DAY = 24 * HOUR, MINUTE = 60_000;
/** Hours of the day in Malaysia. Dawn and sunset are looked for from these, forwards. */
const HOURS = { dawn: 5, morning: 9, noon: 13.25, afternoon: 16, sunset: 17, night: 22 };
/** Height of the sun at dawn, which is subuh, and at sunset, in degrees. */
const LOW = { dawn: 0.4, sunset: 1.5 };

/** The time in Malaysia now, or one that stands still. */
export type TimeChoice = "real" | keyof typeof HOURS;
export const TIME_CHOICES: readonly TimeChoice[] = ["real", ...Object.keys(HOURS) as (keyof typeof HOURS)[]];

let last = { choice: "real" as TimeChoice, start: NaN, instant: NaN };

/** The instant that a choice means, on the day in Malaysia at `now`. */
export function instantOf(choice: TimeChoice, now: number): number {
  if (choice === "real") return now;
  const start = Math.floor((now + 8 * HOUR) / DAY) * DAY - 8 * HOUR;
  if (last.choice === choice && last.start === start) return last.instant;
  let instant = start + HOURS[choice] * HOUR;
  if (choice === "dawn") while (sunAt(instant).height < LOW.dawn) instant += MINUTE;
  if (choice === "sunset") while (sunAt(instant).height > LOW.sunset) instant += MINUTE;
  last = { choice, start, instant };
  return instant;
}
