import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { betweenWays, clearLegs, CLIMB_LENGTH, climbFrame, climbSurfaceAt, outsideClimb, TURNAROUND } from '../components/game/environment/climb.ts';
import { bandAt, lowerWallAt, MEDIAN_HALF, medianAt, plazaExtra } from '../components/game/environment/toll.ts';
import { RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../components/game/environment/track.ts';
import { PRESETS } from '../components/game/graphics/quality.ts';
import { ForestTiles, packClimbForest, readClimbForest, TILE } from '../components/game/world/climbForest.ts';
import { binTrees, CLUMPS, crownRadius, fillInstances, ForestView, plantKind, prepareTrees, roomFor, TREE_VARIANTS, TREES, treeTop, VERGE } from '../components/game/world/forestCells.ts';
import { placeClimbForest, readLoopPlants, replantClimb } from './build-climb-forest.mjs';
import { checkFarPlants, createCover, isAroundHill } from './build-plants.mjs';
import { PINES, SIGN } from './climb/entrance.mjs';
import { lane, readSite, slopeLookup, TRUNK } from './climb/site.mjs';
import { VERGE as STRIP, wallTypeAt } from './climb/road.mjs';
import { readAccessor, readGlb } from './lib/glb.mjs';
import { loadGeometryGLB } from './load-gltf-geometry.mjs';
import { planRoute } from './scenery/climbRoadside.mjs';
import { buildResort } from './scenery/resort.mjs';
import { buildTowns } from './scenery/towns.mjs';

const SCENERY = 'public/maps/genting/scenery/';
const bytes = fs.readFileSync(process.env.CLIMB_FOREST ?? `${SCENERY}climb-forest.bin`), packed = readClimbForest(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const plants = packed.tiles.flatMap(packed.plantsOf), site = await readSite(), loopPlants = await readLoopPlants();
const loopTrees = prepareTrees(JSON.parse(fs.readFileSync('public/maps/genting/blender/forest.json', 'utf8')), packed.moves);
const { scene: models } = await loadGeometryGLB(fs.readFileSync(`${SCENERY}rainforest.glb`));
const crown = variant => TREES.includes(variant) || CLUMPS.includes(variant), start = climbFrame(0).point;
const label = ([x, , z, , , variant]) => `${plantKind(variant)} ${variant} at ${x.toFixed(1)}, ${z.toFixed(1)}`;

test('the file is small', () => {
  assert.ok(bytes.length < 1.01e6, `${bytes.length} bytes`);
  console.log(`${plants.length} plants in ${packed.tiles.length} tiles, ${bytes.length} bytes`);
});

test('the script plants the hill of the Papan Suhu the same again and leaves every plant far from it as it is', async () => {
  const made = await placeClimbForest(site, loopPlants), again = replantClimb(packed, made);
  assert.ok(Buffer.from(packClimbForest(again.plants, again.moves)).equals(bytes));
  assert.match(checkFarPlants(plants, again.plants), /as before/);
  // One tree less by the hill gives every plant along the climb other random numbers; none of those may come through.
  const shuffled = { ...made, plants: made.plants.map(([x, y, z, scale, yaw, variant], i) => isAroundHill(x, z) ? [x, y, z, scale, yaw, variant] : [x + (i % 3) - 1, y, z, 1, yaw, variant]) };
  assert.match(checkFarPlants(plants, replantClimb(packed, shuffled).plants), /as before/);
  assert.throws(() => checkFarPlants(plants, shuffled.plants), /changed/);
});

/** Plants on the ground between the two ways of the climb, and all others. */
const median = plants.filter(([x, , z]) => outsideClimb(x, z) < 0), outer = plants.filter(([x, , z]) => outsideClimb(x, z) >= 0);

test('between the two ways plants stand on the slope and clear of both walls: a hedge where it is narrow, trees where it is wide', () => {
  let trees = 0, bushes = 0;
  for (const plant of median) {
    const [x, y, z, scale, , variant] = plant, room = betweenWays(x, z), [leg] = clearLegs(x, z, 0), foot = y - climbSurfaceAt(leg.distance, x, z), radius = crownRadius(variant) * scale;
    assert.ok(room > 0.3, `${label(plant)} stands ${room} m from a wall, on the road`);
    assert.ok(foot < 0 && foot > -1.6, `${label(plant)} stands ${foot} m above the ground`);
    // Only the crown of a tree reaches over a wall, above the cars; everything else stays between the walls.
    if (TREES.includes(variant)) { trees++; assert.ok(bandAt(leg.distance) > 7 && radius < room + 1.4, label(plant)); }
    else { bushes++; assert.ok(radius < room + 0.2, `${label(plant)} reaches over a wall`); }
    const reach = (TRUNK[variant] ?? 0) * scale, low = Math.min(...Array.from({ length: 8 }, (_, i) => climbSurfaceAt(leg.distance, x + Math.cos(i * Math.PI / 4) * reach, z + Math.sin(i * Math.PI / 4) * reach)));
    assert.ok(y - low < 0.12, `${label(plant)} shows ${y - low} m of its foot`);
    assert.ok(!site.furniture(x, z, 1), `${label(plant)} stands in a lamp`);
  }
  console.log(`Between the ways: ${trees} trees, ${bushes} smaller plants`);
  // The views on the billboards cost some trees.
  assert.ok(trees > 130 && bushes > 3000);
});

test('bushes between the ways leave the shrubs on a hedge or a strip free', () => {
  let beside = 0;
  for (const plant of median) {
    const [x, , z, scale, , variant] = plant, [{ distance: d }] = clearLegs(x, z, 0), { point, right } = climbFrame(d), across = (x - point.x) * right.x + (z - point.z) * right.z;
    if (TREES.includes(variant) || variant === VERGE) continue;
    for (const [way, away] of [['up', medianAt(d) - across], ['down', across - lowerWallAt(d)]]) if (['hedge', 'strip'].includes(wallTypeAt(d, way))) {
      beside++;
      assert.ok(away - MEDIAN_HALF - crownRadius(variant) * scale > 0.1, `${label(plant)} reaches into the ${way} wall at ${d.toFixed(0)}`);
    }
  }
  assert.ok(beside > 300, `${beside}`);
});

test('nothing grows on either road, over a barrier, in the turning area, in a building or in front of a sign', () => {
  for (const plant of outer) {
    const [x, , z, scale, , variant] = plant, radius = crownRadius(variant) * scale, climb = site.climbDistance(x, z);
    const away = Math.min(climb, site.loopDistance(x, z));
    assert.ok(away >= RAIL_OFFSET + 0.95, `${label(plant)} is ${away} m from a road`);
    assert.ok(away - radius > RAIL_OFFSET, `${label(plant)} reaches over a barrier`);
    assert.ok(Math.hypot(x - start.x, z - start.z) > TURNAROUND + 1.6, `${label(plant)} is in the turning area`);
    // The pines at Genting Sempah stand on its lawn, clear of the wall with the name.
    if (PINES.some(p => Math.hypot(p.x - x, p.z - z) < 0.1)) assert.ok(SIGN.line().every(p => Math.hypot(p.x - x, p.z - z) > SIGN.deep + 0.8), `${label(plant)} stands in the wall`);
    else assert.ok(site.buildingDistance(x, z) > (variant === VERGE ? 2 : radius + 1), `${label(plant)} touches a building`);
    if (climb < 90) assert.ok(!site.furniture(x, z, variant === VERGE ? 1.5 : radius), `${label(plant)} hides a sign`);
    const slope = climb < 60 ? site.slopeAt(x, z) : null;
    assert.ok(!slope || slope.behind >= 0.9, `${label(plant)} grows through a concrete slope`);
  }
});

// Every drawn part of every building from above, eaves, awnings and forecourts included.
const course = await readGlb('public/maps/genting/blender/course.glb');
const readPrimitive = (node, p) => ({ positions: readAccessor(course.gltf, course.views, p.attributes.POSITION), indices: readAccessor(course.gltf, course.views, p.indices) });
const drawn = [...(await buildResort({ ...course, readPrimitive })).meshes, ...(await buildTowns(site.ground, { name: 'Resort' })).meshes];

test('no plant stands inside or reaches over a building of the towns or the resort', () => {
  const BIN = 16, bins = new Map();
  for (const { name, positions: p, indices } of drawn) for (let t = 0; t < indices.length; t += 3) {
    const corners = [0, 1, 2].map(k => [p[indices[t + k] * 3], p[indices[t + k] * 3 + 2]]), xs = corners.map(c => c[0]), zs = corners.map(c => c[1]);
    for (let i = Math.floor(Math.min(...xs) / BIN); i <= Math.max(...xs) / BIN; i++) for (let j = Math.floor(Math.min(...zs) / BIN); j <= Math.max(...zs) / BIN; j++) {
      if (!bins.has(`${i}:${j}`)) bins.set(`${i}:${j}`, []);
      bins.get(`${i}:${j}`).push({ name, corners });
    }
  }
  const distanceTo = (corners, x, z) => {
    // Walls are lines from above and have no inside.
    const [a, b, c] = corners, flat = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) > 1e-3;
    let best = Infinity, left = 0, right = 0;
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 3], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
      if (dx * (z - az) - dz * (x - ax) > 0) left++; else right++;
    });
    return flat && !(left && right) ? 0 : best;
  };
  const bad = [];
  for (const plant of plants) {
    const [x, , z, scale, , variant] = plant, radius = variant === VERGE ? 0.5 : crownRadius(variant) * scale, reach = Math.ceil(radius / BIN);
    let hit = null;
    for (let i = -reach; i <= reach && !hit; i++) for (let j = -reach; j <= reach && !hit; j++) hit = bins.get(`${Math.floor(x / BIN) + i}:${Math.floor(z / BIN) + j}`)?.find(({ corners }) => distanceTo(corners, x, z) < radius);
    if (hit) bad.push(`${label(plant)} in ${hit.name}`);
  }
  assert.equal(bad.length, 0, `${bad.length} plants, such as ${bad.slice(0, 5).join('; ')}`);
});

