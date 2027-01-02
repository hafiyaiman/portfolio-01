import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { decodeState, encodeState } from './protocol.ts';
import { RemoteTrack } from './remoteTrack.ts';

const UP = new Vector3(0, 1, 0);
const pose = () => ({ position: new Vector3(), rotation: new Quaternion(), velocity: new Vector3(), spin: new Vector3() });
const packet = (change = {}) => ({
  slot: 1, status: 'driving', braking: false, reversing: false, handbrake: false, horn: false, highBeam: false, lightsOff: false, teleport: 0, time: 0,
  position: [0, 0, 0], rotation: [0, 0, 0, 1], velocity: [0, 0, 0], spin: [0, 0, 0],
  steer: 0, contacts: 15, rpm: 3000, throttle: 0, rearOmega: 0, routeDistance: 100, ...change,
});
const wire = state => decodeState(encodeState(state));
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Drives `path(ms)` through 15 Hz packets and compares each drawn frame with the truth. */
function drive(path, { distance, late = 0, stallAt = Infinity, base = 0, traffic = false, hz = 15, sendSpin = true }) {
  const track = new RemoteTrack(traffic), out = pose(), arriving = [];
  for (let t = 0, last = 0; t < 8000; t += 1000 / hz) {
    const time = Math.round(t), { position, yaw, velocity, spin } = path(time), stalled = t >= stallAt && t < stallAt + 200;
    last = Math.max(last, stalled ? stallAt + 260 : t + 60 + random() * 30);
    arriving.push([last, wire(packet({
      time: (base + time) % 2 ** 32, position: position.toArray(), velocity: velocity.toArray(), spin: [0, sendSpin ? spin : 0, 0],
      rotation: new Quaternion().setFromAxisAngle(UP, yaw).toArray(),
    }))]);
  }
  let error = 0, step = 0, turn = 0;
  const before = { drawn: null, real: null };
  for (let t = 0; t < 7800; t += 1000 / 144) {
    while (arriving.length && arriving[0][0] <= t) track.push(arriving.shift()[1]);
    if (!track.sample((base + t) % 2 ** 32, distance, 1 / 144, out) || t < 1500) continue;
    const real = path(t - late), drawn = out.position.clone();
    error = Math.max(error, drawn.distanceTo(real.position));
    turn = Math.max(turn, out.rotation.angleTo(new Quaternion().setFromAxisAngle(UP, real.yaw)) * 180 / Math.PI);
    if (before.drawn) step = Math.max(step, Math.abs(drawn.distanceTo(before.drawn) - real.position.distanceTo(before.real)));
    before.drawn = drawn; before.real = real.position;
  }
  return { error, step, turn };
}
const circle = ms => {
  const a = ms / 1000 * 0.5;
  return { position: new Vector3(40 * Math.sin(a), 0, 40 * Math.cos(a)), velocity: new Vector3(20 * Math.cos(a), 0, -20 * Math.sin(a)), yaw: a + Math.PI / 2, spin: 0.5 };
};
// Yaw rate swings between +2 and -2 rad/s in 0.6 s while the path bends the other way.
const flick = ms => {
  const s = ms / 1000, w = Math.PI / 0.6, bend = 5;
  return { position: new Vector3(-bend / w ** 2 * Math.sin(w * s), 0, 20 * s), velocity: new Vector3(-bend / w * Math.cos(w * s), 0, 20), yaw: 2 / w * Math.sin(w * s), spin: 2 * Math.cos(w * s) };
};

test('a close car is drawn where it is now', () => {
  const { error, step } = drive(circle, { distance: 10 });
  assert.ok(error < 0.05, `off by ${error}`);
  assert.ok(step < 0.005, `step off by ${step}`);
});

test('AI police keep turning between room snapshots that do not report spin', () => {
  const options = { distance: 10, hz: 10, sendSpin: false };
  const baseline = drive(circle, options), corrected = drive(circle, { ...options, traffic: true });
  assert.ok(baseline.turn > 2, `the original tracker lags by ${baseline.turn}°`);
  assert.ok(corrected.turn < 0.15, `the traffic tracker lags by ${corrected.turn}°`);
  assert.ok(corrected.step < 0.015, `per-frame position error ${corrected.step} m`);
});

test('a far car is drawn 150 ms late', () => {
  const { error, step } = drive(circle, { distance: 100, late: 150 });
  assert.ok(error < 0.05, `off by ${error}`);
  assert.ok(step < 0.005, `step off by ${step}`);
});

test('a 200 ms stall does not show', () => {
  const { error, step } = drive(circle, { distance: 10, stallAt: 4000 });
  assert.ok(error < 0.35, `off by ${error}`);
  assert.ok(step < 0.05, `step off by ${step}`);
});

