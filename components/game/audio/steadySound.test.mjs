import test from 'node:test';
import assert from 'node:assert/strict';

/** An AudioContext that counts the changes it is sent, since every one is work for the sound thread of a phone. */
let sent = 0;
class AudioNode {
  constructor(kind) { this.kind = kind; this.running = false; this.to = []; }
  connect(next) { this.to.push(next); return next; }
  disconnect() { this.to = []; } start(...args) { this.running = true; this.startedAt = args; } stop() { this.running = false; } setPeriodicWave() {}
}
globalThis.AudioNode = AudioNode;
const PARAMS = ['gain', 'frequency', 'detune', 'Q', 'delayTime', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release', 'pan'];
const param = () => ({ value: 1, automationRate: 'a-rate', setTargetAtTime(value) { sent++; this.value = value; }, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const buffer = () => ({ sampleRate: 10, length: 40, numberOfChannels: 1, getChannelData: () => new Float32Array(40) });
const made = [];
const node = kind => { const one = Object.assign(new AudioNode(kind), Object.fromEntries(PARAMS.map(name => [name, param()]))); made.push(one); return one; };
const context = () => ({
  currentTime: 0, state: 'running', sampleRate: 10, destination: node('destination'), createPeriodicWave: () => ({}), close: async () => {}, createBuffer: buffer, decodeAudioData: async () => buffer(),
  ...Object.fromEntries(['Gain', 'DynamicsCompressor', 'BiquadFilter', 'WaveShaper', 'Delay', 'Oscillator', 'BufferSource', 'StereoPanner'].map(kind => [`create${kind}`, () => node(kind)])),
});
const { VehicleSound } = await import('./VehicleSound.ts');
const { playEmoteCue } = await import('./EmoteSound.ts');
const state = (change = {}) => ({ paused: false, resetId: 1, softResetId: 1, throttle: 0.5, rpm: 4000, gear: 3, boost: 0.4, speed: 80, angle: 0, tireSlip: 0, braking: false, grounded: 4, ...change });

test('a sound that does not change costs nothing', () => {
  globalThis.fetch = async () => ({ ok: false });
  const sound = new VehicleSound(context());
  sound.update(state(), 0.8, false);
  sent = 0;
  sound.update(state(), 0.8, false);
  sound.setEngine(1); sound.setTires(1); sent = 0;
  sound.setEngine(1); sound.setTires(1);
  assert.equal(sent, 0);
  sound.update(state({ rpm: 4100 }), 0.8, false);
  assert.ok(sent > 0 && sound.firing.source.frequency.value === 4100 / 30, 'a change is heard');
});

test('emotes share one download and play their own slots through the stereo mix', async t => {
  const audio = context(), mixer = node('room-mix');
  audio.decodeAudioData = async () => ({ duration: 22 });
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  made.length = 0;
  await playEmoteCue(audio, mixer, 'tarik', 0, 0.6);
  await playEmoteCue({ ...audio, state: 'suspended' }, mixer, 'tarik', 1, 0);
  assert.equal(made.length, 0);
  assert.equal(fetch.mock.callCount(), 0);
  await playEmoteCue(audio, mixer, 'tarik', 0.5, 0.6);
  const [source, gain, panner] = made;
  assert.deepEqual(source.startedAt, [0, 4 * 2.2, 2.12]);
  assert.equal(panner.pan.value, 0.6);
  assert.deepEqual([source.to[0], gain.to[0], panner.to[0]], [gain, panner, mixer]);
  source.onended();
  assert.ok(made.every(node => node.to.length === 0));
  await playEmoteCue(audio, mixer, 'finish', 1, 0);
  assert.equal(made[3].startedAt[1], 9 * 2.2);
  assert.deepEqual(fetch.mock.calls[0].arguments, ['/emotes/pit-crew-voiced.mp3']);
  assert.equal(fetch.mock.callCount(), 1);
});

test('small changes add up, and silence is exact', () => {
  globalThis.fetch = async () => ({ ok: false });
  const sound = new VehicleSound(context());
  for (let rpm = 4000; rpm <= 5000; rpm += 0.5) sound.update(state({ rpm }), 0.8, false);
  assert.ok(Math.abs(sound.firing.source.frequency.value - 5000 / 30) < 0.5);
  sound.update(state(), 0.8, true);
  assert.equal(sound.master.gain.value, 0);
});

test('filters are worked out once per block instead of for every sample', () => {
  globalThis.fetch = async () => ({ ok: false });
  made.length = 0;
  new VehicleSound(context());
  const filters = made.filter(one => one.kind === 'BiquadFilter');
  assert.ok(filters.length > 5);
  for (const filter of filters) for (const name of ['frequency', 'Q', 'gain', 'detune']) assert.equal(filter[name].automationRate, 'k-rate');
});

test('the made-up tyre noises end once the recorded slide is there', async () => {
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  const sound = new VehicleSound(context());
  assert.ok(sound.tireTear.source.running);
  for (let i = 0; i < 20; i++) await new Promise(resolve => setTimeout(resolve));
  assert.ok(sound.tireLoop);
  for (const part of ['tireTear', 'tireScreech', 'tireSizzle', 'tireFlutterLFO']) assert.equal(sound[part].source.running, false, part);
  assert.ok(sound.tireRumble.source.running && sound.tireSlideLoop.source.running, 'the ones still heard go on');
  sound.update(state({ angle: 30, tireSlip: 0.8 }), 0.8, false);
  sound.dispose();
});
