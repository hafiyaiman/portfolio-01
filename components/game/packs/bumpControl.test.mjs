import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'http://localhost:3000/game', hostname: 'localhost' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { net, remotes } = await import('../multiplayer/connection.ts');
const { countJump, localCar } = await import('../multiplayer/localCar.ts');
const { newPose, RemoteTrack } = await import('../multiplayer/remoteTrack.ts');
const { encodeBuild, STOCK } = await import('../garage/buildCode.ts').then(async code => ({ ...code, STOCK: (await import('../garage/useGarageStore.ts')).useGarageStore.getState().build }));
const { CARS } = await import('../garage/cars.ts');
const { routeFrame } = await import('../environment/route.ts');
const { FINISH_METRES } = await import('../multiplayer/raceRoutes.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useStage } = await import('../ui/stageStore.ts');
const { receivePacks } = await import('./usePackStore.ts');
const { bumpCar, lastBump, meetCars, solidCar } = await import('./bumpControl.ts');

const T = 5000, dt = 1 / 120, { point, tangent, right } = routeFrame(FINISH_METRES + 1000), yaw = Math.atan2(tangent.x, tangent.z);
const turned = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
net.now = () => T;
const packs = view => receivePacks({ race: 7, order: [0, 1], held: [null, null], aim: [null, null], taken: [], shields: [], spills: [], flights: [], effects: [], news: [], ...view });

/** This player in the middle of the road, and a friend who first drives beside and then comes in from the left. */
function scene(t, { race = {}, friend = {}, state = {}, off = 0 } = {}) {
  useStage.setState({ stage: 'drive' });
  useGameStore.setState({ paused: false });
  const racer = (grid, more) => ({ grid, slot: grid + 2, name: `P${grid}`, progress: 60, points: 0, time: null, outcome: 'racing', ...more });
  useRaceStore.setState({ own: 0, race: { id: 7, kind: 'pack', route: 'loop', road: 'dry', phase: 'racing', by: 'P1', closes: 0, go: 0, racers: [racer(0), racer(1, friend)], ...race } });
  packs({});
  const latest = { status: 'driving', time: T, velocity: [0, 0, 0], teleport: 0, ...state }, track = new RemoteTrack(), pose = newPose();
  track.latest = latest;
  pose.rotation.copy(turned);
  remotes.set(3, { player: { slot: 3, name: 'P1', build: encodeBuild(STOCK) }, track, pose, drawn: true });
  t.after(() => { remotes.clear(); useRaceStore.setState({ race: null, own: null }); });
  const pushes = [], body = { translation: () => point.clone().addScaledVector(right, off), rotation: () => turned, linvel: () => ({ x: 0, y: 0, z: 0 }), mass: () => 1000, applyImpulse: given => pushes.push(given) };
  const at = (across, spinning = false) => {
    pose.position.copy(point).addScaledVector(right, off + across);
    pushes.length = 0;
    meetCars(T);
    bumpCar(body, CARS.s15, spinning, dt);
    return pushes[0] ?? null;
  };
  return { at, latest, track };
}

test('a friend who drives into my car pushes it away', t => {
  const { at } = scene(t);
  assert.equal(at(5), null);
  assert.equal(solidCar(3), true);
  const given = at(1.4);
  assert.ok(new Vector3().copy(given).dot(right) < 0, JSON.stringify(given));
});

for (const [what, options] of Object.entries({
  'in a time attack': { race: { kind: 'time', route: 'full' } },
  'before Go': { race: { phase: 'countdown' } },
  'when the friend has finished': { friend: { outcome: 'finished', time: 1 } },
  'when the friend has left the race': { friend: { outcome: 'out' } },
  'when the friend is not in the race': { friend: { slot: null } },
  'when the friend is in the menu': { state: { status: 'paused' } },
  'when a moving friend was not heard of for half a second': { state: { time: T - 500, velocity: [20, 0, 0] } },
  'when a standing friend was not heard of for two seconds': { state: { time: T - 2000 } },
})) test(`no bumps ${what}`, t => {
  const { at } = scene(t, options);
  at(5);
  assert.equal(at(1.4), null);
  assert.equal(solidCar(3), false);
});

test('a standing friend tells of itself only twice a second, and still can be bumped', t => {
  const { at } = scene(t, { state: { time: T - 600 } });
  at(5);
  assert.ok(at(1.4));
});

test('who spins is passed through, by both, until they are apart again', t => {
  const { at } = scene(t);
  at(5);
  packs({ effects: [{ grid: 1, what: 'spin', from: T - 100, until: T + 1900 }] });
  assert.equal(at(1.4), null, 'the friend spins');
  packs({});
  assert.equal(at(1.4), null, 'still in each other');
  at(5);
  assert.ok(at(1.4));
  assert.equal(at(1.4, true), null, 'I spin');
  assert.equal(at(1.4), null);
});

test('nobody is pushed by a jump, their own or a friend\'s, nor after a time in the menu', t => {
  const { at, track } = scene(t);
  at(5);
  countJump();
  assert.equal(at(1.4), null);
  at(5);
  track.jumps++;
  assert.equal(at(1.4), null);
  at(5);
  useGameStore.setState({ paused: true });
  meetCars(T);
  useGameStore.setState({ paused: false });
  assert.equal(at(1.4), null);
  assert.ok(localCar);
});

test('a push fades at the edge of the road, but one back to the middle stays', t => {
  const { at } = scene(t, { off: 5.2 });
  at(-5);
  assert.ok(Math.abs(new Vector3().copy(at(-1.4) ?? { x: 0, y: 0, z: 0 }).dot(right)) < 1e-6);
  at(5);
  assert.ok(new Vector3().copy(at(1.4)).dot(right) < 0);
});

test('a friend whose room ended is not in the way of a later race', t => {
  const { at } = scene(t);
  at(5);
  assert.ok(at(1.4));
  const pushes = [], body = { translation: () => point, rotation: () => turned, linvel: () => ({ x: 0, y: 0, z: 0 }), mass: () => 1000, applyImpulse: given => pushes.push(given) };
  remotes.clear();
  useRaceStore.setState({ race: { ...useRaceStore.getState().race, id: -1 } });
  for (let i = 0; i < 5; i++) bumpCar(body, CARS.s15, false, dt);
  assert.equal(pushes.length, 0);
  assert.equal(solidCar(3), false);
});

test('a hit is counted once, with how hard it was, for the sound and the controller', t => {
  const { at, latest } = scene(t), pose = remotes.get(3).pose;
  const hitAt = speed => {
    const before = lastBump().count;
    pose.velocity.copy(right).multiplyScalar(-speed);
    latest.velocity = pose.velocity.toArray();
    at(5); at(1.6); at(1.55); at(1.5);
    assert.equal(lastBump().count, before + 1, `${speed} m/s`);
    return lastBump().hard;
  };
  const soft = hitAt(2), hard = hitAt(6);
  assert.ok(soft > 0 && soft < hard && hard <= 1, `${soft}, ${hard}`);
});
