// The meshes of the raised strip on the roof: what cars drive on, its walls and hedge, and the two stair houses. Nothing here needs a browser but the picture of the leaves.
import { Color, ShapeUtils, Vector2 } from "three";
import { picture, randomFrom, Shape } from "./roofCircuitModels.ts";
import { alongRoof, ROOF_FOLDS, ROOF_OUTLINE, roofLevel } from "./roofDeck.ts";
import { HOUSES, type Point, raisedBy, RAMP_LONG, RISE, roofSurface, STRIP, STRIP_WALLS, WEST_RAMP } from "./roofStrip.ts";

type Corner = readonly [number, number, number];
const FLOOR = new Color("#8d8b85"), EDGE = new Color("#b9b6ac"), WHITE = new Color("#dedbd1"), RUST = new Color("#6e3a28"), DARK = new Color("#26292b"), DOOR = new Color("#8f949a");

/** The part of a polygon where `side` is positive. */
export function clip(ring: Point[], side: (p: Point) => number) {
  return ring.flatMap((b, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], p = side(a), q = side(b), kept: Point[] = q >= 0 ? [b] : [];
    return p >= 0 === q >= 0 ? kept : [[a[0] + (b[0] - a[0]) * p / (p - q), a[1] + (b[1] - a[1]) * p / (p - q)] as Point, ...kept];
  });
}
const right = (x: number) => (p: Point) => p[0] - x, left = (x: number) => (p: Point) => x - p[0], behind = (z: number) => (p: Point) => z - p[1], before = (z: number) => (p: Point) => p[1] - z;
const flat = () => RISE;
/** The level parts and the ramp, each with how far it lies above the deck. */
const PARTS: readonly { sides: ((p: Point) => number)[]; up: (p: Point) => number }[] = [
  { sides: [left(WEST_RAMP.from)], up: flat },
  { sides: [right(WEST_RAMP.from), left(WEST_RAMP.to), behind(WEST_RAMP.top)], up: flat },
  { sides: [right(WEST_RAMP.from), left(WEST_RAMP.to), before(WEST_RAMP.top)], up: ([, z]) => RISE * (WEST_RAMP.foot - z) / RAMP_LONG },
  { sides: [right(WEST_RAMP.to), left(STRIP.east)], up: flat },
];

/** What cars drive on. */
export function stripFloor() {
  const out = new Shape(), faces = ShapeUtils.triangulateShape(ROOF_OUTLINE.map(([x, z]) => new Vector2(x, z)), []);
  const [low, high] = ROOF_FOLDS, folds = [[(p: Point) => low - alongRoof(...p)], [(p: Point) => alongRoof(...p) - low, (p: Point) => high - alongRoof(...p)], [(p: Point) => alongRoof(...p) - high]];
  for (const face of faces) for (const { sides, up } of PARTS) for (const fold of folds) {
    const ring = [behind(STRIP.front), ...sides, ...fold].reduce((piece, side) => piece.length > 2 ? clip(piece, side) : [], face.map(i => ROOF_OUTLINE[i]));
    for (let i = 2; i < ring.length; i++) {
      const corners = [ring[0], ring[i - 1], ring[i]].map((p): Corner => [p[0], roofLevel(...p) + up(p), p[1]]), [a, b, c] = corners;
      const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], long = Math.hypot(...n);
      if (long < 1e-6) continue;
      const way = Math.sign(n[1]), ordered = way > 0 ? [a, b, c, c] : [a, c, b, b];
      out.quad(ordered, [], n.map(v => v * way / long), FLOOR);
    }
  }
  return out.geometry();
}

