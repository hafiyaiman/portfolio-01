import test from 'node:test';
import assert from 'node:assert/strict';
import { BAYS, BEDS, GARDENS, GATE_ISLANDS, GATES, ISLANDS, outsideSolids, PAVED_ISLAND, PLAZA, SCREEN, WALLS } from '../../components/game/environment/papanSuhu.ts';
import { outsideYard, YARD_EDGE, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { halfAt, outsideResort, resortFrame } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { papanSuhuPlace, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { buildPapanSuhu } from './papanSuhu.mjs';
import { HELIPAD, HELIPAD_RAMP } from './resort.mjs';

const uv = new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) });
const { drawn, solid, lamps } = buildPapanSuhu(uv, () => 455);
const points = ({ positions: p }) => Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
const paved = [...points(drawn), ...points(solid)].filter(([x, , z]) => outsideSideRoads(x, z) < 0.3).map(([x, y, z]) => ({ x, z, above: y - roadSurfaceHeightAt(x, z) }));

test('nothing stands in a bay, on a road or on an aisle', () => {
  assert.ok(paved.length > 2000, `${paved.length}`);
  for (const { x, z, above } of paved) {
    if (above < 0.06 || above > 4) continue;
    assert.ok(outsideYard(x, z) < 0 || outsideResort(x, z) > 0.3 || outsideSolids(x, z) < 0.3, `${above} m above a road at ${x}, ${z}`);
    assert.ok(outsideYard(x, z) > 0 || outsideSolids(x, z) < 0.3, `${above} m above the asphalt at ${x}, ${z}`);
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
  const check = (x, z, ox, oz, what) => { const y = roadSurfaceHeightAt(x, z), from = { x: x + ox * 6, z: z + oz * 6 }; assert.ok(looks(x, z, y + 0.05, from) > 0, `kerb of ${what} at ${x}, ${z}`); return () => assert.ok(looks(x, z, y + 0.5, from) > 0, `${what} at ${x}, ${z}`); };
  for (const { line, half } of ISLANDS) line.slice(1).forEach((b, i) => {
    const a = line[i], l = Math.hypot(b.x - a.x, b.z - a.z), ox = (b.z - a.z) / l, oz = -(b.x - a.x) / l, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    for (const s of [1, -1]) if (outsideSolids(x + ox * s * (half + 0.3), z + oz * s * (half + 0.3)) > 0.2) check(x + ox * s * half, z + oz * s * half, ox * s, oz * s, 'a hedge')();
  });
  for (const { outline } of GARDENS) outline.forEach((b, i) => {
    const a = outline.at(i - 1), l = Math.hypot(b.x - a.x, b.z - a.z), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, way = outsideSolids(x + (b.z - a.z) / l * 0.3, z - (b.x - a.x) / l * 0.3) > 0 ? 1 : -1, ox = (b.z - a.z) / l * way, oz = -(b.x - a.x) / l * way;
    if (outsideSolids(x + ox * 0.3, z + oz * 0.3) > 0.2) check(x, z, ox, oz, 'a garden');
  });
});

test('every hedge and every garden kerb stops a car', () => {
  const { positions: p, indices } = solid, walls = [];
  for (let i = 0; i < indices.length; i += 3) walls.push([0, 1, 2].map(k => [0, 1, 2].map(axis => p[indices[i + k] * 3 + axis])));
  // A bumper half a metre up, driven a metre across the edge, meets a face that looks at it.
  const stops = (x, z, ox, oz) => {
    const y = roadSurfaceHeightAt(x, z) + 0.5, from = [x + ox, y, z + oz], way = [-ox * 2, 0, -oz * 2];
    return walls.some(([a, b, c]) => {
      // The barriers are single faces up to 11 m long.
      if (Math.abs(a[0] - x) > 12 || Math.abs(a[2] - z) > 12) return false;
      const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], down = n[0] * way[0] + n[1] * way[1] + n[2] * way[2];
      if (down >= -1e-9) return false;
      const t = n.reduce((sum, v, k) => sum + v * (a[k] - from[k]), 0) / down;
      if (t < 0 || t > 1) return false;
      const q = from.map((v, k) => v + way[k] * t - a[k]), dot = (m, w) => m[0] * w[0] + m[1] * w[1] + m[2] * w[2], ee = dot(e, e), ef = dot(e, f), ff = dot(f, f), qe = dot(q, e), qf = dot(q, f), d = ee * ff - ef * ef, u = (ff * qe - ef * qf) / d, w = (ee * qf - ef * qe) / d;
      return u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6;
    });
  };
  const edges = [...ISLANDS.flatMap(({ line, half }) => line.slice(1).flatMap((b, i) => [[line[i], b, half], [b, line[i], half]])), ...GARDENS.flatMap(({ outline }) => outline.flatMap((b, i) => [[outline.at(i - 1), b, 0], [b, outline.at(i - 1), 0]])),
    ...[PAVED_ISLAND, ...BEDS.map(({ outline }) => outline), ...GATE_ISLANDS.map(({ outline }) => outline)].flatMap(outline => outline.flatMap((b, i) => [[outline.at(i - 1), b, 0], [b, outline.at(i - 1), 0]])),
    ...[...WALLS.map(({ line }) => [line, 0.2]), ...GATES.map(({ line }) => [line, 0.2])].flatMap(([line, half]) => line.slice(1).flatMap((b, i) => [[line[i], b, half], [b, line[i], half]]))];
  let seen = 0;
  for (const [a, b, half] of edges) for (let t = 0.05; t < 1; t += 0.1) {
    const l = Math.hypot(b.x - a.x, b.z - a.z), ox = (b.z - a.z) / l, oz = -(b.x - a.x) / l, x = a.x + (b.x - a.x) * t + ox * half, z = a.z + (b.z - a.z) * t + oz * half;
    if (outsideSolids(x + ox * 0.3, z + oz * 0.3) < 0.2) continue;
    assert.ok(stops(x, z, ox, oz), `${x}, ${z}`);
    seen++;
  }
  assert.ok(seen > 4000, `${seen}`);
});

