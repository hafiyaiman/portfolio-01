import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { around, car, course, dt, R } from '../physics/climbDriver.mjs';
import { resortFrame, resortLevel, TUNNELS } from '../environment/resortRoads.ts';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { startRace, leaveRace } from '../race/raceControl.ts';
import { useCrash } from '../physics/crashJokes.ts';
import { useRoomStore } from '../multiplayer/useRoomStore.ts';
import { breakaway, endBreak, mayBreak, MOST_MEMORIALS, startBreak, stepFall, useMemorials, withMemorial, worldGap } from './breakControl.ts';
import { cutOut, DRAWN, gapLine, SOLID } from './cut.ts';
import { findBreak, throwCar } from './findBreak.ts';
import { openWorld } from './openWorld.ts';
import { breaks, opening } from './rule.ts';
import { buildEdges, createFlat } from '../../../scripts/scenery/edges.mjs';
import { readGround } from '../../../scripts/climb/ground.mjs';
import { buildRoads, edgeRuns } from '../../../scripts/climb/road.mjs';
import { Mesh as RoadsideMesh } from '../../../scripts/scenery/roadside.mjs';

const kmh = value => value / 3.6;

test('all limits must be reached, and just below any of them the divider holds', () => {
  const hit = { speed: kmh(120), lost: kmh(20), drop: 3, solid: false };
  assert.equal(breaks(hit), true);
  for (const less of [{ speed: kmh(119.9) }, { lost: kmh(19.9) }, { drop: 2.99 }, { solid: true }]) assert.equal(breaks({ ...hit, ...less }), false, JSON.stringify(less));
});

test('a flatter hit opens more, between a shortest and a longest gap', () => {
  assert.deepEqual(opening(0, 30), { behind: 3, ahead: 3 });
  assert.ok(opening(30, 8).ahead > opening(30, 16).ahead);
  assert.equal(opening(60, 1).ahead, 18);
});

test('the line of a gap follows the road on every part of it', () => {
  for (let d = 5; d < ROUTE_LENGTH - 5; d += 397) for (const way of [1, -1]) {
    const line = gapLine(d, 6.5, 0.2, way, { ahead: 10, behind: 3 });
    assert.equal(line.length, 14);
    for (let i = 1; i < line.length; i++) assert.ok(Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z) < 2.2, `${d} ${i}`);
  }
});

/** A wall of 40 m along x, 1 m high, in 1 m steps, with a lamp post in the middle. */
function wall() {
  const positions = [], indices = [];
  for (let x = -20; x < 20; x++) {
    const n = positions.length / 3;
    positions.push(x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const n = positions.length / 3;
  positions.push(0, 0, 0.2, 0.1, 0, 0.2, 0, 6, 0.2);
  indices.push(n, n + 1, n + 2);
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
const line = Array.from({ length: 7 }, (_, i) => ({ x: i - 3, y: 0, z: 0 }));

test('the cut takes the divider and leaves the rest', () => {
  const { positions, indices } = wall(), { kept, removed } = cutOut(positions, indices, line, DRAWN);
  assert.equal(kept.length + removed.length * 3, indices.length);
  for (const { corners } of removed) for (const corner of corners) assert.ok(Math.abs(positions[corner * 3]) <= 4.5);
  assert.ok(removed.length >= 12);
  assert.deepEqual(kept.slice(-3), [...indices.slice(-3)], 'a post keeps its foot');
  const long = cutOut([-300, 0, 0, 300, 0, 0, 300, 2, 0], [0, 1, 2], line, SOLID);
  assert.equal(long.kept.length + long.removed.length * 3, 3);
});

function cell() {
  const { positions, indices } = wall(), geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  const mesh = new Mesh(geometry, new MeshStandardMaterial()), world = new R.World({ x: 0, y: 0, z: 0 });
  mesh.parent = {};
  return { world, geometry, mesh, cell: { data: { drawn: [], colliders: [{ name: 'Col_Rail', vertices: positions, indices, friction: 0.25 }] }, meshes: new Map([['Mat_Galvanized steel', mesh]]), colliders: [world.createCollider(R.ColliderDesc.trimesh(positions, indices))] } };
}
const solidAt = (world, x) => { world.step(); return !!world.castRay(new R.Ray({ x, y: 0.5, z: -3 }, { x: 0, y: 0, z: 1 }), 6, true); };

test('the gap lets through, its sides do not, and mended it is as before', () => {
  const { world, geometry, mesh, cell: one } = cell();
  const { pieces, mend } = openWorld([one], line, { world, rapier: R });
  assert.ok(pieces.length > 1 && pieces.length <= 12);
  assert.deepEqual([-10.3, 0.3, 10.3].map(x => solidAt(world, x)), [true, false, true]);
  assert.ok(mesh.geometry !== geometry && mesh.geometry.index.count < geometry.index.count);
  mend();
  assert.deepEqual([-10.3, 0.3, 10.3].map(x => solidAt(world, x)), [true, true, true]);
  assert.equal(mesh.geometry, geometry);
  assert.equal(world.colliders.len(), 1);
  mend();
  world.free();
});

const meshOf = (name, { positions, indices }) => {
  const geometry = new BufferGeometry(), mesh = new Mesh(geometry, new MeshStandardMaterial({ name }));
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1));
  mesh.parent = {};
  return mesh;
};
/** The nearest place on a line of { x, y, z, d } between two of its metres. */
function placeBy(foot, x, z, low, high) {
  let best = { away: Infinity };
  foot.slice(1).forEach((q, i) => {
    const p = foot[i], dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))), away = Math.hypot(p.x + dx * t - x, p.z + dz * t - z);
    if (q.d >= low && p.d <= high && away < best.away) best = { away, y: p.y + (q.y - p.y) * t, d: p.d + (q.d - p.d) * t };
  });
  return best;
}

