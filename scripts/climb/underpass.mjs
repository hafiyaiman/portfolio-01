// The road from Batang Kali where it passes under the climb into Gohtong Jaya's roundabout, the only mapped tunnel along the drive.
// OpenStreetMap ways 483576457, 1080776153 (layer -1) and 1528978240. Its depth is worked out from the room a lorry needs, because the survey only sees the road above.
import { CatmullRomCurve3, Vector3 } from 'three';
import { climbFrame, clearLegs, climbSurfaceAt, outsideClimb } from '../../components/game/environment/climb.ts';
import { EDGE_LINE } from '../../components/game/environment/track.ts';

/** Middle of the road in its direction of travel, in game coordinates. The last point is the roundabout's eastern half. */
const LINE = [
  [-1508, 1067], [-1504, 1079], [-1502, 1096], [-1507, 1109], [-1516, 1125], [-1530, 1137], [-1557, 1154], [-1589, 1168], [-1597, 1173], [-1603, 1180], [-1607, 1188], [-1608, 1199],
  [-1605, 1208], [-1600, 1218], [-1589, 1228], [-1580, 1231], [-1568, 1239], [-1555, 1249], [-1547, 1259], [-1540, 1270], [-1534, 1285], [-1526, 1303], [-1517, 1322],
];
const curve = new CatmullRomCurve3(LINE.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
curve.arcLengthDivisions = 2000;
export const UNDERPASS_LENGTH = curve.getLength();
const COUNT = Math.round(UNDERPASS_LENGTH), PATH = Array.from({ length: COUNT + 1 }, (_, i) => { const p = curve.getPointAt(i / COUNT), t = curve.getTangentAt(i / COUNT); return { x: p.x, z: p.z, tx: t.x, tz: t.z }; });
const xs = LINE.map(p => p[0]), zs = LINE.map(p => p[1]), MARGIN = 45;
/** From the middle: the face of the walls, and the outer end of the turf laid behind them. Between the walls: clear height. */
export const UNDERPASS = { wall: 4.2, top: 11.2, clear: 4.9 };
/** The ground stays low this far out, so that none of its 2 m triangles reaches through a wall, and is back at the hill's height after `rise` more. */
const LOW = 6.9, RISE = 2;
/** Roof and pavement above the clear height, steepest slope, and metres the ground lies below the pavement. */
const DECK = 0.8, GRADE = 0.08, UNDER = 0.25;
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** { s, away } of the nearest place on the road, away = Infinity where it is far. */
export function underpassAt(x, z) {
  if (x < Math.min(...xs) - MARGIN || x > Math.max(...xs) + MARGIN || z < Math.min(...zs) - MARGIN || z > Math.max(...zs) + MARGIN) return { s: 0, away: Infinity };
  let s = 0, best = Infinity;
  PATH.forEach((p, i) => { const l = (p.x - x) ** 2 + (p.z - z) ** 2; if (l < best) { best = l; s = i; } });
  const p = PATH[s], along = Math.max(s ? -1 : 0, Math.min(s < COUNT ? 1 : 0, (x - p.x) * p.tx + (z - p.z) * p.tz));
  return { s: s + along, away: Math.hypot(x - p.x - p.tx * along, z - p.z - p.tz * along) };
}
/** Place and direction at s metres; right is the driver's. */
export function underpassFrame(s) {
  const i = Math.min(COUNT - 1, Math.max(0, Math.floor(s))), t = s - i, a = PATH[i], b = PATH[i + 1], tx = a.tx + (b.tx - a.tx) * t, tz = a.tz + (b.tz - a.tz) * t, l = Math.hypot(tx, tz);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: tx / l, tz: tz / l, rx: -tz / l, rz: tx / l };
}
/** Where the climb's concrete edge begins and ends above the road. */
export const PORTALS = (() => { const under = PATH.map((p, i) => outsideClimb(p.x, p.z) < 1.2 ? i : -1).filter(i => i >= 0); return [under[0], under.at(-1)]; })();
/** Outlines 10 m long over the road and its walls, for keeping plants away. */
export const underpassOutlines = () => Array.from({ length: Math.ceil(COUNT / 10) }, (_, i) => {
  const a = underpassFrame(i * 10), b = underpassFrame(Math.min(COUNT, i * 10 + 10)), o = UNDERPASS.top;
  return [[a, -o], [b, -o], [b, o], [a, o]].map(([f, side]) => [f.x + f.rx * side, f.z + f.rz * side]);
});