test('nothing grows on faces steeper than 60 degrees', () => {
  const steep = plants.filter(([x, , z]) => [[3, 0], [0, 3], [2.12, 2.12], [2.12, -2.12]].some(([dx, dz]) => Math.abs(site.heightAt(x + dx, z + dz) - site.heightAt(x - dx, z - dz)) / 6 > 1.75));
  assert.equal(steep.length, 0, `${steep.length} plants, such as ${steep.slice(0, 5).map(label).join('; ')}`);
});

test('a driver on the loop sees the Chin Swee hall and pagoda over an open forecourt', () => {
  const near = ([x, , z]) => Math.hypot(x - 470, z - 225) < 220, all = [...plants, ...loopTrees, ...loopPlants].filter(near);
  const crowns = all.filter(([, , , , , variant]) => variant !== VERGE).map(([x, y, z, scale, , variant]) => ({ x, z, r: crownRadius(variant) * scale, low: plantKind(variant) === 'tree' ? y + treeTop(variant) * scale * 0.4 : y, top: y + treeTop(variant) * scale }));
  const clear = (eye, target, crownsToo) => {
    const steps = Math.ceil(Math.hypot(target[0] - eye[0], target[2] - eye[2]));
    for (let i = 1; i < steps - 3; i++) {
      const [x, y, z] = eye.map((v, k) => v + (target[k] - v) * i / steps);
      if (crownsToo ? crowns.some(c => y > c.low && y < c.top && (c.x - x) ** 2 + (c.z - z) ** 2 < c.r * c.r) : site.heightAt(x, z) > y) return false;
    }
    return true;
  };
  for (const [name, targets] of [['hall', [[468, 226], [476, 230], [484, 233]].flatMap(([x, z]) => [165.5, 168].map(y => [x, y, z]))], ['pagoda', [172, 178, 184].map(y => [455.9, y, 217.3])]]) {
    let open = 0, seen = 0;
    for (let d = 1300; d <= 1550; d += 25) {
      const { x, y, z } = roadFrame(d / ROAD_LENGTH).point, visible = targets.filter(target => clear([x, y + 3, z], target, false));
      open += visible.length;
      seen += visible.filter(target => clear([x, y + 3, z], target, true)).length;
    }
    console.log(`Chin Swee ${name}: ${seen} of ${open} sight lines from the loop are clear`);
    assert.ok(open > 10 && seen >= open * 0.7, `${name}: ${seen} of ${open}`);
  }
});

