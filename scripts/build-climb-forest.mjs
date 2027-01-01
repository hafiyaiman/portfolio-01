// Grows the rainforest along the climb and fits the loop's own trees to the ground the climb moved.
// Run after build-plants.mjs, and again after a change to climb/, scenery/ or rainforest.glb.
// Run: node --experimental-strip-types scripts/build-climb-forest.mjs [--hill] [output file]
// With --hill only what stands round the car park of the Papan Suhu and the roads up to it is new. All other plants stay as the last run left them: they come from
// one row of random numbers, so that a single tree less by the hill would move every plant along the climb.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { betweenWays, clearLegs, CLIMB_LENGTH, CLIMB_WIDEST, climbFrame, climbLegs, climbSurfaceAt } from '../components/game/environment/climb.ts';
import { packClimbForest, readClimbForest } from '../components/game/world/climbForest.ts';
import { bandAt, lowerWallAt, MEDIAN_HALF, medianAt, plazaExtra, WALL } from '../components/game/environment/toll.ts';
import { CLUMPS, crownRadius, plantKind, readPlants, CONIFER, TREES, treeTop, VERGE, viewLimit } from '../components/game/world/forestCells.ts';
import { BEHIND_RAIL, checkFarPlants, CLUMP_LINE, createCover, patches, plantRoadside, replantHill, seeded, snap, TREE_LINE } from './build-plants.mjs';
import { ISLAND, PINES } from './climb/entrance.mjs';
import { wallTypeAt } from './climb/road.mjs';
import { CLIMB_REACH, fitLoopTrees, LOOP_REACH, readSite, TRUNK } from './climb/site.mjs';

const OUTPUT = 'public/maps/genting/scenery/climb-forest.bin';
/** Metres that grass keeps from a building's wall: awnings of the shops reach out 1.7 m. */
const UNDER_AWNINGS = 2.6;
const LOOP_PLANTS = process.env.LOOP_PLANTS ?? 'public/maps/genting/scenery/plants.bin';
/** Metres around a building where the town has gardens and yards instead of forest. */
const TOWN = 22;
/** Metres that bushes between the ways keep from a wall with leaves of its own. */
const LEAFY = 0.3;
/** Metres around the hall and pagoda of Chin Swee that stay a paved, open court. */
const COURT = 10;

