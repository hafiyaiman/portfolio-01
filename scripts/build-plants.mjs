// Places canopy clumps, small trees, roadside ferns and verge plants around the loop. build-climb-forest.mjs adds the climb's.
// Run both again after a change to scenery/, climb/ or rainforest.glb: plants keep clear of signs and walls.
// Run: node --experimental-strip-types scripts/build-plants.mjs
// With --hill only the plants round the car park of the Papan Suhu and the roads up to it are placed anew. All others stay as the last run left them.
import { HELIPAD, HELIPAD_HOUSE, HELIPAD_RAMP } from './scenery/resort.mjs';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { outsideYard, YARD_EDGE } from '../components/game/environment/hotelDrive.ts';
import { HILL_ROADS, outsideOf, resortFrame, resortPlaces, ROAD_NAMES, roadLength, WORKSHOP_ROADS } from '../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../components/game/environment/sideRoads.ts';
import { PLAZA, SCREEN } from '../components/game/environment/papanSuhu.ts';
import { papanSuhuPlace, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt } from '../components/game/environment/track.ts';
import { CLUMPS, crownRadius, readPlants, TREES, treeTop, VERGE, viewLimit } from '../components/game/world/forestCells.ts';
import { POSITION_STEP } from '../components/game/world/climbForest.ts';
import { terraceOfYard } from './climb/ground.mjs';
import { billboardFeet, CLIMB_REACH, fitLoopTrees, inTheWay, LOOP_REACH, readSite, slopeLookup } from './climb/site.mjs';
import { readAccessor, readGlb } from './lib/glb.mjs';

const COURSE = 'public/maps/genting/blender/course.glb';
const FOREST = 'public/maps/genting/blender/forest.json';
const OUTPUT = process.env.LOOP_PLANTS ?? 'public/maps/genting/scenery/plants.bin';
/** The plants --hill starts from. */
const LAST = 'public/maps/genting/scenery/plants.bin';
const BLOCKED = 'components/game/world/blockedTrees.ts';
const RAIL = RAIL_OFFSET;
/** Nearest to a centreline that any crown may reach: the rail, and room for a hand behind it. */
export const BEHIND_RAIL = RAIL + 0.6;
/** Nearest to a centreline that trees and clumps may stand. */
export const TREE_LINE = RAIL + 5, CLUMP_LINE = RAIL + 8;

/** Metres from the car park and the roads up to it that --hill plants anew, and beyond which it must not have changed anything. */
const AROUND_HILL = 55, FAR_FROM_HILL = 150;
/** Trees leave this much room beside those roads. */
const ROOM = 5;
/** Metres outside the asphalt of the roads up to the car park, or Infinity when far away. */
const editedRoads = new Set([...HILL_ROADS, ...WORKSHOP_ROADS]);
const outsideHillRoads = (x, z) => resortPlaces(x, z).reduce((best, place) => editedRoads.has(place.name) ? Math.min(best, outsideOf(place)) : best, Infinity);
export const isAroundHill = (x, z) => Math.min(outsideYard(x, z), outsideHillRoads(x, z)) < AROUND_HILL;

const hillPoints = [...YARD_EDGE.filter((_, i) => i % 5 === 0), ...Array.from(editedRoads).flatMap(name => Array.from({ length: Math.floor(roadLength(name) / 5) }, (_, i) => resortFrame(name, i * 5)))];
const farFromHill = (x, z) => hillPoints.every(p => Math.hypot(p.x - x, p.z - z) > FAR_FROM_HILL);

/** What stands far from the hill from `old`, and what stands round it from `made`, without crowns that would grow into each other at the seam. */
export function replantHill(old, made) {
  const kept = old.filter(([x, , z]) => !isAroundHill(x, z)), isTall = ([, , , , , variant]) => TREES.includes(variant) || CLUMPS.includes(variant), reach = ([, , , scale, , variant]) => crownRadius(variant) * scale;
  const seam = kept.filter(plant => isTall(plant) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => isAroundHill(plant[0] + a * 25, plant[2] + b * 25)));
  return [...kept, ...made.filter(plant => isAroundHill(plant[0], plant[2]) && !(isTall(plant) && seam.some(other => Math.hypot(other[0] - plant[0], other[2] - plant[2]) < 0.6 * (reach(other) + reach(plant)))))];
}