test('a wall beside the real road breaks out whole, its core too, and comes back', () => {
  const D = 15200, SIDE = 1, run = { type: 'stone', road: 'loop', side: SIDE, closed: false, places: [] };
  for (let d = D - 10; d <= D + 10; d++) { const { point, right } = routeFrame(d); run.places.push({ x: point.x + right.x * 6 * SIDE, y: point.y, z: point.z + right.z * 6 * SIDE, ox: right.x * SIDE, oz: right.z * SIDE, d, rail: 0.65 }); }
  const mesh = new RoadsideMesh({ rubble: { u0: 0, v0: 0, u1: 1, v1: 1 } }), flat = createFlat(), edge = gapLine(D, 6.65 * SIDE, 0, 1, { ahead: 5, behind: 5 });
  buildEdges(mesh, flat, [run]);
  const drawn = new Map([['Mat_Roadside', mesh], ['Flat', flat]].map(([name, data]) => [name, meshOf(name, data)]));
  const wholes = [...drawn.values()].map(({ geometry }) => geometry), world = new R.World({ x: 0, y: 0, z: 0 });
  const { pieces, mend } = openWorld([{ data: { drawn: [], colliders: [] }, meshes: drawn, colliders: [] }], edge, { world, rapier: R });
  /** Metres from a place to the nearer end of the gap, to its line, and up from the road there. */
  const spot = (x, y, z) => {
    let best = { away: Infinity };
    edge.slice(1).forEach((q, i) => {
      const p = edge[i], dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz))), away = Math.hypot(p.x + dx * t - x, p.z + dz * t - z);
      if (away < best.away) best = { away, up: y - p.y - (q.y - p.y) * t, end: Math.min(...[edge[0], edge.at(-1)].map(e => Math.hypot(p.x + dx * t - e.x, p.z + dz * t - e.z))) };
    });
    return best;
  };
  const standing = ({ geometry: { attributes: { position }, index } }) => {
    let count = 0;
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => spot(...[0, 1, 2].map(axis => position.array[index.array[i + k] * 3 + axis])));
      if (corners.some(({ end, away, up }) => end > 1.5 && away < 0.8 && up > 0.15)) count++;
    }
    return count;
  };
  for (const [name, one] of drawn) { assert.equal(standing(one), 0, name); assert.ok(one.geometry.index.count < wholes[name === 'Flat' ? 1 : 0].index.count, name); }
  assert.ok(pieces.some(({ material }) => material.name === 'Mat_Roadside'));
  mend();
  [...drawn.values()].forEach((one, i) => { assert.equal(one.geometry, wholes[i]); assert.ok(standing(one) > 0, 'it stood there before'); });
  world.free();
});

