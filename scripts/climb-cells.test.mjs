import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAIN } from './climb/entrance.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Quaternion, Vector3 } from 'three';
import { readAccessor, readGlb } from './lib/glb.mjs';
import { CLIMB_LENGTH, climbFrame, climbLegs, climbSurfaceAt, nearestClimb, outsideClimb, TURNAROUND } from '../components/game/environment/climb.ts';
import { outsideSideRoads } from '../components/game/environment/sideRoads.ts';
import { bandAt, hasWall, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, plazaExtra, TOLL } from '../components/game/environment/toll.ts';
import { TOLL_ISLANDS, tollFrame } from './scenery/toll.mjs';
import { nearestLoopPoint, RAIL_OFFSET, roadFrame, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt } from '../components/game/environment/track.ts';
import { resolveDrive } from '../components/game/physics/driveDirection.ts';
import { gearForSpeed, S15, S15Vehicle } from '../components/game/physics/s15Physics.ts';
import { cellDistance } from '../components/game/world/cells.ts';

const RAPIER = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await RAPIER.init();
const root = process.env.WORLD_CELLS ?? 'public/maps/genting/world/', manifest = JSON.parse(fs.readFileSync(`${root}manifest.json`, 'utf8'));
const line = Array.from({ length: Math.ceil(CLIMB_LENGTH / 48) + 1 }, (_, i) => climbFrame(i * 48).point);
const lap = Array.from({ length: Math.ceil(ROAD_LENGTH / 48) }, (_, i) => roadFrame(i * 48 / ROAD_LENGTH).point), HALF = ROAD_WIDTH / 2;
const near = manifest.cells.filter(cell => [...line, ...lap].some(p => cellDistance(cell, p.x, p.z) < 60));

const worlds = { ground: new RAPIER.World({ x: 0, y: 0, z: 0 }), road: new RAPIER.World({ x: 0, y: 0, z: 0 }), terrain: new RAPIER.World({ x: 0, y: 0, z: 0 }), far: new RAPIER.World({ x: 0, y: 0, z: 0 }) };
const rails = [], solids = [];
await Promise.all(near.map(async cell => {
  const { gltf, views } = await readGlb(root + cell.file), byEnd = cellDistance(cell, line[0].x, line[0].z) < 200;
  for (const node of gltf.nodes) {
    if (byEnd && node.name.startsWith('Col_')) {
      const [p] = gltf.meshes[node.mesh].primitives;
      solids.push({ friction: node.name === 'Col_Rail' ? 0.25 : 0.85, positions: readAccessor(gltf, views, p.attributes.POSITION), indices: Uint32Array.from(readAccessor(gltf, views, p.indices)) });
    }
    const into = { Col_Pavement: ['ground', 'road'], Col_Shoulder: ['ground'], Col_Terrain: ['ground', 'terrain'], Terrain_1: ['far'], Col_Rail: [] }[node.name];
    if (!into) continue;
    const [p] = gltf.meshes[node.mesh].primitives, positions = readAccessor(gltf, views, p.attributes.POSITION), indices = Uint32Array.from(readAccessor(gltf, views, p.indices));
    if (node.name === 'Col_Rail') rails.push({ positions, indices });
    for (const name of into) worlds[name].createCollider(RAPIER.ColliderDesc.trimesh(positions, indices));
  }
}));
for (const world of Object.values(worlds)) world.step();
test.after(() => Object.values(worlds).forEach(world => world.free()));
const drop = (world, x, y, z, reach = 60) => {
  const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), reach, true);
  return hit ? y - hit.timeOfImpact : null;
};

/** The same place beside the climb's edge where the toll widens the pavement. */
const beyond = (d, side, away) => side * (away + plazaExtra(d, side));
const plaza = tollFrame();
/** Whether a point belongs to the dividing wall, the chains before it or the islands of the toll, which stand on the pavement on purpose. */
function isOnPurpose(x, z) {
  const [leg] = climbLegs(x, z, 64);
  if (!leg) return false;
  const { distance: d } = leg, { point, right } = climbFrame(d), across = (x - point.x) * right.x + (z - point.z) * right.z, along = d - TOLL.distance;
  return [-0.3, 0, 0.3].some(o => hasWall(d + o)) && Math.abs(across - medianAt(d)) < MEDIAN_HALF + 0.12
    || d > CHAIN.from - 0.2 && d < CHAIN.to + 0.2 && Math.abs(across + bandAt(d) / 2) < 0.2
    || bandAt(d) > 0.6 && Math.abs(across - lowerWallAt(d)) < MEDIAN_HALF + 0.12
    || Math.abs(along) < 13 && TOLL_ISLANDS.some(island => Math.abs((x - plaza.origin.x) * plaza.x.x + (z - plaza.origin.z) * plaza.x.z - island.x) < island.half + 0.02);
}