/** Stops when a plant far from the hill is not as before. */
export function checkFarPlants(old, plants) {
  const far = list => list.filter(([x, , z]) => !isAroundHill(x, z) && farFromHill(x, z)).map(plant => plant.map(value => Math.round(value * 1000) / 1000).join()).sort();
  const [before, after] = [far(old), far(plants)];
  if (before.length !== after.length || before.some((plant, i) => plant !== after[i])) throw new Error('Plants far from the hill have changed');
  return `${before.length} plants more than ${FAR_FROM_HILL} m from the hill are as before`;
}

export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 0-1 noise, so that sizes and gaps come in patches instead of salt and pepper. */
export function patches(x, z, size, seed) {
  const corner = (ix, iz) => seeded(Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ seed)();
  const gx = x / size, gz = z / size, ix = Math.floor(gx), iz = Math.floor(gz);
  const ease = t => t * t * (3 - 2 * t), u = ease(gx - ix), v = ease(gz - iz);
  return (corner(ix, iz) * (1 - u) + corner(ix + 1, iz) * u) * (1 - v) + (corner(ix, iz + 1) * (1 - u) + corner(ix + 1, iz + 1) * u) * v;
}

/** Buildings and road of the course, ready for placement questions. */
export async function readCourse() {
  const { gltf, views } = await readGlb(COURSE);
  const meshesOf = accept => gltf.nodes.filter(({ name }) => accept(name)).flatMap(node => gltf.meshes[node.mesh].primitives.map(p => ({
    positions: readAccessor(gltf, views, p.attributes.POSITION), indices: readAccessor(gltf, views, p.indices),
  })));
  const footprints = new Set();
  const cell = (x, z) => Math.floor(x) * 100003 + Math.floor(z);
  for (const { positions: p, indices } of meshesOf(name => /^(building_|Landmark_)/.test(name))) {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
      const longest = Math.max(Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]), Math.hypot(p[b] - p[c], p[b + 2] - p[c + 2]), Math.hypot(p[c] - p[a], p[c + 2] - p[a + 2]));
      const steps = Math.max(1, Math.ceil(longest / 0.7));
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
        const u = i / steps, v = j / steps, w = 1 - u - v;
        footprints.add(cell(p[a] * u + p[b] * v + p[c] * w, p[a + 2] * u + p[b + 2] * v + p[c + 2] * w));
      }
    }
  }
  // The landing pad is not in the course file. Crowns stay clear of it too.
  const pad = HELIPAD.radius + 7;
  for (let x = -pad; x <= pad; x++) for (let z = -pad; z <= pad; z++) if (Math.hypot(x, z) <= pad) footprints.add(cell(HELIPAD.center[0] + x, HELIPAD.center[1] + z));
  // Nor its ramp and the guardhouse.
  const { way: [rx, rz], half, to } = HELIPAD_RAMP;
  for (let s = 0; s <= to + 5.5; s += 0.7) for (let a = -half - 1.5; a <= half + 1.5; a += 0.7) footprints.add(cell(HELIPAD.center[0] + rx * s - rz * a, HELIPAD.center[1] + rz * s + rx * a));
  for (let a = -5; a <= 5; a += 0.7) for (let b = -5; b <= 5; b += 0.7) footprints.add(cell(HELIPAD_HOUSE.center[0] + a, HELIPAD_HOUSE.center[1] + b));
  // The screen of the Papan Suhu with its plaza, and the view on it.
  const { origin, across, front } = papanSuhuPlace();
  for (let a = -15; a <= 15; a += 0.7) for (let b = -5; b <= PLAZA.front + 0.5; b += 0.7) footprints.add(cell(origin.x + across.x * a + front.x * b, origin.z + across.z * a + front.z * b));
  // Its yard has a hedge along the edge, where no trunk may stand.
  for (const { x, z, ox, oz } of YARD_EDGE) for (let b = 0.5; b <= 5; b += 0.7) footprints.add(cell(x + ox * b, z + oz * b));
  const nearBuilding = (x, z, radius) => {
    for (let ix = -Math.ceil(radius); ix <= radius; ix++) for (let iz = -Math.ceil(radius); iz <= radius; iz++) {
      if (ix * ix + iz * iz <= (radius + 0.7) ** 2 && footprints.has(cell(x + ix, z + iz))) return true;
    }
    return false;
  };

  const road = Array.from({ length: Math.ceil(ROAD_LENGTH / 2) }, (_, i) => roadFrame(i * 2 / ROAD_LENGTH).point);
  // The lanes up the hill are narrow, so the distance to them counts from their edge alone.
  for (const name of [...ROAD_NAMES, 'ring']) for (let s = 0; s < roadLength(name); s += 2) { const { x, z } = resortFrame(name, s); road.push({ x, y: roadSurfaceHeightAt(x, z), z, lane: HILL_ROADS.includes(name) }); }
  const bins = new Map();
  for (const p of road) {
    const key = Math.floor(p.x / 40) * 100003 + Math.floor(p.z / 40);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(p);
  }
  /** Metres to the nearest road centreline, the side roads being road too, or Infinity beyond `reach`. */
  const roadDistance = (x, z, reach = 40) => {
    let best = Infinity;
    const n = Math.ceil(reach / 40), bx = Math.floor(x / 40), bz = Math.floor(z / 40);
    for (let ix = -n; ix <= n; ix++) for (let iz = -n; iz <= n; iz++) for (const p of bins.get((bx + ix) * 100003 + bz + iz) ?? []) if (!p.lane) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    const away = Math.min(Math.sqrt(best), ROAD_WIDTH / 2 + outsideSideRoads(x, z));
    return away <= reach ? away : Infinity;
  };
  /** Height of the nearest road point within 80 m. */
  const roadHeight = (x, z) => {
    let best = Infinity, height = NaN;
    const bx = Math.floor(x / 40), bz = Math.floor(z / 40);
    for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) for (const p of bins.get((bx + ix) * 100003 + bz + iz) ?? []) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; height = p.y; }
    }
    return height;
  };
  /** Whether trees stay away from a place with ground at `y`: close beside the ways up to the car park, in the dig at Genting Grand, and between the screen and those who look at it. */
  const isOpen = (x, z, y) => {
    if (outsideHillRoads(x, z) < ROOM || outsideYard(x, z) < ROOM) return true;
    const { level, share } = terraceOfYard(x, z);
    if (share > 0.5 && y > level - 0.3) return true;
    const dx = x - origin.x, dz = z - origin.z, ahead = dx * front.x + dz * front.z;
    return Math.abs(dx * across.x + dz * across.z) < SCREEN.width / 2 + 12 && ahead > 0 && ahead < 30;
  };
  return { nearBuilding, isOpen, roadDistance, roadHeight, bounds: [-945, -2427, 2247, 687] };
}