export async function placeClimbForest(site, loopPlants) {
  const { heightAt, standing, slopeAt, climbDistance, loopDistance, buildingDistance, furniture, signView, hasGround, frontLimit, steepness, bare, forecourtDistance, sink, hidesCorner } = site;
  const { trees: loopTrees, moves } = await fitLoopTrees(site);
  const corners = site.ground.cells.flatMap(({ x, z }) => [[x * 192, z * 192], [(x + 1) * 192, (z + 1) * 192]]);
  const bounds = [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1])), Math.max(2250, ...corners.map(c => c[0])), Math.max(2430, ...corners.map(c => c[1]))];
  const cover = createCover(bounds), lowCover = createCover(bounds), random = seeded(33117), plants = [];
  for (const [x, , z, scale, , variant] of [...loopTrees, ...loopPlants]) {
    const crown = TREES.includes(variant) || CLUMPS.includes(variant);
    if (crown) cover.add(x, z, crownRadius(variant) * scale);
    if (crown || plantKind(variant) === 'undergrowth') lowCover.add(x, z, crownRadius(variant) * scale);
  }
  const add = (x, y, z, scale, variant) => plants.push([x, Math.round(y * 100) / 100, z, Math.round(scale * 100) / 100, Math.floor(random() * 256) * Math.PI / 128, variant]);
  const limitAt = (x, y, z) => Math.min(viewLimit(x, y, z), site.viewLimit(x, y, z));
  /** Jittered squares, those nearest to the road first. */
  const spots = (step, from, to) => {
    const list = [];
    for (let x = bounds[0]; x < bounds[2]; x += step) for (let z = bounds[1]; z < bounds[3]; z += step) {
      const px = snap(x + random() * step * 0.86), pz = snap(z + random() * step * 0.86), roll = random();
      if (!hasGround(px, pz)) continue;
      const distance = climbDistance(px, pz);
      if (distance >= from && distance < to && loopDistance(px, pz) > LOOP_REACH) list.push({ x: px, z: pz, distance, order: distance + random() * 25, roll });
    }
    return list.sort((a, b) => a.order - b.order);
  };
  const free = (x, z, radius, distance) => {
    if (bare(x, z) || buildingDistance(x, z) <= radius + 2 || forecourtDistance(x, z) < radius + COURT) return false;
    // Crowns may reach over the turf behind a concrete slope, but not over the concrete.
    const slope = slopeAt(x, z);
    return !(slope && slope.behind < Math.min(3.5, radius * 0.8)) && (distance > 90 || !furniture(x, z, radius + 1) && !signView(x, z, radius + 1));
  };

  // The pines behind the name at Genting Sempah.
  for (const pine of PINES) {
    const x = snap(pine.x), z = snap(pine.z), scale = Math.round(pine.scale * 100) / 100, land = standing(x, z), y = land - sink(x, z, CONIFER, scale);
    if (steepness(x, z) > 45 || y + treeTop(CONIFER) * scale > limitAt(x, land, z) || hidesCorner(x, y, z, scale, CONIFER) || furniture(x, z, 1.5)) continue;
    cover.add(x, z, crownRadius(CONIFER) * scale);
    lowCover.add(x, z, crownRadius(CONIFER) * scale * 0.7);
    add(x, y, z, scale, CONIFER);
  }

  // In front of the buildings only single small trees and palm-like tree ferns stand, far enough apart to look between.
  const single = placeAt => {
    const palm = random() < 0.6, variant = palm ? 5 : random() < 0.6 ? 2 : 0, scale = palm ? 1 + random() * 0.25 : 0.52 + random() * 0.14;
    const radius = crownRadius(variant) * scale, [x, z] = placeAt(radius).map(snap), distance = climbDistance(x, z);
    if (frontLimit(x, z, 0) === Infinity || !hasGround(x, z) || loopDistance(x, z) < LOOP_REACH || distance < BEHIND_RAIL + radius || lowCover.share(x, z, radius + 3) > 0) return;
    const land = standing(x, z), foot = site.footing(x, z), y = (palm ? foot : land) - sink(x, z, variant, scale);
    if (!(Math.abs(foot - land) < 0.6) || steepness(x, z) > 0.7 || y + treeTop(variant) * scale > limitAt(x, land, z) || hidesCorner(x, y, z, scale, variant) || !free(x, z, radius, distance)) return;
    lowCover.add(x, z, radius);
    add(x, y, z, scale, variant);
  };
  for (let d = 8; d < CLIMB_LENGTH; d += 52) for (const side of [-1, 1]) {
    const { point, right } = climbFrame(d + random() * 12), more = random() * 1.5;
    single(radius => { const aside = side * (BEHIND_RAIL + 0.2 + radius + more + plazaExtra(d, side)); return [point.x + right.x * aside, point.z + right.z * aside]; });
  }
  for (const { x, z } of spots(30, CLUMP_LINE, 75)) single(() => [x, z]);

  const tree = ({ x, z, distance, roll }, share, gap) => {
    if (roll > share || distance < TREE_LINE) return;
    const pick = random(), land = standing(x, z), old = patches(x, z, 60, 71);
    if (buildingDistance(x, z) < TOWN && pick > 0.25) return;
    const variant = pick < 0.05 + old * 0.07 ? 1 : [0, 3, 2][Math.min(2, Math.floor(patches(x, z, 38, 13) * 2 + random() * 1.4))];
    const size = 0.72 + old * 0.4 + random() * 0.32, scale = Math.min(size, (distance - BEHIND_RAIL) / crownRadius(variant)), radius = crownRadius(variant) * scale, y = land - sink(x, z, variant, scale);
    if (scale < 0.6 || cover.share(x, z, radius * 0.75) > gap || y + treeTop(variant) * scale > Math.min(limitAt(x, land, z), frontLimit(x, z, radius)) || hidesCorner(x, y, z, scale, variant) || !free(x, z, radius, distance)) return;
    cover.add(x, z, radius);
    lowCover.add(x, z, radius * 0.7);
    add(x, y, z, scale, variant);
  };
  for (const spot of spots(7.5, 0, CLIMB_REACH)) tree(spot, 0.63 - 0.42 * Math.min(1, Math.max(0, spot.distance - 45) / 120), 0.24);
  for (const spot of spots(19, CLIMB_REACH, 2700)) tree(spot, 0.22, 0.3);

  /** Clumps close the canopy between the trees. */
  const clump = ({ x, z, distance, roll }, shrink = 1) => {
    if (distance < CLUMP_LINE) return;
    const variant = CLUMPS[patches(x, z, 45, 5) + roll * 0.5 > 0.75 ? 1 : 0], far = Math.min(1, Math.max(0, (distance - 90) / 200));
    const size = (0.85 + patches(x, z, 30, 11) * 0.45 + roll * 0.25) * (1 + far * 0.6), scale = Math.min(2.5, size * shrink, (distance - BEHIND_RAIL) / crownRadius(variant));
    if (scale < 0.55) return;
    const y = standing(x, z), slope = steepness(x, z), height = treeTop(variant) * scale, radius = crownRadius(variant) * scale;
    // In an open view a clump stands deeper in the slope: a low green mound instead of bare soil.
    let base = Math.min(y - Math.min(3, slope * 2.2) * scale, limitAt(x, y, z) - height);
    // Seen from the road, the flat underside must lie in the ground on the low side too.
    if (distance < 45) base = Math.min(base, ...Array.from({ length: 8 }, (_, i) => heightAt(x + Math.cos(i * Math.PI / 4) * radius * 0.75, z + Math.sin(i * Math.PI / 4) * radius * 0.75)));
    if (distance < 45 && shrink === 1 && base < y - height * 0.68) return clump({ x, z, distance, roll }, 0.7);
    if (base < y - height * 0.68 || base + height > frontLimit(x, z, radius) || cover.share(x, z, radius) > (distance > CLIMB_REACH ? 0.22 : 0.45) + Math.min(0.2, slope * 0.3) || hidesCorner(x, base, z, scale, variant) || !free(x, z, radius, distance)) return;
    cover.add(x, z, radius);
    lowCover.add(x, z, radius);
    add(x, base, z, scale, variant);
  };
  spots(7, 0, CLIMB_REACH).forEach(spot => clump(spot));
  spots(13, CLIMB_REACH, 2700).forEach(spot => clump(spot));

  // Mown grass with tufts instead of bushes, in front of the buildings.
  for (const { x, z, distance, roll } of spots(2.8, BEHIND_RAIL + 1.5, 75)) {
    const thick = patches(x, z, 9, 41);
    if (thick < (distance < 30 ? 0.16 : 0.42) || frontLimit(x, z, 0) === Infinity || furniture(x, z, 1.8) || buildingDistance(x, z) < UNDER_AWNINGS) continue;
    const y = site.footing(x, z);
    if (Number.isFinite(y)) add(x, y - 0.04, z, 0.6 + thick * 0.6 + roll * 0.3, VERGE);
  }

  /** Metres round a place between the ways that a bush may fill. Beside a wall with a hedge or shrubs on it they stop 0.3 m short. */
  const roomForBush = (x, z) => {
    const room = betweenWays(x, z);
    if (!room) return 0;
    const [{ distance: d }] = clearLegs(x, z, 0), { point, right } = climbFrame(d), across = (x - point.x) * right.x + (z - point.z) * right.z, less = way => ['hedge', 'strip'].includes(wallTypeAt(d, way)) ? LEAFY : 0;
    return Math.min(medianAt(d) - across - less('up'), across - lowerWallAt(d) - less('down')) - MEDIAN_HALF;
  };
  // The ground between the two ways: a hedge where it is narrow, trees above bushes on a wide slope, grass under both.
  const inBand = (x, z, scale, variant, reach, room = betweenWays(x, z)) => {
    const radius = crownRadius(variant) * scale;
    if (room < 0.35 || radius > room + reach || furniture(x, z, 1.2) || signView(x, z, Math.min(radius, 1))) return false;
    const [leg] = clearLegs(x, z, 0);
    // The paving of a crossing between the ways reaches a little past its opening.
    if (leg.distance < ISLAND.to + 1 || WALL.gaps.some(at => Math.abs(leg.distance - at) < WALL.gap / 2 + 3 + radius)) return false;
    const y = climbSurfaceAt(leg.distance, x, z), stem = Math.max(0.35, (TRUNK[variant] ?? 0) * scale);
    // Its foot goes in as deep as the slope falls away under it.
    const foot = Math.min(...Array.from({ length: 8 }, (_, i) => climbSurfaceAt(leg.distance, x + Math.cos(i * Math.PI / 4) * stem, z + Math.sin(i * Math.PI / 4) * stem)));
    if (variant !== VERGE && foot + treeTop(variant) * scale > Math.min(limitAt(x, y, z), frontLimit(x, z, radius))) return false;
    if (hidesCorner(x, y, z, scale, variant)) return false;
    add(x, foot - 0.05, z, scale, variant);
    return true;
  };
  const across = (d, share) => { const { point, right } = climbFrame(d), o = medianAt(d) + (lowerWallAt(d) - medianAt(d)) * share; return [snap(point.x + right.x * o), snap(point.z + right.z * o)]; };
  const middles = createCover(bounds);
  for (let d = 80; d < CLIMB_LENGTH - 80; d += 7) {
    const at = d + random() * 4, wide = bandAt(at);
    if (wide < 8 || patches(...across(at, 0.5), 46, 57) < 0.3) continue;
    const [x, z] = across(at, 0.3 + random() * 0.4), variant = [0, 2, 3][Math.floor(random() * 3)], scale = Math.min(0.62 + random() * 0.4, (betweenWays(x, z) + 1.2) / crownRadius(variant));
    if (scale > 0.42 && middles.share(x, z, crownRadius(variant) * scale * 0.6) < 0.2 && inBand(x, z, scale, variant, 1.3)) middles.add(x, z, crownRadius(variant) * scale);
  }
  const low = createCover(bounds);
  for (let d = 80; d < CLIMB_LENGTH - 80; d += 3) {
    const at = d + random() * 3, wide = bandAt(at);
    for (let row = 0; row < Math.max(1, Math.round(wide / 3.2)); row++) {
      if (wide < 2) continue;
      const [x, z] = across(at, wide < 5 ? 0.5 : (row + 0.2 + random() * 0.6) / Math.round(wide / 3.2)), roll = random(), room = roomForBush(x, z);
      const variant = wide < 6 || roll < 0.55 ? 6 : roll < 0.75 ? 4 : roll < 0.88 ? 5 : 7, scale = Math.min(0.55 + random() * 0.55, (room + 0.1) / crownRadius(variant));
      if (scale > 0.4 && low.share(x, z, crownRadius(variant) * scale) < 0.45 && inBand(x, z, scale, variant, 0.15, room)) low.add(x, z, crownRadius(variant) * scale);
    }
  }
  for (let d = 80; d < CLIMB_LENGTH - 80; d += 4) for (let row = 0; row < bandAt(d) / 4.5; row++) {
    if (bandAt(d) < 1.6) continue;
    const [x, z] = across(d + random() * 4, random()), room = betweenWays(x, z), scale = Math.min(0.5 + random() * 0.5, room / crownRadius(VERGE));
    if (scale > 0.4) inBand(x, z, scale, VERGE, 0);
  }

  plantRoadside({
    length: CLIMB_LENGTH, frameAt: climbFrame, wider: plazaExtra, distance: climbDistance, groundAt: heightAt, hidesCorner, sink, viewLimit: (x, y, z) => Math.min(limitAt(x, y, z), frontLimit(x, z, 1.5)), footing: site.footing,
    roadHeight: (x, z) => { const [leg] = climbLegs(x, z, 64 + CLIMB_WIDEST); return leg ? climbSurfaceAt(leg.distance, x, z) : NaN; },
    // Tree ferns like the cool upper slopes, bananas the warm lower ones.
    mix: y => ({ fern: y < -300 ? 0.6 : 0.5, tall: 0.4, banana: y < -300 ? 0.42 : 0.25 }),
    // In front of a building only a few low hedges grow.
    clear: (x, z, radius) => loopDistance(x, z) > LOOP_REACH && forecourtDistance(x, z) > radius + COURT && (patches(x, z, 8, 77) > 0.62 || frontLimit(x, z, radius) === Infinity) && !(furniture(x, z, radius + 1.5) || signView(x, z, radius + 0.8)) && buildingDistance(x, z) > Math.max(radius + 2.2, patches(x, z, 12, 3) * TOWN),
    clearVerge: (x, z) => loopDistance(x, z) > 30 && !furniture(x, z, 1.8) && buildingDistance(x, z) > UNDER_AWNINGS,
  }, { random, lowCover, add });
  return { plants, moves: new Map(moves) };
}

