import assert from 'node:assert/strict';
import test from 'node:test';
import { Ray, Triangle, Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame, outsideClimb } from '../../components/game/environment/climb.ts';
import { plazaExtra } from '../../components/game/environment/toll.ts';
import { ROAD_WIDTH } from '../../components/game/environment/track.ts';
import { cellKey } from '../../components/game/world/cells.ts';
import { readGround } from '../climb/ground.mjs';
import { LOOP_AREA } from '../climb/land.mjs';
import { readMap } from '../climb/sources.mjs';
import { along, edgesOf, inside, push, TILES } from './resort.mjs';
import { buildTowns, CLEAR, frontOf, outlinePoints, outsideRoads, overlap, planTowns, townFootprints } from './towns.mjs';

const ground = await readGround(), { buildings, forecourts, island } = await planTowns(ground), { meshes } = await buildTowns(ground, { name: 'Resort' });
const byName = new Map(meshes.map(mesh => [mesh.name, mesh])), { places } = await readMap();
const meshOf = id => byName.get(`town_${id}`), pointsOf = mesh => Array.from({ length: mesh.positions.length / 3 }, (_, i) => [...mesh.positions.subarray(i * 3, i * 3 + 3)]);
const topOf = mesh => Math.max(...pointsOf(mesh).map(p => p[1]));

test('mapped buildings stand where the map puts them, or directly away from the road', () => {
  // A row on a slope is several bays of one mapped outline.
  const mapped = [...Map.groupBy(buildings.filter(b => b.mapped), b => b.id).values()].map(bays => ({ ...bays[0], loop: bays.flatMap(b => b.prism.loop) }));
  assert.ok(mapped.length >= 150, `${mapped.length} mapped buildings`);
  for (const { id, shift, loop } of mapped) {
    const { outline } = places.find(place => place.id === id), middle = loop => [0, 1].map(axis => (Math.min(...loop.map(p => p[axis])) + Math.max(...loop.map(p => p[axis]))) / 2);
    const [a, b] = [middle(outline), middle(loop)];
    assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - shift) < 1.5, `${id} moved more than the ${shift} m on record`);
  }
  const shifted = mapped.filter(b => b.shift);
  console.log('moved clear of the road:', shifted.map(b => `${b.id} ${b.shift} m`).join(', '));
  assert.ok(shifted.length <= 5);
});

test('the named places of Gohtong Jaya are there', () => {
  // Temple, memorial hall, hotel, guard post, 26 storeys, food court at Sempah.
  for (const id of [694055760, 1213406844, 483576460, 175769626, 944801795, 386815908]) assert.ok(meshOf(id), `${id} is missing`);
  const vista = buildings.find(b => b.id === 944801795).prism;
  assert.ok(vista.height > 78 && vista.height < 92);
  const temple = buildings.find(b => b.id === 694055760), gate = topOf(meshOf(694055760)) - temple.prism.base;
  assert.ok(gate > 10 && gate < 16, `gate tower ${gate.toFixed(1)} m`);
  assert.ok(buildings.filter(b => b.kind === 'shop' && b.distance > 7000 && b.distance < 9000).length >= 15);
});

test('nothing stands on or close to either road', () => {
  let checked = 0;
  for (const mesh of meshes) {
    const { positions: p, indices } = mesh, own = buildings.find(b => b.prism.name === mesh.name), limit = own?.mapped === false ? CLEAR.row - 2.5 : 3;
    if (own && own.away > 200) continue;
    for (let t = 0; t < indices.length; t += 3) for (let k = 0; k < 3; k++) {
      const i = indices[t + k] * 3, j = indices[t + (k + 1) % 3] * 3, steps = Math.ceil(Math.hypot(p[i] - p[j], p[i + 2] - p[j + 2]) / 8) || 1;
      for (let s = 0; s < steps; s++) {
        const x = p[i] + (p[j] - p[i]) * s / steps, z = p[i + 2] + (p[j + 2] - p[i + 2]) * s / steps, away = outsideAt(x, z);
        checked++;
        assert.ok(away >= limit, `${mesh.name} is ${away.toFixed(1)} m from the pavement`);
      }
    }
  }
  assert.ok(checked > 10_000);
});
const known = new Map();
function outsideAt(x, z) {
  const key = `${Math.round(x * 4)},${Math.round(z * 4)}`;
  if (!known.has(key)) known.set(key, outsideRoads([x, z]));
  return known.get(key);
}

