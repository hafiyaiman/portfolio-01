// The Papan Suhu and the open car park below it, after photos and a video of the real place: a wide screen on a dark frame with the numbers on top, rows of white bays between hedges,
// slim lamps, sheds of cloth over the food stalls, and the white porch of Highlands Hotel.
// SuhuScreen.tsx draws the picture and the numbers. Everything here is painted from the toll's picture.
import { Vector3 } from 'three';
import { DRIVE_HALF, driveFrame, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { BAY, BAYS, ISLANDS, SCREEN, TENTS } from '../../components/game/environment/papanSuhu.ts';
import { papanSuhuPlace, ROAD_WIDTH, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { hedgeRuns, RAIL } from '../climb/road.mjs';
import { Mesh, putTwinLamp, UP, WHITE } from './roadside.mjs';

const HALF = ROAD_WIDTH / 2, FRAME = [0.03, 0.033, 0.038], YELLOW = [0.9, 0.5, 0.02], TRUNK = [0.2, 0.15, 0.1], PLASTER = [0.86, 0.85, 0.8], ORANGE = [0.85, 0.2, 0.03];
const greens = [[0.045, 0.12, 0.025], [0.06, 0.15, 0.03], [0.05, 0.135, 0.035]];
/** Metres the paint lies above the asphalt. */
const LIFT = 0.03;
/** The porch of the hotel: its middle and width along the rows, and how far its front and back lie from the hedge of the car park. */
const PORCH = { u: 72, wide: 17, front: -4.7, back: -7.6 };

const base = yardAt(0, 0), along = yardAt(1, 0), over = yardAt(0, 1);
/** Ways along the rows and across them, towards the screen. */
const U = new Vector3(along.x - base.x, 0, along.z - base.z).normalize(), V = new Vector3(over.x - base.x, 0, over.z - base.z).normalize();
const ground = (x, z, y = 0) => new Vector3(x, roadSurfaceHeightAt(x, z) + y, z);
const inYard = (u, v, y = 0) => { const { x, z } = yardAt(u, v); return ground(x, z, y); };

/** buildPapanSuhu(uv, groundAt) -> { drawn, solid, lamps }: what one sees, the boxes a car runs into, and the heads of the lamps. */
export function buildPapanSuhu(uv, groundAt) {
  const mesh = new Mesh(uv), solid = new Mesh(uv);
  buildScreen(mesh, groundAt);
  buildHedges(mesh);
  buildIslands(mesh, solid);
  paintYard(mesh);
  for (const tent of TENTS) buildTent(mesh, solid, tent);
  buildPorch(mesh, groundAt);
  for (const [u, v] of [[24, 17.6], [58, 17.6], [90, 17.6], [126, 17.6], [40, 35.4], [84, 35.4], [120, 54.5], [64, 3.4], [122, 3.4], [16, 3.4]]) putTwinLamp(mesh, inYard(u, v, 0.1), V, U);
  for (let s = 85, hand = -1; s < 370; s += 46, hand = -hand) {
    const { x, z, rx, rz, tx, tz } = driveFrame(s), out = hand * (DRIVE_HALF + 2);
    putTwinLamp(mesh, ground(x + rx * out, z + rz * out, -0.1), new Vector3(rx, 0, rz), new Vector3(tx, 0, tz));
  }
  return { drawn: mesh.data(), solid: solid.data(), lamps: mesh.lamps };
}

function buildScreen(mesh, groundAt) {
  const { origin, across, front } = papanSuhuPlace(), { width, bottom, top, board } = SCREEN, half = width / 2;
  const box = (x, y, z, color, options) => mesh.box({ origin, x: across, z: front }, x, y, z, 'white', color, options);
  // Three legs reach down to the ground.
  const foot = x => { const p = origin.clone().addScaledVector(across, x); return groundAt(p.x, p.z) - origin.y - 0.6; };
  for (const x of [-half + 1.2, 0, half - 1.2]) box([x - 0.28, x + 0.28], [foot(x), bottom + 0.2], [-0.35, 0.2], FRAME, { skip: 'top bottom' });
  box([-half - 0.3, half + 0.3], [bottom - 0.3, top + 0.3], [-0.5, SCREEN.front - 0.06], FRAME);
  box([-board.width / 2 - 0.2, board.width / 2 + 0.2], [top + 0.3, board.top + 0.2], [-0.4, SCREEN.front - 0.06], FRAME);
  // A catwalk along its back.
  box([-half, half], [bottom + 0.4, bottom + 0.5], [-1.3, -0.5], [0.2, 0.21, 0.22]);
  // A low hedge and thin trees at its foot.
  const PART = 1.6;
  for (let i = -6; i < 6; i++) {
    const x = i * PART, p = origin.clone().addScaledVector(across, x + PART / 2).addScaledVector(front, 1.8), low = groundAt(p.x, p.z) - origin.y;
    box([x, x + PART + 0.03], [low - 0.5, low + 1.05 + ((i + 6) * 7 % 5) * 0.035], [1.35, 2.25], greens[(i + 6) % 3], { skip: 'bottom' });
  }
  for (const [i, x] of [-8.9, -5.4, -1.8, 1.9, 5.3, 9].entries()) {
    const lean = (i % 3 - 1) * 0.09, p = y => origin.clone().addScaledVector(across, x + lean * y).addScaledVector(front, 0.9).addScaledVector(UP, y);
    const low = groundAt(p(0).x, p(0).z) - origin.y - 0.4, tall = 2.9 + i % 3 * 0.3;
    mesh.tube([p(low), p(1.2), p(tall)], [0.07, 0.055, 0.03], 5, 'white', TRUNK, front);
    mesh.tube([-1.25, -0.95, -0.35, 0.2, 0.42].map(y => p(tall + y)), [0.04, 0.42, 0.56, 0.36, 0.03], 7, 'white', greens[i % 3], front);
  }
}

/** Round the yard a hedge stands where the barrier is, but not in front of the porch. */
function buildHedges(mesh) {
  const isPorch = ({ x, z }) => { const du = (x - base.x) * U.x + (z - base.z) * U.z, dv = (x - base.x) * V.x + (z - base.z) * V.z; return dv < 0 && Math.abs(du - PORCH.u) < PORCH.wide / 2 + 0.5; };
  for (const run of hedgeRuns()) run.slice(1).forEach((b, i) => {
    const a = run[i], high = 0.92 + (i * 7 % 5) * 0.03, green = greens[(i >> 1) % 3];
    if (isPorch(a) || isPorch(b)) return;
    const p = ({ x, z, ox, oz, y }, out, up) => new Vector3(x + ox * out, y + up, z + oz * out), near = RAIL - HALF - 0.12, far = near + 0.95;
    for (const [m, n] of [[a, b], [b, a]]) mesh.quad([p(m, near, high), p(m, far, high), p(n, far, high), p(n, near, high)], 'white', green);
    for (const out of [near, far]) for (const [m, n] of [[a, b], [b, a]]) mesh.quad([p(m, out, -0.3), p(n, out, -0.3), p(n, out, high), p(m, out, high)], 'white', green);
  });
}

/** Kerbs in yellow and black with a hedge on them. */
function buildIslands(mesh, solid) {
  const PIECE = 2;
  for (const { line, half } of ISLANDS) line.slice(1).forEach((b, k) => {
    const a = line[k], x = b.x - a.x, z = b.z - a.z, length = Math.hypot(x, z), way = new Vector3(x / length, 0, z / length), out = new Vector3(way.z, 0, -way.x), count = Math.max(1, Math.round(length / PIECE));
    /** A closed bar between two distances from the start of the line. */
    const bar = (target, from, to, wide, low, high, tile, color, top = tile, topColor = color) => {
      const p = (s, o, y) => { const px = a.x + way.x * s + out.x * o, pz = a.z + way.z * s + out.z * o; return ground(px, pz, y); };
      target.quad([p(to, wide, low), p(from, wide, low), p(from, wide, high), p(to, wide, high)], tile, color);
      target.quad([p(from, -wide, low), p(to, -wide, low), p(to, -wide, high), p(from, -wide, high)], tile, color);
      target.quad([p(from, -wide, high), p(to, -wide, high), p(to, wide, high), p(from, wide, high)], top, topColor);
      target.quad([p(from, wide, low), p(from, -wide, low), p(from, -wide, high), p(from, wide, high)], tile, color);
      target.quad([p(to, -wide, low), p(to, wide, low), p(to, wide, high), p(to, -wide, high)], tile, color);
    };
    for (let i = 0; i < count; i++) {
      const from = i * length / count, to = (i + 1) * length / count, start = i || k ? 0 : 0.3, end = i === count - 1 && k === line.length - 2 ? 0.3 : 0;
      bar(mesh, from, to, half, -0.1, 0.18, 'tollKerb', WHITE, 'white', [0.3, 0.3, 0.28]);
      bar(solid, from, to, half, -0.3, 1.1, 'white', WHITE);
      bar(mesh, from + start, to - end, half - 0.25, 0.15, 0.82 + (i * 3 % 4) * 0.03, 'white', greens[(i + k + 1) % 3]);
    }
  });
}

function paintYard(mesh) {
  /** A line of paint between two places. */
  const stripe = (a, b, color, wide = 0.12, lift = LIFT) => {
    const x = -(b.z - a.z), z = b.x - a.x, long = Math.hypot(x, z) * 2 / wide, p = (q, k) => ground(q.x + k * x / long, q.z + k * z / long, lift);
    mesh.quad([p(a, 1), p(b, 1), p(b, -1), p(a, -1)], 'white', color);
  };
  // A line on either side of each bay with a short bar at its open end, as a T. Neighbours share theirs.
  const drawn = new Set();
  for (const { x, z, ax, az } of BAYS) for (const aside of [-BAY / 2, BAY / 2]) {
    const p = (a, b) => ({ x: x + ax * a - az * b, z: z + az * a + ax * b }), end = p(-2.4, aside), key = `${end.x.toFixed(1)},${end.z.toFixed(1)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    stripe(p(2.4, aside), end, WHITE);
    stripe(p(-2.4, aside - 0.35), p(-2.4, aside + 0.35), WHITE, 0.12, LIFT + 0.004);
  }
  // Yellow crossings: from the car park to the porch, and over the roads at the screen and in front of Genting Grand.
  for (let u = 67.5; u <= 76.5; u += 1.1) stripe(yardAt(u, -3.5), yardAt(u, 1.9), YELLOW, 0.5);
  for (let u = 95.5; u <= 102; u += 1.1) stripe(yardAt(u, 37), yardAt(u, 42.5), YELLOW, 0.5);
  for (let v = 9; v <= 21; v += 1.4) stripe(yardAt(143, v), yardAt(149.5, v + 2.5), YELLOW, 0.4);
  // Arrows along the aisles.
  for (const [u, v, way] of [[34, 9.1, 1], [100, 9.1, 1], [34, 26, -1], [84, 26, -1], [40, -0.7, -1], [104, -0.7, -1], [50, 40.5, 1]]) {
    stripe(yardAt(u, v), yardAt(u + way * 2, v), WHITE, 0.24);
    const tip = inYard(u + way * 3.3, v, LIFT), wings = [inYard(u + way * 2, v + way * 0.6, LIFT), inYard(u + way * 2, v - way * 0.6, LIFT)];
    mesh.quad([wings[1], tip, tip, wings[0]], 'white', WHITE);
  }
}

/** A roof of cloth on posts, with low counters below it. */
function buildTent(mesh, solid, { u, v, long, deep, colors }) {
  const parts = Math.round(long / 3.6), origin = inYard(u, v), frame = { origin, x: U, z: V }, level = Math.max(...[-1, 1].flatMap(a => [-1, 1].map(b => inYard(u + a * long / 2, v + b * deep / 2).y))) - origin.y;
  const p = (a, y, b) => origin.clone().addScaledVector(U, a).addScaledVector(UP, y).addScaledVector(V, b), eave = level + 2.7, ridge = level + 3.9;
  for (let i = 0; i < parts; i++) {
    const a = -long / 2 + i * long / parts, b = a + long / parts, color = colors === 2 ? i < parts / 2 ? WHITE : ORANGE : [0.9, 0.62, 0.05];
    for (const [m, n, s] of [[a, b, 1], [b, a, -1]]) {
      const slope = [p(m, eave, s * deep / 2), p(n, eave, s * deep / 2), p(n, ridge, 0), p(m, ridge, 0)];
      mesh.quad(slope, 'white', color);
      mesh.quad(slope.toReversed(), 'white', color.map(c => c * 0.6));
      mesh.quad([p(m, eave - 0.35, s * deep / 2), p(n, eave - 0.35, s * deep / 2), slope[1], slope[0]], 'white', color);
      mesh.box(frame, [Math.max(a, -long / 2 + 0.1) + 0.05, Math.max(a, -long / 2 + 0.1) + 0.13], [-0.5, eave], [s * (deep / 2 - 0.15) - 0.04, s * (deep / 2 - 0.15) + 0.04], 'white', [0.6, 0.6, 0.6], { skip: 'top bottom' });
    }
    if (i % 2 === 0) mesh.box(frame, [a + 0.6, b - 0.4], [-0.5, level + 0.95], [-0.9, 0.9], 'white', i % 4 ? [0.35, 0.05, 0.03] : [0.5, 0.42, 0.3], { skip: 'bottom' });
  }
  for (const [s, a] of [[1, long / 2], [-1, -long / 2]]) { const [m, n] = [p(a, eave, s * deep / 2), p(a, eave, -s * deep / 2)], top = p(a, ridge, 0); mesh.quad([m, n, top, top], 'white', WHITE); mesh.quad([n, m, top, top], 'white', [0.6, 0.6, 0.6]); }
  solid.box(frame, [-long / 2, long / 2], [-0.6, level + 1.2], [-deep / 2, deep / 2], 'white', WHITE);
}

/** Three white arches with a gable over the middle one, in front of the hotel's wall. */
function buildPorch(mesh, groundAt) {
  const { u, wide, front, back } = PORCH, PILLAR = 0.8, { x, z } = yardAt(u, front), origin = ground(x, z), foot = groundAt(x, z) - origin.y - 1;
  // Seen from the car park it looks towards the screen, and `x` runs to its right.
  const right = U.clone().negate(), frame = { origin, x: right, z: V }, half = wide / 2, deep = back - front, PIER = 0.9, bay = (wide - PIER) / 3, HIGH = 4.2, TOP = 6.6;
  const box = (a, y, b, color, options) => mesh.box(frame, a, y, b, 'white', color, options);
  box([-half, half], [foot, 0.14], [deep, 0.05], [0.6, 0.58, 0.52]);
  box([-half + 0.3, half - 0.3], [0.14, TOP - 0.3], [deep, deep + 0.3], [0.05, 0.045, 0.04]);
  for (let i = 0; i < 4; i++) { const a = -half + i * bay; box([a, a + PIER], [0.14, HIGH], [-PILLAR, 0], PLASTER, { skip: 'bottom' }); }
  box([-half, half], [HIGH + 1.1, TOP], [-PILLAR, 0], PLASTER, { skip: 'bottom' });
  const p = (a, y, b) => origin.clone().addScaledVector(right, a).addScaledVector(UP, y).addScaledVector(V, b);
  // Round heads of the arches, filled out to the wall above.
  const STEPS = 8, rise = 1.1, reach = (bay - PIER) / 2;
  for (let i = 0; i < 3; i++) for (let k = 0; k < STEPS; k++) {
    const middle = -half + PIER + i * bay + reach, at = t => [middle - reach * Math.cos(t * Math.PI), HIGH + rise * Math.sin(t * Math.PI)], [a0, y0] = at(k / STEPS), [a1, y1] = at((k + 1) / STEPS);
    mesh.quad([p(a0, y0, 0), p(a1, y1, 0), p(a1, HIGH + rise, 0), p(a0, HIGH + rise, 0)], 'white', PLASTER);
    mesh.quad([p(a0, y0, 0), p(a0, y0, -PILLAR), p(a1, y1, -PILLAR), p(a1, y1, 0)], 'white', PLASTER);
  }
  // The roof back to the wall, the gable, and the name below it.
  box([-half - 0.3, half + 0.3], [TOP, TOP + 0.25], [deep, 0.3], [0.7, 0.69, 0.65]);
  const wing = bay / 2 + 1.6, peak = TOP + 3.6;
  mesh.quad([p(-wing, TOP + 0.25, 0.15), p(wing, TOP + 0.25, 0.15), p(0, peak, 0.15), p(0, peak, 0.15)], 'white', PLASTER);
  for (const [m, n] of [[wing + 0.3, 0], [0, -wing - 0.3]]) mesh.quad([p(m, m ? TOP + 0.1 : peak + 0.2, 0.4), p(m, m ? TOP + 0.1 : peak + 0.2, deep), p(n, n ? TOP + 0.1 : peak + 0.2, deep), p(n, n ? TOP + 0.1 : peak + 0.2, 0.4)].reverse(), 'white', [0.09, 0.2, 0.13]);
  mesh.quad([p(-3.4, TOP - 1.05, 0.03), p(3.4, TOP - 1.05, 0.03), p(3.4, TOP - 0.3, 0.03), p(-3.4, TOP - 0.3, 0.03)], 'hotelName', WHITE);
}