/** Places on the real road, by route metre: a slope, one where the road widens, one where its edge tilts away from its middle. */
const HARD = [[15210, 'chevron', 1], [16945, 'hedge', 1], [17380, 'footway', 1]];
test('nothing of a wall hangs in the gap on a slope or where the road widens', async () => {
  const ground = await readGround(), runs = edgeRuns(ground), barrier = buildRoads(ground).CollisionRail, tile = { u0: 0, v0: 0, u1: 1, v1: 1 }, bad = [];
  for (const [distance, type, side] of HARD) for (const ahead of [5, 18]) {
    const at = distance - CLIMB_LENGTH, run = runs.find(run => run.type === type && run.road === 'loop' && run.side === side && run.places[1].d <= at && run.places.at(-1).d >= at);
    const foot = run.places.map(({ x, y, z, ox, oz, rail, d }) => ({ x: x + ox * rail, y, z: z + oz * rail, d })), hit = foot.find(({ d }) => d >= at), { point, right } = routeFrame(hit.d + CLIMB_LENGTH);
    const edge = gapLine(hit.d + CLIMB_LENGTH, (hit.x - point.x) * right.x + (hit.z - point.z) * right.z, hit.y - point.y, 1, { ahead, behind: 3 });
    const mesh = new RoadsideMesh({ rubble: tile, concrete: tile, leaves: tile }), high = new Map(), flat = createFlat(), world = new R.World({ x: 0, y: 0, z: 0 });
    buildEdges(mesh, flat, [run]);
    const meshes = new Map([['Mat_Roadside', mesh], ['Flat', flat]].map(([name, data]) => [name, meshOf(name, data)])), wholes = [...meshes.values()].map(({ geometry }) => geometry);
    const { mend } = openWorld([{ data: { drawn: [], colliders: [{ name: 'Col_Rail', vertices: barrier.positions, indices: barrier.indices, friction: 0.25 }] }, meshes, colliders: [world.createCollider(R.ColliderDesc.trimesh(barrier.positions, barrier.indices))] }], edge, { world, rapier: R });
    // Beside the barrier as it was built, 1.5 m inside both ends of the gap.
    const from = hit.d - 1.5, to = hit.d + ahead - 1.5;
    for (const [name, { geometry: { attributes: { position }, index } }] of meshes) for (const corner of index.array) {
      const [x, y, z] = position.array.subarray(corner * 3, corner * 3 + 3), spot = placeBy(foot, x, z, hit.d - 6, hit.d + ahead + 6);
      if (spot.d > from && spot.d < to && spot.away < 0.8) high.set(name, Math.max(high.get(name) ?? 0, y - spot.y));
    }
    for (const [name, up] of high) if (up > 0.15) bad.push(`${name} at ${distance}, ${ahead} m ahead: ${up.toFixed(2)} m high`);
    mend();
    [...meshes.values()].forEach(({ geometry }, i) => assert.equal(geometry, wholes[i]));
    world.free();
  }
  assert.deepEqual(bad, []);
});

test('a kilometre post behind a wall stays whole', () => {
  const side = [-0.3, -0.8, 0.3, 0.3, 1, 0.3, -0.3, 1, 0.3], top = [-0.3, 0.6, 0.2, 0.3, 0.6, 0.2, 0.3, 0.6, 0.9];
  for (const part of [side, top]) assert.equal(cutOut(part, [0, 1, 2], line, DRAWN).removed.length, 0);
});

test('a map cell that is dropped during the fall is left alone', () => {
  const { world, mesh, cell: one } = cell(), { mend } = openWorld([one], line, { world, rapier: R });
  world.removeCollider(one.colliders[0], true);
  one.colliders = [];
  mesh.parent = null;
  mend();
  assert.equal(world.colliders.len(), 0);
  world.free();
});

test('memorials: the five newest, each in a place of its own, and one per spot', () => {
  let all = [];
  for (let id = 1; id <= 12; id++) {
    all = withMemorial(all, { id, x: (id % 7) * 10, y: 0, z: 0, yaw: 0, car: 'Myvi', kmh: 130 });
    assert.ok(all.length <= MOST_MEMORIALS);
    assert.equal(new Set(all.map(({ slot }) => slot)).size, all.length);
    assert.ok(all.every(({ slot }) => slot >= 0 && slot < MOST_MEMORIALS));
    assert.equal(all.at(-1).id, id);
  }
});

const gap = { at: { x: 0, y: 0, z: 0 }, line, out: { x: 0, z: 1 }, along: { x: 1, z: 0 }, speed: 40, thrown: { x: 30, y: 3, z: 10 } };