test('plants stand on the built ground', () => {
  for (const plant of outer) {
    const [x, y, z, scale, , variant] = plant, small = plantKind(variant) === 'undergrowth' || variant === VERGE;
    const ground = small ? site.footing(x, z) : site.standing(x, z);
    // Clumps are sunk into slopes on purpose, but most of the crown shows. Stems go down as far as the ground falls around them.
    const sunk = CLUMPS.includes(variant) ? treeTop(variant) * scale * 0.7 : 0.2 + (TRUNK[variant] ? fall(plant) : 0);
    assert.ok(y <= ground + 0.02 && y >= ground - sunk, `${label(plant)}: ${y} on ${ground}`);
  }
});

test('no clump beside a road shows the flat cut under it', () => {
  let checked = 0;
  for (const plant of plants) {
    const [x, y, z, scale, , variant] = plant;
    if (!CLUMPS.includes(variant) || Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) > 40) continue;
    const reach = crownRadius(variant) * scale * 0.75, lowest = Math.min(...Array.from({ length: 8 }, (_, i) => site.heightAt(x + Math.cos(i * Math.PI / 4) * reach, z + Math.sin(i * Math.PI / 4) * reach)));
    assert.ok(y - lowest < 0.5, `${label(plant)}: ${(y - lowest).toFixed(1)} m above the ground on the low side`);
    checked++;
  }
  assert.ok(checked > 1000, `${checked} clumps`);
});

