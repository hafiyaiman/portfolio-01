import { flashes } from "./awasControl.ts";

/** The shutter of an AWAS camera: two dry clicks and the whine of the flash as it loads again. */
export class AwasSound {
  private heard = flashes.count;
  private noise: AudioBuffer;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
    this.noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.1), context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  update(paused: boolean) {
    if (flashes.count === this.heard) return;
    this.heard = flashes.count;
    if (paused) return;
    this.click(0, 3200);
    this.click(0.09, 2100);
    this.whine();
  }

  private click(wait: number, pitch: number) {
    const { context } = this, start = context.currentTime + wait, source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = this.noise;
    tone.type = "bandpass"; tone.frequency.value = pitch; tone.Q.value = 1.4;
    gain.gain.setValueAtTime(0.9, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
    source.connect(tone).connect(gain).connect(this.output);
    source.start(start, 0, 0.06);
    source.onended = () => { for (const node of [source, tone, gain]) node.disconnect(); };
  }

  private whine() {
    const { context } = this, start = context.currentTime + 0.16, note = context.createOscillator(), gain = context.createGain();
    note.type = "sine";
    note.frequency.setValueAtTime(1800, start);
    note.frequency.exponentialRampToValueAtTime(5200, start + 0.7);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.035, start + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.75);
    note.connect(gain).connect(this.output);
    note.start(start);
    note.stop(start + 0.8);
    note.onended = () => { note.disconnect(); gain.disconnect(); };
  }
}
