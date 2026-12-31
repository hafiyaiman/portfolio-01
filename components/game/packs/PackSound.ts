import { steadyFilter } from "../audio/steadyFilter.ts";
import { since } from "../multiplayer/serverClock.ts";
import type { Cue } from "./packCues.ts";
import { warningKey, type Warning } from "./warning.ts";

/** Beside the engine, which is loud. */
const LOUD = 0.9;
/** The two notes that every warning begins with, in Hz. */
const ALERT = [1175, 1568];
/** The notes that a lid of steel rings with, and how long each does. */
const STEEL = [[1870, 0.5, 0.3], [2630, 0.4, 0.22], [3910, 0.28, 0.14], [5230, 0.18, 0.08]];

type Shape = { type?: BiquadFilterType; from: number; to?: number; q?: number; seconds: number; loud: number; after?: number; /** Seconds in which it swells. */ swells?: number };

/** The sounds of the packs, made here like the game's others. Costs nothing without a pack race. */
export class PackSound {
  private context: BaseAudioContext;
  private output: AudioNode;
  private hiss: AudioBuffer | null = null;
  private warned = "";
  /** Everything of the warning that is heard, so that it can be cut short. */
  private alarm: GainNode | null = null;

  constructor(context: BaseAudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
  }

  /** Call each frame with what is new. */
  hear(cues: readonly Cue[], warning: Warning | null, now: number) {
    const key = warningKey(warning);
    if (key !== this.warned) {
      this.warned = key;
      this.hush();
      // A context that sleeps would keep every sound and play them all at once when it wakes.
      if (warning && this.context.state === "running") this.warn(warning.pack, Math.min(3, since(warning.lands, now) / 1000));
    }
    if (this.context.state === "running") for (const { sound, loud } of cues) this.play(sound, loud);
  }

  play(sound: Cue["sound"], loud = 1) {
    const out = this.bus(loud, 3);
    if (sound === "roll") this.roll(out, 0.7);
    else this[sound](out);
  }

  /** The alert, and then the pack itself coming nearer until it lands. */
  warn(pack: Warning["pack"], seconds: number) {
    const out = (this.alarm = this.bus(1, seconds + 1));
    for (const round of [0, 1]) ALERT.forEach((pitch, i) => {
      const after = round * 0.3 + i * 0.11;
      this.note(out, "triangle", pitch, pitch, 0.16, 0.6, after);
      this.note(out, "sine", pitch * 2, pitch * 2, 0.1, 0.18, after);
    });
    if (pack === "durian") this.roll(out, seconds);
    else if (pack === "kabus") this.wind(out, seconds);
    else for (let after = 0.1; after < seconds - 0.2; after += 0.5) this.chatter(out, after, 0.4 + 0.6 * after / seconds);
  }

  private hush() {
    this.alarm?.gain.setTargetAtTime(0, this.context.currentTime, 0.04);
    this.alarm = null;
  }

  /** One way out for all parts of a sound, which is taken away after so many seconds. */
  private bus(loud: number, seconds: number) {
    const { context } = this, gain = context.createGain(), end = context.createOscillator();
    gain.gain.value = LOUD * loud;
    gain.connect(this.output);
    // A silent note tells when, by the clock of the sound.
    end.onended = () => gain.disconnect();
    end.start(context.currentTime);
    end.stop(context.currentTime + Math.min(seconds, 3.9));
    return gain;
  }

  private lid(out: AudioNode) {
    for (const [pitch, seconds, loud] of STEEL) this.note(out, "sine", pitch, pitch * 0.995, seconds, loud);
    this.noise(out, { from: 4200, to: 2600, q: 1.2, seconds: 0.07, loud: 0.7 });
    // It falls beside the tin.
    for (const [pitch, seconds, loud] of STEEL.slice(0, 3)) this.note(out, "sine", pitch * 1.08, pitch * 1.08, seconds / 2, loud / 2, 0.13);
  }

  private umbrella(out: AudioNode) {
    this.noise(out, { from: 350, to: 1500, q: 0.7, seconds: 0.2, loud: 1.4, swells: 0.09 });
    this.note(out, "triangle", 190, 95, 0.14, 0.7, 0.13);
    this.noise(out, { from: 2600, q: 2, seconds: 0.04, loud: 0.9, after: 0.15 });
    for (const after of [0.22, 0.29, 0.38]) this.noise(out, { from: 900, to: 500, seconds: 0.07, loud: 0.4, after });
  }

  private whoosh(out: AudioNode) {
    this.noise(out, { from: 300, to: 3200, q: 0.9, seconds: 1.3, loud: 1.5, swells: 0.35 });
    this.note(out, "sawtooth", 110, 330, 0.7, 0.16);
  }

