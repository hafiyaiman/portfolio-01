import test from 'node:test';
import assert from 'node:assert/strict';

/** An AudioContext that keeps what was started and what was joined. */
const started = [];
const param = () => ({ value: 1, automationRate: 'a-rate', setTargetAtTime(value) { this.goal = value; }, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(value) { assert.ok(value > 0); }, cancelScheduledValues() {} });
const node = () => {
  const one = { joined: 0, connect(next) { this.joined++; return next; }, disconnect() { this.joined = 0; }, start() { started.push(this); }, stop(at) { this.stops = at; } };
  for (const name of ['gain', 'frequency', 'detune', 'Q', 'playbackRate', 'pan']) one[name] = param();
  return one;
};
const context = () => ({ state: 'running', currentTime: 1, sampleRate: 1000, createBuffer: (_, length) => ({ getChannelData: () => new Float32Array(length) }), ...Object.fromEntries(['Gain', 'BiquadFilter', 'Oscillator', 'BufferSource'].map(kind => [`create${kind}`, node])) });
const { PackSound } = await import('./PackSound.ts');
const { PACK_SOUNDS } = await import('./packCues.ts');

const WARNING = { flight: 1, pack: 'durian', by: 1, lands: 7500, share: 0 };
const cue = sound => ({ sound, loud: 1, felt: 0 });
const count = run => { started.length = 0; run(); return started.length; };

test('every sound is made, and every source ends by itself', () => {
  const sound = new PackSound(context(), node());
  for (const name of PACK_SOUNDS) {
    assert.ok(count(() => sound.hear([cue(name)], null, 5000)) > 0, name);
    assert.ok(started.every(({ stops }) => stops > 1 && stops < 5), name);
  }
});

test('each of the three packs warns with a sound of its own, once', () => {
  for (const pack of ['kabus', 'monyet', 'durian']) {
    const sound = new PackSound(context(), node()), warning = { ...WARNING, pack };
    assert.ok(count(() => sound.hear([], warning, 5000)) > 2, pack);
    assert.equal(count(() => sound.hear([], { ...warning, share: 0.5 }, 6000)), 0, `${pack} again`);
    assert.ok(count(() => sound.hear([], { ...warning, lands: 12_000 }, 11_000)) > 2, `${pack} after a pause`);
  }
});

test('a warning that is over falls silent, and a sleeping context keeps nothing for later', () => {
  const made = [], sleeping = context();
  const create = sleeping.createGain;
  sleeping.createGain = () => { const one = create(); made.push(one); return one; };
  const sound = new PackSound(sleeping, node());
  sound.hear([], WARNING, 5000);
  sound.hear([], null, 5500);
  assert.equal(made[0].gain.goal, 0, 'the target finished or left');
  sleeping.state = 'suspended';
  assert.equal(count(() => sound.hear([cue('thump')], WARNING, 5600)), 0);
  sleeping.state = 'running';
  assert.equal(count(() => sound.hear([], null, 5700)), 0);
});