test('no building overlaps another, a forecourt or the roundabout bed', () => {
  const outlines = [...buildings.map(b => b.prism.loop), ...forecourts.map(f => f.outline), island.outline];
  for (let i = 0; i < outlines.length; i++) for (let j = 0; j < i; j++) {
    if (Math.hypot(outlines[i][0][0] - outlines[j][0][0], outlines[i][0][1] - outlines[j][0][1]) > 400) continue;
    // Bays of one row share their party walls.
    if (buildings[i]?.bay && buildings[i].id === buildings[j].id) continue;
    // A forecourt shares its back edge with its own building.
    const court = forecourts[i - buildings.length], other = forecourts[j - buildings.length];
    if (court?.outline.slice(0, 2).every(p => outlines[j].includes(p))) continue;
    // The forecourts of the bays of one row share their sides, and their corners touch the next bay.
    if (court && buildings.some(b => b.bay && b.prism.name === court.owner) && court.row === (other ? other.row : buildings[j]?.id)) continue;
    assert.ok(!overlap(outlines[i], outlines[j]), `${i} and ${j} overlap`);
  }
});

test('every wall reaches the ground and every roof clears it', () => {
  let checked = 0;
  for (const { prism, special, id, bay } of buildings) {
    const { positions, indices } = byName.get(prism.name), corner = i => new Vector3().fromArray(positions, i * 3), ray = new Ray(), hit = new Vector3();
    const faces = Array.from({ length: indices.length / 3 }, (_, t) => [0, 1, 2].map(k => corner(indices[t * 3 + k])));
    for (const p of prism.loop) assert.ok(prism.top >= ground.heightAt(...p) + 1.5, `${prism.name} is buried at ${p.map(Math.round)}`);
    if (special === 'canopy') continue;
    for (const { a, b, n, length } of edgesOf(prism.loop)) for (let i = 0, count = Math.max(1, Math.round(length / 6)); length > 1 && i < count; i++) {
      const p = push(along(a, b, (i + 0.5) / count), n, 0.3), x = p[0] - n[0] * 3, z = p[1] - n[1] * 3;
      // The next bay's outer walls, checked on their own, close off the foot of a party wall.
      if (bay && buildings.some(b => b.id === id && b.prism !== prism && inside(p, b.prism.loop))) continue;
      // Looking at the wall's foot from outside, just above the ground, there is a wall.
      ray.origin.set(p[0] + n[0] * 2.5, ground.heightAt(...p) + 0.1, p[1] + n[1] * 2.5);
      ray.direction.set(x - ray.origin.x, 0, z - ray.origin.z).normalize();
      assert.ok(faces.some(([q, r, s]) => ray.intersectTriangle(q, r, s, false, hit) && hit.distanceTo(ray.origin) < 6), `${prism.name} floats at ${p.map(Math.round)}`);
      checked++;
    }
  }
  assert.ok(checked > 3000);
  assert.ok(island.high - island.low < 6);
});

test('no front is buried: the ground outside is at most 0.5 m above the floor', () => {
  const buried = buildings.map(({ prism, road, distance }) => {
    const { a, b, n } = frontOf(prism.loop, road), above = Array.from({ length: 21 }, (_, i) => ground.heightAt(...push(along(a, b, i / 20), n, 1)) - prism.base);
    return { name: `${prism.name} at ${distance.toFixed(0)} m`, above: Math.max(...above) };
  }).filter(({ above }) => above > 0.5).sort((a, b) => b.above - a.above);
  assert.equal(buried.length, 0, `${buried.length} fronts: ${buried.slice(0, 6).map(({ name, above }) => `${name} by ${above.toFixed(1)} m`).join(', ')}`);
});

