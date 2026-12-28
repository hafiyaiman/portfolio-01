import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Ray, Vector3 } from 'three';
import { climbFrame, climbLegs } from '../../components/game/environment/climb.ts';
import { drivingFrame, START_POINTS } from '../../components/game/environment/route.ts';
import { bandAt, hasWall } from '../../components/game/environment/toll.ts';
import { CONIFER, crownRadius } from '../../components/game/world/forestCells.ts';
import { readClimbForest } from '../../components/game/world/climbForest.ts';
import { GUARDHOUSE, guardhousePlace, NAME_WALL, nameWallPlace } from '../../components/game/environment/entrance.ts';
import { ISLAND, lawnAt, PINES, placeAt, SIGN } from '../climb/entrance.mjs';
import { readGround } from '../climb/ground.mjs';
import { buildEntrance } from './entrance.mjs';
import { planRoute } from './climbRoadside.mjs';
import { planTowns } from './towns.mjs';
import { createTollAtlas } from './signs.mjs';

const forest = fs.readFileSync(process.env.CLIMB_FOREST ?? 'public/maps/genting/scenery/climb-forest.bin'), packed = readClimbForest(forest.buffer.slice(forest.byteOffset, forest.byteOffset + forest.length)), readClimb = () => packed.tiles.flatMap(packed.plantsOf);
const ground = await readGround(), atlas = await createTollAtlas(), { drawn, solid } = buildEntrance(atlas.uv, ground.heightAt);
const FRAMES = Array.from({ length: 360 }, (_, i) => ({ d: 40 + i / 4, ...climbFrame(40 + i / 4) }));
/** Metres from Sempah and across the road (+ is the left of a driver going up) of every corner. */
const spots = ({ positions }) => Array.from({ length: positions.length / 3 }, (_, i) => {
  const [x, y, z] = positions.subarray(i * 3, i * 3 + 3);
  let best;
  for (const { d, point, right } of FRAMES) { const dx = x - point.x, dz = z - point.z, away = Math.hypot(dx, dz); if (!best || away < best.away) best = { away, d, across: dx * right.x + dz * right.z, up: y - point.y }; }
  return best;
});
const corners = spots(drawn);

