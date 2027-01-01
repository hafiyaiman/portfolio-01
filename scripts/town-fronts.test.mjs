// Whether a driver sees the towns: sight lines from the driving camera to the building fronts, past ground, buildings and plants.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CLIMB_LENGTH, climbFrame } from '../components/game/environment/climb.ts';
import { readClimbForest } from '../components/game/world/climbForest.ts';
import { crownRadius, plantKind, treeTop, VERGE } from '../components/game/world/forestCells.ts';
import { lane, readSite } from './climb/site.mjs';
import { along, inside, push } from './scenery/resort.mjs';
import { frontOf, HIDDEN_SHOPS, outlinePoints, planTowns } from './scenery/towns.mjs';

const file = fs.readFileSync(process.env.CLIMB_FOREST ?? 'public/maps/genting/scenery/climb-forest.bin');
const packed = readClimbForest(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), site = await readSite(), { buildings } = await planTowns(site.ground);
const BIN = 16, near = (x, z) => `${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`;
const plants = new Map(), walls = new Map();
const enter = (map, thing, x0, z0, x1, z1) => {
  for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) for (let j = Math.floor(z0 / BIN); j <= Math.floor(z1 / BIN); j++) {
    const key = `${i}:${j}`;
    if (map.has(key)) map.get(key).push(thing); else map.set(key, [thing]);
  }
};
for (const [x, y, z, scale, , variant] of packed.tiles.flatMap(packed.plantsOf)) {
  if (variant === VERGE) continue;
  const r = crownRadius(variant) * scale, top = y + treeTop(variant) * scale;
  // Trees and tall tree ferns are bare stems below the crown.
  const low = plantKind(variant) === 'tree' || variant === 5 ? y + treeTop(variant) * scale * 0.4 : y;
  enter(plants, { x, z, r, low, top }, x - r, z - r, x + r, z + r);
}
for (const { prism } of buildings) {
  const xs = prism.loop.map(p => p[0]), zs = prism.loop.map(p => p[1]);
  enter(walls, prism, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
}

function clear(eye, target, own, withPlants) {
  const [dx, dy, dz] = target.map((v, i) => v - eye[i]), steps = Math.ceil(Math.hypot(dx, dz));
  for (let i = 1; i < steps; i++) {
    const x = eye[0] + dx * i / steps, y = eye[1] + dy * i / steps, z = eye[2] + dz * i / steps, key = near(x, z);
    if (site.heightAt(x, z) > y) return false;
    if (walls.get(key)?.some(prism => prism !== own && y < prism.top && y > prism.base - 3 && inside([x, z], prism.loop))) return false;
    if (withPlants && plants.get(key)?.some(p => y > p.low && y < p.top && (p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r)) return false;
  }
  return true;
}

/** Fifteen points on the front of a building: five across, at three heights. */
function pointsOn({ prism, road }) {
  const { a, b, n } = frontOf(prism.loop, road), tall = prism.top - prism.base;
  return [0.1, 0.3, 0.5, 0.7, 0.9].flatMap(s => [0.3, 0.6, 0.9].map(h => { const p = push(along(a, b, s), n, 0.4); return [p[0], prism.base + tall * h, p[1]]; }));
}

/** The camera behind a car at `d`, and whether a point is in its picture. */
function camera(d, way) {
  const { tangent } = climbFrame(d), point = lane(d, way), flat = Math.hypot(tangent.x, tangent.z), ahead = [tangent.x / flat * way, tangent.z / flat * way];
  const eye = [point.x - ahead[0] * 8.5, point.y + 3.6, point.z - ahead[1] * 8.5];
  // The horizontal half-angle of a 58 degree camera at 16:9 is 44 degrees.
  return { eye, pictures: ([x, , z]) => { const dx = x - eye[0], dz = z - eye[2]; return (dx * ahead[0] + dz * ahead[1]) / Math.hypot(dx, dz) > 0.73; } };
}

/** Stops every 5 m on one approach from which the camera behind the car can see at least 40% of a front, with and without plants in the way. */
function stops(building, way) {
  const { prism, distance } = building, targets = pointsOn(building);
  let open = 0, seen = 0;
  for (let back = 5; back <= 100; back += 5) {
    const d = distance - way * back;
    if (d < 0 || d > CLIMB_LENGTH) continue;
    const { eye, pictures } = camera(d, way), visible = targets.filter(target => pictures(target) && clear(eye, target, prism, false));
    if (visible.length < targets.length * 0.4) continue;
    open++;
    if (visible.filter(target => clear(eye, target, prism, true)).length >= targets.length * 0.4) seen++;
  }
  return { open, seen };
}

const roadside = buildings.filter(({ id, prism, special }) => !HIDDEN_SHOPS.has(id) && prism.area > 90 && special !== 'canopy' && outlinePoints(prism.loop).some(([x, z]) => site.climbDistance(x, z) < 70));
// Genting Sempah has no mapped front that faces the road. The shares are what the same mapped fronts of Gohtong Jaya had before the invented rows went, each way, rounded down: 228 of 299 stops up, 250 of 268 down.
test('a driver sees the building fronts of Gohtong Jaya on both approaches', () => {
  for (const [way, name, least] of [[1, 'up', 0.762], [-1, 'down', 0.932]]) {
    // Fronts that ground or other buildings hide are not the forest's to open.
    const fronts = roadside.filter(b => b.distance >= 7000 && b.distance <= 9250).map(b => ({ name: `${b.prism.name} at ${b.distance.toFixed(0)}`, ...stops(b, way) })).filter(({ open }) => open >= 2);
    const hidden = fronts.filter(({ seen }) => !seen), share = fronts.reduce((sum, { seen }) => sum + seen, 0) / fronts.reduce((sum, { open }) => sum + open, 0);
    console.log(`Gohtong Jaya, driving ${name}: ${fronts.length - hidden.length} of ${fronts.length} fronts in sight, for ${(share * 100).toFixed(1)}% of the approach; hidden: ${hidden.map(b => b.name).join(', ') || 'none'}`);
    assert.ok(fronts.length >= 19, `only ${fronts.length} fronts face the road`);
    assert.ok(hidden.length <= fronts.length * 0.1, `${hidden.length} of ${fronts.length} hidden`);
    assert.ok(share >= least, `in sight for ${share} of the approach`);
  }
});

test('trees hide the shops of Gohtong Jaya that the real road does not show', () => {
  const shops = buildings.filter(({ id }) => HIDDEN_SHOPS.has(id));
  assert.equal(new Set(shops.map(({ id }) => id)).size, HIDDEN_SHOPS.size);
  let open = 0, free = 0;
  for (const way of [1, -1]) for (let d = 7500; d <= 8300; d += 25) {
    const { eye, pictures } = camera(d, way);
    for (const shop of shops) for (const target of pointsOn(shop)) {
      // What ground or other buildings hide needs no tree.
      if (!pictures(target) || !clear(eye, target, shop.prism, false)) continue;
      open++;
      if (clear(eye, target, shop.prism, true)) free++;
    }
  }
  console.log(`Hidden shops: ${free} of ${open} sight lines are free (${(free / open * 100).toFixed(1)}%)`);
  assert.ok(open > 1000, `only ${open} sight lines`);
  assert.ok(free <= open / 4, `${free} of ${open} sight lines are free`);
});
