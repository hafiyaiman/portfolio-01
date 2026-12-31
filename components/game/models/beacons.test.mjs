import test from 'node:test';
import assert from 'node:assert/strict';
import { BEACON_LIGHT, beaconLight } from './beacons.ts';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { CARS } from '../garage/cars.ts';
import { addBeacon, BeaconCast } from '../graphics/beaconCast.ts';
import { nightUniforms } from '../graphics/nightLights.ts';
import { SIREN_ROUND, sirenPitch } from '../audio/siren.ts';

test('the two halves of the bar take turns, with at most three flashes a second', () => {
  let flashes = 0, both = 0;
  const lit = [false, false], step = 1 / 240, seconds = 20;
  for (let t = 0; t < seconds; t += step) {
    const now = ['beaconLeft', 'beaconRight'].map(role => beaconLight(role, 1, t) === BEACON_LIGHT.flash);
    now.forEach((on, i) => { if (on && !lit[i]) flashes++; lit[i] = on; });
    if (now[0] && now[1]) both++;
  }
  assert.equal(both, 0);
  assert.ok(flashes / seconds > 2 && flashes / seconds <= 3.05, `${flashes / seconds}`);
});

test('off is dark, and with less motion the bar is lit without flashing', () => {
  for (let t = 0; t < 3; t += 0.05) for (const role of ['beaconLeft', 'beaconRight']) {
    assert.equal(beaconLight(role, 0, t), BEACON_LIGHT.off);
    assert.equal(beaconLight(role, 2, t, true), BEACON_LIGHT.steady);
  }
});

test('the siren is that of the recording: one wail that leaps up, lingers and sinks', () => {
  // Seconds after a low point of the recording, and what was measured there.
  for (const [at, hz] of [[0, 698], [0.23, 938], [0.37, 1041], [0.57, 1112], [0.97, 1187], [1.57, 1214], [2.45, 1225], [2.95, 1077], [3.55, 931], [4.15, 801], [4.55, 720]]) assert.ok(Math.abs(sirenPitch(at) - hz) < 30, `${at}: ${sirenPitch(at)}`);
  assert.ok(Math.abs(SIREN_ROUND - 4.7) < 0.02);
  for (let t = 0; t < 2 * SIREN_ROUND; t += 0.002) assert.ok(Math.abs(sirenPitch(t + 0.002) - sirenPitch(t)) < 4, `${t}`);
});

test('a flash lights the surroundings from the half of the bar that shines, and is gone after it', () => {
  const cast = new BeaconCast(), camera = new PerspectiveCamera(), lit = nightUniforms.uBeacons.value, at = new Vector3(100, 5, 20), turn = new Quaternion();
  const show = (siren, seconds, still = false, car = CARS.civic) => { addBeacon(at, turn, car, siren, seconds, still); cast.show(camera, 0); return lit.map(({ x, w }) => [Math.sign(Math.round((x - at.x) * 100)), w]); };
  camera.position.set(100, 7, 12);
  camera.updateMatrixWorld();
  assert.deepEqual(show(1, 0.05)[0], [1, 1]);
  assert.deepEqual(show(1, 0.68 + 0.05)[0], [-1, 1]);
  const [side, calm] = show(2, 0.05, true)[0];
  assert.ok(side === 0 && calm > 0.1 && calm < 0.4, `${calm}`);
  assert.equal(cast.glare.count, 1);
  for (const now of [show(1, 0.5), show(0, 0.05), show(1, 0.05, false, CARS.s15)]) assert.ok(now.every(([, w]) => w === 0));
  assert.equal(cast.glare.count, 0);
  // Of a whole convoy the nearest two light the road.
  for (const z of [90, 20, 400, 30]) addBeacon(new Vector3(100, 5, z), turn, CARS.civic, 1, 0.05, false);
  cast.show(camera, 0);
  assert.deepEqual(lit.map(({ z }) => Math.round(z + 0.63)), [20, 30]);
  assert.equal(cast.glare.count, 4);
  cast.dispose();
});
