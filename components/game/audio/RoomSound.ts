import { Vector3 } from "three";
import { CARS } from "../garage/cars";
import type { CarId } from "../garage/catalog";
import { buildOf, listener, net, remotes, serverClock, type Remote } from "../multiplayer/connection";
import type { EmoteId } from "../multiplayer/emotes";
import { localCar } from "../multiplayer/localCar";
import { useGameStore } from "../stores/useGameStore";
import { nearest } from "../multiplayer/remoteView";
import { since } from "../multiplayer/serverClock";
import { playEmoteCue } from "./EmoteSound";
import { sirenPitch } from "./siren";
import { steadyFilter } from "./steadyFilter";
import { ENGINE, hear, HORN, loudness, MOST_ENGINES, slideNoise } from "./hearing";

/** Two notes in Hz, as a real pair of horns. One pair per kind of car, to tell them apart. */
const NOTES: Record<CarId, [number, number]> = { s15: [415, 523], s70: [349, 440], saga: [370, 466], x50: [330, 415], axia: [494, 622], myvi: [440, 554], civic: [392, 494], satria: [466, 587] };
const HORN_LEVEL = 0.6, SIREN_LEVEL = 0.5, ENGINE_LEVEL = 0.9, TIRE_LEVEL = 0.9;
/** A horn must not hang on after the connection stalls. */
const HORN_SILENT_AFTER = 1200;
const FADE = 0.25;

const side = new Vector3(), scratch = new Vector3();
const EMOTE_RANGE = { full: 9, range: 65 };

function glide(context: BaseAudioContext, param: AudioParam, value: number, time = 0.06) {
  param.setTargetAtTime(value, context.currentTime, time);
}

/** Costs nothing while it is quiet: the notes exist only as long as they sound. */
class Horn {
  private playing: { notes: OscillatorNode[]; gain: GainNode; tone: BiquadFilterNode } | null = null;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
  }

  play(on: boolean, car: CarId, volume = 1, pitch = 1, distance = 0) {
    if (!on) return this.stop();
    const { context } = this;
    if (!this.playing) {
      const tone = steadyFilter(context), gain = context.createGain();
      tone.type = "lowpass";
      tone.frequency.value = 3400 / (1 + distance / 150);
      gain.gain.value = 0;
      tone.connect(gain).connect(this.output);
      const notes = NOTES[car].map(frequency => {
        const note = context.createOscillator();
        note.type = "sawtooth";
        note.frequency.value = frequency * pitch;
        note.connect(tone);
        note.start();
        return note;
      });
      this.playing = { notes, gain, tone };
    }
    const { notes, gain, tone } = this.playing;
    notes.forEach((note, i) => glide(context, note.frequency, NOTES[car][i] * pitch, 0.05));
    glide(context, tone.frequency, 3400 / (1 + distance / 150));
    glide(context, gain.gain, HORN_LEVEL * volume, 0.012);
  }

  stop() {
    if (!this.playing) return;
    const { notes, gain, tone } = this.playing, { context } = this;
    this.playing = null;
    glide(context, gain.gain, 0, 0.03);
    notes[0].onended = () => { for (const node of [...notes, tone, gain]) node.disconnect(); };
    for (const note of notes) note.stop(context.currentTime + FADE);
  }
}

/** Costs nothing while it is quiet, like the horn. */
class SirenSound {
  private playing: { note: OscillatorNode; gain: GainNode; tone: BiquadFilterNode; since: number } | null = null;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
  }

  play(on: boolean, volume = 1, pitch = 1, distance = 0) {
    if (!on) return this.stop();
    const { context } = this;
    if (!this.playing) {
      const note = context.createOscillator(), tone = steadyFilter(context), gain = context.createGain();
      note.type = "triangle";
      note.frequency.value = sirenPitch(0) * pitch;
      // The narrow voice of a horn loudspeaker.
      tone.type = "bandpass";
      tone.frequency.value = 1500;
      tone.Q.value = 0.8;
      gain.gain.value = 0;
      note.connect(tone).connect(gain).connect(this.output);
      note.start();
      this.playing = { note, gain, tone, since: context.currentTime };
    }
    const { note, gain, tone, since } = this.playing;
    glide(context, note.frequency, sirenPitch(context.currentTime - since) * pitch, 0.012);
    glide(context, tone.frequency, 1500 / (1 + distance / 300));
    glide(context, gain.gain, SIREN_LEVEL * volume, 0.03);
  }

  stop() {
    if (!this.playing) return;
    const { note, gain, tone } = this.playing, { context } = this;
    this.playing = null;
    glide(context, gain.gain, 0, 0.05);
    note.onended = () => { for (const node of [note, tone, gain]) node.disconnect(); };
    note.stop(context.currentTime + FADE);
  }
}

type Engine = { firing: OscillatorNode; tone: BiquadFilterNode; gain: GainNode; tire: { source: AudioBufferSourceNode; gain: GainNode } | null };

/** One friend's car. */
class FriendVoice {
  readonly remote: Remote;
  private context: AudioContext;
  private pan: StereoPannerNode;
  private horn: Horn;
  private siren: SirenSound;
  private engine: Engine | null = null;

  constructor(context: AudioContext, output: AudioNode, remote: Remote) {
    this.context = context;
    this.remote = remote;
    this.pan = context.createStereoPanner();
    this.pan.connect(output);
    this.horn = new Horn(context, this.pan);
    this.siren = new SirenSound(context, this.pan);
  }

