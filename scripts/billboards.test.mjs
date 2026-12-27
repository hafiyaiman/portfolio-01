import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { BILLBOARDS, billboardHeight, billboardPlaces, onBillboard } from '../components/game/environment/billboards.ts';
import { betweenWays, climbClearance, CLIMB_LENGTH } from '../components/game/environment/climb.ts';
import { drivingFrame, readerAt, ROUTE_LENGTH } from '../components/game/environment/route.ts';
import { loopClearance, ROAD_WIDTH } from '../components/game/environment/track.ts';
import { crownRadius, plantKind, readPlants, treeTop } from '../components/game/world/forestCells.ts';
import { readClimbForest } from '../components/game/world/climbForest.ts';
import { placeBillboards } from './build-billboards.mjs';
import { fitLoopTrees, readSite } from './climb/site.mjs';

const site = await readSite();
const bytes = name => { const file = fs.readFileSync(`public/maps/genting/scenery/${name}`); return file.buffer.slice(file.byteOffset, file.byteOffset + file.length); };

test('sixteen billboards face up and seventeen down, and each way shows all eighteen posters', () => {
  const up = BILLBOARDS.slice(0, 16), down = BILLBOARDS.slice(16);
  assert.ok(up.every(board => !board.down));
  assert.equal(down.length, 17);
  // The first one down stands on the one-way loop, where the way down counts on.
  assert.ok(down.every(board => board.down || board.at > CLIMB_LENGTH));
  const posters = up.flatMap(board => board.posters);
  assert.equal(posters.length, 18);
  for (const way of [up, down]) assert.equal(new Set(way.flatMap(board => board.posters)).size, 18);
  for (const poster of posters) assert.ok(fs.existsSync(`public/maps/genting/billboards/${poster}.webp`), poster);
});

test('the places are those that the script makes', () => {
  assert.deepEqual(billboardPlaces, placeBillboards(BILLBOARDS, site.heightAt));
});

test('billboards stand clear of the pavement, and the gantry leaves headroom', () => {
  BILLBOARDS.forEach((plan, i) => {
    const place = billboardPlaces[i], half = plan.width / 2;
    if (plan.kind === 'gantry') return assert.ok(place.y - 0.6 - drivingFrame(plan.at, 1).point.y > 5);
    const median = betweenWays(place.x, place.z) > 0;
    for (const a of [-half, 0, half]) for (const b of [median ? -0.8 : -2, 0, 1.6]) {
      const { x, z } = onBillboard(place, a, 0, b), away = median ? betweenWays(x, z) : Math.min(climbClearance(x, z), loopClearance(x, z) - ROAD_WIDTH / 2);
      assert.ok(away > 0.6, `${plan.posters[0]} is ${away.toFixed(2)} m from the pavement`);
    }
  });
});

/** Share of a billboard that another one covers for its reader, this many metres before it. */
function coveredBy(plan, place, other, front, before) {
  const { point } = readerAt(plan, before), eye = { x: point.x, y: point.y + 4.1, z: point.z }, s = Math.sin(front.turn), c = Math.cos(front.turn);
  let hidden = 0, all = 0;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) {
    const end = onBillboard(place, (i / 8 - 0.5) * plan.width, j / 4 * billboardHeight(plan), 0), dx = end.x - eye.x, dz = end.z - eye.z;
    const t = ((front.x - eye.x) * s + (front.z - eye.z) * c) / (dx * s + dz * c);
    all++;
    if (!(t > 0 && t < 0.995)) continue;
    const x = eye.x + dx * t - front.x, z = eye.z + dz * t - front.z, up = eye.y + (end.y - eye.y) * t - front.y;
    if (Math.abs(x * c - z * s) < other.width / 2 + 0.3 && up > -0.6 && up < billboardHeight(other) + 0.3) hidden++;
  }
  return hidden / all;
}

test('no billboard covers another one', () => {
  BILLBOARDS.forEach((plan, i) => BILLBOARDS.forEach((other, j) => {
    const place = billboardPlaces[i], front = billboardPlaces[j];
    if (i === j || Math.hypot(place.x - front.x, place.z - front.z) > 150) return;
    for (const before of [30, 40, 50, 60, 80, 100, 120]) {
      const share = coveredBy(plan, place, other, front, before);
      assert.ok(share < 0.05, `${other.posters[0]} at ${other.at} covers ${(share * 100).toFixed(0)}% of ${plan.posters[0]} at ${plan.at} from ${before} m`);
    }
  }));
});

test('a driver never has more than two billboards to read at once', () => {
  for (const way of [1, -1]) for (let d = 0; d <= (way > 0 ? ROUTE_LENGTH : CLIMB_LENGTH); d += 10) {
    const { point, tangent } = drivingFrame(d, way), seen = BILLBOARDS.filter((_, i) => {
      const { x, z, turn } = billboardPlaces[i], dx = x - point.x, dz = z - point.z, away = Math.hypot(dx, dz);
      return away > 8 && away < 170 && (dx * tangent.x + dz * tangent.z) / away / Math.hypot(tangent.x, tangent.z) > 0.8 && -(dx * Math.sin(turn) + dz * Math.cos(turn)) / away > 0.25;
    });
    assert.ok(seen.length <= 2, `${seen.length} at ${d} m going ${way > 0 ? 'up' : 'down'}: ${seen.map(({ at }) => at).join(', ')}`);
  }
});

test('no plant hides a billboard from its readers', async () => {
  const climb = readClimbForest(bytes('climb-forest.bin')), forest = [...(await fitLoopTrees(site)).trees, ...readPlants(bytes('plants.bin')), ...climb.tiles.flatMap(climb.plantsOf)];
  BILLBOARDS.forEach((plan, i) => {
    const place = billboardPlaces[i], high = billboardHeight(plan);
    const near = forest.filter(([x, , z]) => Math.hypot(x - place.x, z - place.z) < 130);
    for (const back of [40, 60, 80, 100]) {
      const { point, tangent } = readerAt(plan, back), eye = { x: point.x, y: point.y + 4.1, z: point.z };
      const dx = place.x - eye.x, dz = place.z - eye.z, away = Math.hypot(dx, dz);
      if ((dx * tangent.x + dz * tangent.z) / away < 0.85) continue;
      let hidden = 0, all = 0;
      for (const a of [-0.4, 0, 0.4]) for (const share of [0.15, 0.5, 0.85]) {
        const end = onBillboard(place, a * plan.width, share * high, 0), ex = end.x - eye.x, ez = end.z - eye.z, squared = ex * ex + ez * ez;
        all++;
        if (near.some(([x, y, z, scale, , variant]) => {
          const t = ((x - eye.x) * ex + (z - eye.z) * ez) / squared;
          if (t < 0.02 || t > 0.99) return false;
          const aside = Math.hypot(eye.x + ex * t - x, eye.z + ez * t - z), sight = eye.y + (end.y - eye.y) * t, top = treeTop(variant) * scale;
          return aside < crownRadius(variant) * scale * 0.85 && sight < y + top * 0.95 && sight > (plantKind(variant) === 'tree' ? y + top * 0.35 : y);
        })) hidden++;
      }
      assert.ok(hidden / all < 0.12, `${plan.posters[0]} at ${plan.at}: ${hidden} of ${all} points hidden from ${back} m`);
    }
  });
});