/** cutUnderpass(natural) -> { floorAt(s), ground(x, z, height) }: the road's own height, and the hill with its cutting. */
export function cutUnderpass(natural) {
  let lowest = Infinity;
  for (let s = PORTALS[0]; s <= PORTALS[1]; s++) for (const side of [-UNDERPASS.wall, 0, UNDERPASS.wall]) {
    const f = underpassFrame(s), x = f.x + f.rx * side, z = f.z + f.rz * side, [leg] = clearLegs(x, z, 20);
    if (leg) lowest = Math.min(lowest, climbSurfaceAt(leg.distance, x, z));
  }
  const deep = lowest - DECK - UNDERPASS.clear, land = PATH.map(p => natural(p.x, p.z));
  const even = (list, reach) => list.map((_, i) => { const part = list.slice(Math.max(0, i - reach), i + reach + 1); return part.reduce((a, b) => a + b, 0) / part.length; });
  const level = even(land, 10).map((h, i) => Math.min(h, deep + GRADE * Math.max(0, PORTALS[0] - 8 - i, i - PORTALS[1] - 8)));
  const floors = even(even(level, 6), 6);
  const floorAt = s => { const i = Math.min(COUNT - 1, Math.max(0, Math.floor(s))); return floors[i] + (floors[i + 1] - floors[i]) * Math.min(1, Math.max(0, s - i)); };
  return {
    floorAt,
    ground(x, z, height) {
      const { s, away } = underpassAt(x, z);
      if (away > 16 || s <= 0 || s >= COUNT) return height;
      const target = floorAt(s) - UNDER, ends = smooth(Math.min(s, COUNT - s) / 8), wide = RISE + 5 * (1 - smooth(Math.abs(height - target) / 1.5));
      return height + (target - height) * (1 - smooth((away - LOW) / wide)) * ends;
    },
  };
}

