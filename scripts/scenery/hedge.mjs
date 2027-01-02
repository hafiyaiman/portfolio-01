// Clipped hedges as rows of single shrubs: rounded tops of uneven height with a crease between neighbours, dark below, and sprigs that the shears missed. Painted with the `leaves` tile.
import { Vector3 } from 'three';
import { UP } from './roadside.mjs';

/** Metres between two rings along a hedge, and points over one ring. */
const STEP = 0.5, RING = 9;
/** Tints over the painted leaves, from a dark old shrub to a light young one. */
const TINTS = [[0.62, 0.72, 0.6], [0.8, 0.86, 0.66], [0.7, 0.8, 0.7], [0.95, 0.96, 0.68], [0.74, 0.8, 0.58]];

/** A steady 0-1 value for whole numbers. */
function hash(x, y = 0, z = 0) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 0, 1/n .. 1 .. 1/n, 0: the tile runs there and back, so its edges never show and rings share their corners. */
const fold = (i, n) => { const k = i % (2 * n); return (k > n ? 2 * n - k : k) / n; };

/** Adds a grid of points whose faces look away from `inside(row)`. Normals are smooth. */
function addGrid(mesh, rows, colors, inside) {
  const { u0, v0, u1, v1 } = mesh.uv.leaves, start = mesh.positions.length / 3, wide = rows[0].length, normals = rows.map(row => row.map(() => new Vector3())), side = new Vector3();
  const triangle = (...corners) => {
    const [a, b, c] = corners.map(([i, j]) => rows[i][j]), n = b.clone().sub(a).cross(side.copy(c).sub(a));
    if (n.lengthSq() < 1e-12) return;
    const out = a.clone().add(b).add(c).divideScalar(3).sub(inside(corners[0][0])).dot(n) > 0;
    if (!out) n.negate();
    for (const [i, j] of corners) normals[i][j].add(n);
    mesh.indices.push(...(out ? corners : corners.toReversed()).map(([i, j]) => start + i * wide + j));
  };
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < wide; j++) { triangle([i, j], [i + 1, j], [i + 1, j + 1]); triangle([i, j], [i + 1, j + 1], [i, j + 1]); }
  rows.forEach((row, i) => row.forEach((p, j) => {
    const n = normals[i][j].lengthSq() ? normals[i][j].normalize() : normals[i][j].copy(UP);
    mesh.positions.push(p.x, p.y, p.z); mesh.normals.push(n.x, n.y, n.z); mesh.colors.push(...colors[i][j]);
    mesh.uvs.push(u0 + (u1 - u0) * fold(i, 2), v0 + (v1 - v0) * fold(j, 3));
  }));
  return normals;
}

/** A leafy shoot that stands out of the hedge at `p`. */
function addSprig(mesh, p, normal, seed, color) {
  const { u0, v0, u1, v1 } = mesh.uv.leaves, turn = hash(seed, 5) * Math.PI * 2, aside = new Vector3(Math.cos(turn), 0, Math.sin(turn)), size = 0.08 + hash(seed, 6) * 0.07;
  aside.addScaledVector(normal, -aside.dot(normal)).normalize();
  const foot = p.clone().addScaledVector(normal, -0.03), tip = foot.clone().addScaledVector(normal, size).addScaledVector(UP, size * 0.6).addScaledVector(aside.clone().cross(normal), (hash(seed, 7) - 0.5) * size);
  const u = u0 + (u1 - u0) * hash(seed, 8) * 0.8, v = v0 + (v1 - v0) * hash(seed, 9) * 0.8, points = [foot.clone().addScaledVector(aside, size * 0.6), foot.clone().addScaledVector(aside, -size * 0.6), tip];
  if (points[1].clone().sub(points[0]).cross(tip.clone().sub(points[0])).dot(normal) < 0) points.reverse();
  mesh.face(points, [[u, v], [u + (u1 - u0) * 0.15, v], [u, v + (v1 - v0) * 0.15]], color, points.map(() => normal));
}

/**
 * A hedge along a line of { x, z, half, high }: half its width and its height at that place.
 * `level(x, z, t)` gives the height of the ground below it, t being the place in the line as a share of its points. `low` metres of it lie under that. Without `sprigs` nothing stands out of it, for hedges close beside a road.
 */