test('a flick stays close', () => {
  const { error, step, turn } = drive(flick, { distance: 10 });
  assert.ok(error < 0.2, `off by ${error}`);
  assert.ok(step < 0.02, `step off by ${step}`);
  assert.ok(turn < 10, `turned ${turn}`);
});

test('the time wrap causes no jump', () => {
  const { error, step } = drive(circle, { distance: 10, base: 2 ** 32 - 4000 });
  assert.ok(error < 0.05 && step < 0.005, `${error} ${step}`);
});

test('a teleport is never drawn half way', () => {
  const track = new RemoteTrack(), out = pose();
  track.push(packet({ time: 1000, velocity: [0, 0, 20] }));
  assert.ok(track.sample(1050, 10, 0.016, out));
  assert.equal(track.jumps, 0);
  track.push(packet({ time: 1067, teleport: 1, position: [500, 0, 0] }));
  for (let t = 1070; t < 1400; t += 7) {
    assert.ok(track.sample(t, 10, 0.007, out));
    assert.ok(out.position.distanceTo(new Vector3(500, 0, 0)) < 0.01);
  }
  assert.equal(track.jumps, 1);
});

test('a silent car stops, then disappears', () => {
  const track = new RemoteTrack(), out = pose();
  track.push(packet({ time: 1000, velocity: [0, 0, 20] }));
  for (let t = 1000; t < 4000; t += 10) assert.ok(track.sample(t, 10, 0.01, out));
  assert.ok(out.position.z <= 8.001, `${out.position.z}`);
  assert.equal(out.velocity.length(), 0, 'and is not still smoking');
  assert.equal(track.sample(4100, 10, 0.01, out), false);
});

test('a paused car stays, others vanish', () => {
  const track = new RemoteTrack(), out = pose();
  track.push(packet({ time: 1000, velocity: [0, 0, 20] }));
  track.push(packet({ time: 1100, position: [0, 0, 2], status: 'paused' }));
  for (let t = 1100; t < 3000; t += 10) track.sample(t, 10, 0.01, out);
  assert.ok(track.sample(90_000, 10, 0.01, out));
  assert.ok(Math.abs(out.position.z - 2) < 0.001);
  for (const status of ['workshop', 'away']) {
    track.push(packet({ time: 1100, position: [0, 0, 2], status }));
    assert.equal(track.latest.status, status, 'the same millisecond still counts');
    assert.equal(track.sample(90_010, 10, 0.01, out), false);
  }
});

test('old packets are ignored', () => {
  const track = new RemoteTrack();
  assert.equal(track.sample(0, 10, 0.01, pose()), false);
  track.push(packet({ time: 1000, rpm: 5000 }));
  track.push(packet({ time: 990, rpm: 1000 }));
  assert.equal(track.latest.rpm, 5000);
});

test('the map shows whoever is on the road, without a model', () => {
  const at = (change, now = 0) => { const track = new RemoteTrack(); track.push(packet(change)); return track.onRoad(now); };
  assert.equal(new RemoteTrack().onRoad(0), false);
  assert.equal(at({}, 2900), true);
  assert.equal(at({}, 3100), false);
  assert.equal(at({ status: 'paused' }, 60_000), true, 'a paused car is sent only once');
  for (const status of ['workshop', 'away']) assert.equal(at({ status }), false);
});

test('where cars bump, one that brakes to a stop is not guessed to roll back', () => {
  /** Brakes at 10 m/s2 from 8 m/s, and tells the last place and the slowest speed that are guessed. */
  const brake = (last, stops) => {
    const track = new RemoteTrack(), out = pose(), seen = { back: 0, slowest: 0, place: 0 };
    for (let t = 0; t <= last; t += 66) { const s = Math.min(t / 1000, 0.8); track.push(packet({ time: t, position: [0, 0, 8 * s - 5 * s * s], velocity: [0, 0, 8 - 10 * s] })); }
    for (let t = last - last % 66; t < last + 380; t += 8) {
      track.sample(t, 0, 0.008, out, stops);
      seen.back = Math.max(seen.back, seen.place - out.position.z);
      seen.place = Math.max(seen.place, out.position.z);
      seen.slowest = Math.min(seen.slowest, out.velocity.z);
    }
    return seen;
  };
  for (const last of [600, 700, 800, 860]) {
    const { back, slowest, place } = brake(last, true);
    assert.ok(back < 0.05 && slowest > -0.05 && Math.abs(place - 3.2) < 0.1, `${last}: ${back} ${slowest} ${place}`);
  }
  assert.ok(brake(800, false).slowest < -1, 'the other races draw friends as before');
});
