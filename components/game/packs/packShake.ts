import type { Cue } from "./packCues.ts";
import { warningKey, type Warning } from "./warning.ts";

/** Seconds from the start and to the end of the two knocks of a warning, and how strong they are, 0 to 1. */
const KNOCKS = [[0, 0.14], [0.28, 0.42]], WARNS = 0.55;
/** A hit of full strength is felt for so many seconds, a weaker one for less. */
const HIT = 0.6;

/** What the hands feel of the packs: a warning, a hit and a bump. */
export class PackShake {
  private warned = "";
  private warnedFor = Infinity;
  private strong = 0;
  private left = 0;

  /** How strong the controller shakes now, 0 to 1. */
  step(seconds: number, cues: readonly Cue[], warning: Warning | null): number {
    const dt = Math.min(seconds, 0.1), key = warningKey(warning);
    this.warnedFor = key && key !== this.warned ? 0 : this.warnedFor + dt;
    this.warned = key;
    if ((this.left -= dt) <= 0) this.strong = 0;
    for (const { felt } of cues) if (felt > this.strong) {
      this.strong = felt;
      this.left = HIT * felt;
    }
    return Math.max(this.strong, key && KNOCKS.some(([from, to]) => this.warnedFor >= from && this.warnedFor < to) ? WARNS : 0);
  }
}
