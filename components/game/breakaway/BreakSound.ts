import { breakaway } from "./breakControl.ts";

/** The bang and the tearing metal of a divider that breaks, made like the scrapes of TandemSound. */
export class BreakSound {
  private heard = breakaway.count;
  private noise: AudioBuffer;
  private context: AudioContext;
  private output: AudioNode;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.output = output;
    this.noise = context.createBuffer(1, Math.ceil(context.sampleRate * 1.5), context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  update(paused: boolean) {
    if (breakaway.count === this.heard) return;
    this.heard = breakaway.count;
    if (paused) return;
    this.bang();
    this.tear(0.5, 0, 0.5, "lowpass", 900, 0.7);
    this.tear(0.3, 0.02, 0.85, "bandpass", 1700, 3);
    // Loose parts ring as they land.
    for (let i = 0; i < 5; i++) this.tear(0.14 - i * 0.02, 0.25 + i * 0.16 + Math.random() * 0.1, 0.16, "bandpass", 2300 + Math.random() * 1800, 9);
  }

  private tear(level: number, wait: number, seconds: number, type: BiquadFilterType, pitch: number, narrow: number) {
    const { context } = this, start = context.currentTime + wait, source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = this.noise;
    tone.type = type; tone.Q.value = narrow;
    tone.frequency.setValueAtTime(pitch, start);
    tone.frequency.exponentialRampToValueAtTime(pitch * 0.55, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    source.connect(tone).connect(gain).connect(this.output);
    source.start(start, Math.random() * 0.4, seconds + 0.02);
    source.onended = () => { for (const node of [source, tone, gain]) node.disconnect(); };
  }

  private bang() {
    const { context } = this, now = context.currentTime, note = context.createOscillator(), gain = context.createGain();
    note.type = "sine";
    note.frequency.setValueAtTime(105, now);
    note.frequency.exponentialRampToValueAtTime(34, now + 0.3);
    gain.gain.setValueAtTime(0.85, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    note.connect(gain).connect(this.output);
    note.start(now);
    note.stop(now + 0.45);
    note.onended = () => { note.disconnect(); gain.disconnect(); };
  }
}
