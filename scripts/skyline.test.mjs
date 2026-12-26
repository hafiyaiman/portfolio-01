import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Vector3 } from 'three';
import { routeFrame } from '../components/game/environment/route.ts';
import { createRidgeOrder, decodeRidges } from '../components/game/graphics/lightingSettings.ts';
import { decodeSkyline, joinSkyline } from '../components/game/graphics/skyline.ts';
import { buildSkyline, encodeSkyline, OUTPUT, readResort, TALL } from './build-skyline.mjs';
import { readGround } from './climb/ground.mjs';

const read = file => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const land = decodeRidges(read(new URL('../public/maps/genting/scenery/ridges.bin', import.meta.url))), shipped = read(OUTPUT), skyline = decodeSkyline(shipped);
const ground = await readGround(), resort = await readResort(), model = await buildSkyline(resort, ground.heightAt), all = joinSkyline(land, skyline);
const firstTower = land.triangles.length / 3;

function boundsOf(positions, ids) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const i of ids) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], positions[i * 3 + k]); max[k] = Math.max(max[k], positions[i * 3 + k]); }
  return { min, max };
}
const idsOf = ({ first, count }) => skyline.triangles.subarray(first * 3, (first + count) * 3);

/** Calls hit(triangle, distance) for every front face that the ray meets. */
function cast(origin, d, triangles, positions, hit) {
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3;
    const ex = positions[b] - positions[a], ey = positions[b + 1] - positions[a + 1], ez = positions[b + 2] - positions[a + 2];
    const fx = positions[c] - positions[a], fy = positions[c + 1] - positions[a + 1], fz = positions[c + 2] - positions[a + 2];
    const px = d.y * fz - d.z * fy, py = d.z * fx - d.x * fz, pz = d.x * fy - d.y * fx, det = ex * px + ey * py + ez * pz;
    if (det < 1e-9) continue;
    const sx = origin.x - positions[a], sy = origin.y - positions[a + 1], sz = origin.z - positions[a + 2], u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const away = (fx * qx + fy * qy + fz * qz) / det;
    if (away > 0) hit(t / 3, away);
  }
}

const eyeAt = distance => routeFrame(distance).point.clone().add(new Vector3(0, 3.6, 0));
/** Rays from the road over the part of the view that holds the resort. */
function* raysAt(eye, step) {
  const angles = Array.from({ length: skyline.positions.length / 3 }, (_, i) => {
    const [x, y, z] = [0, 1, 2].map(k => skyline.positions[i * 3 + k] - eye.getComponent(k));
    return [Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))];
  });
  const [left, right, low, high] = [0, 1].flatMap(k => [Math.min(...angles.map(a => a[k])), Math.max(...angles.map(a => a[k]))]);
  for (let a = left; a < right; a += step) for (let h = low; h < high; h += step) yield new Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
}

/** What the horizon shows from the road: truth by distance against the painted order. */
function compare(distance, step) {
  const eye = eyeAt(distance), order = createRidgeOrder(all)(eye.x, eye.z, new Uint16Array(all.triangles.length));
  const result = { towers: 0, wrongKind: 0, wrongWall: 0 };
  for (const ray of raysAt(eye, step)) {
    let nearest = null, painted = null, best = Infinity;
    cast(eye, ray, order, all.positions, (t, away) => {
      painted = { away, tower: all.paint[order[t * 3] * 4 + 3] > 0, color: [...all.paint.subarray(order[t * 3] * 4, order[t * 3] * 4 + 3)] };
      if (away < best) { best = away; nearest = painted; }
    });
    if (!nearest) continue;
    if (nearest.tower) result.towers++;
    if (nearest.tower !== painted.tower) result.wrongKind++;
    else if (nearest.tower && nearest.color.some((v, k) => Math.abs(v - painted.color[k]) > 12)) result.wrongWall++;
  }
  return result;
}

test('the shipped skyline is what the script makes from the resort, small enough to go with the horizon', () => {
  assert.deepEqual(Buffer.from(shipped), encodeSkyline(model));
  assert.ok(skyline.triangles.length / 3 <= 3300, `${skyline.triangles.length / 3} triangles`);
  assert.ok(shipped.byteLength <= 90_000);
  assert.ok(land.positions.length / 3 + skyline.positions.length / 3 < 65536);
});

