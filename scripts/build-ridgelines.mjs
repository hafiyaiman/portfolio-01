// Mesh the real land around the course for the horizon, and place the mist wisps beside both roads.
// Run: node --experimental-strip-types scripts/build-ridgelines.mjs [folder of Terrarium tiles, to renew the height data]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame } from '../components/game/environment/climb.ts';
import { isBesideRoads } from '../components/game/environment/route.ts';
import { ROAD_LENGTH, ROUTE_INFO, roadFrame } from '../components/game/environment/track.ts';
import { SUN_DIRECTION } from '../components/game/graphics/lightingSettings.ts';
import { CELL_SIZE } from '../components/game/world/cells.ts';
import { readGround } from './climb/ground.mjs';
import { LOOP_AREA } from './climb/land.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEIGHTS = path.join(root, 'scripts/data/genting-heights.bin.br');
const OUTPUT = path.join(root, 'public/maps/genting/scenery/');

// Square grids centred on the route origin, finest first.
const GRIDS = [{ reach: 7000, step: 70 }, { reach: 42000, step: 200 }];
const sideOf = ({ reach, step }) => 2 * reach / step + 1;

/** Grid of the horizon mesh: 1024 steps a side around both roads. */
export const GRID = { left: -38912, bottom: -36512, step: 76, size: 1025 };
// Largest height error of the mesh, as an angle seen from the nearest road, and the distance below which it stops shrinking.
const ANGLE = 0.0062, NEAREST = 550;
// The same for the lighter copy that short view distances draw.
const COARSE_ANGLE = 0.013;
// The streamed ground is simplified far away. The backdrop stays this much under it.
const UNDER = 5;
// Distance over which the streamed ground's difference to the height data fades out.
const JOIN = 1500;

async function importTiles(folder) {
  const { default: sharp } = await import('sharp');
  const zoom = 11, left = 1601, top = 1002, tiles = 5, width = tiles * 256, world = 256 * 2 ** zoom;
  const heights = new Float32Array(width * width);
  for (let tx = 0; tx < tiles; tx++) for (let ty = 0; ty < tiles; ty++) {
    const { data, info } = await sharp(path.join(folder, `${left + tx}_${top + ty}.png`)).raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const p = (y * 256 + x) * info.channels;
      heights[(ty * 256 + y) * width + tx * 256 + x] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
    }
  }
  const { lat, lon } = ROUTE_INFO.origin, phi = lat * Math.PI / 180;
  const metres = 2 * Math.PI * 6378137 * Math.cos(phi) / world;
  const originX = (lon + 180) / 360 * world - left * 256 - 0.5;
  const originY = (1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2 * world - top * 256 - 0.5;
  const values = GRIDS.flatMap(grid => {
    const side = sideOf(grid);
    return Array.from({ length: side * side }, (_, i) => Math.round(bilinear(heights, width,
      originX + ((i % side) * grid.step - grid.reach) / metres,
      originY - (Math.floor(i / side) * grid.step - grid.reach) / metres)));
  });
  // Differences between neighbours compress to about a third.
  const differences = Int16Array.from(values, (value, i) => value - (values[i - 1] ?? 0));
  await fs.writeFile(HEIGHTS, zlib.brotliCompressSync(Buffer.from(differences.buffer)));
}

function bilinear(values, width, x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, at = j * width + i;
  return (values[at] * (1 - u) + values[at + 1] * u) * (1 - v) + (values[at + width] * (1 - u) + values[at + width + 1] * u) * v;
}

/** Returns heightAt(x, z) in game coordinates, from the compact copy of the height data. */
export async function readHeights() {
  const bytes = zlib.brotliDecompressSync(await fs.readFile(HEIGHTS));
  const values = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2).slice();
  for (let i = 1; i < values.length; i++) values[i] += values[i - 1];
  const first = sideOf(GRIDS[0]) ** 2;
  const grids = [{ ...GRIDS[0], values: values.subarray(0, first) }, { ...GRIDS[1], values: values.subarray(first) }];
  return (x, z) => {
    const { reach, step, values } = Math.max(Math.abs(x), Math.abs(z)) < GRIDS[0].reach ? grids[0] : grids[1];
    return bilinear(values, sideOf({ reach, step }), (x + reach) / step, (reach - z) / step) - ROUTE_INFO.elevationBaseline;
  };
}