test('pavement has no gap, step or wrong height from Sempah to the join', () => {
  let worst = 0, at;
  for (let d = 0; d <= CLIMB_LENGTH; d += 3) {
    const { point, right } = climbFrame(d);
    for (const offset of [beyond(d, -1, 5.6), -3, 0, 3, beyond(d, 1, 5.6)]) {
      const x = point.x + right.x * offset, z = point.z + right.z * offset, wanted = climbSurfaceAt(d, x, z), y = drop(worlds.ground, x, wanted + 2.5, z, 6);
      assert.ok(y !== null, `No ground at ${d} m, ${offset}`);
      if (Math.abs(y - wanted) > worst) { worst = Math.abs(y - wanted); at = `${d} m, ${offset}: ${(y - wanted).toFixed(3)}`; }
    }
  }
  console.log('largest height difference', at);
  assert.ok(worst < 0.04, at);
});

/** Highest ground beside a road, from its surface: pavement, concrete ledge, drain in front of a wall, top of the wall. */
const LIMITS = [[0, 0], [2, 0], [4, 0], [5.9, 0], [6.4, -0.02], [7.1, -0.05], [7.6, 0], [8.3, 0], [9, 0], [9.7, 0], [9.95, 0.85]];

test('no ground rises above pavement, ledge, drain or wall along the whole route, near and far', () => {
  for (const name of ['terrain', 'far']) {
    let worst = -Infinity, at, bad = 0;
    const check = ({ point, right }, surface, label, place = (side, away) => side * away) => {
      for (const side of [-1, 1]) for (const [away, most] of LIMITS) {
        const o = place(side, away), x = point.x + right.x * o, z = point.z + right.z * o, limit = surface(x, z) + most, y = drop(worlds[name], x, limit + 8, z);
        if (y === null) continue;
        if (y > limit) bad++;
        if (y - limit > worst) { worst = y - limit; at = `${label}, ${side * away}`; }
      }
    };
    for (let d = 0; d <= CLIMB_LENGTH; d += 1.7) check(climbFrame(d), (x, z) => climbSurfaceAt(d, x, z), `climb ${d.toFixed(0)} m`, (side, away) => beyond(d, side, away));
    for (let d = 0; d < ROAD_LENGTH; d += 1.7) check(roadFrame(d / ROAD_LENGTH), roadSurfaceHeightAt, `loop ${d.toFixed(0)} m`);
    console.log(`${name}: closest ${worst.toFixed(2)} m at ${at}`);
    assert.equal(bad, 0, `${name}: ${bad} places, worst ${worst.toFixed(2)} m too high at ${at}`);
  }
});

test('the shelf beside the ledge is close below it, without a trench, on both roads', () => {
  let deep = 0, checked = 0, first;
  const check = ({ point, right }, surface, label, place = (side, away) => side * away) => {
    for (const side of [-1, 1]) for (const away of [8.5, 9.7]) {
      const o = place(side, away), x = point.x + right.x * o, z = point.z + right.z * o, y = drop(worlds.terrain, x, point.y + 6, z);
      checked++;
      if (y === null || y < surface(x, z) - 0.5) { deep++; first ??= `${label}, ${side * away}: ${(y - surface(x, z)).toFixed(2)}`; }
    }
  };
  for (let d = 0; d <= CLIMB_LENGTH - 60; d += 5) check(climbFrame(d), (x, z) => climbSurfaceAt(d, x, z), `climb ${d} m`, (side, away) => beyond(d, side, away));
  for (let d = 40; d < ROAD_LENGTH - 40; d += 5) check(roadFrame(d / ROAD_LENGTH), roadSurfaceHeightAt, `loop ${d} m`);
  console.log(`${deep} of ${checked} deeper than 0.5 m, first ${first}`);
  assert.ok(deep < checked * 0.02);
});

