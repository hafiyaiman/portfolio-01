import assert from 'node:assert/strict';
import test from 'node:test';
import { ParkingBrake } from './parkingBrake.ts';

test('it grips when the car stands and no pedal is touched, and lets go for the driver', () => {
  const parking = new ParkingBrake();
  assert.equal(parking.step(true, 0, 0), 0, 'the driver pulls away');
  assert.equal(parking.step(false, 0, 8), 0, 'a rolling car keeps rolling');
  assert.equal(parking.step(true, 0.6, 0), 0.6, 'the driver brakes');
  assert.equal(parking.step(false, 0, 0.05), 1);
  assert.equal(parking.step(false, 0, 2), 1, 'a push does not release it');
  assert.equal(parking.step(true, 0, 0), 0);
});