/** Metres from the ground under a stem to the lowest ground within its foot. */
function fall([x, , z, scale, , variant]) {
  // Beside the road the verge strip lies over the terrain.
  const top = (px, pz) => Math.max(site.heightAt(px, pz), site.slopeAt(px, pz) ? -Infinity : site.footing(px, pz) || -Infinity);
  let low = top(x, z);
  const land = low, reach = TRUNK[variant] * scale;
  for (let i = 0; i < 16; i++) for (const r of [0.5, 1]) low = Math.min(low, top(x + Math.cos(i * Math.PI / 8) * reach * r, z + Math.sin(i * Math.PI / 8) * reach * r));
  return land - low;
}
test('no trunk shows its foot above a slope, on either road', () => {
  for (const variant of [0, 1, 2, 3, 4, 5, 10]) {
    let reach = 0;
    for (const detail of ['Near', 'Mid', 'Far']) {
      const position = models.getObjectByName(`${detail}_${variant}`)?.geometry.attributes.position;
      // Leaves hang lower than 10 cm only on the lightest conifer.
      if (position && !(variant === 10 && detail === 'Far')) for (let i = 0; i < position.count; i++) if (position.getY(i) < 0.1) reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
    }
    assert.ok(reach > 0.1 && TRUNK[variant] >= reach - 0.05, `variant ${variant}: the foot is ${reach.toFixed(2)} m wide, not ${TRUNK[variant]}`);
  }
  let checked = 0;
  const loopSlope = slopeLookup(site.loopPlan.slopes);
  for (const plant of [...outer, ...loopTrees, ...loopPlants]) {
    const [x, y, z, , , variant] = plant;
    if (TRUNK[variant] === undefined || Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) > 60 || site.slopeAt(x, z) || loopSlope(x, z)) continue;
    checked++;
    const shown = y - (Math.max(site.heightAt(x, z), site.footing(x, z) || -Infinity) - fall(plant));
    assert.ok(shown < 0.12, `${label(plant)} shows ${shown.toFixed(2)} m of its foot`);
  }
  assert.ok(checked > 10_000, `${checked} stems`);
});

test('no plant stands within the cover of a slope', async () => {
  const { loop, climb } = await planRoute(), nodes = [...climb.slopes, ...loop.slopes].flatMap(s => s.nodes), on = [];
  for (const plant of [...plants, ...loopTrees, ...loopPlants]) {
    const [x, , z] = plant;
    if (Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) < 70 && nodes.some(({ toe, out, cover }) => {
      const dx = x - toe.x, dz = z - toe.z, back = dx * out.x + dz * out.z;
      return back > 0 && back < cover && Math.abs(dx * out.z - dz * out.x) < 1.2;
    })) on.push(label(plant));
  }
  assert.equal(on.length, 0, `${on.length} plants, first ${on[0]}`);
});