const ASPHALT = [0.1, 0.1, 0.105], CONCRETE = [0.4, 0.39, 0.36], WHITE = [0.8, 0.8, 0.78], INSIDE = [0.12, 0.118, 0.11];
/** { built, turf }: the road, its walls, the tunnel and both portals in colours of linear light, and the ground laid behind the walls. */
export function buildUnderpass({ heightAt, underpass: { floorAt } }) {
  const made = () => ({ positions: [], normals: [], colors: [], indices: [] }), built = made(), turf = made(), { wall, top, clear } = UNDERPASS;
  /** Corners run anticlockwise seen from outside, or face the way `toward` points. */
  const quad = (corners, color, toward, mesh = built) => {
    const [a, b, c, d] = corners.map(p => new Vector3(...p)), n = c.clone().sub(a).cross(d.clone().sub(b));
    if (n.length() < 1e-6) return;
    n.normalize();
    const flip = n.x * toward[0] + n.y * toward[1] + n.z * toward[2] < 0, first = mesh.positions.length / 3;
    if (flip) n.negate();
    for (const p of corners) { mesh.positions.push(...p); mesh.normals.push(n.x, n.y, n.z); mesh.colors.push(...color); }
    mesh.indices.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(i => first + i));
  };
  const at = (s, o, y) => { const f = underpassFrame(s); return [f.x + f.rx * o, y, f.z + f.rz * o]; };
  /** Where a line beside the road meets the climb's edge: the walls end there, at the portal. */
  const meets = new Map(), clip = (s, o) => {
    const end = s < (PORTALS[0] + PORTALS[1]) / 2 ? 0 : 1, key = `${end}:${o}`;
    if (!meets.has(key)) {
      let at = PORTALS[end] + (end ? 12 : -12);
      for (let i = 0; i < 240; i++) { const f = underpassFrame(at); if (outsideClimb(f.x + f.rx * o, f.z + f.rz * o) < 1.45) break; at += end ? -0.1 : 0.1; }
      meets.set(key, at);
    }
    return end ? Math.max(s, meets.get(key)) : Math.min(s, meets.get(key));
  };
  const beside = (s, o, y) => at(clip(s, o), o, y);
  const inTunnel = s => s > PORTALS[0] && s < PORTALS[1];
  for (let s = 0; s < COUNT; s += 2) {
    const e = Math.min(COUNT, s + 2), [y0, y1] = [floorAt(s), floorAt(e)], dark = inTunnel((s + e) / 2), tone = dark ? 0.45 : 1;
    const strip = (from, to, up, color) => quad([at(s, from, y0 + up), at(e, from, y1 + up), at(e, to, y1 + up), at(s, to, y0 + up)], color.map(v => v * tone), [0, 1, 0]);
    strip(-wall, wall, 0, ASPHALT);
    for (const side of [-1, 1]) strip(side * EDGE_LINE - 0.07, side * EDGE_LINE + 0.07, 0.02, WHITE);
    if (s % 12 < 4) strip(-0.07, 0.07, 0.02, WHITE);
    for (const side of [-1, 1]) {
      const f = underpassFrame((s + e) / 2), inward = [-f.rx * side, 0, -f.rz * side], o = side * wall;
      if (dark) { quad([at(s, o, y0 - 0.3), at(e, o, y1 - 0.3), at(e, o, y1 + clear), at(s, o, y0 + clear)], INSIDE, inward); continue; }
      const outer = [s, e].map(v => { const [x, , z] = at(v, side * (top + 0.4), 0); return heightAt(x, z); }), rise = outer.map((h, i) => h + 0.12 - [y0, y1][i]);
      if (Math.max(...rise) < 0.8) continue;
      const crest = outer.map((h, i) => Math.max(h + 0.12, [y0, y1][i] + 0.15)), tall = 0.85, back = side * (wall + 0.25);
      const walk = side * (wall + 1.2);
      quad([beside(s, o, y0 - 0.3), beside(e, o, y1 - 0.3), beside(e, o, crest[1] + tall), beside(s, o, crest[0] + tall)], CONCRETE, inward);
      quad([beside(s, o, crest[0] + tall), beside(e, o, crest[1] + tall), beside(e, back, crest[1] + tall), beside(s, back, crest[0] + tall)], CONCRETE, [0, 1, 0]);
      quad([beside(s, back, crest[0]), beside(e, back, crest[1]), beside(e, back, crest[1] + tall), beside(s, back, crest[0] + tall)], CONCRETE, inward.map(v => -v));
      quad([beside(s, back, crest[0]), beside(e, back, crest[1]), beside(e, walk, crest[1]), beside(s, walk, crest[0])], CONCRETE.map(v => v * 0.85), [0, 1, 0]);
      quad([beside(s, walk, crest[0] - 0.03), beside(e, walk, crest[1] - 0.03), beside(e, side * top, outer[1] - 0.05), beside(s, side * top, outer[0] - 0.05)], WHITE, [0, 1, 0], turf);
    }
    if (dark) quad([at(s, -wall, y0 + clear), at(e, -wall, y1 + clear), at(e, wall, y1 + clear), at(s, wall, y0 + clear)], INSIDE, [0, -1, 0]);
  }
  // A wall across each end stands just outside the climb's own edge, with the opening left free.
  PORTALS.forEach((s, end) => {
    const f = underpassFrame(s), out = end ? 1 : -1, [leg] = clearLegs(f.x, f.z, 20), { tangent } = climbFrame(leg.distance), l = Math.hypot(tangent.x, tangent.z), sign = Math.sign(tangent.x * f.rx + tangent.z * f.rz) / l;
    const foot = u => {
      let x = f.x + tangent.x * sign * u, z = f.z + tangent.z * sign * u;
      for (let i = 0; i < 12; i++) { const over = outsideClimb(x, z) - 1.4; x -= f.tx * out * over; z -= f.tz * out * over; }
      const near = clearLegs(x, z, 20)[0];
      return { x, z, top: climbSurfaceAt(near.distance, x, z) - 0.04 };
    };
    const base = floorAt(s), lintel = base + clear, toward = [f.tx * out, 0, f.tz * out], place = ({ x, z }, y) => [x, y, z];
    const across = [-10.6, -8.5, -6.4, -wall, -2.1, 0, 2.1, wall, 6.4, 8.5, 10.6].map(u => ({ u, ...foot(u) }));
    across.slice(1).forEach((b, i) => {
      const a = across[i], open = Math.abs(a.u + b.u) / 2 < wall, low = open ? lintel : base - 0.4;
      quad([place(a, low), place(b, low), place(b, b.top), place(a, a.top)], CONCRETE, toward);
      const inner = p => ({ x: p.x - f.tx * out * 0.6, z: p.z - f.tz * out * 0.6 });
      quad([place(a, a.top), place(b, b.top), place(inner(b), b.top), place(inner(a), a.top)], CONCRETE, [0, 1, 0]);
      if (open) quad([place(a, lintel), place(b, lintel), place(inner(b), lintel), place(inner(a), lintel)], CONCRETE, [0, -1, 0]);
    });
  });
  const packed = ({ positions, normals, indices }, colors) => ({ positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices), ...(colors && { colors: Float32Array.from(colors) }) });
  return { built: packed(built, built.colors), turf: packed(turf) };
}
