import { countdownSign, type Sign } from "../race/raceSteps.ts";
import { tandemSign } from "../tandem/TandemSound.ts";
import { elapsed } from "../race/raceControl.ts";
import { isRacing } from "../race/useRaceStore.ts";

const LEVEL = 0.3;

/** A beep for 3, 2 and 1, and a higher one for Go. */
export class RaceSound {
  private last: Sign | null = null;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
  }

  update() {
    const sign = isRacing() ? countdownSign(elapsed()) : tandemSign();
    if (sign === this.last) return;
    this.last = sign;
    if (sign) this.beep(sign === "Go" ? 880 : 440, sign === "Go" ? 0.35 : 0.12);
  }

  private beep(frequency: number, seconds: number) {
    const { context } = this, now = context.currentTime, note = context.createOscillator(), gain = context.createGain();
    note.type = "triangle";
    note.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(LEVEL, now + 0.008);
    gain.gain.setValueAtTime(LEVEL, now + seconds - 0.03);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    note.connect(gain).connect(this.output);
    note.start(now);
    note.stop(now + seconds + 0.01);
    note.onended = () => gain.disconnect();
  }
}