/** Signs, lamps, chevrons and posts of the loop with the drivers' view of them, and the concrete slopes. */
export function readRoadside({ loopPlan: { signs, chevrons, lamps, kilometrePosts, slopes } }) {
  const points = [...chevrons, ...lamps, ...kilometrePosts].map(({ p }) => ({ x: p.x, z: p.z, r: 0 }));
  for (const { p, width } of signs) points.push({ x: p.x, z: p.z, r: width / 2 });
  points.push(...billboardFeet);
  const sightlines = [];
  const watch = (p, d, side) => {
    const eye = roadFrame(((d + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH), x = eye.point.x + eye.right.x * side, z = eye.point.z + eye.right.z * side;
    const steps = Math.ceil(Math.hypot(x - p.x, z - p.z) / 2.5);
    for (let i = 1; i < steps; i++) sightlines.push({ x: p.x + (x - p.x) * i / steps, z: p.z + (z - p.z) * i / steps, r: 0 });
  };
  for (const { p, d, heading } of signs) for (const back of [20, 50]) watch(p, d - heading * back, 0);
  for (const { p, d } of chevrons) watch(p, d - 24, 0);
  const within = list => (x, z, radius) => list.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (radius + o.r) ** 2);

  return { furniture: within(points), signView: within(sightlines), slopeAt: slopeLookup(slopes) };
}

/** Positions the packed climb file can hold exactly, so a plant stands where its ground was read. */
export const snap = value => Math.round(value / POSITION_STEP) * POSITION_STEP + 0;

/** Marks ground hidden under crowns in 2 m squares. */
export function createCover([minX, minZ, maxX, maxZ], step = 2) {
  const width = Math.ceil((maxX - minX) / step), height = Math.ceil((maxZ - minZ) / step), covered = new Uint8Array(width * height);
  const visit = (x, z, radius, mark) => {
    for (let iz = Math.max(0, Math.floor((z - radius - minZ) / step)); iz <= Math.min(height - 1, (z + radius - minZ) / step); iz++) {
      for (let ix = Math.max(0, Math.floor((x - radius - minX) / step)); ix <= Math.min(width - 1, (x + radius - minX) / step); ix++) {
        if ((minX + (ix + 0.5) * step - x) ** 2 + (minZ + (iz + 0.5) * step - z) ** 2 <= radius * radius) mark(iz * width + ix);
      }
    }
  };
  return {
    add: (x, z, radius) => visit(x, z, radius, i => { covered[i] = 1; }),
    share(x, z, radius) {
      let all = 0, hit = 0;
      visit(x, z, radius, i => { all++; hit += covered[i]; });
      return all ? hit / all : 1;
    },
  };
}

/** Rows of forest.json that now stand on the road, in a concrete slope or a building. */
async function blockedTrees(site, { nearBuilding, isOpen, roadDistance }) {
  const { slopeAt } = readRoadside(site);
  return JSON.parse(await fs.readFile(FOREST, 'utf8')).flatMap(([x, , z], index) => {
    const slope = roadDistance(x, z, 60) < 60 ? slopeAt(x, z) : null;
    return roadDistance(x, z) < RAIL_OFFSET + 0.3 || nearBuilding(x, z, 0) || isOpen(x, z, site.heightAt(x, z)) || slope && (slope.behind <= 0.5 || slope.top - site.heightAt(x, z) >= 0.9) ? [index] : [];
  });
}

/**
 * Ferns, shrubs, bananas and verge plants that lean in from the forest edge, in groups with gaps between them.
 * `site` answers for one road: length, frameAt(distance), distance(x, z), roadHeight(x, z), groundAt(x, z), viewLimit(x, y, z),
 * mix(y) with the patch level where ferns start and the shares of tall ferns and bananas,
 * wider(distance, side): metres its pavement reaches beyond a plain road's, if it does,
 * footing(x, z): height or NaN where nothing can grow, clear(x, z, radius) for bushes, clearVerge(x, z), hidesCorner and sink of readSite().
 */
export function plantRoadside(site, { random, lowCover, add }) {
  const roadside = (step, from, to, place) => {
    for (let d = 0; d < site.length; d += step) for (const side of [-1, 1]) {
      const at = Math.min(site.length, d + random() * step), { point, right } = site.frameAt(at);
      const offset = side * (from + random() * (to - from) + (site.wider?.(at, side) ?? 0));
      const x = snap(point.x + right.x * offset), z = snap(point.z + right.z * offset);
      place(x, z, site.distance(x, z), random());
    }
  };
  const undergrowth = (x, z, distance, roll, size = 1) => {
    const y = site.footing(x, z), { fern: ferns, tall, banana } = site.mix(y);
    const fern = patches(x, z, 22, 31) > ferns && random() < 0.5, variant = fern ? (roll < tall ? 5 : 4) : (roll < banana ? 7 : 6);
    // The lowest grow right behind the rail, larger ones where they have room.
    const room = (distance - BEHIND_RAIL) / crownRadius(variant);
    const scale = Math.min((0.7 + random() * 0.65) * size, room, (site.viewLimit(x, y, z) - y) / treeTop(variant)), radius = crownRadius(variant) * scale;
    if (!(scale > 0.45) || !site.clear(x, z, radius) || site.hidesCorner(x, y, z, scale, variant)) return;
    lowCover.add(x, z, radius);
    add(x, y - Math.max(0.1, site.sink(x, z, variant, scale)), z, scale, variant);
  };
  const edge = (x, z, distance, roll) => { if (patches(x, z, 14, 23) > 0.3) undergrowth(x, z, distance, roll); };
  roadside(2.4, RAIL + 1.7, RAIL + 4.5, edge);
  roadside(2.4, RAIL + 4.5, RAIL + 7.5, edge);
  roadside(2.4, RAIL + 7.5, RAIL + 11.5, edge);
  // Bushes cover the open soil a driver can see: at and above road level, and in low forest in front of a view.
  roadside(1.1, RAIL + 10.5, 62, (x, z, distance, roll) => {
    if (distance < RAIL + 8.5 || lowCover.share(x, z, 2.6) > 0.3) return;
    const y = site.groundAt(x, z), inSight = y > site.roadHeight(x, z) - 1 + Math.max(0, distance - 30) * 0.1;
    if (inSight || Number.isFinite(site.viewLimit(x, y, z))) undergrowth(x, z, distance, roll, 1.45);
  });
  const verge = (x, z, distance, roll) => {
    const thick = patches(x, z, 9, 41);
    if (thick < 0.18 || distance < RAIL + 0.96) return;
    const scale = Math.min(0.55 + thick * 0.75 + roll * 0.3, (distance - RAIL - 0.2) / crownRadius(VERGE));
    if (scale < 0.5) return;
    const y = site.footing(x, z);
    if (!Number.isFinite(y) || !site.clearVerge(x, z)) return;
    add(x, y - 0.04, z, scale, VERGE);
  };
  roadside(1.4, RAIL + 1, RAIL + 2.7, verge);
  roadside(2, RAIL + 2.5, RAIL + 7.4, verge);
}

export async function placePlants(site, course) {
  const { nearBuilding, isOpen, roadDistance, roadHeight, bounds } = course, { heightAt, hidesCorner } = site;
  const { furniture, signView, slopeAt } = readRoadside(site);
  const random = seeded(20416), plants = [];
  const add = (x, y, z, scale, variant) => plants.push([x, y, z, scale, random() * Math.PI * 2, variant]);
  const cover = createCover(bounds), lowCover = createCover(bounds);
  for (const [x, , z, scale, , variant] of (await fitLoopTrees(site)).trees) {
    (TREES.includes(variant) ? cover : lowCover).add(x, z, crownRadius(variant) * scale);
  }

  const limitAt = (x, y, z) => Math.min(viewLimit(x, y, z), site.viewLimit(x, y, z));

  // Clumps go where the trees leave the ground open: first along the road, then outwards.
  const [minX, minZ, maxX, maxZ] = bounds, spots = [];
  for (let x = minX + 8; x < maxX - 8; x += 7) for (let z = minZ + 8; z < maxZ - 8; z += 7) {
    const px = snap(x + random() * 6), pz = snap(z + random() * 6), distance = roadDistance(px, pz, 400);
    spots.push({ x: px, z: pz, distance: Math.min(distance, 401), order: Math.min(distance, 401) + random() * 25, roll: random() });
  }
  spots.sort((a, b) => a.order - b.order);
  for (const { x, z, distance, roll } of spots) {
    if (distance < CLUMP_LINE || distance > LOOP_REACH && site.climbDistance(x, z) < CLIMB_REACH) continue;
    const variant = CLUMPS[patches(x, z, 45, 5) + roll * 0.5 > 0.75 ? 1 : 0];
    const far = Math.min(1, Math.max(0, (distance - 90) / 310));
    let scale = (0.85 + patches(x, z, 30, 11) * 0.45 + roll * 0.25) * (1 + far * 0.6);
    // Crowns may lean over the barrier but not over the lane.
    scale = Math.min(scale, (distance - BEHIND_RAIL) / crownRadius(variant));
    const wall = distance < 60 ? slopeAt(x, z) : null, y = Math.max(heightAt(x, z), wall?.top ?? -Infinity);
    if (!(scale > 0.55) || !Number.isFinite(y)) continue;
    const slope = Math.max(Math.abs(heightAt(x + 3, z) - heightAt(x - 3, z)), Math.abs(heightAt(x, z + 3) - heightAt(x, z - 3))) / 6 || 0;
    // In an open view a clump stands deeper in the slope: a low green mound instead of bare soil.
    const base = Math.min(y - Math.min(3, slope * 2.2) * scale, limitAt(x, y, z) - treeTop(variant) * scale);
    if (base < y - treeTop(variant) * scale * 0.68) continue;
    const radius = crownRadius(variant) * scale;
    // Steep ground shows more of itself between crowns, so they stand closer there.
    if (cover.share(x, z, radius) > 0.45 + Math.min(0.2, slope * 0.3)) continue;
    if (isOpen(x, z, heightAt(x, z)) || nearBuilding(x, z, radius + 1) || (wall && wall.behind < radius * 0.8) || furniture(x, z, radius + 1) || signView(x, z, radius + 1) || inTheWay(site, x, z, radius, base + treeTop(variant) * scale, y) || hidesCorner(x, base, z, scale, variant)) continue;
    // Lawns and drop-off areas around the resort stay open.
    if (y > 380 && distance < 160 && roll < 0.6 && nearBuilding(x, z, 32)) continue;
    cover.add(x, z, radius);
    lowCover.add(x, z, radius);
    add(x, base, z, scale, variant);
  }

  // The course's own trees keep the distance of a wider road. Small ones close in on this one.
  for (let d = 0; d < ROAD_LENGTH; d += 6) for (const side of [-1, 1]) {
    const { point, right } = roadFrame(d / ROAD_LENGTH), offset = side * (TREE_LINE + random() * 5), along = (random() - 0.5) * 5, roll = random();
    const x = snap(point.x + right.x * offset - right.z * along), z = snap(point.z + right.z * offset + right.x * along), distance = roadDistance(x, z);
    const variant = [0, 3, 2][Math.min(2, Math.floor(patches(x, z, 38, 13) * 2 + random() * 1.4))], scale = Math.min(0.55 + random() * 0.4, (distance - BEHIND_RAIL) / crownRadius(variant));
    const radius = crownRadius(variant) * scale, wall = slopeAt(x, z);
    if (roll > 0.75 || distance < TREE_LINE || scale < 0.5 || site.climbDistance(x, z) < CLIMB_REACH || wall || site.bare(x, z) || cover.share(x, z, radius * 0.75) > 0.3) continue;
    const land = heightAt(x, z), y = land - site.sink(x, z, variant, scale), top = y + treeTop(variant) * scale;
    if (top > limitAt(x, land, z) || hidesCorner(x, y, z, scale, variant) || nearBuilding(x, z, radius + 2) || land > 380 && nearBuilding(x, z, 32)) continue;
    if (isOpen(x, z, land) || furniture(x, z, radius + 1) || signView(x, z, radius + 1) || inTheWay(site, x, z, radius, top, land)) continue;
    cover.add(x, z, radius);
    lowCover.add(x, z, radius * 0.7);
    add(x, y, z, scale, variant);
  }

  plantRoadside({
    length: ROAD_LENGTH, frameAt: d => roadFrame(d / ROAD_LENGTH), distance: (x, z) => roadDistance(x, z, 80), roadHeight, groundAt: heightAt, viewLimit: limitAt, hidesCorner, sink: site.sink,
    mix: () => ({ fern: 0.62, tall: 0.35, banana: 0.25 }),
    footing: (x, z) => {
      const slope = slopeAt(x, z);
      return !slope ? site.footing(x, z) : slope.behind < 2 ? NaN : Math.max(slope.top, heightAt(x, z));
    },
    clear: (x, z, radius) => !(nearBuilding(x, z, radius + 1) || furniture(x, z, radius + 1.5) || signView(x, z, radius + 0.8) || inTheWay(site, x, z, radius, -Infinity, 0)),
    clearVerge: (x, z) => !(nearBuilding(x, z, 2) || furniture(x, z, 1.8) || inTheWay(site, x, z, 1.4, -Infinity, 0)),
  }, { random, lowCover, add });
  return plants;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The list is a module that this script also imports, so a second process places the plants when it changed.
  const site = await readSite(), course = await readCourse(), blocked = await blockedTrees(site, course), source = `// Generated by scripts/build-plants.mjs: rows of forest.json that stand on the road, in a concrete slope or a building.\nexport const BLOCKED_TREES: readonly number[] = ${JSON.stringify(blocked)};\n`;
  if (await fs.readFile(BLOCKED, 'utf8').catch(() => '') !== source) {
    await fs.writeFile(BLOCKED, source);
    console.log(`${blocked.length} trees left out of walls and buildings; run this script once more to place the plants`);
    process.exit(0);
  }
  let plants = await placePlants(site, course);
  if (process.argv.includes('--hill')) {
    const { buffer, byteOffset, byteLength } = await fs.readFile(LAST), old = readPlants(buffer.slice(byteOffset, byteOffset + byteLength));
    plants = replantHill(old, plants);
    console.log(checkFarPlants(old, plants));
  }
  const bytes = Buffer.from(Float32Array.from(plants.flat()).buffer);
  await fs.mkdir('public/maps/genting/scenery', { recursive: true });
  await fs.writeFile(OUTPUT, bytes);
  const counts = {};
  for (const [, , , , , variant] of plants) counts[variant] = (counts[variant] ?? 0) + 1;
  console.log(`${plants.length} plants, ${(bytes.length / 1024).toFixed(0)} KB, per variant ${JSON.stringify(counts)}`);
}
