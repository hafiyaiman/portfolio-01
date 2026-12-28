import { underRoof } from "../environment/roofs";
import { daylight } from "../graphics/nightLights";
import { wetUniforms } from "../graphics/wetRoad";
import { carBody } from "../physics/carBody";
import { thunderAt } from "../weather/lightning";
import { serverNow } from "../weather/useWeatherStore";
import { rainMix, thunderMix } from "./rainMix";
import { steadyFilter } from "./steadyFilter";

const SECONDS = 4, DROPS = 2600;
const GLIDE = 0.18;
/** Beside the engine, whose idling is loud. */
const LOUD = 1.9;
/** Thunder is the noise of the rain at this speed. */
const THUNDER_RATE = 0.4;

/** Noise with single drops in it, which begin anywhere and run on over the end of the loop. */
function rainLoop(context: BaseAudioContext) {
  const { sampleRate } = context, length = SECONDS * sampleRate, buffer = context.createBuffer(2, length, sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 0.3;
    for (let drop = 0; drop < DROPS; drop++) {
      const from = Math.floor(Math.random() * length), long = Math.floor(sampleRate * (0.001 + Math.random() * 0.004)), loud = Math.random() ** 3 * 0.9;
      for (let i = 0; i < long; i++) data[(from + i) % length] += (Math.random() * 2 - 1) * loud * (1 - i / long) ** 2;
    }
  }
  return buffer;
}

type Band = { filter: BiquadFilterNode; gain: GainNode };

/** Rain on the car, rain all round, and water under the tyres. Costs nothing while the weather is dry. */
export class WeatherSound {
  private context: AudioContext;
  private volume: GainNode;
  private playing: { source: AudioBufferSourceNode; patter: Band; roar: Band; tyres: Band; muffle: BiquadFilterNode } | null = null;
  private loop: AudioBuffer | null = null;
  private quietSince = 0;
  private thundered = 0;

  constructor(context: AudioContext, output: AudioNode) {
    this.context = context;
    this.volume = context.createGain();
    this.volume.connect(output);
  }

  update(speed: number, volume: number) {
    const at = carBody.current?.translation(), roof = at && underRoof(at.x, at.y, at.z) ? 1 : 0;
    const mix = rainMix({ rain: wetUniforms.uRain.value, wet: wetUniforms.uWet.value, speed: Math.abs(speed), roof }), { currentTime } = this.context;
    this.volume.gain.setTargetAtTime(LOUD * volume, currentTime, 0.03);
    if (daylight.storm > 0.05) this.thunder(daylight.storm, roof);
    if (mix.patter + mix.roar + mix.tyres > 0.001) this.quietSince = currentTime;
    else if (!this.playing) return;
    else if (currentTime - this.quietSince > 2) return this.stop();
    const { patter, roar, tyres, muffle } = (this.playing ??= this.start());
    for (const [band, level] of [[patter, mix.patter], [roar, mix.roar], [tyres, mix.tyres]] as const) band.gain.gain.setTargetAtTime(level, currentTime, GLIDE);
    muffle.frequency.setTargetAtTime(mix.cutoff, currentTime, GLIDE);
  }

  /** The noise of the rain, played slowly and dully, that swells and rolls away. */
  private thunder(storm: number, roof: number) {
    const clap = thunderAt(serverNow());
    if (!clap || clap.id === this.thundered) return;
    this.thundered = clap.id;
    // The clock of a sleeping sound stands still, and all its thunder would come at once.
    if (this.context.state !== "running") return;
    const { context } = this, { loud: heard, cutoff, seconds } = thunderMix(clap.far, storm, roof), from = context.currentTime + 0.02;
    // The filter leaves only this share of the noise's strength.
    const loud = heard / Math.sqrt(cutoff / (THUNDER_RATE * context.sampleRate / 2));
    const source = context.createBufferSource(), filter = steadyFilter(context), gain = context.createGain();
    source.buffer = this.loop ??= rainLoop(context);
    source.playbackRate.value = THUNDER_RATE;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, from);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.35, from + seconds);
    gain.gain.setValueAtTime(0, from);
    // Near thunder cracks, far thunder swells. Then it rolls between the hills.
    const swell = 0.03 + 0.07 * clap.far, rolls = 4;
    gain.gain.linearRampToValueAtTime(loud, from + swell);
    for (let roll = 1; roll <= rolls; roll++) {
      const at = from + swell + (seconds - swell) * roll / (rolls + 1), level = loud * (1 - roll / (rolls + 1)) ** 1.4;
      gain.gain.linearRampToValueAtTime(level * 0.45, at - 0.12 * seconds / rolls);
      gain.gain.linearRampToValueAtTime(level, at);
    }
    gain.gain.linearRampToValueAtTime(0, from + seconds);
    source.connect(filter).connect(gain).connect(this.volume);
    source.onended = () => { for (const node of [source, filter, gain]) node.disconnect(); };
    source.start(from, (clap.id % 7) * 0.5);
    source.stop(from + seconds + 0.05);
  }

  private band(source: AudioNode, output: AudioNode, type: BiquadFilterType, frequency: number, q: number): Band {
    const filter = steadyFilter(this.context), gain = this.context.createGain();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output);
    return { filter, gain };
  }

  private start() {
    const { context } = this, source = context.createBufferSource(), muffle = steadyFilter(context);
    source.buffer = this.loop ??= rainLoop(context);
    source.loop = true;
    muffle.type = "lowpass";
    muffle.frequency.value = 13_000;
    muffle.connect(this.volume);
    const patter = this.band(source, muffle, "highpass", 2200, 0.5), roar = this.band(source, muffle, "lowpass", 1100, 0.3), tyres = this.band(source, muffle, "bandpass", 3200, 0.6);
    source.start();
    return { source, patter, roar, tyres, muffle };
  }

  private stop() {
    if (!this.playing) return;
    const { source, muffle, ...bands } = this.playing;
    this.playing = null;
    source.stop();
    for (const node of [source, muffle, ...Object.values(bands).flatMap(({ filter, gain }) => [filter, gain])]) node.disconnect();
  }
}
