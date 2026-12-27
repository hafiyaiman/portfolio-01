// Run: node --experimental-strip-types --test scripts/scenery/toll.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { climbFrame, climbLegs, climbSurfaceAt } from '../../components/game/environment/climb.ts';
import { downAt, ISLANDS, MEDIAN, MEDIAN_HALF, medianAt, PLAZA, TOLL, TOLL_LANES } from '../../components/game/environment/toll.ts';
import { drivingFrame } from '../../components/game/environment/route.ts';
import { buildTollPlaza, planRoute } from './climbRoadside.mjs';
import { CEILING } from '../../components/game/graphics/nightLights.ts';
import { buildToll, TOLL_ISLANDS, tollFrame } from './toll.mjs';

const { climb } = await planRoute(), { material, meshes: [plaza, rates], tollSolid: solid, atlas } = await buildTollPlaza();
const { origin, x: left, z: back, heightAt } = tollFrame(), UP = new Vector3(0, 1, 0);
/** Every corner in the plaza's frame: metres to the left, above the pavement and towards an arriving driver. */
const local = mesh => Array.from({ length: mesh.positions.length / 3 }, (_, i) => {
  const p = new Vector3().fromArray(mesh.positions, i * 3).sub(origin), x = p.dot(left), z = p.x * back.x + p.z * back.z;
  return { x, z, y: p.y + origin.y - heightAt(x, z) };
});

test('the plaza has one picture of its own', async () => {
  const { width, height } = await sharp(material.texture).metadata();
  assert.equal(material.name, 'Toll');
  assert.ok(width <= 2048 && height <= 1024, `${width} x ${height}`);
  for (const { positions, normals, uvs, colors, indices } of [plaza, rates]) {
    assert.ok([positions, normals, uvs, colors].every(values => values.every(Number.isFinite)));
    assert.ok(indices.length > 0 && indices.every(i => i < positions.length / 3) && uvs.every(v => v >= 0 && v <= 1));
  }
  assert.ok(plaza.indices.length / 3 < 9000, `${plaza.indices.length / 3} triangles`);
});

test('nothing but paint and concrete lies in the lanes below the height bar', () => {
  for (const { x, y, z } of local(plaza)) if (y > 0.09 && y < 2.2 && Math.abs(z) < 30) {
    const lane = TOLL_LANES.find(({ from, to }) => x < from - 0.05 && x > to + 0.05);
    assert.ok(!lane, `something ${y.toFixed(2)} m high, ${x.toFixed(2)} m aside and ${z.toFixed(2)} m along`);
  }
});

/** Metres along the climb past the toll and across it, for every corner. The wall follows the road's bends. */
const road = mesh => Array.from({ length: mesh.positions.length / 3 }, (_, i) => {
  const p = new Vector3().fromArray(mesh.positions, i * 3), [leg] = climbLegs(p.x, p.z, 64), { point, right } = climbFrame(leg.distance);
  return { d: leg.distance, along: leg.distance - TOLL.distance, across: (p.x - point.x) * right.x + (p.z - point.z) * right.z, y: p.y - climbSurfaceAt(leg.distance, p.x, p.z) };
});
const isWall = ({ d, along, across }) => along > MEDIAN.from - 0.1 && along < MEDIAN.to + 0.1 && Math.abs(across - medianAt(d)) < MEDIAN_HALF + 0.02;

test('a wall without gaps parts the plaza from the way down', () => {
  const wall = road(solid).filter(isWall), stops = [...new Set(wall.map(p => Math.round(p.along * 10) / 10))].sort((a, b) => a - b);
  assert.ok(Math.abs(stops[0] - MEDIAN.from) < 0.15 && Math.abs(stops.at(-1) - MEDIAN.to) < 0.15);
  stops.slice(1).forEach((s, i) => assert.ok(s - stops[i] < 2.2, `gap at ${s}`));
  assert.ok(Math.max(...wall.map(p => p.y)) > 1.35 && Math.min(...wall.map(p => p.y)) < -0.25);
});

test('nothing stands on the way down or hangs low over it', () => {
  for (const mesh of [plaza, solid]) for (const { d, along, across, y } of road(mesh)) if (along > MEDIAN.from && along < MEDIAN.to && across < medianAt(d) - MEDIAN_HALF - 0.05) {
    assert.ok(y < 0.09 || y > 8, `${y.toFixed(2)} m high at ${along.toFixed(1)}, ${(across - downAt(d)).toFixed(1)} m beside its middle`);
  }
});

test('faces point outwards: solids are closed and paint faces the sky', () => {
  const p = (mesh, i) => new Vector3().fromArray(mesh.positions, i * 3);
  let volume = 0;
  const places = road(solid), o = p(solid, 0);
  for (let i = 0; i < solid.indices.length; i += 3) {
    const ids = [0, 1, 2].map(k => solid.indices[i + k]);
    if (!ids.every(id => isWall(places[id]))) continue;
    const [a, b, c] = ids.map(id => p(solid, id).sub(o));
    volume += a.dot(b.cross(c)) / 6;
  }
  const whole = (MEDIAN.to - MEDIAN.from) * MEDIAN_HALF * 2 * 1.7;
  assert.ok(Math.abs(volume / whole - 1) < 0.15, `${volume} m3 of ${whole}`);
  const drawn = road(plaza);
  for (let i = 0; i < plaza.indices.length; i += 3) {
    const ids = [0, 1, 2].map(k => plaza.indices[i + k]);
    if (!ids.every(id => drawn[id].y > 0.02 && drawn[id].y < 0.075)) continue;
    const [a, b, c] = ids.map(id => p(plaza, id));
    assert.ok(b.sub(a).cross(c.sub(a)).y >= 0, `paint faces down at ${drawn[ids[0]].along}, ${drawn[ids[0]].across}`);
  }
});