test('no rail stands on either road', () => {
  let bad = 0, first;
  for (const { positions, indices } of rails) for (let i = 0; i < indices.length; i += 3) {
    const corners = [0, 1, 2].map(k => new Vector3().fromArray(positions, indices[i + k] * 3));
    for (const p of [...corners, corners[0].clone().add(corners[1]).add(corners[2]).divideScalar(3)]) {
      if (outsideClimb(p.x, p.z) < 0.2 && !isOnPurpose(p.x, p.z) || nearestLoopPoint(p.x, p.z).away < HALF + 0.2) { bad++; first ??= p.toArray(); }
    }
  }
  assert.equal(bad, 0, `${bad} rail points on the road, first ${first}`);
});

test('rails line both sides and close the lower end', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (const { positions, indices } of rails) world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices));
  world.step();
  const blocked = (from, to) => {
    const direction = to.clone().sub(from), reach = direction.length();
    return world.castRay(new RAPIER.Ray(from, direction.normalize()), reach, true) !== null;
  };
  try {
    for (let d = 30; d < CLIMB_LENGTH - 80; d += 7) {
      const { point, right } = climbFrame(d), place = offset => { const p = point.clone().addScaledVector(right, offset); return p.setY(climbSurfaceAt(d, p.x, p.z) + 0.4); };
      for (const side of [-1, 1]) assert.ok(blocked(place(beyond(d, side, plazaExtra(d, side) ? 5 : 0)), place(beyond(d, side, plazaExtra(d, side) ? 8.6 : 7.6))), `Open edge at ${d} m`);
      if (d > TOLL.distance + MEDIAN.from && d < TOLL.distance + MEDIAN.to) assert.ok(blocked(place(medianAt(d) + 0.6), place(medianAt(d) - 0.6)), `Open wall at ${d} m`);
    }
    const start = climbFrame(0).point.clone(); start.y += 0.4;
    const { tangent, right } = climbFrame(0);
    for (let angle = 100; angle <= 260; angle += 5) {
      const a = angle * Math.PI / 180, out = tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a)).setY(0);
      assert.ok(blocked(start, start.clone().addScaledVector(out, 19)), `Lower end open at ${angle}`);
    }
    let paved = 0, mouth = 0;
    for (let d = 60; d < ROAD_LENGTH - 60; d += 7) {
      const { point, right } = roadFrame(d / ROAD_LENGTH), at = offset => { const p = point.clone().addScaledVector(right, offset); return p.setY(roadSurfaceHeightAt(p.x, p.z) + 0.4); };
      // Inside a hairpin kink the pavement runs on into the other leg, so no edge is there. Just outside it the rail is rounded off farther out.
      for (const side of [-1, 1]) if ([0, 1.5, 3].some(o => { const { x, z } = at(side * (RAIL_OFFSET + o)); return nearestLoopPoint(x, z).away < HALF; })) paved++;
      // The mouths of the side roads.
      else if ([0, 1.5, 3].some(o => { const { x, z } = at(side * (RAIL_OFFSET + o)); return outsideSideRoads(x, z) < 1; })) mouth++;
      else assert.ok([5, 7, 10].some(o => blocked(at(side * (o - 1)), at(side * (o + 3)))), `Open edge at ${d} m of the loop`);
    }
    assert.ok(paved <= 6, `${paved} places without an edge`);
    assert.ok(mouth > 0 && mouth <= 24, `${mouth} places open to the side roads`);
    // Straight through the join, on both sides of the middle.
    for (const offset of [-3.5, 0, 3.5]) for (let d = CLIMB_LENGTH - 60; d < CLIMB_LENGTH; d += 3) {
      const [a, b] = [d, d + 3].map(at => { const f = climbFrame(at); return f.point.addScaledVector(f.right, offset).add(new Vector3(0, 0.4, 0)); });
      assert.ok(!blocked(a, b), `Barrier across the join at ${d} m, ${offset}`);
    }
  } finally { world.free(); }
});