test('every tall block stands where the resort has it, with its height and nothing outside it', () => {
  const real = new Map(resort.meshes.map(m => [m.name, boundsOf(m.positions, m.indices)]));
  for (const block of model.blocks) {
    const { min, max } = real.get(block.name), ours = boundsOf(skyline.positions, idsOf(block));
    for (let k = 0; k < 3; k++) assert.ok(ours.min[k] >= min[k] - 0.3 && ours.max[k] <= max[k] + 0.3, `${block.name} reaches outside: ${ours.min} ${ours.max}, not ${min} ${max}`);
    for (const k of [0, 2]) assert.ok(ours.max[k] - ours.min[k] >= (max[k] - min[k]) * 0.75 - 3, `${block.name} is too narrow`);
    assert.ok(max[1] - ours.max[1] <= 14, `${block.name} is ${max[1] - ours.max[1]} m too low`);
  }
  const names = new Set(model.blocks.map(b => b.name));
  for (const name of ['Landmark_FirstWorld_Tower_1', 'Landmark_FirstWorld_Tower_2', 'Landmark_GentingGrand_Crown', 'Landmark_ChinSwee_Pagoda']) assert.ok(names.has(name), name);
  for (const { name, positions } of resort.meshes) {
    const { min, max } = real.get(name), base = ground.heightAt((min[0] + max[0]) / 2, (min[2] + max[2]) / 2);
    if (max[1] - base > TALL + 30) assert.ok(names.has(name), `${name} is missing (${positions.length})`);
  }
});

test('First World keeps its rainbow', () => {
  const block = model.blocks.find(b => b.name === 'Landmark_FirstWorld_Tower_1'), hues = new Set();
  for (const i of idsOf(block)) {
    const [r, g, b] = skyline.colors.subarray(i * 3, i * 3 + 3), high = Math.max(r, g, b), low = Math.min(r, g, b);
    if (high - low > 45) hues.add(high === r ? (g > b + 40 ? 'yellow' : 'red') : high === g ? 'green' : 'blue');
  }
  assert.ok(hues.size >= 3, [...hues].join());
});

test('land keeps its place in the joined mesh and only towers carry paint', () => {
  assert.deepEqual(all.positions.subarray(0, land.positions.length), land.positions);
  assert.deepEqual(all.triangles.subarray(0, land.triangles.length), land.triangles);
  for (let i = 0; i < all.paint.length / 4; i++) assert.equal(all.paint[i * 4 + 3], i < land.positions.length / 3 ? 0 : 255);
  assert.ok(all.triangles.subarray(firstTower * 3).every(v => v >= land.positions.length / 3));
});

test('hills hide the towers exactly where they stand in front of them', () => {
  for (const distance of [1500, 4500, 6000, 7900, 11200, 14400, 22800]) {
    const { towers, wrongKind, wrongWall } = compare(distance, distance < 9000 ? 0.0009 : 0.008);

    assert.ok(towers > 40, `${distance} m: only ${towers} rays meet a tower`);
    assert.ok(wrongKind <= towers * 0.03, `${distance} m: ${wrongKind} of ${towers} between hill and tower`);
    // The two parts of one hotel, 16 m apart, make up nearly all of these. From here that is a pixel or two.
    assert.ok(wrongWall <= towers * 0.065, `${distance} m: ${wrongWall} of ${towers} between towers`);
  }
});

test('the real buildings cover their distant copies, so no double image shows once cells draw', () => {
  const positions = resort.meshes.map(m => m.positions), offsets = [];
  let count = 0;
  for (const p of positions) { offsets.push(count); count += p.length / 3; }
  const real = { positions: new Float32Array(count * 3), triangles: Uint32Array.from(resort.meshes.flatMap((m, i) => Array.from(m.indices, v => v + offsets[i]))) };
  positions.forEach((p, i) => real.positions.set(p, offsets[i] * 3));
  for (const distance of [15800, 20000, 20678]) {
    const eye = eyeAt(distance);
    let towers = 0, bare = 0;
    for (const ray of raysAt(eye, 0.025)) {
      let copy = false, covered = false;
      cast(eye, ray, skyline.triangles, skyline.positions, (_, away) => {
        const at = eye.clone().addScaledVector(ray, away);
        copy ||= away > 550 && at.y > ground.heightAt(at.x, at.z);
      });
      if (!copy) continue;
      towers++;
      cast(eye, ray, real.triangles, real.positions, () => { covered = true; });
      if (!covered) bare++;
    }

    assert.ok(towers > 20 && bare <= towers * 0.02, `${distance} m: ${bare} of ${towers}`);
  }
});
