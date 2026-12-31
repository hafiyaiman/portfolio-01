import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CellStreamer } from './CellStreamer.ts';
import { CELL_SIZE, cellKey } from './cells.ts';
import { ROAD_LENGTH, roadFrame } from '../environment/track.ts';

const course = JSON.parse(fs.readFileSync('public/maps/genting/world/manifest.json', 'utf8'));
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** A streamer on a manual clock, whose downloads take `delay` ms. */
function setup({ manifest = course, visualOnly = false, delay = 0, fails = () => false, activate = () => {} } = {}) {
  let time = 0, running = 0;
  const waiting = new Set(), log = { loads: [], activated: [], released: [], mostDownloads: 0 }, active = new Map();
  const streamer = new CellStreamer({
    manifest, collisions: !visualOnly, now: () => time,
    load: entry => new Promise((resolve, reject) => {
      const attempt = log.loads.filter(l => l.key === entry.key).length + 1;
      log.loads.push({ key: entry.key, at: time });
      log.mostDownloads = Math.max(log.mostDownloads, ++running);
      waiting.add({ at: time + delay, done: () => { running--; if (fails(entry, attempt)) reject(new Error('offline')); else resolve({ key: entry.key, drawn: [] }); } });
    }),
    activate: (cell, wanted) => {
      log.activated.push({ ...wanted, at: time });
      const result = activate(cell, wanted);
      if (result !== false) active.set(cell.key, wanted);
      return result;
    },
    deactivate: key => { log.released.push(key); active.delete(key); },
  });
  const advance = async ms => {
    time += ms;
    for (const w of waiting) if (w.at <= time) { waiting.delete(w); w.done(); }
    await flush();
  };
  return { streamer, log, active, advance };
}
const one = { version: 1, revision: 'test', cellSize: CELL_SIZE, cells: [
  { key: '0_0', x: 0, z: 0, file: '', bytes: 1, bounds: { min: [0, 0, 0], max: [CELL_SIZE, 1, CELL_SIZE] } }] };

test('ground stays ready along the whole route at 70 m/s in both directions', async () => {
  const speed = 70, frame = 1000 / 60;
  for (const way of [1, -1]) {
    const { streamer, log, advance } = setup({ delay: 500 });
    const start = roadFrame(0).point;
    for (let i = 0; i < 600 && !streamer.groundReady(start.x, start.z); i++) {
      streamer.update(start.x, start.z, 0, 0, 650);
      await advance(frame);
    }
    assert.ok(streamer.groundReady(start.x, start.z));
    for (let d = 0; d < ROAD_LENGTH; d += speed * frame / 1000) {
      const { point, tangent } = roadFrame(way > 0 ? d / ROAD_LENGTH : 1 - d / ROAD_LENGTH);
      assert.ok(streamer.groundReady(point.x, point.z), `No ground ${d.toFixed(0)} m into direction ${way}`);
      const before = log.activated.length;
      streamer.update(point.x, point.z, tangent.x * speed * way, tangent.z * speed * way, 650);
      assert.ok(log.activated.length - before <= 1);
      await advance(frame);
    }
    assert.ok(log.mostDownloads <= 6);
  }
});

test('a download that fails twice succeeds on the third attempt', async () => {
  const { streamer, log, advance } = setup({ manifest: one, fails: (_, attempt) => attempt < 3 });
  for (let i = 0; i < 40; i++) {
    streamer.update(96, 96, 0, 0, 650);
    assert.equal(streamer.groundReady(96, 96), log.activated.length > 0);
    await advance(100);
  }
  assert.deepEqual(log.loads.map(l => l.at), [0, 1100, 3200]);
  assert.ok(streamer.groundReady(96, 96));
  assert.equal(streamer.busy, false);
});

test('repeated failures retry after 1, 2, 4 and then every 8 seconds', async () => {
  const { streamer, log, advance } = setup({ manifest: one, fails: () => true });
  for (let i = 0; i < 3200; i++) { streamer.update(96, 96, 0, 0, 650); await advance(10); }
  const gaps = log.loads.slice(1).map((l, i) => Math.round((l.at - log.loads[i].at) / 1000));
  assert.deepEqual(gaps, [1, 2, 4, 8, 8, 8]);
  assert.equal(streamer.busy, true);
});

test('collision and drawing of a cell activate in separate updates, collision first', async () => {
  const { streamer, log, advance } = setup({ manifest: one });
  streamer.update(96, 96, 0, 0, 650); await advance(1);
  streamer.update(96, 96, 0, 0, 650);
  assert.deepEqual(log.activated.map(a => [a.collide, a.draw]), [[true, false]]);
  streamer.update(96, 96, 0, 0, 650);
  assert.deepEqual(log.activated.map(a => [a.collide, a.draw]), [[true, false], [true, true]]);
  streamer.update(96, 96, 0, 0, 650);
  assert.equal(log.activated.length, 2);
});