/** A wall of some thickness along a line. `top` is its height above the deck at a place, and `lift` where it starts. */
function along(out: Shape, [ax, az]: Point, [bx, bz]: Point, thick: number, lift: (x: number, z: number) => number, top: (x: number, z: number) => number, color: Color | null, uv = 1) {
  const long = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / long, dz = (bz - az) / long, nx = -dz * thick / 2, nz = dx * thick / 2, count = Math.max(1, Math.ceil(long / 2));
  const at = (s: number, side: number, up: (x: number, z: number) => number, more = 0): Corner => { const x = ax + dx * s, z = az + dz * s; return [x + nx * side, roofLevel(x, z) + up(x, z) + more, z + nz * side]; };
  const tint = color ?? undefined;
  for (let i = 0; i < count; i++) {
    const s = long * i / count, e = long * (i + 1) / count, u = [s * uv, e * uv], box = [[u[0], 0], [u[1], 0], [u[1], 0.75], [u[0], 0.75]];
    out.quad([at(s, 1, lift), at(e, 1, lift), at(e, 1, top), at(s, 1, top)], box, [-dz, 0, dx], tint);
    out.quad([at(e, -1, lift), at(s, -1, lift), at(s, -1, top), at(e, -1, top)], box, [dz, 0, -dx], tint);
    out.quad([at(s, 1, top), at(e, 1, top), at(e, -1, top), at(s, -1, top)], [[u[0], 0.75], [u[1], 0.75], [u[1], 1], [u[0], 1]], [0, 1, 0], tint);
  }
  for (const [s, side, n] of [[0, 1, -1], [long, -1, 1]]) out.quad([at(s, -side, lift), at(s, side, lift), at(s, side, top), at(s, -side, top)], [[0, 0], [0.4, 0], [0.4, 0.75], [0, 0.75]], [dx * n, 0, dz * n], tint);
}

const HEDGE = { wide: 0.75, high: 0.6 }, UPSTAND = 0.45;
/** Height of a wall at the front or beside a ramp: above the higher ground at its foot. */
const wallTop = (x: number, z: number) => Math.max(raisedBy(x, z - 0.05), raisedBy(x + 0.05, z - 0.05), raisedBy(x - 0.05, z - 0.05)) + UPSTAND;
/** The edges of the deck round the strip. */
export const OUTER_WALLS: readonly { a: Point; b: Point }[] = ROOF_OUTLINE.flatMap((a, i) => {
  const [ax, az] = a, [bx, bz] = ROOF_OUTLINE[(i + 1) % ROOF_OUTLINE.length];
  // The piece of the edge behind the wall and before the east end.
  const cuts = [([, z]: Point) => STRIP.front - z, ([x]: Point) => STRIP.east - x];
  let from = 0, to = 1;
  for (const side of cuts) { const p = side([ax, az]), q = side([bx, bz]); if (p < 0 && q < 0) return []; if (p < 0) from = Math.max(from, p / (p - q)); else if (q < 0) to = Math.min(to, p / (p - q)); }
  if (to - from < 1e-3) return [];
  const at = (t: number): Point => [ax + (bx - ax) * t, az + (bz - az) * t];
  return [{ a: at(from), b: at(to) }];
});