/** Whether streamed cells cover a position. */
export function coversOf(ground) {
  const keys = new Set(ground.cells.map(cell => cell.key));
  return (x, z) => (x >= LOOP_AREA.minX && x <= LOOP_AREA.maxX && z >= LOOP_AREA.minZ && z <= LOOP_AREA.maxZ) || keys.has(`${Math.floor(x / CELL_SIZE)}_${Math.floor(z / CELL_SIZE)}`);
}

/** Heights on the grid: just under the streamed ground where it exists, the height data elsewhere, joined without a step. */
function landHeights(heightAt, ground) {
  const { left, bottom, step, size } = GRID, heights = new Float32Array(size * size), covers = coversOf(ground), joins = [], open = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = left + i * step, z = bottom + j * step, at = j * size + i;
    heights[at] = heightAt(x, z);
    if (!covers(x, z)) { open.push(at); continue; }
    const built = ground.heightAt(x, z) - UNDER;
    joins.push([x, z, built - heights[at]]);
    heights[at] = built;
  }
  const box = [0, 1].map(k => [Math.min(...joins.map(p => p[k])) - JOIN, Math.max(...joins.map(p => p[k])) + JOIN]);
  for (const at of open) {
    const x = left + at % size * step, z = bottom + Math.floor(at / size) * step;
    if (x < box[0][0] || x > box[0][1] || z < box[1][0] || z > box[1][1]) continue;
    let nearest = Infinity, sum = 0, total = 0;
    for (const [jx, jz, gap] of joins) {
      const squared = (x - jx) ** 2 + (z - jz) ** 2;
      if (squared > JOIN ** 2) continue;
      nearest = Math.min(nearest, squared);
      sum += gap / squared ** 2;
      total += 1 / squared ** 2;
    }
    if (!total) continue;
    const t = Math.min(1, Math.sqrt(nearest) / JOIN);
    heights[at] += sum / total * (1 - t * t * (3 - 2 * t));
  }
  return heights;
}

/** Grid positions of the mesh triangle numbered `id` in a right-triangulated grid, as ax, ay, bx, by, cx, cy. */
function corners(id, tile) {
  let ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
  if (id & 1) bx = by = cx = tile; else ax = ay = cy = tile;
  while ((id >>= 1) > 1) {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; }
    cx = mx; cy = my;
  }
  return [ax, ay, bx, by, cx, cy];
}

/** Right-triangulated mesh (as in Evans and Mapbox's Martini) whose error stays below ANGLE as seen from the road, and a coarse
 * one below COARSE_ANGLE over the same vertices. */
function meshLand(heights, roadAway) {
  const { size } = GRID, tile = size - 1, errors = new Float32Array(size * size), all = tile * tile * 2 - 2;
  for (let i = all - 1; i >= 0; i--) {
    const [ax, ay, bx, by, cx, cy] = corners(i + 2, tile), mx = (ax + bx) >> 1, my = (ay + by) >> 1, middle = my * size + mx;
    const flat = (heights[ay * size + ax] + heights[by * size + bx]) / 2;
    errors[middle] = Math.max(errors[middle], Math.abs(flat - heights[middle]) / Math.max(NEAREST, roadAway(mx, my)));
    if (i < all - tile * tile) {
      const l = ((ay + cy) >> 1) * size + ((ax + cx) >> 1), r = ((by + cy) >> 1) * size + ((bx + cx) >> 1);
      errors[middle] = Math.max(errors[middle], errors[l], errors[r]);
    }
  }
  const ids = new Map(), vertices = [];
  const vertex = (x, y) => {
    const at = y * size + x;
    if (!ids.has(at)) { ids.set(at, vertices.length); vertices.push([x, y]); }
    return ids.get(at);
  };
  const meshAt = angle => {
    const triangles = [];
    const split = (ax, ay, bx, by, cx, cy) => {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && errors[my * size + mx] > angle) {
        split(cx, cy, ax, ay, mx, my);
        split(bx, by, cx, cy, mx, my);
        return;
      }
      const facesUp = (by - ay) * (cx - ax) - (bx - ax) * (cy - ay) > 0;
      triangles.push(vertex(ax, ay), ...(facesUp ? [vertex(bx, by), vertex(cx, cy)] : [vertex(cx, cy), vertex(bx, by)]));
    };
    split(0, 0, tile, tile, tile, 0);
    split(tile, tile, 0, 0, 0, tile);
    return triangles;
  };
  const triangles = meshAt(ANGLE), known = vertices.length, coarse = meshAt(COARSE_ANGLE);
  if (vertices.length !== known) throw new Error('The coarse land needs vertices of its own');
  return { vertices, triangles, coarse };
}

