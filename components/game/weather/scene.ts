import type { Skies } from "./skies.ts";

/** Seconds in which about two thirds of the way to the new weather pass, and to one that was just chosen. */
const SLOW = 25, SOON = 2.2;
/** Seconds after a choice in which the weather still hurries there. */
const HURRY = 11;
/** The longest step of one frame, so that a slow one is no jump. After a longer sleep nobody remembers how it was. */
const LONGEST = 0.25, FORGOTTEN = 30;
/** Heights of Genting Sempah and the Papan Suhu. */
const FOOT = -593, TOP = 429;

/** A fine day has no number for its kabus. On the way there or back `fine` tells how much of it there is. */
function misty(a: Skies, b: Skies, share: number): Pick<Skies, "mist" | "fine"> {
  const from = a.fine ?? Number(a.mist === null), to = b.fine ?? Number(b.mist === null), fine = from + (to - from) * share;
  if (fine > 0.995) return { mist: null };
  const mist = (a.mist ?? b.mist ?? 0) + ((b.mist ?? a.mist ?? 0) - (a.mist ?? b.mist ?? 0)) * share;
  return fine < 0.005 ? { mist } : { mist, fine };
}

const between = (a: Skies, b: Skies, share: number): Skies => {
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    cloud: mix(a.cloud, b.cloud), rain: mix(a.rain, b.rain), wet: mix(a.wet, b.wet), storm: mix(a.storm, b.storm), haze: mix(a.haze, b.haze),
    ...misty(a, b, share),
  };
};

/** What the air and the road show now. They follow the weather slowly. */
export class Scene {
  private foot: Skies | null = null;
  private top: Skies | null = null;
  private key = "";
  private choice = "";
  private chosenAt = -Infinity;
  private last = 0;

  /** `now` is in milliseconds of a real clock, because frame times leave out how long a page was hidden.
   * `key` names the race and whether the weather is known: when it changes, everything counts at once.
   * `choice` names what was chosen, which comes within a few seconds. */
  follow(target: (height: number) => Skies, now: number, key: string, choice = "") {
    const seconds = (now - this.last) / 1000;
    this.last = now;
    if (this.choice !== choice) this.chosenAt = now;
    this.choice = choice;
    const share = this.key !== key || seconds > FORGOTTEN ? 1 : 1 - Math.exp(-Math.min(seconds, LONGEST) / (this.hurries(now) ? SOON : SLOW));
    this.key = key;
    const foot = target(FOOT), top = target(TOP);
    this.foot = this.foot && share < 1 ? between(this.foot, foot, share) : foot;
    this.top = this.top && share < 1 ? between(this.top, top, share) : top;
  }

  /** Whether a choice is still on its way, so that a paused picture has to go on. */
  hurries(now: number) {
    return now - this.chosenAt < 1000 * HURRY;
  }

  /** Only after follow(). */
  at(height: number): Skies {
    return between(this.foot!, this.top!, Math.min(1, Math.max(0, (height - FOOT) / (TOP - FOOT))));
  }
}