test('every bay has its white lines, flat on the asphalt', () => {
  const paint = paved.filter(({ above }) => above > 0.01 && above < 0.06);
  for (const { x, z } of BAYS) assert.ok(paint.filter(p => Math.hypot(p.x - x, p.z - z) < 3.2).length >= 4, `${x}, ${z}`);
});

test('the screen is lifted above roofs, looks at the cars and has feet in the ground', () => {
  const { origin, front } = papanSuhuPlace(), own = points(drawn).filter(([x, , z]) => Math.hypot(x - origin.x, z - origin.z) < 8.2 && (x - origin.x) * front.x + (z - origin.z) * front.z < 0.7);
  assert.ok(Math.max(...own.map(([, y]) => y - origin.y)) > 11 && Math.min(...own.map(([, y]) => y)) < 455.1);
});

test('lamps light the rows, the way in, the hotel and the road past Genting Grand', () => {
  const near = (x, z) => Math.min(...lamps.map(({ p }) => Math.hypot(p.x - x, p.z - z)));
  for (const [u, v] of [[30, 9], [72, -1], [95, 27], [125, 38], [144, 48.5], [138, 66], [177, 20], [165, 78], [150, 14]]) { const { x, z } = yardAt(u, v); assert.ok(near(x, z) < 32, `${u}, ${v}: ${near(x, z)}`); }
  for (const { p } of lamps) assert.ok(outsideSideRoads(p.x, p.z) < 6 && (outsideSideRoads(p.x, p.z) > 0.4 || outsideSolids(p.x, p.z) < 0), `a lamp on the road at ${p.x}, ${p.z}`);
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

test('the gardens are planted, and the way in is marked', () => {
  const all = points(drawn).map(([x, y, z]) => ({ x, z, above: y - roadSurfaceHeightAt(x, z) }));
  const isInside = (outline, p) => outline.reduce((inside, b, i) => { const a = outline.at(i - 1); return (b.z > p.z) !== (a.z > p.z) && p.x < (a.x - b.x) * (p.z - b.z) / (a.z - b.z) + b.x ? !inside : inside; }, false);
  GARDENS.forEach(({ outline }, i) => assert.ok(all.filter(p => p.above > 0.5 && p.above < 3 && isInside(outline, p)).length > 60, `garden ${i} is bare`));
  const { x, z } = yardAt(144.5, 48.4);
  assert.ok(all.filter(p => p.above > 0.01 && p.above < 0.06 && Math.hypot(p.x - x, p.z - z) < 7).length > 60);
});

const all = points(drawn).map(([x, y, z]) => ({ x, z, y, above: y - roadSurfaceHeightAt(x, z) }));
const onRoad = (road, s, aside = 0) => { const { x, z, rx, rz } = resortFrame(road, s); return { x: x + rx * aside, z: z + rz * aside }; };

test('the ramp of the landing pad meets the road: no hedge, wall or bush in its way', () => {
  const { center: [cx, cz] } = HELIPAD, { way: [wx, wz], half } = HELIPAD_RAMP;
  for (const { x, z, above } of all) {
    const along = (x - cx) * wx + (z - cz) * wz, aside = Math.abs((x - cx) * wz - (z - cz) * wx);
    if (along > 25 && along < 53 && aside < half - 0.05) assert.ok(above < 0.5 && (along < HELIPAD_RAMP.to || above < 0.35), `${above} m high at ${x}, ${z}`);
  }
});

test('from low on the way up one sees the yellow bars of the way down over the bed', () => {
  const { positions: p, indices } = drawn, e = onRoad('up', 107, -0.6), eye = [e.x, roadSurfaceHeightAt(e.x, e.z) + 2.3, e.z], at = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const faces = [];
  for (let i = 0; i < indices.length; i += 3) { const a = at(indices[i]); if (Math.hypot(a[0] - eye[0], a[2] - eye[2]) < 45) faces.push([a, at(indices[i + 1]), at(indices[i + 2])]); }
  let seen = 0;
  for (const s of [32.5, 38, 43.5]) for (const aside of [-3, -1, 1]) {
    const b = onRoad('down', s, aside), ray = sub([b.x, roadSurfaceHeightAt(b.x, b.z) + 0.05, b.z], eye);
    if (!faces.some(([a, m, n]) => { const u = sub(m, a), v = sub(n, a), h = cross(ray, v), d = dot(u, h); if (Math.abs(d) < 1e-9) return false; const q = sub(eye, a), k = dot(q, h) / d, r = cross(q, u), l = dot(ray, r) / d, t = dot(v, r) / d; return k >= 0 && l >= 0 && k + l <= 1 && t > 0 && t < 0.99; })) seen++;
  }
  assert.ok(seen >= 5, `${seen} of 9 places`);
});

test('beds are planted, and their walls rise above both lanes', () => {
  for (const { name, outline } of BEDS) {
    for (const { x, z } of outline) assert.ok(all.some(q => Math.hypot(q.x - x, q.z - z) < 0.5 && q.above > 0.3), `${name}: no wall at ${x}, ${z}`);
    assert.ok(all.filter(q => outsideSolids(q.x, q.z) < -0.3 && outline.some(b => Math.hypot(b.x - q.x, b.z - q.z) < 5)).length > 2000, `${name} is bare`);
  }
});

test('lilies fill the narrow bed below the landing pad, and red plants grow only along the straight', () => {
  // Leaves in tests carry no tile, so they are known by their colour.
  const { positions: p, colors: c } = drawn, near = (road, s) => { const { x, z } = onRoad(road, s, -halfAt(road, s, -1) - 1); return (i, r = 2) => Math.hypot(p[i * 3] - x, p[i * 3 + 2] - z) < r; };
  const count = (is, test) => { let n = 0; for (let i = 0; i < p.length / 3; i++) if (is(i) && test(c[i * 3], c[i * 3 + 1], c[i * 3 + 2])) n++; return n; }, red = (r, g, b) => r > 0.4 && g < 0.08 && b < 0.2, leaf = (r, g, b) => r > 0.65 && Math.abs(r - g) < 0.01 && Math.abs(b / r - 0.72) < 0.02;
  for (const s of [100, 106, 112, 118, 124]) assert.ok(count(near('up', s), leaf) > 150, `up ${s}: ${count(near('up', s), leaf)}`);
  assert.ok(count(near('down', 30), red) > 60);
  for (const s of [54, 60, 66]) assert.equal(count(near('down', s), red), 0, `down ${s}`);
});

test('a footway runs round the west end before its wall, and dashes part the lanes by the ramp', () => {
  for (const [u, v] of [[-11, 10.4], [-11.75, 16], [-11.4, 24]]) { const { x, z } = yardAt(u, v), own = all.filter(q => Math.hypot(q.x - x, q.z - z) < 1.6); assert.ok(own.some(q => Math.abs(q.above - 0.235) < 0.004), `${u}, ${v}`); }
  const lane = all.filter(q => q.above > 0.02 && q.above < 0.045);
  for (const u of [12, 48]) { const { x, z } = yardAt(u, 41.7); assert.ok(lane.some(q => Math.hypot(q.x - x, q.z - z) < 3), `no paint at ${u}`); }
});

test('barriers have striped arms from kerb to kerb, and the paved island a stepped hedge and a post', () => {
  for (const { road, s } of GATES) for (let a = 0.5 - halfAt(road, s, -1); a < halfAt(road, s, 1) - 0.4; a += 0.5) { const { x, z } = onRoad(road, s, a); assert.ok(all.some(q => Math.hypot(q.x - x, q.z - z) < 0.6 && q.above > 0.8 && q.above < 1.5), `${road}, ${a}`); }
  const m = PAVED_ISLAND.reduce((sum, q) => ({ x: sum.x + q.x / PAVED_ISLAND.length, z: sum.z + q.z / PAVED_ISLAND.length }), { x: 0, z: 0 }), own = all.filter(q => Math.hypot(q.x - m.x, q.z - m.z) < 4);
  for (const [low, high] of [[0.1, 0.25], [0.4, 0.8], [0.8, 1.2], [1.2, 1.7], [3, 6]]) assert.ok(own.some(({ above }) => above > low && above < high), `nothing from ${low} to ${high} m`);
  for (const [u, v] of [[157.5, -17.2], [143.5, -28.8], [135, -16]]) { const { x, z } = yardAt(u, v); assert.ok(all.some(q => Math.hypot(q.x - x, q.z - z) < 2.2 && q.above > 0.01 && q.above < 0.06), `no paint at ${u}, ${v}`); }
});

test('nothing covers the picture or the numbers', () => {
  const { origin, across, front } = papanSuhuPlace(), { bottom, top, width, board, front: plane } = SCREEN;
  for (const [x, y, z] of points(drawn)) {
    const a = (x - origin.x) * across.x + (z - origin.z) * across.z, b = (x - origin.x) * front.x + (z - origin.z) * front.z, up = y - origin.y;
    if (b < plane - 0.01 || b > 12) continue;
    assert.ok(!(Math.abs(a) < width / 2 - 0.05 && up > bottom + 0.05 && up < top - 0.05) && !(Math.abs(a) < board.width / 2 && up > board.bottom + 0.05 && up < board.top), `${a}, ${up}, ${b}`);
  }
});

test('from the aisles nothing covers the picture or the numbers', () => {
  const { origin, across, front } = papanSuhuPlace(), { bottom, top, width, board, front: plane } = SCREEN;
  // What stands between the car park and the screen, as seen from a driver's eyes: where the line of sight meets the picture.
  const things = points(drawn).map(([x, y, z]) => ({ a: (x - origin.x) * across.x + (z - origin.z) * across.z, b: (x - origin.x) * front.x + (z - origin.z) * front.z, y: y - origin.y })).filter(p => p.b > plane + 0.2 && p.y > -4);
  for (const [u, v] of [[20, 29], [50, 29], [80, 29], [110, 30], [135, 31], [30, 10], [75, 11.5], [110, 12.4], [140, 48.5]]) {
    const { x, z } = yardAt(u, v), a = (x - origin.x) * across.x + (z - origin.z) * across.z, b = (x - origin.x) * front.x + (z - origin.z) * front.z, y = roadSurfaceHeightAt(x, z) + 1.2 - origin.y;
    let hidden = 0;
    for (const p of things) {
      if (p.b >= b - 1) continue;
      const t = (b - plane) / (b - p.b), pa = a + (p.a - a) * t, py = y + (p.y - y) * t;
      if (Math.abs(pa) < width / 2 && py > bottom && py < top || Math.abs(pa) < board.width / 2 && py > board.bottom && py < board.top) hidden++;
    }
    // Only the slim lamps may cross it.
    assert.ok(hidden < 150, `${u}, ${v}: ${hidden} corners before the picture`);
  }
});

/** Middle and direction of every face of a mesh. */
const faces = ({ positions: p, indices }) => Array.from({ length: indices.length / 3 }, (_, i) => {
  const [a, b, c] = [0, 1, 2].map(k => p.slice(indices[i * 3 + k] * 3, indices[i * 3 + k] * 3 + 3)), e = [0, 1, 2].map(k => b[k] - a[k]), f = [0, 1, 2].map(k => c[k] - a[k]);
  const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], long = Math.hypot(...n);
  return { corners: [a, b, c], m: [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3), n: n.map(v => v / (long || 1)), long };
}).filter(face => face.long > 1e-6);
const drawnFaces = faces(drawn), paint = all.filter(({ x, z, above }) => above > 0.01 && above < 0.06 && outsideSideRoads(x, z) < 0);
const isPainted = (u, v, reach = 1) => { const { x, z } = yardAt(u, v); return paint.some(q => Math.hypot(q.x - x, q.z - z) < reach); };
/** The kerb past Genting Grand between two places along it. */
const alongGrand = (from, to) => YARD_EDGE.filter(({ x, z }) => { const [a, b, c] = [yardAt(0, 0), yardAt(1, 0), yardAt(0, 1)], u = (x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z), v = (x - a.x) * (c.x - a.x) + (z - a.z) * (c.z - a.z); return u > 165 && v > from && v < to; });

test('everything that lies on the asphalt is seen from above, the paving under the roofs too', () => {
  // The feet of posts and leaves on the ground are smaller.
  const lying = drawnFaces.filter(({ corners, n, m, long }) => long > 0.2 && Math.abs(n[1]) > 0.9 && outsideSideRoads(m[0], m[2]) < -0.2 && corners.every(([x, y, z]) => Math.abs(y - roadSurfaceHeightAt(x, z)) < 0.06));
  assert.deepEqual(lying.filter(({ n }) => n[1] < 0).map(({ m }) => m.map(v => v.toFixed(1)).join()), []);
  for (const [road, from, to] of [['roofWest', 9, 38], ['roofEast', 8, 41]]) for (let s = from; s < to; s += 2) { const { x, z } = onRoad(road, s, 0.8); assert.ok(lying.some(({ m }) => Math.hypot(m[0] - x, m[2] - z) < 0.9), `no slabs at ${road} ${s}`); }
});

test('the machines and the hidden blocks of the barriers are closed boxes that look out', () => {
  for (const { road, s } of GATES) {
    const { tx, tz, rx, rz } = resortFrame(road, s), island = GATE_ISLANDS.find(item => item.road === road), left = -halfAt(road, s, -1) - 0.05, right = halfAt(road, s, 1) + 0.05;
    const check = (list, aside, from, to, low, high, long, deep) => {
      const { x, z } = onRoad(road, s, aside), y = roadSurfaceHeightAt(onRoad(road, s).x, onRoad(road, s).z), local = p => [(p[0] - x) * rx + (p[2] - z) * rz, p[1] - y, (p[0] - x) * tx + (p[2] - z) * tz];
      const own = list.filter(({ corners }) => corners.every(p => { const [a, b, c] = local(p); return Math.abs(a) < long / 2 + 0.004 && b > low - 0.01 && b < high + 0.01 && c > from - 0.01 && c < to + 0.01; }) && [[0, -long / 2], [0, long / 2], [1, low], [1, high], [2, from], [2, to]].some(([axis, at]) => corners.every(p => Math.abs(local(p)[axis] - at) < 0.004)));
      assert.ok(own.length >= 8, `${road}: ${own.length} faces of a box`);
      for (const { m, n } of own) { const [a, b, c] = local(m), out = (n[0] * rx + n[2] * rz) * a + n[1] * (b - (low + high) / 2) + (n[0] * tx + n[2] * tz) * (c - (from + to) / 2); assert.ok(out > 0, `${road}: a face of a box ${deep} looks in`); }
    };
    check(drawnFaces, island ? island.aside : left, -0.2, 0.2, 0, 1.18, 0.48, 'of an arm');
    if (island) check(drawnFaces, island.aside, -2.6, -2.2, 0.1, 1.35, 0.4, 'for tickets');
    check(faces(solid), (left + right) / 2, -0.3, 0.3, -0.3, 1.5, right - left, 'that stops cars');
  }
});

test('the lower storeys of Genting Grand stand behind a footway along the road, and no hedge before them', () => {
  for (const { x, z, ox, oz } of alongGrand(4, 80).filter((_, i) => i % 4 === 0)) {
    const own = drawnFaces.filter(({ m }) => Math.hypot(m[0] - x - ox * 2.3, m[2] - z - oz * 2.3) < 1.6), front = own.filter(({ n }) => n[0] * ox + n[2] * oz < -0.9);
    for (const y of [474.5, 477.8, 480]) assert.ok(front.some(({ corners }) => Math.min(...corners.map(p => p[1])) < y && Math.max(...corners.map(p => p[1])) > y), `nothing ${y} m high at ${x}, ${z}`);
    assert.ok(own.some(({ m, n }) => n[1] > 0.9 && Math.abs(m[1] - roadSurfaceHeightAt(x, z) - 0.1) < 0.1), `no footway at ${x}, ${z}`);
    assert.ok(!all.some(p => Math.hypot(p.x - x - ox * 1.2, p.z - z - oz * 1.2) < 0.7 && p.above > 0.4 && p.above < 2), `something stands on the footway at ${x}, ${z}`);
  }
});

test('cars stand along Genting Grand in marked places, and hatching keeps them off the garden', () => {
  const kerb = alongGrand(15, 56);
  assert.ok(kerb.length > 20);
  for (const { x, z, ox, oz } of kerb.filter((_, i) => i % 5 === 0)) assert.ok(paint.some(q => Math.abs((q.x - x) * ox + (q.z - z) * oz + 2.6) < 0.15 && Math.hypot(q.x - x, q.z - z) < 3.6), `no line beside the places at ${x}, ${z}`);
  for (let v = 4; v < 48; v += 6) assert.ok([172, 173, 174, 175, 176].some(u => isPainted(u, v, 1.5)), `no hatching at ${v}`);
});

test('one walks from the car park to the shops over a crossing, through gaps in both hedges', () => {
  for (const v of [-13, -11, -9, -7]) assert.ok(isPainted(122.9, v, 1.9), `no crossing at ${v}`);
  const [low, high] = [[122.7, -4], [124.3, 2.6]];
  for (const { x, z, above } of all) {
    const a = yardAt(...low), b = yardAt(low[0], high[1]), c = yardAt(high[0], low[1]), inside = (p, q) => { const long = Math.hypot(q.x - p.x, q.z - p.z), t = ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / long; return t > 0 && t < long; };
    if (inside(a, b) && inside(a, c)) assert.ok(above < 0.4 || above > 2.4, `${above} m high in the way at ${x}, ${z}`);
  }
});

test('the link says SLOW, and hatching before the island points at it', () => {
  for (const u of [164.9, 165.8, 166.7, 167.6]) assert.ok(isPainted(u, 61.4, 1.4), `no letter at ${u}`);
  for (const v of [59.5, 61.4, 63.3]) assert.ok(isPainted(162.4, v), `no block at ${v}`);
  for (const [u, v] of [[161, -15], [157.5, -18.8], [155.6, -23], [149.2, -20]]) assert.ok(isPainted(u, v, 1.2), `no hatching at ${u}, ${v}`);
});

test('below the west end a bank with walls of rubble stands on the ground', () => {
  const edge = YARD_EDGE.filter(({ x, z }) => x < 778 && z < -1570 && z > -1589);
  for (const { x, z, ox, oz } of edge.filter((_, i) => i % 3 === 0)) for (const out of [3, 6, 9, 12]) assert.ok(drawnFaces.some(({ m, n }) => n[1] > 0.3 && Math.hypot(m[0] - x - ox * out, m[2] - z - oz * out) < 1.6), `no grass ${out} m below ${x}, ${z}`);
});