test('the button comes when the car lies still or after 8 s, and reset puts up the memorial and mends', () => {
  let mended = 0;
  worldGap.mend = () => { mended++; };
  const { point } = routeFrame(2000), far = { x: point.x + 500, y: point.y - 40, z: point.z };
  startBreak(gap, 'Myvi');
  for (let i = 0; i < 7.9 / dt; i++) stepFall(far, 12, 0, 0, dt);
  assert.equal(useCrash.getState().fell, false);
  for (let i = 0; i < 0.2 / dt; i++) stepFall(far, 12, 0, 0, dt);
  assert.equal(useCrash.getState().fell, true);
  endBreak(true);
  assert.deepEqual([useCrash.getState().fell, breakaway.current, mended], [false, null, 1]);
  const [memorial] = useMemorials.getState().all;
  assert.deepEqual([memorial.car, memorial.kmh], ['Myvi', 144]);
  assert.ok(memorial.z < 0, 'on the side of the road');
  startBreak(gap, 'Myvi');
  for (let i = 0; i < 1.2 / dt; i++) stepFall(far, 0, 0, 0, dt);
  assert.equal(useCrash.getState().fell, true);
  // Landed on its wheels on the road: it drives on, and nobody died.
  startBreak(gap, 'Myvi');
  for (let i = 0; i < 2.1 / dt; i++) stepFall(point, 20, 4, 1, dt);
  assert.equal(breakaway.current, null);
  assert.equal(useMemorials.getState().all.length, 1);
});

test('only alone and driving freely', () => {
  assert.equal(mayBreak(), true);
  assert.equal(startRace('time', 'climb', 'up'), 'started');
  assert.equal(mayBreak(), false);
  leaveRace();
  assert.equal(mayBreak(), true);
  const { status } = useRoomStore.getState();
  useRoomStore.setState({ status: 'joined' });
  assert.equal(mayBreak(), false);
  useRoomStore.setState({ status });
});

/** Drives a car at the wall beside a place. Returns the gap, or null when it held. */
function crash(world, { point, tangent, right }, speed, side, aside = 4) {
  const { body, vehicle, remove } = car(world, 100), turn = 28 * Math.PI / 180;
  const x = tangent.x * Math.cos(turn) + right.x * side * Math.sin(turn), z = tangent.z * Math.cos(turn) + right.z * side * Math.sin(turn), bearing = Math.atan2(x, z);
  body.setTranslation({ x: point.x + right.x * side * aside, y: point.y + vehicle.spec.cgHeight + 0.15, z: point.z + right.z * side * aside }, true);
  body.setRotation({ x: 0, y: Math.sin(bearing / 2), z: 0, w: Math.cos(bearing / 2) }, true);
  body.setLinvel({ x: x * speed, y: tangent.y * speed, z: z * speed }, true);
  let found = null, hardest = 0;
  for (let i = 0; i < 1.5 / dt && !found; i++) {
    const before = body.linvel(), spin = body.angvel();
    world.step();
    const after = body.linvel();
    hardest = Math.max(hardest, Math.hypot(before.x - after.x, before.z - after.z));
    found = findBreak({ world, rapier: R }, body, before);
    if (found) throwCar(body, found, spin);
  }
  remove();
  return { found, hardest };
}

// Steep places with a rail, found with simulated drives.
const STEEP = [[2028, -1], [2072, -1], [2439, -1], [11228, 1], [20314, -1], [20558, -1]];
test('on the shipped road a car at 150 km/h goes through, and at 115 km/h it does not', async () => {
  await Promise.all(STEEP.map(async ([distance, side]) => {
    const world = await course(distance - 40, distance + 80), { found } = crash(world, routeFrame(distance), kmh(150), side);
    assert.ok(found, `${distance} held`);
    assert.ok(found.thrown.x * found.out.x + found.thrown.z * found.out.z >= 7.99, 'it goes out');
    assert.ok(Math.hypot(found.thrown.x, found.thrown.z) <= found.speed, 'and gains no speed');
    assert.equal(crash(world, routeFrame(distance), kmh(115), side).found, null);
    world.free();
  }));
});

test('the middle divider holds', async () => {
  const world = await course(2400, 2520), { found, hardest } = crash(world, routeFrame(2439), kmh(150), 1);
  assert.ok(hardest > kmh(20));
  assert.equal(found, null);
  world.free();
});

test('the walls of the tunnels hold', async () => {
  let hit = 0;
  for (const [name, [from, to]] of Object.entries(TUNNELS)) {
    const { x, z, tx, tz, rx, rz } = resortFrame(name, (from + to) / 2), point = { x, y: resortLevel(x, z), z };
    const world = await around([point], 60);
    for (const side of [1, -1]) {
      const { found, hardest } = crash(world, { point, right: { x: rx, z: rz }, tangent: { x: tx, y: 0, z: tz } }, kmh(170), side, 0);
      assert.equal(found, null, name);
      if (hardest > kmh(20)) hit++;
    }
    world.free();
  }
  assert.ok(hit > 0, 'the cars did hit the walls');
});
