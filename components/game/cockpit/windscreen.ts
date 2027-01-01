import { Box3, BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector2, Vector3, type Object3D } from "three";
import { LONG_AGO } from "./wipers.ts";

/** The windscreen, taken as flat: x to the left of the car, y up along the glass, and how far the curved glass stands out there. In metres of the cockpit's own model. */
export type Pane = { middle: Vector3; normal: Vector3; low: Vector2; high: Vector2; toPane: Matrix4; flat: (at: Vector3) => Vector3; bulge: (x: number, y: number) => number };

/** Solves a small set of equations. */
function solved(rows: number[][]) {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    const best = rows.slice(i).reduce((top, row, k) => Math.abs(row[i]) > Math.abs(rows[top][i]) ? i + k : top, i);
    [rows[i], rows[best]] = [rows[best], rows[i]];
    for (let k = 0; k < n; k++) if (k !== i && rows[i][i]) {
      const by = rows[k][i] / rows[i][i];
      for (let j = i; j <= n; j++) rows[k][j] -= by * rows[i][j];
    }
  }
  return rows.map((row, i) => row[i] ? row[n] / row[i] : 0);
}

/** Finds the windscreen among the glass: what faces forward before the driver's eye. */
export function findPane(glass: readonly Mesh[], root: Object3D, eye: Vector3): Pane | null {
  root.updateWorldMatrix(true, true);
  const undo = root.matrixWorld.clone().invert(), corners: Vector3[] = [], normal = new Vector3(), middle = new Vector3();
  let area = 0;
  for (const { geometry: { index, attributes: { position } }, matrixWorld } of glass) {
    const place = undo.clone().multiply(matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(place));
      const facing = b.clone().sub(a).cross(c.clone().sub(a)), size = facing.length(), center = a.clone().add(b).add(c).divideScalar(3);
      if (facing.y < 0) facing.negate();
      if (!size || center.z < eye.z + 0.15 || facing.z < 0.2 * size || facing.y < 0.3 * size || Math.abs(facing.x) > 0.6 * size) continue;
      normal.add(facing);
      middle.addScaledVector(center, size);
      area += size;
      corners.push(a, b, c);
    }
  }
  if (!area) return null;
  normal.setX(0).normalize();
  middle.divideScalar(area).setX(0);
  const toPane = new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, normal.z, -normal.y), normal).setPosition(middle).invert();
  const flat = (at: Vector3) => at.clone().applyMatrix4(toPane), points = corners.map(flat), { min, max } = new Box3().setFromPoints(points);
  const terms = (x: number, y: number) => [1, x * x, y * y, x, y], rows = Array.from({ length: 5 }, () => Array<number>(6).fill(0));
  for (const { x, y, z } of points) {
    const row = [...terms(x, y), z];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) rows[i][j] += row[i] * row[j];
  }
  const factors = solved(rows);
  return { middle, normal, low: new Vector2(min.x, min.y), high: new Vector2(max.x, max.y), toPane, flat, bulge: (x, y) => terms(x, y).reduce((sum, term, i) => sum + term * factors[i], 0) };
}

/** One wiper: where it turns on the pane, from where to where its rubber reaches, and how far it turns. It parks pointing to the car's left. */
export type Blade = { x: number; y: number; inner: number; outer: number; sweep: number };
/** The driver sits on the right, so both turn towards that side. */
export function blades({ low, high }: Pane): Blade[] {
  const wide = high.x - low.x, tall = high.y - low.y, y = low.y + 0.03, long = Math.min(0.64, 0.46 * wide, 0.86 * tall);
  return [
    { x: low.x + 0.13 * wide, y, inner: 0.1, outer: long, sweep: 1.5 },
    { x: low.x + 0.55 * wide, y, inner: 0.1, outer: Math.min(long, 0.4 * wide), sweep: 1.5 },
  ];
}

