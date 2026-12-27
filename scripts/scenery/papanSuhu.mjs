// The Papan Suhu and the open car park below it, after photos and a video of the real place: a wide screen in a grey box on black legs with the numbers on top, a plaza with a long bench at its foot,
// rows of white bays between hedges, slim lamps, sheds of cloth over the food stalls, the white porch of Highlands Hotel, and what stands along the road below the helipad.
// SuhuScreen.tsx draws the picture and the numbers. Everything here is painted from the toll's picture.
import { Vector3 } from 'three';
import { DRIVE_HALF, driveFrame, outsideYard, YARD_EDGE, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { BAY, BAYS, ISLANDS, PLAZA, SCREEN, TENTS } from '../../components/game/environment/papanSuhu.ts';
import { papanSuhuPlace, ROAD_WIDTH, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { hedgeRuns, RAIL } from '../climb/road.mjs';
import { putBush, putHedge } from './hedge.mjs';
import { HELIPAD_HOUSE } from './resort.mjs';
import { Mesh, putTwinLamp, UP, WHITE } from './roadside.mjs';

const HALF = ROAD_WIDTH / 2, YELLOW = [0.9, 0.5, 0.02], PLASTER = [0.86, 0.85, 0.8], ORANGE = [0.85, 0.2, 0.03];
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
  buildHelipadRoadside(mesh, groundAt);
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

const DARK = [0.012, 0.013, 0.015], STEEL = [0.022, 0.023, 0.026], PANEL = [0.92, 0.97, 0.96], CONCRETE = [0.78, 0.77, 0.72], PAVING = [0.42, 0.31, 0.28], BIN = [0.005, 0.16, 0.085];

/** The screen in its box, after the user's photo: grey metal panels, a deep strip with a name below the picture, legs with crossed braces, and the box for the numbers. */
function buildScreen(mesh, groundAt) {
  const { origin, across, front } = papanSuhuPlace(), { bottom, top, board, frame } = SCREEN, half = frame.width / 2, lit = SCREEN.width / 2, face = SCREEN.front + 0.08;
  const own = { origin, x: across, z: front }, box = (x, y, z, color, tile = 'white', options) => mesh.box(own, x, y, z, tile, color, options);
  const p = (x, y, z) => origin.clone().addScaledVector(across, x).addScaledVector(UP, y).addScaledVector(front, z);
  // A dark box; the panels in front of it leave its joints open.
  box([-half + 0.03, half - 0.03], [frame.bottom + 0.03, frame.top - 0.03], [frame.back + 0.03, SCREEN.front - 0.06], DARK);
  for (const [x, y] of [[[-half + 0.03, -lit], [bottom, top]], [[lit, half - 0.03], [bottom, top]], [[-half + 0.03, half - 0.03], [frame.bottom + 0.03, bottom]], [[-half + 0.03, half - 0.03], [top, frame.top - 0.03]]]) box(x, y, [SCREEN.front - 0.06, face - 0.01], DARK);
  const JOINT = 0.015, shade = i => PANEL.map(v => v * (0.88 + (i * 7 % 5) * 0.03));
  const columns = 12, wide = frame.width / columns, rows = 6, high = (top - bottom) / rows;
  const front4 = (x0, x1, y0, y1, tile, color) => mesh.quad([p(x0 + JOINT, y0 + JOINT, face), p(x1 - JOINT, y0 + JOINT, face), p(x1 - JOINT, y1 - JOINT, face), p(x0 + JOINT, y1 - JOINT, face)], tile, color);
  for (let i = 0; i < columns; i++) {
    const x = -half + i * wide;
    if (i < 4 || i > 7) front4(x, x + wide, frame.bottom, bottom, 'metal', shade(i));
    front4(x, x + wide, top, frame.top, 'metal', shade(i + 2));
  }
  front4(-2 * wide, 2 * wide, frame.bottom, bottom, 'suhuName', WHITE);
  const levels = [frame.bottom, ...Array.from({ length: rows + 1 }, (_, i) => bottom + i * high), frame.top], middle = (frame.back + face) / 2;
  for (let i = 0; i < rows; i++) for (const [x0, x1] of [[-half, -lit], [lit, half]]) front4(x0, x1, bottom + i * high, bottom + (i + 1) * high, 'metal', shade(i + 3));
  for (let i = 1; i < levels.length; i++) for (const [z0, z1] of [[frame.back, middle], [middle, face]]) {
    const y0 = levels[i - 1] + JOINT, y1 = levels[i] - JOINT, color = shade(i).map(v => v * 0.92);
    mesh.quad([p(half, y0, z1 - JOINT), p(half, y0, z0 + JOINT), p(half, y1, z0 + JOINT), p(half, y1, z1 - JOINT)], 'metal', color);
    mesh.quad([p(-half, y0, z0 + JOINT), p(-half, y0, z1 - JOINT), p(-half, y1, z1 - JOINT), p(-half, y1, z0 + JOINT)], 'metal', color);
  }
  box([-half, half], [frame.top - 0.02, frame.top + 0.03], [frame.back, face], PANEL.map(v => v * 0.8), 'metal');
  box([-board.width / 2, board.width / 2], [board.bottom, board.top], [-0.4, SCREEN.front - 0.06], DARK);

  // Pairs of legs, the braces between them and a walkway along the back.
  const foot = (x, z) => { const q = p(x, 0, z); return groundAt(q.x, q.z) - origin.y - 0.6; }, legs = [-half + 0.75, -2.55, 2.55, half - 0.75], low = PLAZA.level;
  for (const x of legs) for (const [z0, z1] of [[-0.45, 0.05], [-1.9, -1.5]]) box([x - 0.24, x + 0.24], [Math.min(low - 0.1, foot(x, z0)), frame.bottom + 0.05], [z0, z1], STEEL, 'white', { skip: 'top bottom' });
  for (const z of [-0.2, -1.7]) {
    for (const y of [low + 1.15, low + 2.05]) box([legs[0], legs[3]], [y, y + 0.1], [z - 0.05, z + 0.05], STEEL);
    for (let i = 0; i < 3; i++) for (const [a, b] of [[legs[i], legs[i + 1]], [legs[i + 1], legs[i]]]) mesh.tube([p(a, low + 0.2, z), p(b, frame.bottom, z)], [0.045, 0.045], 5, 'white', STEEL, front);
  }
  box([-half, half], [frame.bottom + 0.4, frame.bottom + 0.5], [frame.back - 0.8, frame.back], [0.2, 0.21, 0.22]);
  buildPlaza(mesh, groundAt, { origin, p, box });
}

/** The paved place at the foot of the screen, with its bench, railing, cabinet and bins. */
function buildPlaza(mesh, groundAt, { origin, p, box }) {
  const { level, side, back, front } = PLAZA, STEP = 0.5, BEHIND_HEDGE = 1.7, count = Math.round(side * 2 / STEP);
  const under = (a, b) => { const q = p(a, 0, b); return groundAt(q.x, q.z) - origin.y - 0.4; };
  // It ends where the hedge along the road begins.
  const reach = Array.from({ length: count + 1 }, (_, i) => { let b = back; for (; b < front; b += 0.1) { const q = p(-side + i * STEP, 0, b); if (outsideYard(q.x, q.z) < BEHIND_HEDGE) break; } return b; });
  for (let i = 0; i < count; i++) {
    const a = -side + i * STEP, c = a + STEP, m = reach[i], n = reach[i + 1], u = i % 8 / 8;
    mesh.quad([p(a, level, m), p(c, level, n), p(c, level, back), p(a, level, back)], 'concrete', PAVING, [u, 0, u + 1 / 8, 1]);
    mesh.quad([p(a, Math.min(level - 0.1, under(a, m)), m), p(c, Math.min(level - 0.1, under(c, n)), n), p(c, level, n), p(a, level, m)], 'concrete', CONCRETE, [u, 0, u + 1 / 8, 0.2]);
  }
  for (const [a, m, way] of [[-side, reach[0], -1], [side, reach[count], 1]]) {
    const [z0, z1] = way > 0 ? [m, back] : [back, m], low = Math.min(level - 0.1, under(a, z0), under(a, z1));
    mesh.quad([p(a, low, z0), p(a, low, z1), p(a, level, z1), p(a, level, z0)], 'concrete', CONCRETE);
  }

  // The bench: a back wall and a seat in one piece that bulges in the middle and bends forward at its ends.
  const LONG = 8.9, PARTS = 36, line = a => 0.75 + 0.75 * Math.exp(-(((a - 1) / 1.5) ** 4)) + 0.9 * Math.max(0, (Math.abs(a) - 6.4) / 2.5) ** 2;
  // Outline from the back foot, up, over the seat and down again: metres to the front, metres up. Seen from its right end it runs so that its faces look out.
  const outline = [[0, 0], [0, 0.86], [0.17, 0.86], [0.23, 0.5], [0.8, 0.47], [0.8, 0.35], [0.36, 0.3], [0.36, 0]], shaft = i => -LONG + i * LONG * 2 / PARTS;
  for (let i = 0; i < PARTS; i++) {
    const a = shaft(i), c = shaft(i + 1), u = i % 6 / 6;
    outline.slice(1).forEach(([z1, y1], k) => { const [z0, y0] = outline[k]; mesh.quad([p(c, level + y0, line(c) + z0), p(a, level + y0, line(a) + z0), p(a, level + y1, line(a) + z1), p(c, level + y1, line(c) + z1)], 'concrete', CONCRETE.map(v => v * (k > 4 ? 0.6 : 1)), [u, 0, u + 1 / 6, 0.4]); });
  }
  for (const [a, turned] of [[-LONG, false], [LONG, true]]) for (const [z0, z1, y0, y1] of [[0, 0.2, 0, 0.86], [0.2, 0.8, 0.33, 0.49], [0.2, 0.36, 0, 0.33]]) {
    const z = line(a), end = [p(a, level + y0, z + z0), p(a, level + y0, z + z1), p(a, level + y1, z + z1), p(a, level + y1, z + z0)];
    mesh.quad(turned ? end.reverse() : end, 'concrete', CONCRETE);
  }
  // Two rails behind it, on posts.
  for (let a = -9; a <= 9.01; a += 1.5) box([a - 0.03, a + 0.03], [level, level + 1.12], [0.42, 0.48], STEEL, 'white', { skip: 'bottom' });
  for (const y of [0.62, 1.08]) box([-9, 9], [level + y, level + y + 0.05], [0.425, 0.475], STEEL);
  box([0.55, 1.5], [level, level + 1.55], [0.55, 1.05], [0.62, 0.65, 0.63], 'metal', { skip: 'bottom' });
  box([0.5, 1.55], [level + 1.55, level + 1.62], [0.5, 1.1], [0.5, 0.52, 0.5], 'metal');
  for (const [a, b] of [[-5.6, 3.1], [5.2, 4.6], [9.3, 4.4]]) putBin(mesh, p(a, level, b), p(1, 0, 0).sub(p(0, 0, 0)));
}

/** A round green bin with a domed lid. */
function putBin(mesh, foot, across) {
  const up = y => foot.clone().addScaledVector(UP, y);
  mesh.tube([up(0), up(0.82)], [0.27, 0.3], 10, 'white', BIN, across);
  mesh.tube([up(0.82), up(0.86), up(0.9), up(1.02), up(1.06)], [0.34, 0.35, 0.33, 0.2, 0.01], 10, 'white', BIN.map(v => v * 1.25), across);
}

/** Places along the edge of the yard below the helipad: from its drum to the building past the ramp. */
const PAD_SIDE = { from: 3, to: 49, bushes: 3.15, wall: 4.35 };
const isPadSide = (x, z) => YARD_EDGE.slice(PAD_SIDE.from, PAD_SIDE.to + 1).some(p => Math.hypot(p.x - x, p.z - z) < 0.8);

/** Along the road below the helipad, after the user's photo: clipped bushes, a wall of rubble with a white cap, and the guardhouse behind it. */
function buildHelipadRoadside(mesh, groundAt) {
  const edge = YARD_EDGE.slice(PAD_SIDE.from, PAD_SIDE.to + 1), place = ({ x, z, ox, oz }, out, y) => new Vector3(x + ox * out, y, z + oz * out);
  for (let i = 1, k = 0; i < edge.length - 2; i += 2, k++) { const p = place(edge[i], PAD_SIDE.bushes, 0); putBush(mesh, p.setY(groundAt(p.x, p.z) - 0.05), k % 9 === 0 ? 1.15 : 0.8 + (k * 3 % 4) * 0.05, k + 1); }

  const { wall } = PAD_SIDE, THICK = 0.4, crest = i => roadSurfaceHeightAt(edge[i].x, edge[i].z) + 1.75, first = 17;
  for (let i = first; i + 1 < edge.length; i++) {
    const a = edge[i], b = edge[i + 1], ya = crest(i), yb = crest(i + 1), deep = (p, out) => { const q = place(p, out, 0); return groundAt(q.x, q.z) - 0.4; }, u = i % 4 / 4;
    const face = (m, n, out, y0, y1, tile, color, part) => mesh.quad([place(m, out, y0(m)), place(n, out, y0(n)), place(n, out, y1(n)), place(m, out, y1(m))], tile, color, part);
    const high = p => p === a ? ya : yb, cap = p => high(p) + 0.14;
    // Seen from the road, b lies to the right of a.
    face(a, b, wall, p => deep(p, wall), high, 'rubble', WHITE, [u, 0, u + 0.25, 1]);
    face(b, a, wall + THICK, p => deep(p, wall + THICK), high, 'rubble', WHITE, [u, 0, u + 0.25, 1]);
    face(a, b, wall - 0.05, high, cap, 'white', PLASTER);
    face(b, a, wall + THICK + 0.05, high, cap, 'white', PLASTER);
    mesh.quad([place(a, wall - 0.05, cap(a)), place(b, wall - 0.05, cap(b)), place(b, wall + THICK + 0.05, cap(b)), place(a, wall + THICK + 0.05, cap(a))], 'white', PLASTER);
  }
  for (const [i, turned] of [[first, true], [edge.length - 1, false]]) {
    const p = edge[i], foot = groundAt(place(p, wall, 0).x, place(p, wall, 0).z) - 0.4, end = [place(p, wall, foot), place(p, wall + THICK, foot), place(p, wall + THICK, crest(i) + 0.14), place(p, wall, crest(i) + 0.14)];
    mesh.quad(turned ? end.reverse() : end, 'rubble', WHITE, [0, 0, 0.12, 1]);
  }

  // The guardhouse looks at the road.
  const { center: [x, z], long, deep } = HELIPAD_HOUSE, corners = [-1, 1].flatMap(a => [-1, 1].map(b => groundAt(x + U.x * a * long / 2 + V.x * b * deep / 2, z + U.z * a * long / 2 + V.z * b * deep / 2)));
  const frame = { origin: new Vector3(x, Math.max(...corners) + 0.05, z), x: U, z: V.clone().negate() }, low = Math.min(...corners) - frame.origin.y - 0.4, RED = [0.42, 0.012, 0.018], GLASS = [0.03, 0.045, 0.05];
  const box = (a, y, b, color, options) => mesh.box(frame, a, y, b, 'white', color, options);
  box([-long / 2, long / 2], [low, 2.75], [-deep / 2, deep / 2], PLASTER, { skip: 'bottom' });
  box([-long / 2 - 0.45, long / 2 + 0.45], [2.75, 3.2], [-deep / 2 - 0.45, deep / 2 + 0.45], RED);
  for (const [a, b, y0, y1] of [[-1.9, -0.6, 1, 2.1], [1.25, 2.1, 0.02, 2.1]]) for (const s of [-1, 1]) box([a, b], [y0, y1], s > 0 ? [deep / 2, deep / 2 + 0.03] : [-deep / 2 - 0.03, -deep / 2], y0 > 0.5 ? GLASS : [0.3, 0.31, 0.3]);
  for (const s of [-1, 1]) box(s > 0 ? [long / 2, long / 2 + 0.03] : [-long / 2 - 0.03, -long / 2], [1, 2.1], [-0.8, 0.8], GLASS);
}

/** Round the yard a hedge stands where the barrier is, but not in front of the porch. */
function buildHedges(mesh) {
  const isPorch = ({ x, z }) => { const du = (x - base.x) * U.x + (z - base.z) * U.z, dv = (x - base.x) * V.x + (z - base.z) * V.z; return dv < 0 && Math.abs(du - PORCH.u) < PORCH.wide / 2 + 0.5; };
  const { origin, across, front } = papanSuhuPlace(), middle = RAIL - HALF - 0.12 + 0.475;
  /** Low where the plaza and the wall below the helipad are to be seen. */
  const isLow = ({ x, z }) => isPadSide(x, z) || Math.abs((x - origin.x) * across.x + (z - origin.z) * across.z) < PLAZA.side && (x - origin.x) * front.x + (z - origin.z) * front.z > 0 && Math.hypot(x - origin.x, z - origin.z) < 18;
  const pieces = hedgeRuns().flatMap(run => run.reduce((list, p) => { if (isPorch(p)) list.push([]); else list.at(-1).push(p); return list; }, [[]])).filter(piece => piece.length > 2);
  pieces.forEach((piece, i) => putHedge(mesh, piece.map(p => ({ x: p.x + p.ox * middle, z: p.z + p.oz * middle, half: 0.5, high: isLow(p) ? 0.55 : 1.08 })), (x, z, t) => {
    const k = Math.min(piece.length - 2, Math.floor(t));
    return piece[k].y + (piece[k + 1].y - piece[k].y) * (t - k);
  }, { seed: i + 1 }));
}

/** Kerbs in yellow and black with a hedge on them. */
function buildIslands(mesh, solid) {
  const PIECE = 2;
  ISLANDS.forEach(({ line, half }, i) => putHedge(mesh, line.map(({ x, z }) => ({ x, z, half: half - 0.14, high: 0.95 })), (x, z) => roadSurfaceHeightAt(x, z), { low: -0.1, seed: i + 40 }));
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
      const from = i * length / count, to = (i + 1) * length / count;
      bar(mesh, from, to, half, -0.1, 0.18, 'tollKerb', WHITE, 'white', [0.3, 0.3, 0.28]);
      bar(solid, from, to, half, -0.3, 1.1, 'white', WHITE);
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
