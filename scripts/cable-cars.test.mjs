import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { ROAD_LENGTH, roadFrame } from '../components/game/environment/track.ts';
import { CABLE_LINES } from '../components/game/environment/cableCarLines.mjs';
import { outsideRoads } from './scenery/towns.mjs';

test('no tower stands on a road', () => {
  for (const { name, stops } of CABLE_LINES) stops.forEach(({ x, z, station }, i) => assert.ok(outsideRoads([x, z]) > (station ? 14 : 2.5), `${name} ${i}: ${outsideRoads([x, z])} m`));
});

// The script stops when a rope is too low anywhere, and reads the ground, buildings and trees that the game draws.
test('the towers are the ones that carry the cabins over everything now standing there', { timeout: 300000 }, () => {
  const out = execFileSync(process.execPath, ['--experimental-strip-types', 'scripts/build-cable-cars.mjs', '--check'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.doesNotMatch(out, /\^\^\^/);
});

test('the road runs straight on through the junction at KM 19.2', () => {
  const headings = [];
  for (let d = 5880; d < 6120; d += 4) { const { tangent } = roadFrame(d / ROAD_LENGTH); headings.push(Math.atan2(tangent.x, -tangent.z)); }
  headings.slice(1).forEach((h, i) => { const turn = Math.abs(((h - headings[i] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); assert.ok(4 / turn > 90, `radius ${(4 / turn).toFixed(0)} m at ${5880 + i * 4}`); });
});