function buildLand(heightAt, ground) {
  const { left, bottom, step, size } = GRID, heights = landHeights(heightAt, ground);
  const road = [...Array.from({ length: 80 }, (_, i) => climbFrame(i / 79 * CLIMB_LENGTH).point), ...Array.from({ length: 60 }, (_, i) => roadFrame(i / 60).point)];
  const away = (x, z) => {
    let best = Infinity;
    for (const p of road) best = Math.min(best, (x - p.x) ** 2 + (z - p.z) ** 2);
    return Math.sqrt(best);
  };
  const { vertices, triangles, coarse } = meshLand(heights, (i, j) => away(left + i * step, bottom + j * step));
  const sample = (x, z) => bilinear(heights, size, Math.min(size - 1.001, Math.max(0, (x - left) / step)), Math.min(size - 1.001, Math.max(0, (z - bottom) / step)));
  const rows = vertices.flatMap(([i, j]) => {
    const x = left + i * step, z = bottom + j * step, reach = Math.max(70, away(x, z) * 0.012);
    const normal = new Vector3(sample(x - reach, z) - sample(x + reach, z), 2 * reach, sample(x, z - reach) - sample(x, z + reach)).normalize();
    return [i, j, Math.round(heights[j * size + i]), Math.round(255 * Math.max(0, Math.min(1, (normal.dot(SUN_DIRECTION) - 0.45) / 0.55)))];
  });
  // The layout is described at decodeRidges in lightingSettings.ts.
  return Buffer.concat([new Float32Array([vertices.length, triangles.length / 3, left, bottom, step]), Int16Array.from(rows), Uint16Array.from(triangles), Uint16Array.from(coarse)]
    .map(({ buffer }) => Buffer.from(buffer)));
}

function createRandom(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Rows of x, y, z, width, height, strength: beside both roads, mostly on the side that falls away. */
function placeWisps(groundAt) {
  const roads = [[ROAD_LENGTH, distance => roadFrame(distance / ROAD_LENGTH), 1773], [CLIMB_LENGTH, climbFrame, 4177]].map(([length, frameAt, seed]) => {
    const random = createRandom(seed), wisps = [];
    for (let distance = 0; distance < length; distance += 13) {
      const { point, right } = frameAt(distance);
      for (const side of [-1, 1]) {
        const width = 22 + random() * 20, tall = 6 + random() * 6, offset = 15 + random() * 40, chance = random();
        const p = point.clone().addScaledVector(right, side * offset);
        const ground = groundAt(p.x, p.z), drop = point.y - ground;
        if (!(drop > -3 && drop < 30) || !isBesideRoads(p.x, p.z, 3)) continue;
        const strength = Math.min(1, 0.35 + Math.max(0, drop) / 12);
        if (chance > 0.35 + strength * 0.4) continue;
        wisps.push([p.x, Math.max(ground + tall * 0.55, point.y - 6), p.z, width, tall, strength]);
      }
    }
    return wisps;
  });
  // Spread along the roads, so that the first half alone still covers all of them.
  const half = k => roads.flatMap(wisps => wisps.filter((_, i) => i % 2 === k));
  return [...half(0), ...half(1)].flat().map(value => Math.round(value * 100) / 100);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2]) await importTiles(process.argv[2]);
  const ground = await readGround(), land = buildLand(await readHeights(), ground), wisps = placeWisps(ground.heightAt);
  await fs.mkdir(OUTPUT, { recursive: true });
  await fs.writeFile(`${OUTPUT}ridges.bin`, land);
  await fs.writeFile(`${OUTPUT}wisps.json`, JSON.stringify(wisps));
  const [vertices, triangles] = new Float32Array(land.buffer.slice(land.byteOffset, land.byteOffset + 8));
  console.log(`${vertices} points, ${triangles} triangles (${(land.length - 20 - vertices * 8) / 6 - triangles} coarse), ${land.length} bytes; ${wisps.length / 6} wisps`);
}
