import type { Skies } from "./skies.ts";

/** Seconds in which about two thirds of the way to the new weather pass. */
const SLOW = 25;
/** The longest step of one frame, so that a slow one is no jump. After a longer sleep nobody remembers how it was. */
const LONGEST = 0.25, FORGOTTEN = 30;
/** Heights of Genting Sempah and the Papan Suhu. */
const FOOT = -593, TOP = 429;

const between = (a: Skies, b: Skies, share: number): Skies => {
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    cloud: mix(a.cloud, b.cloud), rain: mix(a.rain, b.rain), wet: mix(a.wet, b.wet), storm: mix(a.storm, b.storm), haze: mix(a.haze, b.haze),
    mist: a.mist === null || b.mist === null ? b.mist : mix(a.mist, b.mist),
  };
};

/** What the air and the road show now. They follow the weather slowly. */
export class Scene {
  private foot: Skies | null = null;
  private top: Skies | null = null;
  private key = "";
  private last = 0;

  /** `now` is in milliseconds of a real clock, because frame times leave out how long a page was hidden.
   * `key` names what was chosen: when it changes, everything counts at once. */
  follow(target: (height: number) => Skies, now: number, key: string) {
    const seconds = (now - this.last) / 1000;
    this.last = now;
    const share = this.key !== key || seconds > FORGOTTEN ? 1 : 1 - Math.exp(-Math.min(seconds, LONGEST) / SLOW);
    this.key = key;
    const foot = target(FOOT), top = target(TOP);
    this.foot = this.foot && share < 1 ? between(this.foot, foot, share) : foot;
    this.top = this.top && share < 1 ? between(this.top, top, share) : top;
  }

  /** Only after follow(). */
  at(height: number): Skies {
    return between(this.foot!, this.top!, Math.min(1, Math.max(0, (height - FOOT) / (TOP - FOOT))));
  }
}