test('forecourts lie on the ground, meet the shop floor, and end at grade towards the road', () => {
  assert.ok(forecourts.length >= 100, `${forecourts.length} forecourts`);
  for (const { outline: [a, b, c, d], depth, topAt, owner } of forecourts) {
    const { base } = buildings.find(({ prism }) => prism.name === owner).prism;
    for (let s = 0; s <= 1; s += 0.05) {
      assert.ok(Math.abs(topAt(s, 0) - base) < 0.2, `${owner}: the walk is not level with the floor`);
      for (let out = 0.5; out <= depth; out += 0.5) {
        const p = along(along(a, b, s), along(d, c, s), out / depth);
        assert.ok(ground.heightAt(...p) < topAt(s, out) + 0.1, `the hill rises through the forecourt of ${owner}`);
      }
      const edge = topAt(s, depth) - ground.heightAt(...along(d, c, s));
      assert.ok(edge < 1.3, `the forecourt of ${owner} ends ${edge.toFixed(1)} m up in the air`);
    }
  }
});

test('invented rows stand close to the road behind pavement that fills the gap to the verge', () => {
  const rows = buildings.filter(b => !b.mapped);
  assert.ok(rows.length >= 25, `${rows.length} rows`);
  for (const { prism, away, distance, road } of rows) {
    const court = forecourts.find(({ owner }) => owner === prism.name), kerb = court && Math.min(...outlinePoints(court.outline, 1).map(p => outsideRoads(p)));
    const { right } = climbFrame(distance), side = (prism.loop[0][0] - road[0]) * right.x + (prism.loop[0][1] - road[1]) * right.z;
    assert.ok(away <= ROAD_WIDTH / 2 + plazaExtra(distance, side) + CLEAR.row + 4.1, `${prism.name} stands ${away.toFixed(1)} m from the centreline`);
    assert.ok(court?.depth >= 4 && kerb >= CLEAR.forecourt && kerb < CLEAR.forecourt + 5, `${prism.name}: ${court?.depth} m of forecourt, ${kerb} m from the pavement`);
  }
});

test('the long shop rows by the road step down with the hill', () => {
  const bays = buildings.filter(b => b.id === 1557234834).map(({ prism, road }) => ({ prism, ...frontOf(prism.loop, road) }));
  assert.ok(bays.length >= 4, `${bays.length} bays`);
  for (const { prism, a, b, n } of bays) for (let i = 0; i <= 10; i++) {
    const below = prism.base - ground.heightAt(...push(along(a, b, i / 10), n, 1));
    assert.ok(below < 1.8, `the floor of ${prism.name} is ${below.toFixed(1)} m up in the air`);
  }
});

test('buildings stay over cells that have ground', () => {
  const cells = new Set(ground.cells.map(cell => cell.key));
  for (const { name, positions: p, indices } of meshes) for (let t = 0; t < indices.length; t += 3) {
    const [x, z] = [0, 2].map(axis => (p[indices[t] * 3 + axis] + p[indices[t + 1] * 3 + axis] + p[indices[t + 2] * 3 + axis]) / 3);
    assert.ok(cells.has(cellKey(x, z)) || (x > LOOP_AREA.minX && x < LOOP_AREA.maxX && z > LOOP_AREA.minZ && z < LOOP_AREA.maxZ), `${name} has no ground at ${x}, ${z}`);
  }
});

test('footprints cover everything the towns stand on', async () => {
  const prints = await townFootprints(ground);
  // And the roundabout bed and the lawn at Genting Sempah.
  assert.equal(prints.length, buildings.length + forecourts.length + 2);
  for (const { outline } of prints) assert.ok(outline.length >= 3 && outline.flat().every(Number.isFinite));
  for (const { prism } of buildings) assert.ok(prints.some(({ outline }) => outline === prism.loop));
});

