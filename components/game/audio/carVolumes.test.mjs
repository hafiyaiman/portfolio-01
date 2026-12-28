import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.fetch = async () => ({ ok: false });

/** Enough of an AudioContext to follow where every sound goes. */
class AudioNode {
  constructor(kind) { this.kind = kind; this.to = []; }
  connect(next) { this.to.push(next); return next; }
  disconnect() {} start() {} stop() {} setPeriodicWave() {}
}
globalThis.AudioNode = AudioNode;
const PARAMS = ['gain', 'frequency', 'detune', 'Q', 'delayTime', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release'];
const param = () => ({ value: 1, setTargetAtTime(value) { this.value = value; }, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const node = kind => Object.assign(new AudioNode(kind), Object.fromEntries(PARAMS.map(name => [name, param()])));
const context = () => ({
  currentTime: 0, sampleRate: 10, destination: node('destination'), createPeriodicWave: () => ({}), close: async () => {},
  createBuffer: () => ({ getChannelData: () => new Float32Array(40) }),
  ...Object.fromEntries(['Gain', 'DynamicsCompressor', 'BiquadFilter', 'WaveShaper', 'Delay', 'Oscillator', 'BufferSource'].map(kind => [`create${kind}`, () => node(kind)])),
});
const { VehicleSound } = await import('./VehicleSound.ts');
const { loadCarVolumes, useAudioStore } = await import('./useAudioStore.ts');

const reaches = (from, end, without) => from !== without && (from === end || (from.to ?? []).some(next => reaches(next, end, without)));

test('the engine volume holds the engine, the turbo and the exhaust, and nothing else', () => {
  const ctx = context(), sound = new VehicleSound(ctx), { engineOut } = sound, end = ctx.destination;
  for (const part of ['engineBus', 'flutterBus']) {
    assert.ok(reaches(sound[part], end), part);
    assert.ok(!reaches(sound[part], end, engineOut), `${part} goes round it`);
  }
  for (const part of ['firing', 'sub', 'mechanical', 'turboWhistle', 'turboWhistle2', 'intakeWhoosh']) assert.ok(!reaches(sound[part].source, end, engineOut), part);
  // Friends, horns and the race join at the output.
  for (const part of [sound.tireBus, sound.output]) assert.ok(reaches(part, end, engineOut));
  assert.equal(engineOut.gain.value, 1, 'as it always was until somebody changes it');
  sound.setEngine(0.3);
  assert.equal(engineOut.gain.value, 0.3);
});

test('the tyre volume holds every sound of the own tyres, and nothing else', () => {
  const ctx = context(), sound = new VehicleSound(ctx), { tireBus } = sound, end = ctx.destination;
  for (const part of ['tireRumble', 'tireTear', 'tireScreech', 'tireSizzle']) {
    assert.ok(reaches(sound[part].source, end), part);
    assert.ok(!reaches(sound[part].source, end, tireBus), `${part} goes round it`);
  }
  for (const part of [sound.engineOut, sound.output]) assert.ok(reaches(part, end, tireBus));
  assert.equal(tireBus.gain.value, 1);
  sound.setTires(0.2);
  assert.deepEqual([tireBus.gain.value, sound.engineOut.gain.value], [0.2, 1]);
});

test('the tyre volume is remembered beside the engine volume', () => {
  const { setEngine, setTires } = useAudioStore.getState();
  assert.equal(useAudioStore.getState().tires, 1);
  setEngine(0.7); setTires(0.2);
  useAudioStore.setState({ engine: 1, tires: 1 });
  loadCarVolumes();
  assert.deepEqual([useAudioStore.getState().engine, useAudioStore.getState().tires], [0.7, 0.2]);
  stored.clear(); useAudioStore.setState({ engine: 1, tires: 1 });
});

test('the volume of rain and thunder is remembered, and no louder than full', () => {
  assert.equal(useAudioStore.getState().weather, 1);
  useAudioStore.getState().setWeather(0.3);
  assert.equal(stored.get('genting_drift_rain'), '0.3');
  useAudioStore.setState({ weather: 1 });
  loadCarVolumes();
  assert.equal(useAudioStore.getState().weather, 0.3);
  useAudioStore.getState().setWeather(1.4);
  assert.equal(useAudioStore.getState().weather, 1);
  stored.clear();
});

test('the engine volume is remembered, and nonsense is not', () => {
  assert.equal(useAudioStore.getState().engine, 1);
  useAudioStore.getState().setEngine(0.4);
  useAudioStore.setState({ engine: 1 });
  loadCarVolumes();
  assert.equal(useAudioStore.getState().engine, 0.4);
  for (const text of ['loud', '7', '', '-1']) {
    stored.set('genting_drift_engine', text);
    useAudioStore.setState({ engine: 1 });
    loadCarVolumes();
    assert.equal(useAudioStore.getState().engine, 1, text);
  }
  useAudioStore.getState().setEngine(-0.05);
  assert.equal(useAudioStore.getState().engine, 0);
});