test('the closed lower end holds cars at 60 to 140 km/h from every line', () => {
  const dt = 1 / 120, world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), { point, tangent, right } = climbFrame(0), from = climbFrame(60);
  world.timestep = dt;
  for (const { friction, positions, indices } of solids) world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices).setFriction(friction));
  world.step();
  const escaped = [];
  let farthest = 0, fastest = 0, runs = 0;
  // The body, wheels and gears of climbPhysics.test.mjs.
  const drive = (kmh, offset, aside) => {
    const speed = kmh / 3.6, start = from.point.clone().addScaledVector(from.right, offset), ahead = from.tangent.clone().negate();
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y + S15.cgHeight + 0.25, start.z)
      .setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(ahead.x, ahead.z))).setLinvel(ahead.x * speed, ahead.y * speed, ahead.z * speed).setAngularDamping(0.15).setCanSleep(false).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(0.78, 0.12, 2.05, 0.05).setTranslation(0, -0.07, 0).setFriction(0.2).setRestitution(0.02)
      .setMassProperties(S15.mass, { x: 0, y: 0.1, z: 0 }, S15.inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.63, 0.2, 1).setTranslation(0, 0.42, -0.1).setMass(0).setFriction(0.25), body);
    const vehicle = new S15Vehicle(), aim = point.clone().addScaledVector(tangent, -60).addScaledVector(right, aside * 3);
    vehicle.wheels.forEach(wheel => { wheel.omega = speed / S15.radius; });
    let selector = { direction: 1, stoppedFor: 0 }, hit = 0, lost = false;
    for (let i = 0; i < 6 / dt && !lost; i++) {
      const p = new Vector3().copy(body.translation()), forward = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(body.rotation())), to = aim.clone().sub(p), along = p.clone().sub(point).dot(tangent);
      const steering = along > -8 && i < 4 / dt, angle = Math.atan2(forward.z * to.x - forward.x * to.z, forward.x * to.x + forward.z * to.z);
      const lock = Math.min(1, S15.wheelbase * 3.2 / (vehicle.speed * 0.65 + 4.5)), steer = steering ? Math.atan(2 * Math.sin(angle) / Math.max(4, Math.hypot(to.x, to.z)) * S15.wheelbase) * 1.3 / lock : 0;
      const throttle = steering ? Math.max(0, Math.min(1, (speed - vehicle.forwardSpeed) * 0.5)) : 1;
      selector = resolveDrive(selector, throttle, 0, vehicle.forwardSpeed, vehicle.speed, dt);
      vehicle.step(body, world, RAPIER, { steer: Math.max(-1, Math.min(1, steer)), throttle: selector.throttle, direction: selector.direction, braking: 0, handbrake: false, gear: gearForSpeed(vehicle.speed, 3), shifting: false, assistLevel: 'sport' }, dt);
      world.step();
      if (along < 0) { hit = Math.max(hit, vehicle.speed); farthest = Math.max(farthest, Math.hypot(p.x - point.x, p.z - point.z)); }
      lost = p.y < point.y - 1 || along < 0 && Math.hypot(p.x - point.x, p.z - point.z) > TURNAROUND + 0.65;
    }
    world.removeRigidBody(body);
    runs++;
    fastest = Math.max(fastest, hit);
    if (lost) escaped.push(`${kmh} km/h, line ${offset}, aim ${aside}`);
  };
  try {
    for (const kmh of [60, 100, 125, 140]) for (const offset of [-4.5, -2, 0, 2, 4.5]) for (const aside of [-14, -7, 0, 7, 14]) drive(kmh, offset, aside);
  } finally { world.free(); }
  console.log(`${runs} runs, up to ${(fastest * 3.6).toFixed(0)} km/h in the circle, car's middle reached ${farthest.toFixed(2)} m of ${(TURNAROUND + 0.65).toFixed(2)}`);
  assert.ok(fastest > 125 / 3.6, 'fast enough to matter');
  assert.deepEqual(escaped, []);
});

test('the high barrier stands round the turning circle only', () => {
  const heights = { end: 0, road: 0 };
  for (const { positions } of rails) for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3), away = Math.hypot(x - line[0].x, z - line[0].z);
    if (away < TURNAROUND + 1.5) heights.end = Math.max(heights.end, y - line[0].y);
    else if (away < 400) heights.road = Math.max(heights.road, y - climbSurfaceAt(nearestClimb(x, y - 0.4, z).distance, x, z));
  }
  assert.ok(heights.end >= 2.5 && heights.end <= 3.2, `${heights.end} m`);
  assert.ok(heights.road > 1.3 && heights.road < 1.5, `${heights.road} m`);
});
