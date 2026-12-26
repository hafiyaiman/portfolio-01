// The mapped road, footprints and surveyed heights around the climb, in game coordinates: +x east, -z north.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { ROUTE_INFO } from '../../components/game/environment/gentingRoute.mjs';

const { lat, lon } = ROUTE_INFO.origin, METRES = Math.PI / 180 * 6371000, SHRINK = Math.cos(lat * Math.PI / 180);
export const toLatLon = (x, z) => ({ lat: lat - z / METRES, lon: lon + x / METRES / SHRINK });
export const fromLatLon = ([la, lo]) => [(lo - lon) * METRES * SHRINK, (lat - la) * METRES];

/** Rows run from south to north. */
export const HEIGHT_GRID = { x: -3600, south: 8400, step: 24, columns: 251, rows: 351 };
// Median of course road height minus survey height along the loop.
const DATUM = 12;

/** { road: [x, z][] up, down: [x, z][] in the direction of travel, places: { id, tags, outline: [x, z][] }[] } from OpenStreetMap. */
export async function readMap() {
  const { road, down, places } = JSON.parse(await fs.readFile('scripts/data/climb-map.json', 'utf8'));
  return { road: road.map(fromLatLon), down: down.map(fromLatLon), places: places.map(place => ({ ...place, outline: place.outline.map(fromLatLon) })) };
}

/** Returns surveyAt(x, z): ground height from the survey alone, without the loop's own terrain. */
export async function readSurvey() {
  const bytes = zlib.brotliDecompressSync(await fs.readFile('scripts/data/climb-heights.bin.br'));
  const values = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2).slice(), { x: left, south: bottom, step, columns, rows } = HEIGHT_GRID;
  for (let i = 1; i < values.length; i++) values[i] += values[i - 1];
  return (x, z) => {
    const u = Math.min(columns - 1.001, Math.max(0, (x - left) / step)), v = Math.min(rows - 1.001, Math.max(0, (bottom - z) / step));
    const i = Math.floor(u), j = Math.floor(v), at = j * columns + i;
    const south = values[at] + (values[at + 1] - values[at]) * (u - i), north = values[at + columns] + (values[at + columns + 1] - values[at + columns]) * (u - i);
    return (south + (north - south) * (v - j)) / 10 - ROUTE_INFO.elevationBaseline + DATUM;
  };
}
