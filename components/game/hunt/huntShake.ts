/** Seconds from the start and to the end of each pulse. */
const THUD = [[0, 0.09], [0.17, 0.26]], KNOCKS = [[0, 0.09], [0.21, 0.3], [0.5, 0.59]], CAUGHT = [[0, 0.9]];
/** How strong a full heartbeat and a knock are, 0 to 1. */
const HEART = 0.6, FIST = 0.8;

type Felt = { beats: number; beat: number; knocks: number; caught: boolean };

const during = (pulses: number[][], since: number) => pulses.some(([from, to]) => since >= from && since < to);

/** What the hands feel of a hunt: the heart, the knocks on the roof and the crash. */
export class HuntShake {
  private before: Felt | null = null;
  /** Seconds since each of them began. */
  private beat = Infinity;
  private knock = Infinity;
  private caught = Infinity;

  /** How strong the controller shakes now, 0 to 1. */
  step(seconds: number, now: Felt): number {
    const dt = Math.min(seconds, 0.1), { before } = this;
    this.before = { ...now };
    // What was counted before is over.
    if (!before) return 0;
    this.beat = now.beats === before.beats ? this.beat + dt : 0;
    this.knock = now.knocks === before.knocks ? this.knock + dt : 0;
    this.caught = !now.caught ? Infinity : before.caught ? this.caught + dt : 0;
    return Math.max(during(THUD, this.beat) ? HEART * now.beat : 0, during(KNOCKS, this.knock) ? FIST : 0, during(CAUGHT, this.caught) ? 1 : 0);
  }
}
