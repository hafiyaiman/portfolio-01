// Turns downloaded map data into the compact copies in scripts/data. Needed only to renew them.
// Run: node scripts/climb/import-sources.mjs <roads.json> <buildings.json> <folder of zoom 13 Terrarium tiles>
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { HEIGHT_GRID as GRID, toLatLon } from './sources.mjs';

const [roadsFile, placesFile, tiles] = process.argv.slice(2);
const read = async file => JSON.parse(await fs.readFile(file, 'utf8')).elements;
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111195, (a.lon - b.lon) * 111000);
const round = value => Number(value.toFixed(7));

// Both carriageways are the shortest one-way routes between the interchange and the first point of the loop.
const UP = [{ lat: 3.3522387, lon: 101.7838801 }, { lat: 3.4103881, lon: 101.7838729 }], DOWN_ROAD = [{ lat: 3.4104092, lon: 101.7844034 }, { lat: 3.3505256, lon: 101.7827665 }];
const id = p => `${p.lat},${p.lon}`, graph = new Map(), nodes = new Map();
for (const { geometry, tags } of await read(roadsFile)) geometry.forEach((p, i) => {
  nodes.set(id(p), p);
  if (!i) return;
  const before = geometry[i - 1], link = (a, b) => graph.set(id(a), [...(graph.get(id(a)) ?? []), [id(b), metres(a, b)]]);
  link(before, p);
  if (tags.oneway !== 'yes' && tags.junction !== 'roundabout') link(p, before);
});
function findRoute([start, end]) {
  const distance = new Map([[id(start), 0]]), previous = new Map(), done = new Set();
  while (!done.has(id(end))) {
    const next = [...distance].filter(([key]) => !done.has(key)).reduce((a, b) => a[1] <= b[1] ? a : b)[0];
    done.add(next);
    for (const [to, length] of graph.get(next) ?? []) if (distance.get(next) + length < (distance.get(to) ?? Infinity)) {
      distance.set(to, distance.get(next) + length);
      previous.set(to, next);
    }
  }
  const route = [id(end)];
  while (route[0] !== id(start)) route.unshift(previous.get(route[0]));
  return route.map(key => [round(nodes.get(key).lat), round(nodes.get(key).lon)]);
}
const road = findRoute(UP), down = findRoute(DOWN_ROAD);

const KEPT = ['name', 'building', 'amenity', 'tourism', 'religion', 'building:levels', 'height', 'brand'];
const places = (await read(placesFile)).filter(({ tags, geometry }) => geometry && (tags.building || tags.amenity === 'fuel')).map(({ id, tags, geometry }) => ({
  id, tags: Object.fromEntries(KEPT.filter(key => tags[key]).map(key => [key, tags[key]])), outline: geometry.map(p => [round(p.lat), round(p.lon)]),
}));
await fs.writeFile('scripts/data/climb-map.json', JSON.stringify({
  source: 'OpenStreetMap contributors, ODbL, 2026-12-24', road, down, places,
}));

const LEFT = 6410, TOP = 4017, ACROSS = 4, DOWN = 5, SIZE = 256, WORLD = SIZE * 8192, width = ACROSS * SIZE, heights = new Float32Array(width * DOWN * SIZE);
await Promise.all(Array.from({ length: ACROSS * DOWN }, async (_, tile) => {
  const tx = tile % ACROSS, ty = Math.floor(tile / ACROSS);
  const { data, info } = await sharp(path.join(tiles, `${LEFT + tx}_${TOP + ty}.png`)).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < SIZE * SIZE; i++) {
    const p = i * info.channels;
    heights[(ty * SIZE + Math.floor(i / SIZE)) * width + tx * SIZE + i % SIZE] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
  }
}));
const values = [];
for (let row = 0; row < GRID.rows; row++) for (let column = 0; column < GRID.columns; column++) {
  const { lat, lon } = toLatLon(GRID.x + column * GRID.step, GRID.south - row * GRID.step);
  const x = (lon + 180) / 360 * WORLD - LEFT * SIZE - 0.5, y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * WORLD - TOP * SIZE - 0.5;
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, at = j * width + i;
  values.push(Math.round(10 * ((heights[at] * (1 - u) + heights[at + 1] * u) * (1 - v) + (heights[at + width] * (1 - u) + heights[at + width + 1] * u) * v)));
}
const differences = Int16Array.from(values, (value, i) => value - (values[i - 1] ?? 0));
await fs.writeFile('scripts/data/climb-heights.bin.br', zlib.brotliCompressSync(Buffer.from(differences.buffer)));
console.log(`${road.length} and ${down.length} road points, ${places.length} footprints, ${values.length} heights`);