test('the workshop loads visible scenery without activating driving collision', async () => {
  const outOfView = { key: '2_0', x: 2, z: 0, file: '', bytes: 1, bounds: { min: [384, 0, 0], max: [576, 1, 192] } };
  const { streamer, log, advance } = setup({ manifest: { ...one, cells: [...one.cells, outOfView] }, visualOnly: true });
  streamer.update(96, 96, 0, 0, 250);
  assert.equal(streamer.groundReady(96, 96), false);
  await advance(1);
  streamer.update(96, 96, 0, 0, 250);
  assert.deepEqual(log.loads.map(({ key }) => key), ['0_0']);
  assert.deepEqual(log.activated.map(({ collide, draw }) => [collide, draw]), [[false, true]]);
  assert.equal(streamer.groundReady(96, 96), true);
});

test('collision that needs several updates is not ready until the last', async () => {
  let left = 3;
  const { streamer, advance } = setup({ manifest: one, activate: () => left-- > 0 ? false : undefined });
  streamer.update(96, 96, 0, 0, 650); await advance(1);
  for (let i = 0; i < 3; i++) { streamer.update(96, 96, 0, 0, 650); assert.equal(streamer.groundReady(96, 96), false); }
  streamer.update(96, 96, 0, 0, 650);
  assert.equal(streamer.groundReady(96, 96), true);
});

test('cells left behind are released, including after a jump', async () => {
  const { streamer, log, active, advance } = setup();
  const settle = async (x, z) => { do { streamer.update(x, z, 0, 0, 400); await advance(16); } while (streamer.busy); };
  const from = roadFrame(0).point, to = roadFrame(0.5).point;
  await settle(from.x, from.z);
  const first = new Set(active.keys());
  assert.ok(first.has(cellKey(from.x, from.z)));
  await settle(to.x, to.z);
  assert.ok(!active.has(cellKey(from.x, from.z)));
  assert.ok(log.released.includes(cellKey(from.x, from.z)));
  streamer.dispose();
  assert.equal(active.size, 0);
  assert.equal(streamer.groundReady(to.x, to.z), false);
});

test('a download that finishes after its cell is no longer wanted is ignored', async () => {
  const { streamer, log, advance } = setup({ manifest: one, delay: 100 });
  streamer.update(96, 96, 0, 0, 650);
  streamer.update(5000, 5000, 0, 0, 650);
  await advance(100);
  streamer.update(5000, 5000, 0, 0, 650);
  assert.equal(log.activated.length, 0);
  assert.equal(streamer.busy, false);
  streamer.update(96, 96, 0, 0, 650);
  streamer.dispose();
  await advance(100);
  assert.equal(log.activated.length, 0);
});

test('places outside every cell do not hold the car', () => {
  assert.equal(setup({ manifest: one }).streamer.groundReady(5000, 5000), true);
});

test('cells left behind stop downloading, so the ground at the new place loads at once', async () => {
  const pending = [], waiting = new Set();
  const streamer = new CellStreamer({
    manifest: course, activate: () => {}, deactivate: () => {},
    load: (entry, signal) => new Promise((_, reject) => {
      waiting.add(entry.key);
      pending.push(entry.key);
      signal.addEventListener('abort', () => { waiting.delete(entry.key); reject(signal.reason); });
    }),
  });
  const far = roadFrame(0.5).point, near = roadFrame(0).point;
  streamer.update(far.x, far.z, 0, 0, 400);
  assert.equal(waiting.size, 6);
  streamer.update(near.x, near.z, 0, 0, 400);
  assert.equal(waiting.size, 6, 'six at once, all for the new place');
  assert.ok(waiting.has(cellKey(near.x, near.z)));
  await flush();
  streamer.update(near.x, near.z, 0, 0, 400);
  assert.equal(waiting.size, 6, 'late rejections do not free slots twice');
  streamer.dispose();
  assert.equal(waiting.size, 0);
});

test('asking for the ground looks at the cells around, not at the whole mountain', () => {
  let looked = 0;
  const manifest = { ...course, cells: course.cells.map(cell => ({ ...cell, get bounds() { looked++; return cell.bounds; } })) };
  const { streamer } = setup({ manifest }), { point } = roadFrame(0);
  streamer.groundReady(point.x, point.z);
  looked = 0;
  for (let i = 0; i < 100; i++) assert.equal(streamer.groundReady(point.x + i * 0.2, point.z), false);
  assert.ok(looked < 100 * 12, `${looked} cells for 100 questions`);
});

test('the ground is known right after a jump', async () => {
  const { streamer, advance } = setup(), near = roadFrame(0).point, far = roadFrame(0.5).point;
  assert.equal(streamer.groundReady(near.x, near.z), false);
  for (let i = 0; i < 200 && !streamer.groundReady(far.x, far.z); i++) { streamer.update(far.x, far.z, 0, 0, 250); await advance(16); }
  assert.ok(streamer.groundReady(far.x, far.z));
  assert.equal(streamer.groundReady(near.x, near.z), false);
});