/** The forest of `last` with only what stands round the hill from `made`. The loop's own trees always follow the ground. */
export function replantClimb(last, { plants, moves }) {
  const old = last.tiles.flatMap(last.plantsOf);
  return { old, plants: replantHill(old, plants), moves };
}

export async function readLoopPlants() {
  const file = await fs.readFile(LOOP_PLANTS);
  return readPlants(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = await readSite();
  let made = await placeClimbForest(site, await readLoopPlants());
  if (process.argv.includes('--hill')) {
    const { buffer, byteOffset, byteLength } = await fs.readFile(OUTPUT);
    made = replantClimb(readClimbForest(buffer.slice(byteOffset, byteOffset + byteLength)), made);
    console.log(checkFarPlants(made.old, made.plants));
  }
  const { plants, moves } = made, bytes = packClimbForest(plants, moves), counts = {};
  await fs.writeFile(process.argv.slice(2).find(word => word !== '--hill') ?? OUTPUT, bytes);
  for (const [, , , , , variant] of plants) counts[variant] = (counts[variant] ?? 0) + 1;
  const hidden = [...moves.values()].filter(move => move === -32768).length;
  console.log(`${plants.length} plants, ${(bytes.length / 1024).toFixed(0)} KB, per variant ${JSON.stringify(counts)}`);
  console.log(`Loop trees: ${hidden} hidden, ${moves.size - hidden} moved. ${site.openings.length} valley views, ${site.resort.length} resort views`);
}
