import test from 'node:test';
import assert from 'node:assert/strict';
import { climbFrame } from './climb.ts';
import { resortFrame, tunnelClear, TUNNELS } from './resortRoads.ts';
import { roadSurfaceHeightAt } from './track.ts';
import { PLAZA, TOLL } from './toll.ts';
import { underRoof } from './roofs.ts';

test('every tunnel is dry inside, from end to end, and wet above and outside', () => {
  for (const [name, [from, to]] of Object.entries(TUNNELS)) {
    const ceiling = tunnelClear(name);
    for (let s = from + 1; s < to; s += 10) {
      const { x, z } = resortFrame(name, s), y = roadSurfaceHeightAt(x, z);
      assert.ok(underRoof(x, y + 1, z) && underRoof(x, y + ceiling - 0.1, z), `${name} at ${s} m`);
      assert.ok(!underRoof(x, y + ceiling + 0.1, z), `above ${name} at ${s} m`);
    }
  }
  const { x, z } = resortFrame('tunnel', TUNNELS.tunnel[0] - 30);
  assert.ok(!underRoof(x, roadSurfaceHeightAt(x, z) + 1, z));
});

test('the toll keeps every lane dry, and only there', () => {
  const at = (along, across, up) => { const { point, right } = climbFrame(TOLL.distance + along); return [point.x + right.x * across, climbFrame(TOLL.distance).point.y + up, point.z + right.z * across]; };
  for (let across = PLAZA.right; across <= PLAZA.left; across += 2) assert.ok(underRoof(...at(0, across, 1.5)), `lane at ${across}`);
  for (const along of [-30, 30]) assert.ok(!underRoof(...at(along, 0, 1.5)));
  assert.ok(!underRoof(...at(0, 0, 9)));
});

test('an open road is wet everywhere', () => {
  for (let d = 0; d < 13000; d += 200) if (Math.abs(d - TOLL.distance) > 100) {
    const { point } = climbFrame(d);
    assert.ok(!underRoof(point.x, point.y + 1, point.z), `${d}`);
  }
});