test('signs face the road and read left to right', () => {
  const boards = ['restoran', 'kedai', 'hotel', 'dewan', 'minyak', 'polis'], seen = new Map();
  for (const { prism, road } of buildings) {
    const { positions: p, uvs, normals: n, indices } = byName.get(prism.name);
    for (let t = 0; t < indices.length; t += 6) for (const tile of boards) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]], [u0, v0, u1, v1] = TILES[tile], e = 2e-4;
      if (![a, b, c].every(i => uvs[i * 2] > u0 - e && uvs[i * 2] < u1 + e && uvs[i * 2 + 1] > v0 - e && uvs[i * 2 + 1] < v1 + e)) continue;
      const right = [p[b * 3] - p[a * 3], p[b * 3 + 2] - p[a * 3 + 2]];
      assert.ok(right[0] * n[a * 3 + 2] - right[1] * n[a * 3] > 0 && uvs[b * 2] > uvs[a * 2], `${prism.name} sign is mirrored`);
      assert.ok((road[0] - p[a * 3]) * n[a * 3] + (road[1] - p[a * 3 + 2]) * n[a * 3 + 2] > 0, `${prism.name} sign faces away`);
      seen.set(tile, (seen.get(tile) ?? 0) + 1);
    }
  }
  for (const tile of boards) assert.ok(seen.get(tile) >= 1, `no ${tile} sign`);
});

test('geometry is sound, repeatable and cheap', async () => {
  const cells = new Map();
  let triangles = 0;
  for (const m of meshes) {
    const vertices = m.positions.length / 3;
    assert.deepEqual([m.normals.length, m.uvs.length, m.colors.length], [vertices * 3, vertices * 2, vertices * 3], m.name);
    for (const key of ['positions', 'normals', 'uvs', 'colors']) assert.ok(m[key].every(Number.isFinite), `${m.name} ${key}`);
    assert.ok([...m.uvs, ...m.colors].every(v => v >= 0 && v <= 1), `${m.name} ranges`);
    for (let t = 0; t < m.indices.length; t += 3) {
      const corners = [0, 1, 2].map(k => new Vector3().fromArray(m.positions, m.indices[t + k] * 3)), face = new Triangle(...corners);
      if (face.getArea() > 0.12) assert.ok(face.getNormal(new Vector3()).dot(new Vector3().fromArray(m.normals, m.indices[t] * 3)) > 0.5, `${m.name} is wound inside out`);
    }
    triangles += m.indices.length / 3;
    const key = cellKey(m.positions[0], m.positions[2]);
    cells.set(key, (cells.get(key) ?? 0) + m.indices.length / 3);
  }
  console.log(`${buildings.length} buildings, ${buildings.filter(b => !b.mapped).length} invented rows, ${triangles} triangles, at most ${Math.max(...cells.values())} in a cell`);
  assert.ok(triangles < 60_000 && Math.max(...cells.values()) < 8_000);
  const again = await buildTowns(await readGround(), { name: 'Resort' });
  again.meshes.forEach((m, i) => assert.deepEqual(m.positions, meshes[i].positions));
});

test('no town building hides the road ahead', () => {
  for (let d = 0; d < CLIMB_LENGTH - 60; d += 10) {
    const a = climbFrame(d).point, b = climbFrame(d + 45).point;
    for (let s = 0.1; s < 1; s += 0.1) {
      const x = a.x + (b.x - a.x) * s, z = a.z + (b.z - a.z) * s;
      if (outsideClimb(x, z) < 0) continue;
      const hit = buildings.find(({ prism }) => inside([x, z], prism.loop) && prism.top > a.y + 1.5);
      assert.ok(!hit, `${hit?.prism.name} blocks the view at ${d} m`);
    }
  }
});