const RINGS = 14;
/** The arm and the rubber of a wiper, bent to the glass wherever it stands. Call `turn` with how far up it is, 0 to 1. */
export function wiperGeometry(pane: Pane, { x, y, inner, outer, sweep }: Blade) {
  // Each strip has a ridge in its middle. Across, above the glass, both in metres.
  const strips = [
    { from: inner, to: outer, wide: () => 0.0065, foot: 0.002, ridge: 0.013 },
    { from: 0, to: (inner + outer) / 2, wide: (along: number) => 0.012 - 0.006 * along, foot: 0.014, ridge: 0.026 },
  ];
  const count = strips.length * (RINGS + 1) * 3, geometry = new BufferGeometry(), position = new BufferAttribute(new Float32Array(count * 3), 3), uv = new Float32Array(count * 2), index: number[] = [], back = pane.toPane.clone().invert(), spot = new Vector3();
  strips.forEach(({ from, to }, s) => {
    for (let i = 0; i <= RINGS; i++) for (let k = 0; k < 3; k++) {
      const v = (s * (RINGS + 1) + i) * 3 + k;
      uv.set([from + (to - from) * i / RINGS, k * 0.012], v * 2);
      if (i < RINGS && k < 2) index.push(v, v + 1, v + 3, v + 1, v + 4, v + 3);
    }
  });
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return {
    geometry,
    turn(way: number) {
      const angle = 0.02 + sweep * way, cos = Math.cos(angle), sin = Math.sin(angle);
      strips.forEach(({ from, to, wide, foot, ridge }, s) => {
        for (let i = 0; i <= RINGS; i++) {
          const along = i / RINGS, r = from + (to - from) * along;
          for (let k = 0; k < 3; k++) {
            const aside = (k - 1) * wide(along), px = x + r * cos - aside * sin, py = y + r * sin + aside * cos;
            spot.set(px, py, pane.bulge(px, py) + (k === 1 ? ridge : foot)).applyMatrix4(back);
            position.setXYZ((s * (RINGS + 1) + i) * 3 + k, spot.x, spot.y, spot.z);
          }
        }
      });
      position.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    },
  };
}

/** For wetCar.ts, where WIPED is defined: how much water a place on the glass has, and which way it goes there. `uWiper` is time, stroke, before and beforeStroke of Wipers. */
export const WIPED_GLASS = /* glsl */ `
uniform mat4 uToPane;
uniform vec4 uWiper, uBlades[2];
uniform vec3 uPaneWay;
uniform float uSweep, uFalls, uFlow;
float waterLeft(vec3 at) {
  vec3 p = (uToPane * vec4(at, 1.0)).xyz;
  float since = ${LONG_AGO}.0;
  if (abs(p.z) < 0.2) for (int i = 0; i < 2; i++) {
    vec2 from = p.xy - uBlades[i].xy;
    float r = length(from), way = atan(from.y, from.x) / uSweep;
    if (r < uBlades[i].z || r > uBlades[i].w || way <= 0.0 || way >= 1.0) continue;
    float up = acos(1.0 - 2.0 * way) / 6.2831853, t = uWiper.x;
    since = min(since, t >= uWiper.y * (1.0 - up) ? t - uWiper.y * (1.0 - up) : t >= uWiper.y * up ? t - uWiper.y * up : t + uWiper.z - uWiper.w * (1.0 - up));
  }
  return since >= ${LONG_AGO}.0 ? 1.0 : 1.0 - exp(-since * uFalls);
}
`;

/** A part of the cockpit without the original's own wipers, which cannot move: what lies just outside the lower glass. Null if it has none. */
export function withoutWipers(mesh: Mesh, root: Object3D, { toPane, low, high, bulge }: Pane) {
  const { index, attributes: { position } } = mesh.geometry, place = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld).premultiply(toPane), at = new Vector3(), kept: number[] = [];
  if (!index) return null;
  const outside = Array.from({ length: position.count }, (_, v) => {
    const { x, y, z } = at.fromBufferAttribute(position, v).applyMatrix4(place), above = z - bulge(x, y);
    return above > 0.004 && above < 0.08 && y > low.y + 0.015 && y < low.y + 0.25 && x > low.x * 0.9 && x < high.x * 0.9;
  });
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map(k => index.getX(i + k));
    if (!corners.every(v => outside[v])) kept.push(...corners);
  }
  if (kept.length === index.count) return null;
  const bare = mesh.geometry.clone();
  bare.setIndex(kept);
  return bare;
}
