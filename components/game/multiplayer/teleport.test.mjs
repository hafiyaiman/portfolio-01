import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';

let recentred = 0;
globalThis.window = { dispatchEvent: () => { recentred++; } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { ROUTE_LENGTH, routeFrame } = await import('../environment/route.ts');
const { carBody, movedCar } = await import('../physics/carBody.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { localCar } = await import('./localCar.ts');
const { net, remotes, serverClock } = await import('./connection.ts');
const { teleportTo, whereabouts } = await import('./teleport.ts');

let at;
const body = { setTranslation: v => { at = v; }, setRotation() {}, setLinvel() {}, setAngvel() {} };
net.now = () => 10_000;
serverClock.addSample(10_000, 10_000, 10_000);

/** Ali at a distance, facing up or down the route, turned some radians off it. */
function ali(distance, direction = 1, change = {}, drift = 0) {
  const { point, tangent } = routeFrame(distance ?? 0);
  const yaw = Math.atan2(tangent.x * direction, tangent.z * direction) + drift;
  const latest = {
    status: 'driving', time: 9900, routeDistance: distance, position: point.toArray(),
    rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).toArray(), ...change,
  };
  remotes.set(3, { player: { slot: 3, name: 'Ali', build: '1' }, track: { latest } });
}

test.beforeEach(() => {
  carBody.current = body;
  movedCar.place = null;
  at = null;
  recentred = 0;
  remotes.clear();
  localCar.state.position = routeFrame(0).point.toArray();
  useGameStore.setState({ paused: true, startPoint: 'sempah', runStart: 'sempah', score: 1234, resetId: 5 });
});

test('you arrive 12 m behind the friend, facing the same way', () => {
  for (const direction of [1, -1]) for (const drift of [0, 0.9, -0.9]) {
    ali(5000, direction, {}, drift);
    assert.ok(teleportTo(3));
    assert.deepEqual(movedCar.place, { distance: 5000 - 12 * direction, direction, jump: true });
    assert.ok(Math.hypot(at.x - routeFrame(5000).point.x, at.z - routeFrame(5000).point.z) < 12.5);
  }
  assert.equal(recentred, 6);
  assert.equal(useGameStore.getState().paused, false);
});

test('at both ends of the route you still arrive on the road', () => {
  ali(5);
  assert.ok(teleportTo(3));
  assert.equal(movedCar.place.distance, 0);
  ali(ROUTE_LENGTH - 5, -1);
  assert.ok(teleportTo(3));
  assert.ok(Math.hypot(at.x - routeFrame(ROUTE_LENGTH - 5).point.x, at.z - routeFrame(ROUTE_LENGTH - 5).point.z) < 12.5);
});

test('the run goes on, also with another start chosen', () => {
  useGameStore.setState({ startPoint: 'resort' });
  ali(5000);
  assert.ok(teleportTo(3));
  const { resetId, score, startPoint, paused } = useGameStore.getState();
  assert.deepEqual({ resetId, score, startPoint, paused }, { resetId: 5, score: 1234, startPoint: 'sempah', paused: false });
});

test('a friend who cannot be reached moves nobody', () => {
  const cases = [
    ['unknown', () => {}],
    ['unknown', () => ali(null)],
    ['workshop', () => ali(5000, 1, { status: 'workshop' })],
    ['away', () => ali(5000, 1, { status: 'away' })],
    ['silent', () => ali(5000, 1, { time: 6900 })],
    ['loading', () => { ali(5000); carBody.current = null; }],
  ];
  for (const [reason, arrange] of cases) {
    remotes.clear();
    arrange();
    assert.deepEqual(whereabouts(3), { reason });
    assert.equal(teleportTo(3), false);
    assert.equal(movedCar.place, null);
    assert.equal(useGameStore.getState().paused, true);
  }
});

test('a paused friend is silent and can still be reached', () => {
  ali(5000, 1, { status: 'paused', time: 1000 });
  assert.ok(teleportTo(3));
});

test('the distance is straight to the friend, in steps that do not flicker', () => {
  const { point } = routeFrame(0);
  ali(5000, 1, { position: [point.x + 300, point.y, point.z + 404] });
  assert.deepEqual(whereabouts(3), { metres: 500 });
});