/** Concrete of the strip: the wall in front, those beside the ramp, the parapet at the edge, and the stair houses. */
export function stripWalls() {
  const out = new Shape(), foot = () => -0.02;
  for (const { a, b, over } of STRIP_WALLS) along(out, a, b, 0.3, over ? () => over : foot, wallTop, EDGE);
  for (const { a, b } of OUTER_WALLS) along(out, a, b, 0.4, foot, () => RISE + 0.95, EDGE);
  for (const { x, z, long, deep } of HOUSES) {
    const y = roofSurface(x, z), X = long / 2, Z = deep / 2, HIGH = 2.6, RIDGE = 1.5, OVER = 0.35, c = (sx: number, up: number, sz: number): Corner => [x + sx, y + up, z + sz];
    out.quad([c(-X, -0.4, Z), c(X, -0.4, Z), c(X, HIGH, Z), c(-X, HIGH, Z)], [], [0, 0, 1], WHITE);
    out.quad([c(X, -0.4, -Z), c(-X, -0.4, -Z), c(-X, HIGH, -Z), c(X, HIGH, -Z)], [], [0, 0, -1], WHITE);
    for (const way of [1, -1]) {
      out.quad([c(X * way, -0.4, Z * way), c(X * way, -0.4, -Z * way), c(X * way, HIGH, -Z * way), c(X * way, HIGH, Z * way)], [], [way, 0, 0], WHITE);
      out.quad([c(X * way, HIGH, Z * way), c(X * way, HIGH, -Z * way), c(X * way, HIGH + RIDGE, 0), c(X * way, HIGH + RIDGE, 0)], [], [way, 0, 0], WHITE);
      // The rusty roof hangs over all round.
      const W = X + OVER, D = Z + OVER, eave = HIGH - OVER * RIDGE / Z, n = Math.hypot(RIDGE, Z);
      out.quad([c(-W * way, eave, D * way), c(W * way, eave, D * way), c(W * way, HIGH + RIDGE + 0.06, 0), c(-W * way, HIGH + RIDGE + 0.06, 0)], [], [0, Z / n, RIDGE / n * way], RUST);
      out.quad([c(W * way, eave - 0.05, D * way), c(-W * way, eave - 0.05, D * way), c(-W * way, HIGH + RIDGE, 0), c(W * way, HIGH + RIDGE, 0)], [], [0, -Z / n, -RIDGE / n * way], DARK);
    }
    // A steel door and slits for air on the side of the strip, and slits in front.
    const plate = (from: number, to: number, y0: number, y1: number, side: number, color: Color) => out.quad(side > 0 ? [c(from, y0, Z + 0.02), c(to, y0, Z + 0.02), c(to, y1, Z + 0.02), c(from, y1, Z + 0.02)] : [c(to, y0, -Z - 0.02), c(from, y0, -Z - 0.02), c(from, y1, -Z - 0.02), c(to, y1, -Z - 0.02)], [], [0, 0, side], color);
    plate(-0.5, 0.5, 0, 2.1, -1, DOOR);
    for (const side of [1, -1]) for (const mid of [-X * 0.62, X * 0.62]) for (let k = 0; k < 4; k++) plate(mid - 0.5, mid + 0.5, 1.4 + k * 0.2, 1.5 + k * 0.2, side, DARK);
  }
  return out.geometry();
}

/** The hedge on the front wall, clipped long ago and grown out since. */
export function stripHedge() {
  const out = new Shape(), random = randomFrom(11);
  for (const { a, b, hedge } of STRIP_WALLS) if (hedge) along(out, a, b, HEDGE.wide, (x, z) => wallTop(x, z) - 0.12, (x, z) => wallTop(x, z) + HEDGE.high, null, 0.7);
  // The same corner is moved the same way in every face that has it.
  const moved = new Map<string, number[]>(), p = out.positions;
  for (let i = 0; i < p.length; i += 3) {
    const key = [0, 1, 2].map(k => p[i + k].toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, [0.1, 0.24, 0.3].map(by => (random() - 0.5) * by));
    moved.get(key)!.forEach((by, k) => { p[i + k] += by; });
  }
  const made = out.geometry();
  made.computeVertexNormals();
  return made;
}

/** Leaves over dark twigs, the same at both ends so that it repeats. */
export const leafTexture = () => picture(512, 256, (draw, random) => {
  draw.fillStyle = "#182012"; draw.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4200; i++) {
    const depth = i / 4200, x = random() * 512, y = random() * 256, size = 3 + random() * 5, turn = random() * 6.3, light = 14 + depth * 17 + random() * 9;
    draw.fillStyle = random() < 0.04 ? `hsl(48 38% ${light + 8}%)` : `hsl(${78 + random() * 34} ${28 + random() * 22}% ${light}%)`;
    for (const at of [x, x - 512, x + 512]) if (at > -10 && at < 522) { draw.beginPath(); draw.ellipse(at, y, size, size * 0.42, turn, 0, 7); draw.fill(); }
  }
});