test('cars run into every island and the wall and nothing else', () => {
  const places = road(solid), all = local(solid), corners = all.filter((_, i) => !isWall(places[i]));
  for (const { x } of corners) assert.ok(TOLL_ISLANDS.some(island => Math.abs(x - island.x) < island.half + 0.01), `${x} m aside`);
  for (const island of TOLL_ISLANDS) {
    const own = corners.filter(({ x }) => Math.abs(x - island.x) < island.half + 0.01);
    assert.ok(Math.max(...own.map(p => p.y)) > 0.9 && Math.min(...own.map(p => p.y)) < 0);
    assert.ok(Math.max(...own.map(p => p.z)) > -ISLANDS.from - 1.5 && Math.min(...own.map(p => p.z)) < -ISLANDS.to + 0.1);
  }
  assert.ok(TOLL_ISLANDS[0].x < PLAZA.left && TOLL_ISLANDS.at(-1).x - TOLL_ISLANDS.at(-1).half > PLAZA.right);
});

test('the straight lanes leave room for a car that is put on the bending road', () => {
  for (let d = TOLL.distance - 13; d <= TOLL.distance + 11; d += 0.5) {
    const { point, tangent } = drivingFrame(d, 1), aside = new Vector3(tangent.z, 0, -tangent.x).normalize();
    for (const s of [-0.9, 0.9]) for (const l of [-2.2, 0, 2.2]) {
      const x = point.clone().addScaledVector(aside, s).addScaledVector(tangent, l).sub(origin).dot(left);
      assert.ok(TOLL_ISLANDS.every(island => Math.abs(x - island.x) > island.half + 0.05), `${x} m aside at ${d - TOLL.distance}`);
    }
  }
});

test('no lettering is mirrored, upside down or turned away from the driver', () => {
  const lettered = ['tollName', 'tollSpecial', 'tollLed', 'tollBanner', 'tollIsland', 'limit20', 'height21', 'tollRates'], seen = new Set();
  for (const mesh of [plaza, rates]) for (let t = 0; t < mesh.indices.length; t += 3) {
    const ids = [0, 1, 2].map(k => mesh.indices[t + k]), [a, b, c] = ids.map(i => new Vector3().fromArray(mesh.positions, i * 3)), [ta, tb, tc] = ids.map(i => [mesh.uvs[i * 2], mesh.uvs[i * 2 + 1]]);
    const u = (ta[0] + tb[0] + tc[0]) / 3, v = (ta[1] + tb[1] + tc[1]) / 3, name = lettered.find(n => { const r = atlas.uv[n]; return u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1; });
    if (!name) continue;
    const e1 = b.sub(a), e2 = c.sub(a), front = e1.clone().cross(e2).normalize(), across = UP.clone().cross(front);
    const [u1, v1, u2, v2] = [tb[0] - ta[0], tb[1] - ta[1], tc[0] - ta[0], tc[1] - ta[1]], area = u1 * v2 - u2 * v1;
    assert.ok(e1.clone().multiplyScalar(v2).addScaledVector(e2, -v1).divideScalar(area).dot(across) > 0, `${name} is mirrored`);
    assert.ok(e2.clone().multiplyScalar(u1).addScaledVector(e1, -u2).divideScalar(area).y < 0, `${name} is upside down`);
    if (mesh === plaza) assert.ok(front.dot(back) > 0.95, `${name} faces away`);
    seen.add(name);
  }
  assert.deepEqual([...seen].sort(), lettered.sort());
});

test('a board shows the rates before the toll', () => {
  const [board, ...more] = climb.signs.filter(s => s.name === 'tollRates');
  assert.ok(board && !more.length && board.heading === 1);
});

test('white lamps burn under the roof over every lane, high enough for lorries', () => {
  const { floods } = buildToll(new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 0, v1: 0 }) })), over = floods.map(p => {
    const from = p.clone().sub(origin), x = from.dot(left), z = from.x * back.x + from.z * back.z;
    return { x, z, y: p.y - heightAt(x, z) };
  });
  for (const { from, to } of TOLL_LANES) assert.equal(over.filter(({ x }) => x < from && x > to).length, 3);
  for (const { x, y, z } of over) {
    assert.ok(y > 4.8 && y < 6.2, `${y}`);
    // The shader knows them by where they are.
    const seen = tollPlace(x, z);
    assert.ok(Math.abs(seen.z) < 6.3 && seen.inside, `${x}, ${z}`);
  }
});

/** The same sums as tollPlace in nightLights.ts. */
function tollPlace(x, z) {
  const p = origin.clone().addScaledVector(left, x).addScaledVector(back, z), [ax, az] = CEILING.across, dx = p.x - CEILING.x, dz = p.z - CEILING.z;
  return { z: dx * az - dz * ax, inside: Math.abs(dx * ax + dz * az) < CEILING.half[0] };
}

test('the light of the toll points the way the drivers come from', () => {
  assert.ok(tollPlace(0, 10).z > 9.9 && tollPlace(0, 10).z < 10.1);
  assert.ok(Math.abs(CEILING.floor - heightAt(0, 0) - 0) < 0.6);
});
