import test from 'node:test';
import assert from 'node:assert/strict';
import { BAYS, ISLANDS, PLAZA, SCREEN } from '../../components/game/environment/papanSuhu.ts';
import { DRIVE_LENGTH, driveFrame, outsideDrive, outsideLane, outsideYard, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { papanSuhuPlace, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { buildPapanSuhu } from './papanSuhu.mjs';

const uv = new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) });
const { drawn, solid, lamps } = buildPapanSuhu(uv, () => 455);
const points = ({ positions: p }) => Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
const paved = [...points(drawn), ...points(solid)].filter(([x, , z]) => outsideDrive(x, z) < 0.3).map(([x, y, z]) => ({ x, z, above: y - roadSurfaceHeightAt(x, z) }));

test('nothing stands in a bay, on the ramp or where it enters the yard', () => {
  assert.ok(paved.length > 2000, `${paved.length}`);
  for (const { x, z, above } of paved) {
    if (above < 0.06 || above > 4) continue;
    assert.ok(outsideLane(x, z) > 0.3, `${above} m above the ramp at ${x}, ${z}`);
    for (const bay of BAYS) { const dx = x - bay.x, dz = z - bay.z; if (Math.abs(dx) + Math.abs(dz) < 6) assert.ok(Math.abs(dx * bay.ax + dz * bay.az) > 2.35 || Math.abs(dz * bay.ax - dx * bay.az) > 1.15, `${above} m above a bay at ${x}, ${z}`); }
  }
});

test('hedges and kerbs are closed to the outside', () => {
  // Faces nearest to a place just outside must look at it.
  const { positions: p, indices } = drawn, at = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const looks = (x, z, y, from) => {
    let best = Infinity, facing = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => at(indices[i + k])), m = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3), away = Math.hypot(m[0] - x, (m[1] - y) * 2, m[2] - z);
      if (away > 2.2 || away >= best) continue;
      const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], long = Math.hypot(...n);
      if (long < 1e-6 || Math.abs(n[1]) / long > 0.5) continue;
      const turned = (n[0] * (from.x - m[0]) + n[2] * (from.z - m[2])) / long / Math.hypot(from.x - m[0], from.z - m[2]);
      // Ends between two pieces lie across.
      if (Math.abs(turned) < 0.5) continue;
      best = away; facing = turned;
    }
    return facing;
  };
  for (const { line, half } of ISLANDS) { const [a, b] = line, l = Math.hypot(b.x - a.x, b.z - a.z), ox = (b.z - a.z) / l, oz = -(b.x - a.x) / l, t = 0.5, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; for (const s of [1, -1]) assert.ok(looks(x + ox * s * half, z + oz * s * half, roadSurfaceHeightAt(x, z) + 0.5, { x: x + ox * s * 6, z: z + oz * s * 6 }) > 0, `hedge at ${x}, ${z}, side ${s}: ${looks(x + ox * s * half, z + oz * s * half, roadSurfaceHeightAt(x, z) + 0.5, { x: x + ox * s * 6, z: z + oz * s * 6 })}`); }
});

test('every hedge between the rows stops a car', () => {
  const walls = points(solid);
  for (const { line } of ISLANDS) line.slice(1).forEach((b, i) => {
    const a = line[i];
    for (let t = 0.05; t < 1; t += 0.05) { const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = roadSurfaceHeightAt(x, z); assert.ok(walls.some(p => Math.hypot(p[0] - x, p[2] - z) < 2.3 && p[1] > y + 0.8), `${x}, ${z}`); }
  });
});

test('every bay has its white lines, flat on the asphalt', () => {
  const paint = paved.filter(({ above }) => above > 0.01 && above < 0.06);
  for (const { x, z } of BAYS) assert.ok(paint.filter(p => Math.hypot(p.x - x, p.z - z) < 3.2).length >= 4, `${x}, ${z}`);
});

test('the screen is lifted above roofs, looks at the cars and has feet in the ground', () => {
  const { origin, front } = papanSuhuPlace(), own = points(drawn).filter(([x, , z]) => Math.hypot(x - origin.x, z - origin.z) < 8.2 && (x - origin.x) * front.x + (z - origin.z) * front.z < 0.7);
  assert.ok(Math.max(...own.map(([, y]) => y - origin.y)) > 11 && Math.min(...own.map(([, y]) => y)) < 455.1);
});

test('lamps light the ramp, the rows, the screen and the porch', () => {
  const near = (x, z) => Math.min(...lamps.map(({ p }) => Math.hypot(p.x - x, p.z - z)));
  for (let s = 80; s < DRIVE_LENGTH; s += 10) { const { x, z } = driveFrame(s); assert.ok(near(x, z) < 40, `ramp at ${s}: ${near(x, z)}`); }
  for (const [u, v] of [[30, 9], [72, -1], [95, 27], [125, 38]]) { const { x, z } = yardAt(u, v); assert.ok(near(x, z) < 32, `${u}, ${v}: ${near(x, z)}`); }
  for (const { p } of lamps) assert.ok(outsideYard(p.x, p.z) < 6 || outsideLane(p.x, p.z) < 6);
});

test('the plaza is level, ends behind the hedge, and faces of box and paving look out', () => {
  const { origin, across, front } = papanSuhuPlace(), { positions: p, normals: n } = drawn, local = i => { const x = p[i] - origin.x, z = p[i + 2] - origin.z; return [x * across.x + z * across.z, p[i + 1] - origin.y, x * front.x + z * front.z]; };
  let paving = 0, face = 0;
  for (let i = 0; i < p.length; i += 3) {
    const [a, y, b] = local(i), looks = n[i] * front.x + n[i + 2] * front.z;
    if (Math.abs(a) <= PLAZA.side + 0.01 && Math.abs(y - PLAZA.level) < 1e-3 && b > PLAZA.back - 0.01 && b < PLAZA.front && n[i + 1] > 0.99) { paving++; assert.ok(outsideYard(p[i], p[i + 2]) > 1.4, `paving on the road at ${p[i]}, ${p[i + 2]}`); }
    if (Math.abs(b - SCREEN.front - 0.08) < 1e-3 && Math.abs(a) < 8.1 && y > SCREEN.frame.bottom && y < SCREEN.frame.top && Math.abs(looks) > 0.9) { face++; assert.ok(looks > 0, 'a panel looks away from the cars'); }
  }
  assert.ok(paving > 80 && face > 100, `${paving}, ${face}`);
});

test('no colour is brighter than the cells can store', () => {
  assert.ok(drawn.colors.every(c => c >= 0 && c <= 1));
});

test('every corner has a real place and a direction', () => {
  for (const mesh of [drawn, solid]) for (const list of [mesh.positions, mesh.normals, mesh.uvs]) assert.ok(list.every(Number.isFinite));
});

test('nothing covers the picture or the numbers', () => {
  const { origin, across, front } = papanSuhuPlace(), { bottom, top, width, board, front: plane } = SCREEN;
  for (const [x, y, z] of points(drawn)) {
    const a = (x - origin.x) * across.x + (z - origin.z) * across.z, b = (x - origin.x) * front.x + (z - origin.z) * front.z, up = y - origin.y;
    if (b < plane - 0.01 || b > 12) continue;
    assert.ok(!(Math.abs(a) < width / 2 - 0.05 && up > bottom + 0.05 && up < top - 0.05) && !(Math.abs(a) < board.width / 2 && up > board.bottom + 0.05 && up < board.top), `${a}, ${up}, ${b}`);
  }
});