  update(wave: PeriodicWave, tireLoop: AudioBuffer | undefined, engineOn: boolean, hornOn: boolean, sirenOn: boolean) {
    const { context, remote: { track, pose, player } } = this, state = track.latest!;
    const id = buildOf(player)?.car ?? "s15", { quiet, spec, engine: { cylinders } } = CARS[id];
    const { distance, pan, pitch } = hear(listener, localCar.state.velocity, pose, scratch);
    glide(context, this.pan.pan, pan);
    this.horn.play(hornOn && distance < HORN.range, id, loudness(distance, HORN), pitch, distance);
    this.siren.play(sirenOn && distance < HORN.range, loudness(distance, HORN), pitch, distance);

    if (!engineOn) return this.stopEngine();
    const engine = (this.engine ??= this.startEngine(wave, state.rpm)), near = loudness(distance, ENGINE);
    const { rpm, throttle } = state, revs = Math.min(1, rpm / 7600);
    glide(context, engine.firing.frequency, Math.max(850, rpm) / 120 * cylinders * pitch);
    glide(context, engine.tone.frequency, (320 + revs * 380 + throttle ** 0.75 * (quiet ? 900 : 2400)) / (1 + distance / 90));
    glide(context, engine.gain.gain, ENGINE_LEVEL * near * (0.28 + revs * 0.22 + throttle * 0.5) * (quiet ? 0.6 : 1));

    side.set(1, 0, 0).applyQuaternion(pose.rotation);
    const sideways = pose.velocity.dot(side), forward = pose.velocity.dot(side.set(0, 0, 1).applyQuaternion(pose.rotation));
    const wheelsDown = [1, 2, 4, 8].filter(bit => state.contacts & bit).length;
    const noise = slideNoise(sideways, state.rearOmega * spec.radius - forward, wheelsDown);
    if (noise && !engine.tire && tireLoop) {
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = tireLoop;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain).connect(this.pan);
      source.start(0, Math.random() * tireLoop.duration);
      engine.tire = { source, gain };
    }
    if (engine.tire) {
      glide(context, engine.tire.gain.gain, TIRE_LEVEL * near * noise, 0.05);
      glide(context, engine.tire.source.playbackRate, pitch);
    }
  }

  private startEngine(wave: PeriodicWave, rpm: number): Engine {
    const { context } = this, firing = context.createOscillator(), tone = steadyFilter(context), gain = context.createGain();
    firing.setPeriodicWave(wave);
    firing.frequency.value = Math.max(850, rpm) / 30;
    tone.type = "lowpass";
    tone.frequency.value = 400;
    gain.gain.value = 0;
    firing.connect(tone).connect(gain).connect(this.pan);
    firing.start();
    return { firing, tone, gain, tire: null };
  }

  private stopEngine() {
    if (!this.engine) return;
    const { context } = this, { firing, tone, gain, tire } = this.engine, end = context.currentTime + FADE;
    this.engine = null;
    for (const fading of [gain, tire?.gain]) if (fading) glide(context, fading.gain, 0, 0.05);
    firing.onended = () => { for (const node of [firing, tone, gain, tire?.source, tire?.gain]) node?.disconnect(); };
    // The tire first, so that it has ended when everything is taken apart.
    tire?.source.stop(end);
    firing.stop(end);
  }

  dispose() {
    this.horn.stop();
    this.siren.stop();
    this.stopEngine();
    setTimeout(() => this.pan.disconnect(), FADE * 2000);
  }
}

/** The player's own horn, and the horns, engines and tires of friends around the camera. Ends with its AudioContext. */
export class RoomSound {
  private context: AudioContext;
  private output: AudioNode;
  private own: Horn;
  private ownSiren: SirenSound;
  private wave: PeriodicWave;
  private voices = new Map<number, FriendVoice>();

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
    this.own = new Horn(context, output);
    this.ownSiren = new SirenSound(context, output);
    const harmonics = new Float32Array([0, 1, 0.82, 0.32, 0.16, 0.08, 0.12, 0.05, 0.07, 0.03, 0.05, 0.02, 0.03]);
    this.wave = context.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
  }

  emote(id: EmoteId, slot: number, ownSlot: number | null, friends: boolean) {
    if (slot === ownSlot) {
      void playEmoteCue(this.context, this.output, id, 1, 0);
      return;
    }
    const remote = remotes.get(slot);
    if (!friends || !remote?.drawn) return;
    const { distance, pan } = hear(listener, localCar.state.velocity, remote.pose, scratch);
    void playEmoteCue(this.context, this.output, id, loudness(distance, EMOTE_RANGE), pan);
  }

  update(ownCar: CarId, friends: boolean, tireLoop: AudioBuffer | undefined) {
    this.own.play(localCar.state.horn, ownCar);
    this.ownSiren.play(localCar.state.siren === 2 && !useGameStore.getState().paused);

    const now = serverClock.now(net.now()), near: [number, number][] = [], audible = new Set<number>();
    if (friends) for (const [slot, { track, pose }] of remotes) {
      // Its place is known after the first drawn frame.
      if (track.latest?.status !== "driving" || !track.onRoad(now) || !pose.position.lengthSq()) continue;
      const distance = pose.position.distanceTo(listener.position);
      if (distance > HORN.range) continue;
      audible.add(slot);
      if (distance < ENGINE.range) near.push([slot, distance]);
    }
    for (const [slot, voice] of this.voices) if (!audible.has(slot) || remotes.get(slot) !== voice.remote) {
      voice.dispose();
      this.voices.delete(slot);
    }
    const engines = nearest(near, MOST_ENGINES);
    for (const slot of audible) {
      const remote = remotes.get(slot)!, state = remote.track.latest!;
      let voice = this.voices.get(slot);
      if (!voice) this.voices.set(slot, (voice = new FriendVoice(this.context, this.output, remote)));
      voice.update(this.wave, tireLoop, engines.has(slot), state.horn && since(now, state.time) < HORN_SILENT_AFTER, state.siren === 2 && since(now, state.time) < HORN_SILENT_AFTER);
    }
  }
}
