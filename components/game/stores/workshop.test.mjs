import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { drivingFrame, ROUTE_LENGTH, routeFrame, START_POINTS, startFrame } from '../environment/route.ts';
import { RouteTracker } from '../physics/routeTracker.ts';
import { spawnFrame } from '../physics/spawnFrame.ts';

const saved = new Map([['genting_drift_start', 'gohtong']]);
globalThis.window = { dispatchEvent() {} };
globalThis.localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
const { useGameStore } = await import('./useGameStore.ts');
const store = () => useGameStore.getState();
const spawn = () => spawnFrame(store().runStart, store().resumeAt);

test('a new run spawns at its start point', () => {
  const { spawn: at, yaw } = startFrame('gohtong'), frame = spawn();
  assert.ok(frame.spawn.distanceTo(at) < 1e-9 && frame.spawnYaw === yaw);
  assert.deepEqual([frame.distance, frame.direction], [START_POINTS.gohtong.distance, 1]);
});

test('the car comes back from the workshop where it was, facing the same way, along the whole route', () => {
  for (let distance = 30; distance < ROUTE_LENGTH; distance += 370) for (const direction of [1, -1]) {
    const { tangent, right } = routeFrame(distance), tracker = new RouteTracker(distance), own = drivingFrame(distance, direction).point;
    // It may just have turned round, which the tracker notices later.
    store().park(tracker.placeOf(own.clone().addScaledVector(right, 1.5), tangent.clone().multiplyScalar(direction)));
    store().leaveWorkshop();
    const frame = spawn();
    assert.ok(Math.hypot(frame.spawn.x - own.x, frame.spawn.z - own.z) < 4, `${distance}`);
    assert.ok(new Vector3(Math.sin(frame.spawnYaw), 0, Math.cos(frame.spawnYaw)).dot(tangent) * direction > 0.9, `${distance}`);
  }
});

test('score, distance and start of the run survive the workshop; the car stands still', () => {
  useGameStore.setState({ score: 1234, routeDistance: 20000, speed: 90, signedSpeed: 25, drifting: true, area: 'Genting Highlands' });
  const { resetId } = store();
  store().park({ distance: 20000, direction: -1 });
  assert.equal(store().paused, true);
  store().leaveWorkshop();
  const { score, routeDistance, runStart, speed, signedSpeed, drifting, paused, area } = store();
  assert.deepEqual({ score, routeDistance, runStart, speed, signedSpeed, drifting, paused, area },
    { score: 1234, routeDistance: 20000, runStart: 'gohtong', speed: 0, signedSpeed: 0, drifting: false, paused: false, area: 'Genting Highlands' });
  assert.deepEqual([store().resetId, store().resumeAt], [resetId, { distance: 20000, direction: -1, score: 1234 }]);
});

test('going back in before the car has loaded keeps the place', () => {
  const { resumeAt } = store();
  store().park(null);
  assert.deepEqual(store().resumeAt, resumeAt);
});

test('a restart after the workshop goes to the start again', () => {
  store().reset();
  assert.equal(store().resumeAt, null);
  assert.equal(spawn().distance, START_POINTS.gohtong.distance);
});

test('a start chosen before the workshop does not end a run worth keeping', () => {
  useGameStore.setState({ score: 50 });
  store().setPaused(true);
  store().setStartPoint('resort');
  const { resetId } = store();
  store().park({ distance: 9000, direction: 1 });
  store().leaveWorkshop();
  assert.deepEqual([store().resetId, store().startPoint, store().score], [resetId, 'gohtong', 50]);
  useGameStore.setState({ score: 0, fromStart: 0 });
  store().setPaused(true);
  store().setStartPoint('resort');
  store().park({ distance: START_POINTS.gohtong.distance, direction: 1 });
  store().leaveWorkshop();
  assert.deepEqual([store().resetId, store().runStart, store().resumeAt], [resetId + 1, 'resort', null]);
  assert.ok(START_POINTS.resort.distance > CLIMB_LENGTH);
});

test('another car takes over the run without a pause', () => {
  useGameStore.setState({ score: 321, paused: false, routeDistance: 900 });
  const { resetId } = store();
  store().rebuildCar({ distance: 900, direction: 1 });
  assert.deepEqual([store().paused, store().resetId, store().score, store().resumeAt], [false, resetId + 1, 321, { distance: 900, direction: 1, score: 321 }]);
  store().rebuildCar(null);
  assert.equal(store().resumeAt.distance, 900, 'an earlier place is kept while the car is not there');
});
