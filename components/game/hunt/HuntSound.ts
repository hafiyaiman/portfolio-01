import { ENGINE, hear, HORN, loudness } from "../audio/hearing";
import { steadyFilter } from "../audio/steadyFilter";
import { listener } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { Vector3 } from "three";
import { hunt, useHuntStore, type HuntView } from "./huntControl";
import { HUNT } from "./hunter";
import { hunterPose } from "./hunterBody";

const scratch = new Vector3();
/** Three notes that do not belong together. */
const HORN_NOTES = [262, 281, 371];
/** The hum under everything: two notes that beat against each other, and one that rubs. High enough for the speaker of a phone. */
const BED_NOTES = [73.4, 77.1, 155.6];
/** Turns of an engine that waits. */
const IDLE = 21;
/** Beats of the heart that gives up: seconds after the crash, and how loud. */
const DYING = [[1.7, 0.7], [2.9, 0.5], [4.6, 0.3]];
/** The echo of a sound is about a third as loud as the sound. */
const ECHO = 0.006;
/** After the crash it stands there with its engine running. */
const STANDS_AFTER = 1.5;

/** Noise for wind, glass and metal, and the echo of a mountainside. */
function noise(context: BaseAudioContext, seconds: number, fades = false) {
  const buffer = context.createBuffer(1, Math.floor(seconds * context.sampleRate), context.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (fades ? (1 - i / data.length) ** 3 * ECHO : 1);
  return buffer;
}

/** Everything that is heard of a hunt. Costs nothing without one. */
export class HuntSound {
  private context: AudioContext;
  private output: AudioNode;
  private voice: ReturnType<HuntSound["start"]> | null = null;
  private hiss: AudioBuffer | null = null;
  private hall: AudioBuffer | null = null;
  private caughtAt = 0;
  private heardAt = 0;
  private dying = 0;
  private lampsOut = hunt.lampsOut;
  private pushed = hunt.pushed;
  private blackouts = hunt.blackouts;
  private knocks = hunt.knocks;
  private breaths = hunt.breaths;
  private beats = hunt.beats;
  private glared = false;
  private view: HuntView = "off";

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
  }

  update(paused: boolean) {
    const { view, saves } = useHuntStore.getState(), { currentTime: now } = this.context, before = this.view;
    this.view = view;
    // The time after a crash stands still in a pause.
    if (paused) this.caughtAt += now - this.heardAt;
    this.heardAt = now;
    if (view === "off") return this.stop();
    // A context that sleeps would keep every sound and play them all at once when it wakes.
    if (this.context.state !== "running") {
      this.lampsOut = hunt.lampsOut;
      this.pushed = hunt.pushed;
      this.blackouts = hunt.blackouts;
      this.knocks = hunt.knocks;
      this.breaths = hunt.breaths;
      this.beats = hunt.beats;
      return;
    }
    const { hunter, phantom, dread, hush } = hunt, voice = (this.voice ??= this.start()), glide = (param: AudioParam, value: number, time = 0.08) => param.setTargetAtTime(value, now, time);
    if (view === "caught" && before === "running") this.caught();
    if (hunt.blackouts !== this.blackouts) {
      // It takes the lamps with it, so they are not heard one by one.
      this.blackouts = hunt.blackouts;
      this.lampsOut = hunt.lampsOut;
      this.drop(110, 26, 0.9, 1.1);
      this.burst(2400, 0.35, 0.5);
    }
    if (hunt.knocks !== this.knocks) {
      this.knocks = hunt.knocks;
      this.knock(Math.random() < 0.5 ? -0.7 : 0.7);
    }
    if (hunt.breaths !== this.breaths) {
      this.breaths = hunt.breaths;
      this.breathe(Math.random() < 0.5 ? -0.85 : 0.85);
    }
    if (hunt.lampsOut !== this.lampsOut) {
      this.lampsOut = hunt.lampsOut;
      this.drop(150, 48, 0.22, 0.3);
      this.burst(5200, 0.07, 0.16);
    }
    if (hunt.pushed !== this.pushed) {
      this.pushed = hunt.pushed;
      this.drop(900, 70, 0.9, 0.3);
      this.burst(1500, 0.7, 0.22);
    }
    const running = !paused && view === "running", near = running ? (hunter?.shown ? hunter : phantom) : null;
    // Its lamps go on right in front of the player, or right behind.
    const glares = near !== null && near.lights === "high" && (near.way < 0 || near.phase === "mirror");
    if (glares && !this.glared && !saves.gentle) this.stab(near === phantom ? 0.85 : 1);
    if (!paused) this.glared = glares;

    const lunges = near?.phase === "lunge" || (near?.phase === "eyes" && near.lights === "high"), stands = !paused && view === "caught" && now - this.caughtAt > STANDS_AFTER;
    if (near) {
      const { distance, pan, pitch } = hear(listener, localCar.state.velocity, hunterPose, scratch), turns = (IDLE + 13 + near.speed * 1.5) * pitch;
      const loud = loudness(distance, { ...ENGINE, full: 16 });
      glide(voice.rough.frequency, turns);
      glide(voice.deep.frequency, turns * 0.503);
      glide(voice.belt.frequency, turns * 11.3);
      glide(voice.tone.frequency, (lunges ? 1100 : 380) / (1 + distance / 90));
      glide(voice.pan.pan, pan);
      glide(voice.gain.gain, (near.phase === "pass" ? 1.7 : lunges ? 1.2 : 0.75) * loud);
      glide(voice.squeal.gain, (lunges ? 0.07 : 0.028) * loud);
      glide(voice.horn.gain, "horn" in near && near.horn ? 0.42 * loudness(distance, HORN) : 0, 0.02);
    } else {
      if (stands) {
        glide(voice.rough.frequency, IDLE);
        glide(voice.deep.frequency, IDLE * 0.503);
        glide(voice.tone.frequency, 300);
        glide(voice.pan.pan, 0);
      }
      glide(voice.gain.gain, stands ? 0.45 : 0, stands ? 0.5 : 0.15);
      glide(voice.squeal.gain, 0, 0.1);
      glide(voice.horn.gain, 0, 0.05);
    }

    // One at a time, so that a new run cuts them short.
    if (!paused && view === "caught" && this.dying < DYING.length && now - this.caughtAt > DYING[this.dying][0]) this.beat(DYING[this.dying++][1]);

    // The hum grows on the way up, and stops when it is about to come.
    const way = 1 - hunt.left / (HUNT.to - HUNT.from), hums = running && !hush;
    glide(voice.bed.gain, hums ? 0.035 + 0.05 * way + 0.09 * dread : 0, hums ? 1.4 : 0.25);
    glide(voice.wind.gain, hums ? 0.05 + 0.05 * way : 0, hums ? 1.4 : 0.3);

    if (hunt.beats === this.beats) return;
    this.beats = hunt.beats;
    // A beat in the moment of the crash is not heard.
    if (running) this.beat(hunt.beat);
  }

  private beat(loud: number) {
    this.drop(64, 38, 0.16, 0.75 * loud);
    this.drop(56, 34, 0.18, 0.5 * loud, 0.17);
  }

  /** A fist on the roof, three times. */
  private knock(side: number) {
    for (const [after, loud] of [[0, 1.9], [0.21, 2.1], [0.5, 2.8]]) {
      this.drop(170, 58, 0.36, loud, after, "triangle", side);
      this.burst(620, 0.16, 0.8 * loud, after, side);
    }
  }

  /** Somebody breathes in and out, beside one ear. */
  private breathe(side: number) {
    const { context } = this, at = context.currentTime + 0.01, source = context.createBufferSource(), filter = steadyFilter(context), gain = context.createGain(), pan = context.createStereoPanner();
    source.buffer = this.hiss ??= noise(context, 2);
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(1500, at);
    filter.frequency.linearRampToValueAtTime(2300, at + 0.55);
    filter.frequency.setValueAtTime(1300, at + 0.65);
    filter.frequency.linearRampToValueAtTime(700, at + 1.5);
    gain.gain.setValueAtTime(0, at);
    for (const [after, loud] of [[0.45, 0.4], [0.6, 0.02], [0.8, 0.6], [1.5, 0]]) gain.gain.linearRampToValueAtTime(loud, at + after);
    pan.pan.value = side;
    source.connect(filter).connect(gain).connect(pan).connect(this.output);
    source.onended = () => { for (const node of [filter, gain, pan]) node.disconnect(); };
    source.start(at, Math.random());
    source.stop(at + 1.55);
  }

  /** A note that falls from one pitch to another and dies away. */
  private drop(from: number, to: number, seconds: number, loud: number, after = 0, type: OscillatorType = "triangle", side = 0) {
    const { context } = this, at = context.currentTime + 0.01 + after, note = context.createOscillator(), gain = this.fall(at, seconds, loud, side);
    note.type = type;
    note.frequency.setValueAtTime(from, at);
    note.frequency.exponentialRampToValueAtTime(to, at + seconds);
    note.connect(gain);
    note.onended = () => gain.disconnect();
    note.start(at);
    note.stop(at + seconds + 0.02);
  }

  /** Noise around one pitch: glass, metal, air. */
  private burst(around: number, seconds: number, loud: number, after = 0, side = 0) {
    const { context } = this, at = context.currentTime + 0.01 + after, source = context.createBufferSource(), filter = steadyFilter(context), gain = this.fall(at, seconds, loud, side);
    source.buffer = this.hiss ??= noise(context, 2);
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(around, at);
    filter.frequency.exponentialRampToValueAtTime(around * 0.3, at + seconds);
    source.connect(filter).connect(gain);
    source.onended = () => { filter.disconnect(); gain.disconnect(); };
    source.start(at, Math.random());
    source.stop(at + seconds + 0.02);
  }

  /** Loud at once, then dying away, with the echo of the mountain. */
  private fall(at: number, seconds: number, loud: number, side: number) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    if (side) {
      const pan = this.context.createStereoPanner();
      pan.pan.value = side;
      gain.connect(pan).connect(this.output);
    } else gain.connect(this.output);
    if (this.voice) gain.connect(this.voice.echo);
    return gain;
  }

  /** Strings that shriek. */
  private stab(loud: number) {
    for (const from of [740, 784, 1109, 1175]) this.drop(from, from * 0.94, 1.2, 0.17 * loud, 0, "sawtooth");
    this.drop(98, 41, 1, 0.9 * loud);
  }

  /** Metal, then nothing, then a heart that gives up while the car stands there. */
  private caught() {
    this.caughtAt = this.context.currentTime;
    this.drop(520, 28, 1.1, 0.8);
    this.drop(551, 31, 1.2, 0.8);
    this.drop(90, 24, 1.3, 0.8);
    this.burst(3400, 0.9, 1.3);
    this.burst(900, 0.5, 1.2, 0.09);
    this.dying = 0;
  }

  private start() {
    const { context } = this, gainAt = (value: number) => { const gain = context.createGain(); gain.gain.value = value; return gain; };
    const pan = context.createStereoPanner(), tone = steadyFilter(context), shriek = steadyFilter(context), air = steadyFilter(context), echo = context.createConvolver();
    const gain = gainAt(0), horn = gainAt(0), squeal = gainAt(0), bed = gainAt(0), wind = gainAt(0), uneven = gainAt(1), limp = gainAt(0.28), gusts = gainAt(140);
    const notes: (OscillatorNode | AudioBufferSourceNode)[] = [];
    const note = (type: OscillatorType, frequency: number, to: AudioNode | AudioParam) => {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      if (to instanceof AudioParam) oscillator.connect(to); else oscillator.connect(to);
      oscillator.start();
      notes.push(oscillator);
      return oscillator;
    };
    echo.normalize = false;
    echo.buffer = this.hall ??= noise(context, 1.4, true);
    echo.connect(this.output);
    tone.type = "lowpass";
    tone.frequency.value = 300;
    // An old engine that misses a beat, and a belt that slips.
    limp.connect(uneven.gain);
    note("sine", 3.7, limp);
    tone.connect(uneven).connect(gain).connect(pan);
    shriek.type = "bandpass";
    shriek.frequency.value = 2300;
    shriek.Q.value = 3;
    shriek.connect(squeal).connect(pan);
    horn.connect(pan).connect(this.output);
    horn.connect(echo);
    for (const [i, frequency] of BED_NOTES.entries()) note(i === 2 ? "sine" : "triangle", frequency, bed);
    bed.connect(this.output);
    const blow = context.createBufferSource();
    blow.buffer = this.hiss ??= noise(context, 2);
    blow.loop = true;
    air.type = "bandpass";
    air.frequency.value = 420;
    air.Q.value = 2.2;
    gusts.connect(air.frequency);
    note("sine", 0.13, gusts);
    blow.connect(air).connect(wind).connect(this.output);
    blow.start();
    notes.push(blow);
    for (const frequency of HORN_NOTES) note("sawtooth", frequency, horn);
    return { rough: note("sawtooth", 34, tone), deep: note("square", 17, tone), belt: note("sawtooth", 380, shriek), tone, gain, horn, squeal, bed, wind, pan, echo, notes, nodes: [tone, shriek, air, echo, gain, horn, squeal, bed, wind, uneven, limp, gusts, pan] };
  }

  private stop() {
    if (!this.voice) return;
    const { notes, nodes, gain, horn, squeal, bed, wind } = this.voice, { currentTime: now } = this.context;
    this.voice = null;
    this.glared = false;
    // Fades first, because a sound that is cut clicks.
    for (const { gain: loud } of [gain, horn, squeal, bed, wind]) loud.setTargetAtTime(0, now, 0.05);
    notes[0].onended = () => { for (const node of [...notes, ...nodes]) node.disconnect(); };
    for (const note of notes) note.stop(now + 1.5);
  }
}