export function putHedge(mesh, line, level, { low = 0.3, seed = 1, sprigs = true } = {}) {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
  const long = at.at(-1), count = Math.max(4, Math.round(long / STEP));
  const on = s => {
    let i = 1;
    while (i < line.length - 1 && at[i] < s) i++;
    const t = Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1))), [a, b] = [line[i - 1], line[i]], mix = key => a[key] + (b[key] - a[key]) * t;
    return { x: mix('x'), z: mix('z'), half: mix('half'), high: mix('high'), t: i - 1 + t };
  };
  // Middles of the shrubs, a metre or so apart.
  const shrubs = [];
  for (let s = 0.4; s < long + 0.6; s += 0.95 + hash(shrubs.length, seed, 1) * 0.45) shrubs.push(s);
  const rows = [], colors = [], middles = [];
  for (let i = 0; i <= count; i++) {
    const s = long * i / count, here = on(s), before = on(Math.max(0, s - 0.35)), after = on(Math.min(long, s + 0.35)), way = Math.hypot(after.x - before.x, after.z - before.z) || 1, ox = (after.z - before.z) / way, oz = -(after.x - before.x) / way;
    const own = shrubs.reduce((best, m, k) => Math.abs(m - s) < Math.abs(shrubs[best] - s) ? k : best, 0), dome = Math.sqrt(Math.max(0, 1 - ((s - shrubs[own]) / 0.72) ** 2));
    // Both ends are round.
    const end = Math.sqrt(1 - (1 - Math.max(0, Math.min(1, Math.min(s, long - s) / 0.55))) ** 2);
    const half = here.half * (0.8 + 0.17 * dome) * end, high = here.high * (0.84 + 0.12 * dome + (hash(own, seed, 2) - 0.5) * 0.14) * (0.55 + 0.45 * end), y = level(here.x, here.z, here.t), tint = TINTS[Math.floor(hash(own, seed, 3) * TINTS.length)];
    middles.push(new Vector3(here.x, y + here.high * 0.4, here.z));
    const row = [], shades = [];
    for (let j = 0; j < RING; j++) {
      const foot = j === 0 || j === RING - 1, angle = Math.PI * (j - 1) / (RING - 3), c = Math.cos(angle), rough = foot ? 1 : 0.95 + hash(i, j, seed) * 0.05;
      const aside = foot ? (j ? -0.86 : 0.86) : Math.sign(c) * Math.abs(c) ** 0.55 * rough, up = foot ? 0 : 0.22 + 0.78 * Math.abs(Math.sin(angle)) ** 0.7 * rough;
      row.push(new Vector3(here.x + ox * aside * half, y + (foot ? -low : up * high), here.z + oz * aside * half));
      const light = (foot ? 0.3 : 0.5 + 0.5 * up ** 1.5) * (0.72 + 0.28 * dome) * (0.88 + hash(i, j, seed + 1) * 0.12);
      shades.push(tint.map(v => v * light));
    }
    rows.push(row); colors.push(shades);
  }
  const normals = addGrid(mesh, rows, colors, i => middles[Math.max(1, i)]);
  if (sprigs) for (let i = 1; i < count; i++) for (let k = 0; k < 2; k++) {
    const j = 2 + Math.floor(hash(i, k, seed + 2) * (RING - 4));
    addSprig(mesh, rows[i][j].clone().lerp(rows[i + (k ? 1 : -1)][j], hash(i, k, seed + 3) * 0.6), normals[i][j], i * 2 + k + seed * 977, colors[i][j].map(v => Math.min(1, v * 1.12)));
  }
}

/** A single shrub clipped to a ball, its foot at `foot`. */
export function putBush(mesh, foot, radius, seed) {
  const tint = TINTS[Math.floor(hash(seed, 11) * TINTS.length)], ROWS = 7, ROUND = 12, middle = foot.clone().addScaledVector(UP, radius * 0.85), rows = [], colors = [];
  for (let i = 0; i <= ROWS; i++) {
    const polar = Math.PI * (0.04 + 0.96 * i / ROWS), row = [], shades = [];
    for (let j = 0; j <= ROUND; j++) {
      const angle = j / ROUND * Math.PI * 2, r = radius * (i === 0 || i === ROWS ? 0.95 : 0.9 + hash(i, j % ROUND, seed) * 0.13), up = -Math.cos(polar);
      row.push(new Vector3(middle.x + Math.cos(angle) * Math.sin(polar) * r, middle.y + up * r, middle.z + Math.sin(angle) * Math.sin(polar) * r));
      shades.push(tint.map(v => v * (0.42 + 0.29 * (up + 1)) * (0.86 + hash(i, j % ROUND, seed + 1) * 0.14)));
    }
    rows.push(row); colors.push(shades);
  }
  const normals = addGrid(mesh, rows, colors, () => middle);
  for (let k = 0; k < 14; k++) {
    const i = 2 + Math.floor(hash(k, seed, 12) * (ROWS - 2)), j = Math.floor(hash(k, seed, 13) * ROUND);
    addSprig(mesh, rows[i][j], normals[i][j], k + seed * 31, colors[i][j].map(v => Math.min(1, v * 1.1)));
  }
}