test('the guardhouse has an island as wide as the ground on the map', () => {
  for (let d = ISLAND.from + 4; d <= ISLAND.to; d += 2) assert.ok(Math.abs(bandAt(d) - 4.2) < 0.35, `${bandAt(d)} m at ${d}`);
  assert.ok(bandAt(40) === 0 && bandAt(150) === 0, 'one road before it, one wall after it');
});
test('it stands in the middle, ahead of the start and taller than a car', () => {
  const house = corners.filter(c => Math.abs(c.d - ISLAND.house) < 2.5 && c.across < 1 && c.across > -6 && c.up > 1.5);
  assert.ok(ISLAND.house > START_POINTS.sempah.distance + 15, 'the first thing a driver sees');
  assert.ok(house.length > 50 && Math.max(...house.map(c => c.up)) > 4 && Math.max(...house.map(c => c.up)) < 6.5);
});
test('nothing reaches over the lanes on either side', () => {
  for (const { d, across, up } of corners) {
    if (d < ISLAND.from - 1 || d > ISLAND.to + 1 || Math.abs(across) > 10) continue;
    // The arms of the lamps are not part of this.
    assert.ok(across < 0.75 && across > -bandAt(d) - 0.75, `${across} m across at ${d}, ${up} m up`);
  }
});
test('cars run into the island and the chains, and the start is clear of them', () => {
  assert.ok(hasWall(ISLAND.house));
  const chain = spots(solid), { point } = drivingFrame(START_POINTS.sempah.distance, 1), own = climbFrame(START_POINTS.sempah.distance);
  const car = (point.x - own.point.x) * own.right.x + (point.z - own.point.z) * own.right.z;
  assert.ok(chain.length && chain.every(c => c.d >= 59 && c.d <= ISLAND.from + 1));
  assert.ok(chain.every(c => c.across < car - 2.2), 'room beside the car at the start');
});
test('the name stands on the left, its letters towards the drivers going up, on the ground', () => {
  const wall = corners.filter(c => c.across > 13 && c.up > 1.6);
  assert.ok(Math.min(...wall.map(c => c.d)) > START_POINTS.sempah.distance && Math.max(...wall.map(c => c.d)) < 100);
  const { x, z, nx, nz } = SIGN.middle(), eye = climbFrame(START_POINTS.sempah.distance).point, to = [eye.x - x, eye.z - z], long = Math.hypot(...to);
  assert.ok((to[0] * nx + to[1] * nz) / long > 0.6, 'seen from the start');
  assert.ok(Math.abs(ground.heightAt(x, z) - lawnAt(x, z).level) < 0.4, 'the lawn carries it');
});
test('every face is painted, none is one flat colour', () => {
  const { u0, v0, u1, v1 } = atlas.uv.white;
  for (let i = 0; i < drawn.uvs.length; i += 2) assert.ok(!(drawn.uvs[i] >= u0 && drawn.uvs[i] <= u1 && drawn.uvs[i + 1] >= v0 && drawn.uvs[i + 1] <= v1), `corner ${i / 2}`);
});
test('what lies level is seen from above, and the kerb from both lanes', () => {
  const seen = { left: 0, right: 0, front: 0 }, { positions, indices, normals } = drawn;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromArray(positions, indices[i + k] * 3)), n = b.clone().sub(a).cross(c.clone().sub(a)), m = a.clone().add(b).add(c).divideScalar(3), own = corners[indices[i]];
    if (n.length() < 1e-9) continue;
    n.normalize();
    assert.ok(n.dot(new Vector3().fromArray(normals, indices[i] * 3)) > -0.5, 'light falls on the side that is drawn');
    if (own.d < ISLAND.from - 0.1 || own.d > ISLAND.to + 0.1 || Math.abs(own.across) > 6 || own.up > 0.4) continue;
    const { right, tangent, point } = climbFrame(own.d), side = n.dot(right);
    if (Math.abs(side) > 0.8 && own.up < 0.33 && Math.abs(m.y - point.y) < 0.4) seen[side > 0 ? 'left' : 'right']++;
    if (n.dot(tangent) < -0.8) seen.front++;
  }
  assert.ok(seen.left >= 40 && seen.right >= 40 && seen.front >= 2, JSON.stringify(seen));
  // Straight up, over a grid of the island and the strip beside the road, the first surface faces the sky.
  for (const [d, across] of [[95, -2.1], [83.8, -2.1], [102, -1.2], [70, 11.6], [90, 11.6]]) {
    const { x, z } = placeAt(d, across), ray = new Ray(new Vector3(x, climbFrame(d).point.y + 9, z), new Vector3(0, -1, 0)), hit = new Vector3();
    let up = 0;
    for (let i = 0; i < indices.length; i += 3) if (ray.intersectTriangle(...[0, 1, 2].map(k => new Vector3().fromArray(positions, indices[i + k] * 3)), true, hit)) up++;
    assert.ok(up > 0, `nothing to see from above at ${d}, ${across}`);
  }
});
test('the invented shops are gone', async () => {
  const { buildings } = await planTowns(ground), { climb } = await planRoute(ground);
  assert.deepEqual(buildings.filter(b => b.distance > 20 && b.distance < 160 && b.away < 60).map(b => b.prism.name), []);
  for (const s of climb.signs) if (s.d < 130 && s.side > 0) assert.ok(s.d < 58 || s.d > 104, `${s.name} stands in front of the name`);
});
test('a row of tall pines stands behind the name', () => {
  const pines = readClimb().filter(([x, , z, , , variant]) => variant === CONIFER && climbLegs(x, z, 60).some(leg => leg.distance > 50 && leg.distance < 130));
  assert.ok(pines.length >= 14, `${pines.length} pines`);
  assert.ok(PINES.length >= pines.length);
  for (const [x, , z, scale] of pines) assert.ok(SIGN.line().every(p => Math.hypot(p.x - x, p.z - z) > 0.4 * crownRadius(CONIFER) * scale), 'a pine grows through the wall');
});
test('places are counted across the road from the middle', () => {
  const { point, right } = climbFrame(86), p = placeAt(86, 3);
  assert.ok(Math.abs((p.x - point.x) * right.x + (p.z - point.z) * right.z - 3) < 1e-9);
});
/** Corners painted from a tile of the picture. */
const painted = tile => { const { u0, v0, u1, v1 } = atlas.uv[tile], E = 1e-4; return corners.map((_, i) => i).filter(i => drawn.uvs[i * 2] >= u0 - E && drawn.uvs[i * 2] <= u1 + E && drawn.uvs[i * 2 + 1] >= v0 - E && drawn.uvs[i * 2 + 1] <= v1 + E).map(i => Array.from(drawn.positions.subarray(i * 3, i * 3 + 3))); };
test('the light at night knows where the windows are', () => {
  const panes = painted('kioskWindow');
  assert.ok(panes.length >= 16);
  for (const [x, y, z] of panes) {
    const at = guardhousePlace(x, y, z), side = Math.max(Math.abs(at.x) - GUARDHOUSE.half[0], Math.abs(at.z) - GUARDHOUSE.half[1]);
    assert.ok(Math.abs(side + 0.05) < 0.02, `${side} m out of the wall`);
    assert.ok(Math.min(Math.abs(at.y - GUARDHOUSE.sill), Math.abs(at.y - GUARDHOUSE.head)) < 0.02, `${at.y} m up`);
  }
});
test('the light at night knows where the name is, and falls on its front', () => {
  const letters = painted('entranceName').map(p => nameWallPlace(...p));
  assert.ok(letters.length >= 16);
  for (const { along, up, out } of letters) {
    assert.ok(along > 0 && along < NAME_WALL.long && Math.abs(out + 0.1) < 0.04, `${along} m along, ${out} m out`);
    assert.ok(Math.min(Math.abs(up - 0.22), Math.abs(up - 2.16)) < 0.08, `${up} m up`);
  }
  const reader = climbFrame(START_POINTS.sempah.distance).point;
  assert.ok(nameWallPlace(reader.x, reader.y, reader.z).out > 5, 'its front is towards the start');
});