const ROADS = [['climb', CLIMB_LENGTH, d => climbFrame(Math.max(0, Math.min(CLIMB_LENGTH, d)))], ['loop', ROAD_LENGTH, d => roadFrame((d + ROAD_LENGTH) % ROAD_LENGTH / ROAD_LENGTH)]];
test('green closes in right behind the rail, with bigger plants behind it, along both roads', () => {
  const BIN = 16, bins = new Map();
  for (const [x, , z, scale, , variant] of [...plants, ...loopTrees, ...loopPlants]) {
    if (Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) > 40) continue;
    const key = `${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push({ x, z, big: crown(variant), r: crownRadius(variant) * scale });
  }
  const covers = (x, z, reach, accept) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (bins.get(`${Math.floor(x / BIN) + i}:${Math.floor(z / BIN) + j}`)?.some(p => accept(p) && Math.hypot(p.x - x, p.z - z) < p.r + reach)) return true;
    return false;
  };
  for (const [name, length, at] of ROADS) {
    let low = 0, big = 0, spots = 0, open = 0;
    for (let d = 20; d < length; d += 5) for (const side of [-1, 1]) {
      const { point, right } = at(d), wider = name === 'climb' ? plazaExtra(d, side) : 0, spot = off => [point.x + right.x * side * (off + wider), point.z + right.z * side * (off + wider)], [x, z] = spot(STRIP), [bx, bz] = spot(RAIL_OFFSET + 6);
      const near = Math.min(site.climbDistance(x, z), site.loopDistance(x, z)), beyond = site.slopeAt(...spot(ROAD_WIDTH / 2 + 5));
      // Walls, concrete slopes, buildings and other legs of the road leave no room.
      if (near < STRIP - 0.1 || beyond || !Number.isFinite(site.footing(x, z)) || site.buildingDistance(x, z) < 6 || site.furniture(x, z, 3)) continue;
      spots++;
      if (covers(x, z, 1, () => true)) low++;
      if (site.buildingDistance(bx, bz) < 40 || site.frontLimit(bx, bz, 2) < Infinity || site.signView(bx, bz, 4) || site.viewLimit(bx, site.heightAt(bx, bz), bz) < Infinity) continue;
      open++;
      if (covers(bx, bz, 1.5, p => p.big)) big++;
    }
    console.log(`${name}: green behind ${(low / spots * 100).toFixed(0)}% of ${spots} places at the rail, crowns within 6 m of ${(big / open * 100).toFixed(0)}% of ${open}`);
    assert.ok(low / spots > 0.85, `${name}: ${low} of ${spots}`);
    assert.ok(big / open > 0.6, `${name}: ${big} of ${open}`);
  }
});

test('plants on the inside of a bend leave the road 40 m ahead in sight', () => {
  const BIN = 16, bins = new Map();
  for (const [x, y, z, scale, , variant] of [...plants, ...loopTrees, ...loopPlants]) {
    if (variant === VERGE || Math.min(site.climbDistance(x, z), site.loopDistance(x, z)) > 40) continue;
    const key = `${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`, top = treeTop(variant) * scale;
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push({ x, z, r: crownRadius(variant) * scale, low: plantKind(variant) === 'tree' ? y + top * 0.35 : y, top: y + top });
  }
  for (const [name, length, at] of ROADS) {
    let open = 0, hidden = 0;
    // Stops that the placement did not use.
    for (let d = 51; d < length - 50; d += 7) for (const way of [1, -1]) {
      const spot = name === 'climb' ? v => lane(v, way) : v => at(v).point, eye = spot(d - way * 8.5), end = spot(d + way * 40), steps = Math.ceil(Math.hypot(end.x - eye.x, end.z - eye.z)), blocked = { land: false, plant: false };
      for (let i = 1; i < steps; i++) {
        const t = i / steps, x = eye.x + (end.x - eye.x) * t, y = eye.y + 4.1 + (end.y + 0.7 - eye.y - 4.1) * t, z = eye.z + (end.z - eye.z) * t;
        if (site.heightAt(x, z) > y - 0.3) blocked.land = true;
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (bins.get(`${Math.floor(x / BIN) + u}:${Math.floor(z / BIN) + v}`)?.some(p => y > p.low && y < p.top && Math.hypot(p.x - x, p.z - z) < p.r)) blocked.plant = true;
      }
      if (blocked.land) continue;
      open++;
      if (blocked.plant) hidden++;
    }
    console.log(`${name}: plants hide the road 40 m ahead at ${hidden} of ${open} places`);
    assert.ok(open > length / 7 && hidden <= open * 0.005, `${name}: ${hidden} of ${open}`);
  }
});

test('the forest is dense along the whole climb, with open views and a town', () => {
  const kilometres = Array.from({ length: Math.ceil(CLIMB_LENGTH / 1000) }, () => ({ trees: 0, clumps: 0, ferns: 0, bananas: 0, undergrowth: 0, verge: 0 }));
  const line = Array.from({ length: Math.ceil(CLIMB_LENGTH / 10) }, (_, i) => climbFrame(i * 10).point), all = [...plants, ...loopTrees, ...loopPlants];
  for (const [x, , z, , , variant] of all) {
    if (site.climbDistance(x, z) > 60) continue;
    let best = Infinity, at = 0;
    line.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; at = i; } });
    const counts = kilometres[Math.floor(at / 100)];
    if (TREES.includes(variant)) counts.trees++;
    else if (CLUMPS.includes(variant)) counts.clumps++;
    else if (variant === VERGE) counts.verge++;
    else { counts.undergrowth++; if (variant < 6) counts.ferns++; if (variant === 7) counts.bananas++; }
  }
  console.log('Within 60 m of the road, per km:');
  kilometres.forEach((counts, i) => {
    console.log(`  ${i}: ${JSON.stringify(counts)}`);
    if (i * 1000 + 1000 > CLIMB_LENGTH) return;
    const town = i === 8, least = town ? 60 : 180;
    assert.ok(counts.trees >= least && counts.trees + counts.clumps >= least * 1.8, `km ${i}: ${counts.trees} trees, ${counts.clumps} clumps`);
    assert.ok(counts.undergrowth >= (town ? 150 : 400) && counts.verge >= (town ? 200 : 500), `km ${i}: ${counts.undergrowth} undergrowth, ${counts.verge} verge`);
    assert.ok(counts.ferns >= 15 && counts.bananas >= 15, `km ${i}: ${counts.ferns} ferns, ${counts.bananas} bananas`);
  });
});

test('the canopy closes over the ground, out to the last built cell', () => {
  const { cells } = site.ground, cover = createCover([Math.min(...cells.map(c => c.x)) * TILE, Math.min(...cells.map(c => c.z)) * TILE, Math.max(...cells.map(c => c.x + 1)) * TILE, Math.max(...cells.map(c => c.z + 1)) * TILE]);
  for (const [x, , z, scale, , variant] of [...plants, ...loopTrees, ...loopPlants]) if (crown(variant)) cover.add(x, z, crownRadius(variant) * scale);
  for (const [name, from, to, least] of [['fine', 25, 230, 0.68], ['coarse', 230, 2000, 0.6]]) {
    let sum = 0, count = 0;
    for (const { x, z } of cells) for (let i = 7; i < TILE; i += 12) for (let j = 7; j < TILE; j += 12) {
      const px = x * TILE + i, pz = z * TILE + j, away = site.climbDistance(px, pz);
      if (away < from || away >= to || site.buildingDistance(px, pz) < 30 || site.slopeAt(px, pz)) continue;
      count++;
      sum += cover.share(px, pz, 1.2);
    }
    console.log(`Canopy over ${name} ground: ${(sum / count * 100).toFixed(1)}%`);
    assert.ok(sum / count >= least, `${name}: ${sum / count}`);
  }
  // No cell stays bare in the distance.
  const filled = new Set([...plants, ...loopTrees].map(([x, , z]) => `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`));
  const bare = cells.filter(({ key, x, z }) => !filled.has(key) && !(x * TILE > -960 && (z + 1) * TILE < 700));
  assert.deepEqual(bare.map(cell => cell.key), []);
});

test('views over the valley and to the resort stay open', () => {
  assert.ok(site.openings.length >= 12, `${site.openings.length} openings`);
  assert.ok(site.resort.filter(({ d }) => d > 5000).length >= 4, `${site.resort.length} resort views`);
  for (const plant of plants) {
    const [x, y, z, scale, , variant] = plant;
    if (variant === VERGE) continue;
    const ground = outsideClimb(x, z) < 0 ? climbSurfaceAt(clearLegs(x, z, 0)[0].distance, x, z) : plantKind(variant) === 'undergrowth' ? site.footing(x, z) : site.standing(x, z);
    assert.ok(y + treeTop(variant) * scale <= site.viewLimit(x, ground, z) + 0.2, `${label(plant)} closes a view`);
  }
});

test('potato has room to spare all along the climb', () => {
  const triangles = Object.fromEntries(['mid', 'far'].map(detail => [detail, Array.from({ length: TREE_VARIANTS }, (_, variant) => (models.getObjectByName(`${detail[0].toUpperCase()}${detail.slice(1)}_${variant}`)?.geometry.index.count ?? 0) / 3)]));
  const { viewDistance } = PRESETS.potato, view = new ForestView(binTrees([...loopTrees, ...loopPlants])), tiles = new ForestTiles(packed);
  let worst = 0, where = '';
  for (let distance = 0; distance <= CLIMB_LENGTH; distance += 50) for (const way of [1, -1]) {
    const { point, tangent } = climbFrame(distance), camera = new PerspectiveCamera(58, 16 / 9, 0.1, viewDistance + 100);
    camera.position.copy(point).addScaledVector(tangent, -8 * way).add(new Vector3(0, 3.5, 0));
    camera.lookAt(point.x, point.y + 1, point.z);
    for (let change; (change = tiles.update(camera.position.x, camera.position.z, viewDistance));) view.replace(change.removed, change.added);
    view.update(camera, 'potato', viewDistance);
    const sum = view.cells.reduce((all, { batches }, i) => all + (view.details[i] ? batches.reduce((part, { variant, matrices }) => part + matrices.potato.length / 16 * triangles[view.details[i]][variant], 0) : 0), 0);
    if (sum > worst) { worst = sum; where = `${distance} m, driving ${way > 0 ? 'up' : 'down'}`; }
  }
  console.log(`potato at worst: ${(worst / 1e3).toFixed(1)} k triangles at ${where}`);
  assert.ok(worst <= BUDGETS.potato[0] * 0.95, `${worst} triangles at ${where}`);
});

const BUDGETS = { potato: [0.13e6, 20], low: [0.35e6, 28], medium: [0.85e6, 40], high: [1.9e6, 50], ultra: [3.2e6, 55] };
test('the forest stays inside the loop\'s triangle and draw call budget all along the climb, with small buffers', () => {
  const triangles = Object.fromEntries(['near', 'mid', 'far'].map(detail => [detail, Array.from({ length: TREE_VARIANTS }, (_, variant) =>
    (models.getObjectByName(`${detail[0].toUpperCase()}${detail.slice(1)}_${variant}`)?.geometry.index.count ?? 0) / 3)]));
  const loop = binTrees([...loopTrees, ...loopPlants]), buffers = Array(TREE_VARIANTS).fill(null).map(() => new Float32Array(200000 * 16)), counts = Array(TREE_VARIANTS).fill(0);
  for (const [level, [maxTriangles, maxDraws]] of Object.entries(BUDGETS)) {
    const { shadows, reflections, viewDistance } = PRESETS[level], shadowPass = shadows === 'high' || shadows === 'ultra';
    const view = new ForestView(loop), tiles = new ForestTiles(packed), rooms = {};
    let worst = 0, most = 0, where = 0;
    for (let stop = 0; stop <= 52; stop++) for (const way of [1, -1]) {
      const distance = stop / 52 * CLIMB_LENGTH, { point, tangent } = climbFrame(distance), camera = new PerspectiveCamera(58, 16 / 9, 0.1, viewDistance + 100);
      camera.position.copy(point).addScaledVector(tangent, -8 * way).add(new Vector3(0, 3.5, 0));
      camera.lookAt(point.x, point.y + 1, point.z);
      for (let change; (change = tiles.update(camera.position.x, camera.position.z, viewDistance));) view.replace(change.removed, change.added);
      view.update(camera, level, viewDistance);
      let sum = 0, draws = 0;
      const pass = (name, details, detail, times) => {
        fillInstances(view.cells, details, detail, level, buffers, counts);
        counts.forEach((count, variant) => {
          if (!count || !triangles[detail][variant]) return;
          const passes = plantKind(variant) === 'verge' ? 1 : times, key = `${name}${variant}`;
          rooms[key] = roomFor(count, rooms[key] ?? 0);
          sum += count * triangles[detail][variant] * passes;
          draws += passes;
        });
      };
      pass('near', view.details, 'near', shadowPass ? 2 : 1);
      pass('mid', view.details, 'mid', 1);
      pass('far', view.details, 'far', 1);
      if (reflections !== 'static') pass('reflected', view.reflected, 'far', 1);
      if (sum > worst) { worst = sum; where = distance; }
      most = Math.max(most, draws);
    }
    const memory = Object.values(rooms).reduce((sum, room) => sum + room * 64, 0);
    console.log(`${level}: ${(worst / 1e6).toFixed(2)} M triangles at ${where.toFixed(0)} m, ${most} draws, ${(memory / 1e6).toFixed(1)} MB of buffers`);
    assert.ok(worst <= maxTriangles * 0.95 && most <= maxDraws * 0.95, `${level}: ${worst} triangles, ${most} draws`);
    assert.ok(memory < 5e6, `${memory} bytes of buffers`);
  }
});

