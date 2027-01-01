import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Mesh, Vector3 } from 'three';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { COCKPITS } from './cockpits.ts';
import { blades, findPane } from './windscreen.ts';
import { airFlow, LONG_AGO, newWipers, sinceWiped, stepWipers, wiperAt } from './wipers.ts';

const run = (wipers, rain, seconds) => { let strokes = 0; for (let t = 0; t < seconds; t += 0.02) { const before = wipers.time; stepWipers(wipers, rain, 0.02); if (wipers.time < before) strokes++; } return strokes; };

test('the wipers rest while it is dry, and go faster in heavier rain', () => {
  const strokes = [0, 0.1, 0.4, 0.9].map(rain => run(newWipers(), rain, 30));
  assert.equal(strokes[0], 0);
  assert.ok(strokes[1] >= 4 && strokes[1] < strokes[2] && strokes[2] < strokes[3], strokes.join());
});

test('they finish their stroke and park when the rain ends', () => {
  const wipers = newWipers();
  run(wipers, 0.9, 1.2);
  run(wipers, 0, 6);
  assert.equal(wiperAt(wipers), 0);
});

test('a stroke goes up and comes back, and never jumps', () => {
  const wipers = newWipers(), seen = [];
  for (let i = 0; i < 400; i++) { stepWipers(wipers, 0.9, 0.01); seen.push(wiperAt(wipers)); }
  assert.ok(Math.max(...seen) > 0.99 && Math.min(...seen) < 0.01);
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i] - seen[i - 1]) < 0.06);
});

test('the glass is clean right behind the blade, and the longer ago the less so', () => {
  const wipers = newWipers();
  assert.ok(sinceWiped(wipers, 0.5) >= LONG_AGO);
  stepWipers(wipers, 0.9, 0.01);
  let last = null, resets = 0;
  for (let i = 0; i < 500; i++) {
    stepWipers(wipers, 0.9, 0.01);
    const since = sinceWiped(wipers, 0.5);
    if (last !== null && since < last) { resets++; assert.ok(since < 0.03 && Math.abs(wiperAt(wipers) - 0.5) < 0.1, `${since} at ${wiperAt(wipers)}`); } else if (last !== null && last < LONG_AGO) assert.ok(Math.abs(since - last - 0.01) < 1e-6);
    last = since;
  }
  assert.ok(resets >= 6, 'both on the way up and on the way back');
});

test('standing, water runs down the glass; at speed the air pushes it up', () => {
  assert.equal(airFlow(0), 1);
  assert.equal(airFlow(120), -1);
  assert.equal(airFlow(200), -1);
  assert.ok(Math.abs(airFlow(50)) < 0.3);
});

for (const [id, { file, eye }] of Object.entries(COCKPITS)) test(`${id}: the wipers clear the glass before the driver`, async () => {
  const { scene } = await loadGeometryGLB(await fs.readFile(new URL(`../../../public${file.split('?')[0]}`, import.meta.url)));
  scene.updateMatrixWorld(true);
  const glass = [];
  scene.traverse(node => { if (node instanceof Mesh && /glass/.test(node.name)) glass.push(node); });
  const pane = findPane(glass, scene, new Vector3(...eye));
  assert.ok(pane, 'there is a windscreen');
  const { normal, low, high } = pane, slope = Math.asin(normal.y) * 180 / Math.PI;
  assert.ok(slope > 35 && slope < 75 && normal.z > 0, `slope ${slope}`);
  assert.ok(high.x - low.x > 1 && high.x - low.x < 1.7 && high.y - low.y > 0.45 && high.y - low.y < 1.15, [low.x, high.x, low.y, high.y].map(v => v.toFixed(2)).join());
  // Where the eye looks at the road 12, 20 and 60 m ahead.
  for (const far of [12, 20, 60]) {
    const way = new Vector3(0, -eye[1], far).normalize(), from = new Vector3(...eye), t = pane.middle.clone().sub(from).dot(normal) / way.dot(normal), at = pane.flat(from.addScaledVector(way, t));
    assert.ok(blades(pane).some(({ x, y, inner, outer, sweep }) => { const dx = at.x - x, dy = at.y - y, r = Math.hypot(dx, dy), turn = Math.atan2(dy, dx); return r > inner && r < outer && turn > 0 && turn < sweep; }), `${far} m ahead is seen through ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${JSON.stringify(blades(pane))}`);
  }
});
