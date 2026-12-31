import { countdownSign, type Sign } from "../race/raceSteps.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { onRun, sinceGo, tandem } from "./tandemControl.ts";

/** Seconds between two scrapes while the doors rub. */
const RUB_EVERY = 0.13;

/** A knock and the scrape of metal when the doors touch. The beeps of the countdown are the ones of a race. */
export class TandemSound {
  private touches = tandem.nudge.touches;
  private rubbed = 0;
  private noise: AudioBuffer;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
    this.noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  update(paused: boolean) {
    const { nudge } = tandem, now = this.context.currentTime, fresh = nudge.touches !== this.touches;
    this.touches = nudge.touches;
    if (paused || !onRun()) return;
    if (fresh) {
      this.rubbed = now;
      this.scrape(0.22 + 0.3 * nudge.strength, 0.2, 1500);
      this.knock(0.3 + 0.4 * nudge.strength);
    } else if (nudge.touching && now - this.rubbed > RUB_EVERY && useGameStore.getState().speed > 12) {
      this.rubbed = now;
      this.scrape(0.1 + 0.12 * nudge.strength, 0.17, 2100 + Math.random() * 900);
    }
  }

  private scrape(level: number, seconds: number, pitch: number) {
    const { context } = this, now = context.currentTime, source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = this.noise;
    tone.type = "bandpass"; tone.frequency.value = pitch; tone.Q.value = 2.4;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(tone).connect(gain).connect(this.output);
    source.start(now, Math.random() * 0.25, seconds + 0.02);
    source.onended = () => { for (const node of [source, tone, gain]) node.disconnect(); };
  }

  private knock(level: number) {
    const { context } = this, now = context.currentTime, note = context.createOscillator(), gain = context.createGain();
    note.type = "sine";
    note.frequency.setValueAtTime(130, now);
    note.frequency.exponentialRampToValueAtTime(55, now + 0.12);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    note.connect(gain).connect(this.output);
    note.start(now);
    note.stop(now + 0.18);
    note.onended = () => { note.disconnect(); gain.disconnect(); };
  }
}

export const tandemSign = (): Sign | null => { const gone = sinceGo(); return onRun() && gone !== null ? countdownSign(gone) : null; };