  private splash(out: AudioNode) {
    this.noise(out, { from: 2400, to: 700, q: 0.5, seconds: 0.55, loud: 1.4 });
    this.noise(out, { type: "lowpass", from: 420, seconds: 0.2, loud: 1.2 });
    for (let i = 0; i < 7; i++) {
      const pitch = 420 + 620 * Math.random();
      this.note(out, "sine", pitch, pitch * 1.9, 0.07, 0.3, 0.08 + i * 0.07 + 0.04 * Math.random());
    }
  }

  private mist(out: AudioNode) { this.wind(out, 1.4); }

  private wind(out: AudioNode, seconds: number) {
    this.noise(out, { from: 380, to: 1100, q: 1.6, seconds: seconds + 0.3, loud: 2.2, swells: seconds * 0.8 });
    this.noise(out, { from: 1900, to: 900, q: 5, seconds: seconds + 0.2, loud: 1.4, swells: seconds * 0.6 });
  }

  /** A monkey that scolds: short rough cries that rise and fall. */
  private chatter(out: AudioNode, after = 0, loud = 1) {
    [760, 980, 1120, 900].forEach((pitch, i) => {
      const at = after + i * 0.085;
      this.note(out, "sawtooth", pitch, pitch * 1.35, 0.075, 0.5 * loud, at);
      this.note(out, "square", pitch * 1.02, pitch * 1.3, 0.06, 0.2 * loud, at);
      this.noise(out, { from: 2300, q: 1.5, seconds: 0.05, loud: 0.9 * loud, after: at });
    });
  }

  /** A heavy fruit with spikes that rolls nearer over the asphalt, faster and faster. */
  private roll(out: AudioNode, seconds: number) {
    this.noise(out, { type: "lowpass", from: 260, to: 520, seconds: seconds + 0.15, loud: 2.6, swells: seconds * 0.95 });
    for (let after = 0, i = 0; after < seconds - 0.05; i++) {
      const near = after / seconds, loud = 0.25 + 0.75 * near;
      this.note(out, "triangle", i % 2 ? 150 : 175, 70, 0.07, 0.8 * loud, after);
      this.noise(out, { from: 1300, to: 600, seconds: 0.035, loud: 0.8 * loud, after });
      after += 0.17 - 0.09 * near;
    }
  }

  private thump(out: AudioNode) {
    this.note(out, "sine", 130, 36, 0.42, 1.1);
    this.note(out, "triangle", 260, 70, 0.12, 0.5);
    this.noise(out, { from: 1500, to: 350, q: 0.6, seconds: 0.2, loud: 1.2 });
    for (const after of [0.05, 0.11]) this.noise(out, { from: 3000, q: 1.5, seconds: 0.03, loud: 1, after });
  }

  private blocked(out: AudioNode) {
    this.note(out, "triangle", 230, 105, 0.22, 1.2);
    this.noise(out, { from: 800, to: 400, q: 0.7, seconds: 0.12, loud: 1.2 });
    this.note(out, "sine", 1320, 1320, 0.25, 0.22, 0.1);
  }

  private bump(out: AudioNode) {
    this.note(out, "sine", 105, 48, 0.2, 1.1);
    this.noise(out, { from: 1100, to: 420, q: 0.7, seconds: 0.11, loud: 1.1 });
    this.noise(out, { from: 2700, q: 2, seconds: 0.03, loud: 0.8, after: 0.02 });
  }

  private note(out: AudioNode, type: OscillatorType, from: number, to: number, seconds: number, loud: number, after = 0) {
    const { context } = this, at = context.currentTime + 0.01 + after, note = context.createOscillator(), gain = this.fall(out, at, seconds, loud);
    note.type = type;
    note.frequency.setValueAtTime(from, at);
    note.frequency.exponentialRampToValueAtTime(to, at + seconds);
    note.connect(gain);
    note.onended = () => gain.disconnect();
    note.start(at);
    note.stop(at + seconds + 0.02);
  }

  /** Noise around one pitch: water, wind, cloth and wood. */
  private noise(out: AudioNode, { type = "bandpass", from, to = from, q = 0.8, seconds, loud, after = 0, swells }: Shape) {
    const { context } = this, at = context.currentTime + 0.01 + after, source = context.createBufferSource(), filter = steadyFilter(context), gain = this.fall(out, at, seconds, loud, swells);
    source.buffer = this.hiss ??= this.makeHiss();
    source.loop = true;
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    source.connect(filter).connect(gain);
    source.onended = () => { filter.disconnect(); gain.disconnect(); };
    source.start(at, Math.random());
    source.stop(at + seconds + 0.02);
  }

  /** Loud at once or after it has swollen, then dying away. */
  private fall(out: AudioNode, at: number, seconds: number, loud: number, swells = 0.005) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + swells);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    gain.connect(out);
    return gain;
  }

  private makeHiss() {
    const { context } = this, length = Math.floor(2 * context.sampleRate), buffer = context.createBuffer(1, length, context.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
}
