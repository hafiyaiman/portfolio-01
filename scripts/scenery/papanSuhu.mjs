// The Papan Suhu and the open car park below it, after photos and a video of the real place: a wide screen in a grey box on black legs with the numbers on top, a plaza with a long bench at its foot,
// rows of white bays between hedges, planted gardens between the roads, slim lamps, the white porch of Highlands Hotel, and what stands along the road below the helipad. The food stalls seen from the air are left out: the street pictures do not have them.
// SuhuScreen.tsx draws the picture and the numbers. Everything here is painted from the toll's picture.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { outsideYard, YARD_EDGE, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { BAY, BAYS, BEDS, DIVIDER, FOOTPATH, GARDENS, GATE_ISLANDS, GATES, ISLANDS, outsideSolids, PARTING_LINE, PAVED_ISLAND, PLAZA, SCREEN, WALL_HALF, WALLS } from '../../components/game/environment/papanSuhu.ts';
import { halfAt, outsideOf, resortFrame, resortPlaces } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { nearestLoopPoint, papanSuhuPlace, ROAD_WIDTH, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { hedgeRuns, RAIL, YELLOW_PAINT } from '../climb/road.mjs';
import { putBush, putHedge } from './hedge.mjs';
import { HELIPAD, HELIPAD_HOUSE, HELIPAD_RAMP, HOTEL_TROUGHS, hotelFrontAt } from './resort.mjs';
import { Mesh, putTwinLamp, UP, WHITE } from './roadside.mjs';

const HALF = ROAD_WIDTH / 2, YELLOW = YELLOW_PAINT, PLASTER = [0.86, 0.85, 0.8], CLAY = [0.3, 0.075, 0.045];
/** Metres the paint lies above the asphalt. */
const LIFT = 0.03;
/** The porch of the hotel: its middle and width along the rows, and how far its front and back lie from the hedge of the car park. */

const base = yardAt(0, 0), along = yardAt(1, 0), over = yardAt(0, 1);
/** Ways along the rows and across them, towards the screen. */
const U = new Vector3(along.x - base.x, 0, along.z - base.z).normalize(), V = new Vector3(over.x - base.x, 0, over.z - base.z).normalize();
const ground = (x, z, y = 0) => new Vector3(x, roadSurfaceHeightAt(x, z) + y, z);
/** A place in metres along the rows and across them. */
const toYard = ({ x, z }) => [(x - base.x) * U.x + (z - base.z) * U.z, (x - base.x) * V.x + (z - base.z) * V.z];
const inYard = (u, v, y = 0) => { const { x, z } = yardAt(u, v); return ground(x, z, y); };

/** buildPapanSuhu(uv, groundAt) -> { drawn, solid, lamps }: what one sees, the boxes a car runs into, and the heads of the lamps. */
export function buildPapanSuhu(uv, groundAt) {
  const mesh = new Mesh(uv), solid = new Mesh(uv);
  buildScreen(mesh, groundAt);
  buildHelipadRoadside(mesh, groundAt);
  buildHedges(mesh);
  buildIslands(mesh, solid);
  buildGardens(mesh, solid);
  buildPavedIsland(mesh, solid);
  buildBeds(mesh, solid);
  buildWalls(mesh, solid, groundAt);
  buildMouth(mesh, solid, groundAt);
  buildGates(mesh, solid);
  putSigns(mesh);
  paintYard(mesh);
  buildTroughs(mesh);
  buildGrandFront(mesh, groundAt);
  buildBank(mesh, groundAt);
  putLamps(mesh);
  return { drawn: mesh.data(), solid: solid.data(), lamps: mesh.lamps };
}

const GALVANIZED = [0.62, 0.64, 0.65], DARK = [0.012, 0.013, 0.015], STEEL = [0.022, 0.023, 0.026], PANEL = [0.92, 0.97, 0.96], CONCRETE = [0.78, 0.77, 0.72], PAVING = [0.42, 0.31, 0.28], BIN = [0.005, 0.16, 0.085];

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

/** Places along the edge of the yard below the helipad: from the way up beside it to the building past its ramp. */
const PAD_SIDE = { from: 17, bushes: 3.15, wall: 4.35 };
/** Metres along the ramp of the landing pad from the middle of that, and metres to its middle. */
const onRamp = (x, z) => { const { center } = HELIPAD, { way } = HELIPAD_RAMP, dx = x - center[0], dz = z - center[1]; return [dx * way[0] + dz * way[1], Math.abs(dx * way[1] - dz * way[0])]; };
/** They end before the ramp. */
const PAD_EDGE = (() => {
  const past = YARD_EDGE.findIndex(({ x, z, ox, oz }, i) => i > PAD_SIDE.from && (onRamp(x + ox * PAD_SIDE.bushes, z + oz * PAD_SIDE.bushes)[1] < HELIPAD_RAMP.half + 1.1 || onRamp(x + ox * (PAD_SIDE.wall + 0.4), z + oz * (PAD_SIDE.wall + 0.4))[1] < HELIPAD_RAMP.half + 0.5));
  return YARD_EDGE.slice(PAD_SIDE.from, past);
})();
const isPadSide = (x, z) => PAD_EDGE.some(p => Math.hypot(p.x - x, p.z - z) < 0.8);

/** Along the road below the helipad, after the user's photo: clipped bushes, a wall of rubble with a white cap, and the guardhouse behind it. */
function buildHelipadRoadside(mesh, groundAt) {
  const edge = PAD_EDGE, place = ({ x, z, ox, oz }, out, y) => new Vector3(x + ox * out, y, z + oz * out);
  for (let i = 1, k = 0; i < edge.length - 2; i += 2, k++) { const p = place(edge[i], PAD_SIDE.bushes, 0); putBush(mesh, p.setY(groundAt(p.x, p.z) - 0.05), k % 9 === 0 ? 1.15 : 0.8 + (k * 3 % 4) * 0.05, k + 1); }

  const { wall } = PAD_SIDE, THICK = 0.4, crest = i => roadSurfaceHeightAt(edge[i].x, edge[i].z) + 1.75, first = 6;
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

  buildRampFoot(mesh, groundAt);

  // The guardhouse looks at the road.
  const { center: [x, z], long, deep } = HELIPAD_HOUSE, corners = [-1, 1].flatMap(a => [-1, 1].map(b => groundAt(x + U.x * a * long / 2 + V.x * b * deep / 2, z + U.z * a * long / 2 + V.z * b * deep / 2)));
  const frame = { origin: new Vector3(x, Math.max(...corners) + 0.05, z), x: U, z: V.clone().negate() }, low = Math.min(...corners) - frame.origin.y - 0.4, RED = [0.95, 0.025, 0.035], GLASS = [0.03, 0.045, 0.05];
  const box = (a, y, b, color, options) => mesh.box(frame, a, y, b, 'metal', color, options);
  mesh.box(frame, [-long / 2, long / 2], [low, 2.75], [-deep / 2, deep / 2], 'plaster', WHITE, { skip: 'bottom' });
  box([-long / 2 - 0.45, long / 2 + 0.45], [2.75, 3.2], [-deep / 2 - 0.45, deep / 2 + 0.45], RED);
  for (const [a, b, y0, y1] of [[-1.9, -0.6, 1, 2.1], [1.25, 2.1, 0.02, 2.1]]) for (const s of [-1, 1]) box([a, b], [y0, y1], s > 0 ? [deep / 2, deep / 2 + 0.03] : [-deep / 2 - 0.03, -deep / 2], y0 > 0.5 ? GLASS : [0.3, 0.31, 0.3]);
  for (const s of [-1, 1]) box(s > 0 ? [long / 2, long / 2 + 0.03] : [-long / 2 - 0.03, -long / 2], [1, 2.1], [-0.8, 0.8], GLASS);
}

/** The paving from the end of the ramp to the road, and a clipped hedge, a bin and a hydrant beside it. */
function buildRampFoot(mesh, groundAt) {
  const { center } = HELIPAD, { way: [wx, wz], half, to, apron } = HELIPAD_RAMP, PARTS = 4, place = (s, a) => ({ x: center[0] + wx * s - wz * a, z: center[1] + wz * s + wx * a }), from = to + apron - 0.1;
  const lines = Array.from({ length: PARTS + 1 }, (_, i) => {
    const a = half * (2 * i / PARTS - 1);
    let end = from;
    for (; end < from + 14; end += 0.05) { const { x, z } = place(end, a); if (outsideSideRoads(x, z) < 0.02) break; }
    const p = place(from, a), q = place(end, a), low = groundAt(p.x, p.z) + 0.035, high = roadSurfaceHeightAt(q.x, q.z) + 0.03;
    // It never dips below the land.
    return Array.from({ length: PARTS + 1 }, (_, k) => { const { x, z } = place(from + (end - from) * k / PARTS, a); return new Vector3(x, Math.max(low + (high - low) * k / PARTS, k < PARTS ? groundAt(x, z) + 0.03 : -Infinity), z); });
  });
  for (let i = 0; i < PARTS; i++) for (let k = 0; k < PARTS; k++) mesh.quad([lines[i][k], lines[i][k + 1], lines[i + 1][k + 1], lines[i + 1][k]].reverse(), 'tollSlab', [0.8, 0.79, 0.74], [i / PARTS, k / PARTS, (i + 1) / PARTS, (k + 1) / PARTS]);
  for (const line of [lines[0], lines[PARTS].toReversed()]) for (let k = 0; k < PARTS; k++) { const [a, b] = [line[k], line[k + 1]], down = p => p.clone().setY(Math.min(p.y, groundAt(p.x, p.z)) - 0.4); mesh.quad([down(a), down(b), b, a], 'concrete', CONCRETE); }
  for (const side of [-1, 1]) {
    const line = Array.from({ length: 8 }, (_, i) => place(31 + i * 1.5, side * (half + 0.75))).filter(({ x, z }) => outsideSideRoads(x, z) > 0.9);
    putHedge(mesh, line.map(p => ({ ...p, half: 0.45, high: 1.05 })), groundAt, { seed: 130 + side });
  }
  const bin = place(to - 0.6, -half - 0.8), hydrant = place(to + 0.8, half + 0.8), foot = ({ x, z }) => new Vector3(x, groundAt(x, z), z), RED = [0.75, 0.02, 0.02];
  putBin(mesh, foot(bin), U);
  const up = y => foot(hydrant).addScaledVector(UP, y);
  mesh.tube([up(-0.1), up(0.08), up(0.09), up(0.7), up(0.78), up(0.86)], [0.16, 0.16, 0.1, 0.1, 0.12, 0.01], 8, 'metal', RED, U);
  mesh.tube([up(0.55).addScaledVector(U, -0.2), up(0.55).addScaledVector(U, 0.2)], [0.05, 0.05], 6, 'metal', RED, UP);
}

/** Round the yard a hedge stands where the barrier is, but not in front of the hotel. */
function buildHedges(mesh) {
  const isPorch = ({ x, z }) => { const du = (x - base.x) * U.x + (z - base.z) * U.z, dv = (x - base.x) * V.x + (z - base.z) * V.z; return dv < -4 && du > 0 && du < 172; };
  const { origin, across, front } = papanSuhuPlace(), middle = RAIL - HALF - 0.12 + 0.475;
  /** Low where the plaza and the wall below the helipad are to be seen. */
  const isLow = ({ x, z }) => isPadSide(x, z) || Math.abs((x - origin.x) * across.x + (z - origin.z) * across.z) < PLAZA.side && (x - origin.x) * front.x + (z - origin.z) * front.z > 0 && Math.hypot(x - origin.x, z - origin.z) < 18;
  const pieces = hedgeRuns().flatMap(run => run.reduce((list, p) => { if (isPorch(p) || isGrandFront(p) || outsideSolids(p.x + p.ox * middle, p.z + p.oz * middle) < 0.7) list.push([]); else list.at(-1).push(p); return list; }, [[]])).filter(piece => piece.length > 2);
  pieces.forEach((piece, i) => putHedge(mesh, piece.map(p => ({ x: p.x + p.ox * middle, z: p.z + p.oz * middle, half: 0.5, high: isLow(p) ? 0.55 : 1.08 })), (x, z, t) => {
    const k = Math.min(piece.length - 2, Math.floor(t));
    return piece[k].y + (piece[k + 1].y - piece[k].y) * (t - k);
  }, { seed: i + 1 }));
}

/** Twice the area of an outline, positive when it runs from x to z. */
const areaOf = line => line.reduce((sum, b, i) => { const a = line.at(i - 1); return sum + a.x * b.z - b.x * a.z; }, 0);
/** The same outline, `inset` metres inside itself. It must run from x to z. */
const shrink = (line, inset) => line.map((p, i) => {
  const [m, n] = [[line.at(i - 1), p], [p, line[(i + 1) % line.length]]].map(([a, b]) => { const long = Math.hypot(b.x - a.x, b.z - a.z); return { x: -(b.z - a.z) / long, z: (b.x - a.x) / long }; }), share = inset / Math.max(0.4, 1 + m.x * n.x + m.z * n.z);
  return { x: p.x + (m.x + n.x) * share, z: p.z + (m.z + n.z) * share };
});
/** Both sides of a line as one outline. */
function widen(line, half) {
  const side = way => line.map((p, i) => {
    const [m, n] = [[line[i - 1] ?? p, line[i - 1] ? p : line[i + 1]], [line[i + 1] ? p : line[i - 1], line[i + 1] ?? p]].map(([a, b]) => { const long = Math.hypot(b.x - a.x, b.z - a.z); return { x: (b.z - a.z) / long, z: -(b.x - a.x) / long }; }), share = way * half / (1 + m.x * n.x + m.z * n.z);
    return { x: p.x + (m.x + n.x) * share, z: p.z + (m.z + n.z) * share };
  });
  return [...side(1), ...side(-1).reverse()];
}
const triangulate = line => ShapeUtils.triangulateShape(line.map(({ x, z }) => new Vector2(x, z)), []);
/** Covers the ground inside an outline with a tile that repeats. */
function putGround(mesh, outline, y, tile, color = WHITE, at = p => ground(p.x, p.z, y)) {
  const TILE = 2.4, xs = outline.map(p => p.x), zs = outline.map(p => p.z);
  const cut = (line, key, at, way) => line.flatMap((b, i) => {
    const a = line.at(i - 1), t = (at - a[key]) / (b[key] - a[key]), has = p => (p[key] - at) * way >= 0, meet = has(a) !== has(b) ? [{ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }] : [];
    return has(b) ? [...meet, b] : meet;
  });
  const { u0, v0, u1, v1 } = mesh.uv[tile];
  for (let x = Math.floor(Math.min(...xs) / TILE) * TILE; x < Math.max(...xs); x += TILE) for (let z = Math.floor(Math.min(...zs) / TILE) * TILE; z < Math.max(...zs); z += TILE) {
    const part = cut(cut(cut(cut(outline, 'x', x, 1), 'x', x + TILE, -1), 'z', z, 1), 'z', z + TILE, -1);
    if (part.length < 3 || Math.abs(areaOf(part)) < 1e-4) continue;
    for (const ids of triangulate(part)) {
      const [a, b, c] = ids.map(i => part[i]), points = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) > 0 ? [a, c, b] : [a, b, c];
      if (Math.abs(areaOf(points)) < 1e-5) continue;
      mesh.face(points.map(at), points.map(p => [u0 + (u1 - u0) * (p.x - x) / TILE, v0 + (v1 - v0) * (p.z - z) / TILE]), color);
    }
  }
}
/** A kerb in yellow and black round an area, but dark where `isPlain`, what covers that, and the block that stops a car there. `lift` keeps neighbours from flickering. */
function putKerb(mesh, solid, outline, lift = 0, tile = 'turf', kerb = 'tollKerb', color = WHITE, isPlain = () => false) {
  const PIECE = 2, HIGH = 0.18 + lift, line = areaOf(outline) > 0 ? outline : outline.toReversed(), inner = shrink(line, 0.16);
  line.forEach((a, i) => {
    const k = (i + 1) % line.length, b = line[k], count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / PIECE)), between = (p, q, t, y) => ground(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, y);
    for (let j = 0; j < count; j++) {
      const from = j / count, to = (j + 1) / count, part = [0, 0, Math.min(1, Math.hypot(b.x - a.x, b.z - a.z) / count / PIECE), 1];
      mesh.quad([between(a, b, to, -0.1), between(a, b, from, -0.1), between(a, b, from, HIGH), between(a, b, to, HIGH)], isPlain(a, b) ? 'concrete' : kerb, isPlain(a, b) ? [0.2, 0.2, 0.19] : kerb === 'concrete' ? [0.62, 0.61, 0.57] : WHITE, part);
      mesh.quad([between(a, b, to, HIGH), between(a, b, from, HIGH), between(inner[i], inner[k], from, HIGH), between(inner[i], inner[k], to, HIGH)], 'concrete', [0.62, 0.61, 0.57], part);
      solid.quad([between(a, b, to, -0.3), between(a, b, from, -0.3), between(a, b, from, 1.1), between(a, b, to, 1.1)], 'white', WHITE);
    }
  });
  putGround(mesh, inner, HIGH - 0.02, tile, color);
  for (const [a, b, c] of triangulate(line)) solid.face([a, c, b].map(i => ground(line[i].x, line[i].z, 1.1)), [[0, 0], [0, 0], [0, 0]]);
}

/** Places of the first hedge between which it goes round the west end of the car park. */
const WEST_END = [2, 9];

/** The two sides of a line, `by` metres towards the middle of the car park, or away from it when negative. */
function moved(line, by) {
  const middle = yardAt(6, 19), sides = widen(line, Math.abs(by)), n = line.length, one = sides.slice(0, n), other = sides.slice(n).reverse(), far = Math.floor(n / 2);
  return Math.hypot(one[far].x - middle.x, one[far].z - middle.z) < Math.hypot(line[far].x - middle.x, line[far].z - middle.z) === by > 0 ? one : other;
}
/** Slabs between two lines of as many places, just above the kerb between them. */
function putFootway(mesh, near, far) {
  for (let k = 1; k < near.length; k++) {
    const count = Math.max(1, Math.round(Math.hypot(near[k].x - near[k - 1].x, near[k].z - near[k - 1].z) / 1.2));
    for (let j = 0; j < count; j++) { const p = (line, t) => { const { x, z } = mixed(line[k - 1], line[k], t / count); return ground(x, z, 0.235); }, points = [p(near, j), p(near, j + 1), p(far, j + 1), p(far, j)]; mesh.quad(points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])).y < 0 ? points.toReversed() : points, 'tollSlab', [0.72, 0.7, 0.62], [j % 2 / 2, 0, j % 2 / 2 + 0.5, 0.5]); }
  }
}

/** Kerbs with a hedge on them. */
function buildIslands(mesh, solid) {
  ISLANDS.forEach(({ line, half }, i) => {
    const isWest = p => !i && line.slice(WEST_END[0], WEST_END[1] + 1).some(q => Math.hypot(p.x - q.x, p.z - q.z) < half * 1.3);
    // Plain beside the footways, along the road at the hotel too.
    const isSouth = (a, b) => { const [u, v] = toYard(mixed(a, b, 0.5)); return !i && u > 20 && v < 0.3 + u * 2.3 / 146.2; };
    putKerb(mesh, solid, widen(line, half), i % 4 * 0.004, 'turf', 'tollKerb', WHITE, (a, b) => isWest(a) && isWest(b) || isSouth(a, b));
    // Taller along the hotel, and round the west end taller still, on a wall of rubble.
    if (i) { putHedge(mesh, line.map(({ x, z }) => ({ x, z, half: half - 0.14, high: 0.95 })), roadSurfaceHeightAt, { low: -0.1, seed: i + 40 }); return; }
    const [first, last] = WEST_END, west = line.slice(first, last + 1), above = y => (x, z) => roadSurfaceHeightAt(x, z) + y;
    // The footpath breaks it, and beyond the garden at the corner a footway lies before it.
    const on = u => mixed(line[1], line[0], u / 146.2), south = [on(112), ...line.slice(1, first + 1)];
    for (const [own, wide] of [[[line[0], on(125.1)], half - 0.14], [[on(121.9), on(112)], half - 0.14], [moved(south, 0.46), 0.42]]) putHedge(mesh, own.map(({ x, z }) => ({ x, z, half: wide, high: 1.45 })), roadSurfaceHeightAt, { low: -0.1, seed: Math.round(own[0].x) });
    putFootway(mesh, moved(south, -(half - 0.12)), moved(south, 0.12));
    const wall = moved(west, 0.45);
    putWall(mesh, wall, 0.4);
    putHedge(mesh, wall.map(({ x, z }) => ({ x, z, half: 0.55, high: 1.7 })), above(0.86), { low: 0.05, seed: 60 });
    putFootway(mesh, moved(west, -(half - 0.12)), moved(west, 0.3));
    putHedge(mesh, line.slice(last).map(({ x, z }) => ({ x, z, half: half - 0.14, high: 0.95 })), roadSurfaceHeightAt, { low: -0.1, seed: 61 });
  });
}

const world = line => line.map(([u, v]) => yardAt(u, v));
/** The garden between the roads past Genting Grand: its paved walk beside the car park, and the wall along that. The numbers are metres along the rows and across them. */
const WALK = [[160.6, -7], [158.4, -2], [156.7, 6], [156.1, 14], [157.1, 23], [158.7, 32], [161.7, 44], [163.4, 51.4]];
/** Clipped hedges in the gardens: line, half their width, and height. */
const CLIPPED = [
  // Behind the wall, round the lawn, and along the road in front of Genting Grand.
  [[[162, -6], [159.7, -1.6], [158, 6], [157.4, 14], [158.4, 23], [160, 32], [163, 43.6]], 0.5, 1.15],
  [[[164.4, 9.6], [162.6, 16], [162.4, 23], [163.8, 31], [165.4, 37.4], [170.2, 36.6], [171, 28], [171.2, 17], [170.4, 9.4], [164.4, 9.6]], 0.4, 0.6],
  // The corner at the junction with the hotel's road, on both sides of the footpath.
  [[[116, -0.1], [119, -1.2], [121.3, -2.1]], 0.5, 1.1], [[[126, -4.2], [131, -6], [139.4, -8.7], [146, -9.4], [147.7, -7.6], [147, -3.6], [145.4, 0.2]], 0.6, 1.1],
  // The tip of the car park.
  [[[131, 76.4], [148, 76.4]], 0.5, 1], [[[132.4, 79.6], [134.6, 83.8], [136.4, 85.2], [139, 84.8], [144, 81]], 0.5, 1],
].map(([line, half, high]) => ({ line: world(line), half, high }));
/** Metres apart at which bushes stand between them, one number for each garden but the smallest, and how far from the kerb. */
const BUSHES = [0, 0, 2.5, 2.7], FROM_KERB = [0, 0, 1.2, 1.2];
/** The gardens beside the roads past Genting Grand have a footway behind their kerb and a dense low bed behind that: how wide the one is, and how high the other. */
const PATH_WIDE = 0.95, BED_HIGH = 0.95;

/** Gardens: kerb, lawn, clipped hedges, bushes, and in the largest a walk along a wall of rubble. */
function buildGardens(mesh, solid) {
  const onSoil = (x, z) => roadSurfaceHeightAt(x, z) + 0.14, toLine = (p, line) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); }));
  CLIPPED.forEach(({ line, half, high }, i) => putHedge(mesh, line.map(({ x, z }) => ({ x, z, half, high })), onSoil, { low: 0.05, seed: i + 70 }));
  const walk = world(WALK), lawn = CLIPPED[1].line;
  putWall(mesh, walk);
  GARDENS.forEach(({ outline }, g) => {
    putKerb(mesh, solid, outline, g * 0.003, 'turf', g < 2 || g === 3 ? 'concrete' : 'tollKerb');
    if (g < 2) { fillBed(mesh, outline, g, (p, r) => g === 0 && (isInside(lawn, p) || toLine(p, lawn) < r + 0.5 || toLine(p, walk) < r + 1.1 || isInside(walkway(outline, walk), p)) || CLIPPED.some(({ line, half }) => toLine(p, line) < half + r)); return; }
    // Room for one bush.
    if (!BUSHES[g]) { const { x, z } = yardAt(108.6, 34); putBush(mesh, ground(x, z, 0.1), 0.6, 89); return; }
    const vs = outline.map(p => (p.x - base.x) * V.x + (p.z - base.z) * V.z), us = outline.map(p => (p.x - base.x) * U.x + (p.z - base.z) * U.z), gap = BUSHES[g];
    for (let v = Math.min(...vs), row = 0; v < Math.max(...vs); v += gap * 0.87, row++) for (let u = Math.min(...us) + row % 2 * gap / 2, k = 0; u < Math.max(...us); u += gap, k++) {
      const p = yardAt(u + (row * 7 + k * 3) % 5 * 0.12 - 0.24, v + (row * 3 + k * 5) % 7 * 0.08 - 0.24), radius = 0.55 + (row * 5 + k * 3) % 4 * 0.12;
      if (outsideSolids(p.x, p.z) > -FROM_KERB[g] || !isInside(outline, p) || CLIPPED.some(({ line, half }) => toLine(p, line) < half + radius + 0.1)) continue;
      if (isInside(FOOTPATH, p) || toLine(p, [...FOOTPATH, FOOTPATH[0]]) < radius + 0.1) continue;
      putBush(mesh, ground(p.x, p.z, 0.1), radius, row * 31 + k + g * 200 + 90);
    }
  });
  // Slabs over the lawn's ground between the kerb and the wall.
  putGround(mesh, walkway(GARDENS[0].outline, walk), 0.185, 'tollSlab', [0.86, 0.83, 0.76]);
  putGround(mesh, areaOf(FOOTPATH) > 0 ? FOOTPATH : FOOTPATH.toReversed(), 0.235, 'tollSlab', [0.86, 0.83, 0.76]);
}
/** The footway round a garden, the low kerb behind it, and rows of low plants as close as one bed. `isKept` tells what stays free for a plant of some radius. */
function fillBed(mesh, outline, g, isKept) {
  const line = divided(areaOf(outline) > 0 ? outline : outline.toReversed()), depth = p => isInside(outline, p) ? -outsideSolids(p.x, p.z) : -1, near = shrink(line, 0.14), far = shrink(line, PATH_WIDE), HALF_ROW = 0.62;
  line.forEach((a, i) => {
    const k = (i + 1) % line.length;
    if (isKept(mixed(far[i], far[k], 0.5), 0)) return;
    const [p, q, m, n] = [near[k], near[i], far[i], far[k]];
    mesh.quad([[p, 0.2], [q, 0.2], [m, 0.235], [n, 0.235]].map(([{ x, z }, y]) => ground(x, z, y)), 'tollSlab', [0.72, 0.7, 0.62], [i % 2 / 2, 0, i % 2 / 2 + 0.5, 0.45]);
    // Its kerb looks at the footway.
    mesh.quad([ground(n.x, n.z, 0.15), ground(m.x, m.z, 0.15), ground(m.x, m.z, 0.32), ground(n.x, n.z, 0.32)], 'concrete', [0.3, 0.3, 0.28], [0, 0, 0.7, 0.15]);
  });
  const soil = (x, z) => roadSurfaceHeightAt(x, z) + 0.14, fits = p => depth(p) > PATH_WIDE + HALF_ROW - 0.05 && !isKept(p, HALF_ROW);
  let seed = 600 + g * 100;
  const row = places => { if (places.length > 2) putHedge(mesh, places.map(({ x, z }, i) => ({ x, z, half: HALF_ROW + 0.12, high: BED_HIGH * (0.8 + 0.2 * chance(seed, i >> 2)) })), soil, { low: 0.05, seed: seed++ }); };
  const runs = places => places.reduce((list, p) => { if (fits(p)) list.at(-1).push(p); else if (list.at(-1).length) list.push([]); return list; }, [[]]);
  // One row along its edge, and the others across the rest.
  const brim = shrink(line, PATH_WIDE + HALF_ROW), first = brim.findIndex(p => !fits(p)), ring = first < 0 ? [...brim, brim[0]] : [...brim.slice(first), ...brim.slice(0, first)];
  runs(ring).forEach(row);
  const [us, vs] = [0, 1].map(k => outline.map(p => toYard(p)[k]));
  for (let u = Math.min(...us) + 0.6; u < Math.max(...us); u += 1.15) runs(Array.from({ length: Math.ceil((Math.max(...vs) - Math.min(...vs)) / 0.7) }, (_, k) => yardAt(u + (chance(seed, k) - 0.5) * 0.3, Math.min(...vs) + k * 0.7)).map(p => depth(p) > PATH_WIDE + HALF_ROW * 2.2 ? p : { x: 0, z: 0 })).forEach(row);
}
const isInside = (outline, { x, z }) => outline.reduce((inside, b, i) => { const a = outline.at(i - 1); return (b.z > z) !== (a.z > z) && x < (a.x - b.x) * (z - b.z) / (a.z - b.z) + b.x ? !inside : inside; }, false);
/** The ground between the wall and the kerb beside the car park. */
function walkway(outline, walk) {
  const line = areaOf(outline) > 0 ? outline : outline.toReversed(), inner = shrink(line, 0.16), nearest = p => inner.reduce((best, q, i) => Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(inner[best].x - p.x, inner[best].z - p.z) ? i : best, 0), from = nearest(walk[0]), to = nearest(walk.at(-1));
  const run = (a, b) => { const list = []; for (let i = a; ; i = (i + 1) % inner.length) { list.push(inner[i]); if (i === b) return list; } }, one = run(from, to), other = run(to, from);
  return one.length < other.length ? [...one, ...walk.toReversed()] : [...other, ...walk];
}
/** A waist-high wall of rubble with a white cap. */
function putWall(mesh, line, THICK = 0.4) {
  const HIGH = 0.8, inner = widen(line, THICK / 2), cap = widen(line, THICK / 2 + 0.05);
  const round = (outline, low, high, tile, color) => {
    const own = areaOf(outline) > 0 ? outline : outline.toReversed();
    own.forEach((a, i) => { const b = own[(i + 1) % own.length], long = Math.hypot(b.x - a.x, b.z - a.z), count = Math.max(1, Math.round(long / 2)), p = (t, y) => ground(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, y); for (let j = 0; j < count; j++) mesh.quad([p((j + 1) / count, low), p(j / count, low), p(j / count, high), p((j + 1) / count, high)], tile, color, [0, 0, Math.min(1, long / count / 2), 1]); });
    return own;
  };
  round(inner, 0.1, HIGH, 'rubble', WHITE);
  putGround(mesh, round(cap, HIGH, HIGH + 0.12, 'concrete', PLASTER), HIGH + 0.12, 'concrete', PLASTER);
}

/** The paved island before the hotel: a hedge in three steps in a kerb of its own, and a slim post. */
function buildPavedIsland(mesh, solid) {
  putKerb(mesh, solid, PAVED_ISLAND, 0.006, 'tollSlab', 'concrete', [0.8, 0.79, 0.75]);
  const line = areaOf(PAVED_ISLAND) > 0 ? PAVED_ISLAND : PAVED_ISLAND.toReversed(), m = middleOf(line), sized = k => line.map(p => mixed(m, p, k)), bed = sized(0.62);
  // Its kerb of concrete, filled with soil.
  putRing(mesh, bed, () => 0.1, () => 0.42, 'concrete', CONCRETE);
  putGround(mesh, bed, 0.42, 'concrete', CONCRETE);
  // Each step is a clipped hedge whose top the next one stands on.
  for (const [k, low, high] of [[0.55, 0.38, 0.74], [0.4, 0.7, 1.1], [0.25, 1.06, 1.46]]) {
    const step = sized(k), top = shrink(step, 0.08);
    putRing(mesh, step, () => low, () => high - 0.05, 'leaves', LEAFY, 0.7);
    const edge = p => ground(p.x, p.z, high - 0.05), brow = p => ground(p.x, p.z, high);
    step.forEach((a, i) => { const j = (i + 1) % step.length, b = step[j]; mesh.quad([edge(b), edge(a), brow(top[i]), brow(top[j])], 'leaves', LEAFY.map(v => Math.min(1, v * 1.2)), [0, 0, 0.5, 0.1]); });
    putGround(mesh, top, high, 'leaves', LEAFY.map(v => Math.min(1, v * 1.25)));
  }
  const foot = ground(m.x, m.z), up = y => foot.clone().addScaledVector(UP, y), frame = { origin: foot, x: U, z: V };
  mesh.box(frame, [-0.09, 0.09], [1.3, 4.6], [-0.09, 0.09], 'timber', [1, 0.9, 0.8], { skip: 'bottom' });
  mesh.box(frame, [-0.3, 0.3], [2.1, 2.55], [0.1, 0.24], 'metal', [0.8, 0.8, 0.76]);
  mesh.tube([up(3.9), up(3.95).addScaledVector(U, 0.7)], [0.03, 0.03], 5, 'metal', STEEL, V);
}
const LEAFY = [0.72, 0.8, 0.62], DEEP_GREEN = [0.5, 0.62, 0.5], ROCK = [0.9, 0.88, 0.82], MOSSY = [0.55, 0.57, 0.42], SOIL = [0.62, 0.42, 0.24];
const middleOf = line => line.reduce((sum, p) => ({ x: sum.x + p.x / line.length, z: sum.z + p.z / line.length }), { x: 0, z: 0 });
/** Upright faces round an area, that look away from it, between two heights over the asphalt beside it. A tile covers `tall` metres. */
function putRing(mesh, outline, low, high, tile, color, tall = 1) {
  const line = areaOf(outline) > 0 ? outline : outline.toReversed();
  let past = 0;
  line.forEach((a, i) => { past = putFace(mesh, line[(i + 1) % line.length], a, low, high, tile, color, tall, past); });
}
/** One of those faces, from `a` to `b` as seen from before it, with `past` metres of the wall to its right. Tiles are two metres long and hang from the top, so that they go on from face to face. Returns the metres past it. */
function putFace(mesh, a, b, low, high, tile, color, tall = 1, past = 0) {
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  if (long < 1e-3) return past;
  const cuts = [past];
  for (let d = Math.floor(past / 2 + 1e-6) * 2 + 2; d < past + long - 1e-3; d += 2) cuts.push(d);
  cuts.push(past + long);
  for (let c = 1; c < cuts.length; c++) {
    const [d0, d1] = [cuts[c - 1], cuts[c]], left = mixed(b, a, (d1 - past) / long), right = mixed(b, a, (d0 - past) / long), top = [left, right].map(high), foot = [left, right].map(low), base = Math.floor(d0 / 2 + 1e-6) * 2, rows = Math.max(1, Math.ceil(Math.max(top[0] - foot[0], top[1] - foot[1]) / tall - 0.05));
    for (let r = 0; r < rows; r++) {
      const y = (k, n) => Math.max(foot[k], n === rows ? foot[k] : top[k] - n * tall), deep = Math.max(y(0, r) - y(0, r + 1), y(1, r) - y(1, r + 1));
      if (deep > 1e-3) mesh.quad([ground(left.x, left.z, y(0, r + 1)), ground(right.x, right.z, y(1, r + 1)), ground(right.x, right.z, y(1, r)), ground(left.x, left.z, y(0, r))], tile, color, [1 - (d1 - base) / 2, Math.max(0, 1 - deep / tall), 1 - (d0 - base) / 2, 1]);
    }
  }
  return past + long;
}

/** Metres a bed rises above the lanes at its edge, and how steeply it falls from the higher one. */
const CREST = 0.5, FALL = 0.5;
/** Heights over the asphalt of a bed: as high as its higher lane there, and falling to the lower one, whose wall holds the rest. */
function bedHeights({ outline, back }) {
  const level = outline.map(p => roadSurfaceHeightAt(p.x, p.z)), known = new Map();
  return ({ x, z }) => {
    const key = `${x},${z}`;
    if (known.has(key)) return known.get(key);
    let best = 0.25;
    outline.forEach((b, i) => {
      // Where it runs out into the land no lane holds it up.
      if (!i && back) return;
      const k = (i || outline.length) - 1, a = outline[k], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.max(best, level[k] + (level[i] - level[k]) * t + CREST - FALL * Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - roadSurfaceHeightAt(x, z));
    });
    known.set(key, best);
    return best;
  };
}
/** An area whose edges are at most two metres long. */
const divided = line => line.flatMap((a, i) => { const b = line[(i + 1) % line.length], count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2) || 1; return Array.from({ length: count }, (_, k) => mixed(a, b, k / count)); });
const laneAt = ({ x, z }) => resortPlaces(x, z).reduce((best, place) => outsideOf(place) < outsideOf(best) ? place : best);
/** A steady 0-1 value. */
const chance = (i, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7 + 17) * 43758.5453; return v - Math.floor(v); };

/** The planted beds between the lanes of the hill, after the photos from the way up. */
function buildBeds(mesh, solid) {
  const [lilies, conifers, bank] = BEDS.map(bed => {
    const high = bedHeights(bed), line = divided(areaOf(bed.outline) > 0 ? bed.outline : bed.outline.toReversed()), inner = shrink(line, 0.24), soil = p => high(p) - 0.07, on = (p, y = 0) => ground(p.x, p.z, soil(p) + y);
    const corner = onRoad('up', 144.5, -halfAt('up', 144.5, -1)), hill = onRoad('hill', 107.8, -halfAt('hill', 107.8, -1));
    /** At its upper end a thick block of concrete in yellow, at its lower end a kerb in black and yellow; else concrete beside the top of the way up and rubble below. */
    const look = p => bed.name === 'lilies' && Math.hypot(p.x - corner.x, p.z - corner.z) < 5.5 ? ['concrete', PAINTED, PAINTED] : bed.name === 'bank' && Math.hypot(p.x - hill.x, p.z - hill.z) < 8 ? ['tollKerb', WHITE, CONCRETE] : bed.name === 'lilies' && laneAt(p).name === 'up' && laneAt(p).s > 126 ? ['concrete', MOSSY.map(v => v * 1.3), MOSSY.map(v => v * 1.5)] : ['rubble', ROCK, MOSSY.map(v => v * 1.2)];
    let past = 0;
    line.forEach((a, i) => {
      const k = (i + 1) % line.length, b = line[k], [tile, color, cap] = look(mixed(a, b, 0.5));
      past = putFace(mesh, b, a, () => -0.3, high, tile, color, tile === 'tollKerb' ? 0.8 : 1, past);
      const up = p => ground(p.x, p.z, high(p)), rim = q => ground(q.x, q.z, high(q) + 0.015);
      mesh.quad([up(b), up(a), rim(inner[i]), rim(inner[k])], 'concrete', cap, [0, 0, 0.7, 0.2]);
      mesh.quad([on(inner[i], -0.05), on(inner[k], -0.05), rim(inner[k]), rim(inner[i])], 'concrete', cap, [0, 0, 0.7, 0.1]);
      const foot = [b, a].map(q => ground(q.x, q.z, -0.3)), brow = [a, b].map(q => ground(q.x, q.z, Math.max(1.1, high(q) + 0.4)));
      // Where it runs from one lane's height to the other's, the face covers both.
      if (Math.abs(foot[0].y - foot[1].y) > 1) { const low = Math.min(...foot.map(q => q.y)), top = Math.max(...brow.map(q => q.y)); foot.forEach(q => q.setY(low)); brow.forEach(q => q.setY(top)); }
      solid.quad([...foot, ...brow], 'white', WHITE);
    });
    for (const [a, b, c] of triangulate(line)) solid.face([a, c, b].map(i => ground(line[i].x, line[i].z, Math.max(1.1, high(line[i]) + 0.4))), [[0, 0], [0, 0], [0, 0]]);
    putGround(mesh, inner, 0, bed.name === 'lilies' ? 'granite' : 'turf', bed.name === 'lilies' ? SOIL : WHITE, p => on(p));
    return { ...bed, line, on };
  });
  // Outside the bend at the top two steel rails one above the other stand in the bed, along the car park.
  const rail = line => line.slice(1).forEach((b, i) => {
    const a = line[i], from = lilies.on(a), to = lilies.on(b), z = new Vector3(a.ox + b.ox, 0, a.oz + b.oz).normalize(), long = from.distanceTo(to), own = { origin: from.clone().add(to).multiplyScalar(0.5), x: new Vector3().crossVectors(UP, z), z };
    if (own.x.dot(to.clone().sub(from)) < 0) own.x.negate(), own.z.negate();
    const half = long / 2 + 0.02;
    for (const y of [0.3, 0.62]) { mesh.box(own, [-half, half], [y, y + 0.26], [-0.03, 0.03], 'metal', GALVANIZED); mesh.box(own, [-half, half], [y + 0.09, y + 0.17], [-0.05, 0.05], 'metal', GALVANIZED.map(v => v * 0.6)); }
    if (i % 2 === 0) mesh.box({ ...own, origin: from }, [-0.05, 0.05], [-0.2, 0.92], [-0.1, 0.1], 'metal', GALVANIZED.map(v => v * 0.75));
  });
  rail(YARD_EDGE.filter(({ x, z }) => x > 788.5 && x < 802.5 && z < -1595).map(p => ({ ...p, x: p.x + p.ox * 1.15, z: p.z + p.oz * 1.15 })).filter(p => isInside(lilies.outline, p) && -outsideSolids(p.x, p.z) > 0.35));
  const depth = p => -outsideSolids(p.x, p.z), beside = (road, side, s, inset) => onRoad(road, s, side * (halfAt(road, s, side) + 0.42 + inset));
  /** The place half way across a bed from a place on a lane, and how wide it is there. */
  const acrossBed = (outline, road, side, s) => { let wide = 0; while (wide < 16 && isInside(outline, beside(road, side, s, wide + 0.3))) wide += 0.3; return { wide, ...beside(road, side, s, wide / 2) }; };

  // Lilies all over the first, low red plants along the way down, and a row of round bushes where it is widest.
  const bushes = [];
  for (let s = 16; s < 33; s += 2.1) { const p = beside('down', -1, s, 1.75); if (isInside(lilies.outline, p) && depth(p) > 1.1) bushes.push(p); }
  bushes.forEach((p, i) => putBush(mesh, lilies.on(p, -0.05), 0.72 + i % 3 * 0.06, 300 + i));
  for (let s = 14; s < 46; s += 0.42) for (const inset of [0.5, 0.85]) {
    const p = beside('down', -1, s + inset * 0.4, inset + chance(s, inset) * 0.12);
    if (isInside(lilies.outline, p) && depth(p) > 0.36 && laneAt(p).name === 'down') putTuft(mesh, lilies.on(p), 0.3, Math.round(s * 100 + inset * 10), RED_LEAF, 4);
  }
  const xs = lilies.outline.map(p => p.x), zs = lilies.outline.map(p => p.z), GAP = 0.66;
  for (let x = Math.min(...xs), i = 0; x < Math.max(...xs); x += GAP, i++) for (let z = Math.min(...zs), k = 0; z < Math.max(...zs); z += GAP, k++) {
    const seed = i * 131 + k, p = { x: x + (chance(seed) - 0.5) * 0.7, z: z + (chance(seed, 1) - 0.5) * 0.7 };
    if (!isInside(lilies.outline, p) || depth(p) < 0.36 || laneAt(p).name === 'down' && laneAt(p).s < 46.5 && depth(p) < 1.15 && depth(beside('down', -1, laneAt(p).s, 0.9)) > 0.6 || bushes.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 0.95)) continue;
    // Beside a wall they are smaller, so that no leaf hangs over the lane.
    putTuft(mesh, lilies.on(p), Math.min(0.46 + chance(seed, 2) * 0.16, (depth(p) + 0.24) / 1.2), seed, STRAP, 5);
    if (chance(seed, 3) < 0.05) putFlower(mesh, lilies.on(p), 0.56 + chance(seed, 4) * 0.16, seed);
  }
  const lamp = beside('up', -1, 112, 0.42), { rx, rz, tx, tz } = resortFrame('up', 112);
  putTwinLamp(mesh, lilies.on(lamp), new Vector3(rx, 0, rz), new Vector3(tx, 0, tz), [1]);

  // Inside the hairpin a clipped hedge on the wall, and tall dark conifers in a row on the grass.
  const run = (road, side, from, to, inset) => { const count = Math.ceil((to - from) / 1.4); return Array.from({ length: count + 1 }, (_, i) => beside(road, side, from + (to - from) * i / count, inset)); };
  putHedge(mesh, run('down', 1, 24.5, 37, 0.62).map(p => ({ ...p, half: 0.42, high: 0.85 })), (x, z) => conifers.on({ x, z }).y, { low: 0.1, seed: 210 });
  for (let s = 25, i = 0; s < 46; s += 2.5, i++) { const p = acrossBed(conifers.outline, 'down', 1, s); if (p.wide > 2.2) putConifer(mesh, conifers.on(p, -0.1), 3.6 + chance(i, 5) * 2.4, i + 400, 0.24); }
  for (let s = 26, i = 0; s < 40; s += 3.6, i++) { const p = beside('down', 1, s, 1.9); if (depth(p) > 1.2) putBush(mesh, conifers.on(p, -0.05), 0.6 + i % 2 * 0.12, 320 + i); }

  // Small trees and bushes on the bank, and a low hedge behind the kerb where the ways part.
  for (let s = 9, i = 0; s < 56; s += 2.7, i++) {
    const p = acrossBed(bank.outline, 'up', -1, s);
    if (p.wide < 2) continue;
    if (i % 3 === 1) putStandard(mesh, bank.on(p, -0.1), 2.5 + chance(i, 6) * 0.7, 0.95, 340 + i);
    else putBush(mesh, bank.on(p, -0.05), Math.min(0.85, p.wide / 2 - 0.5), 340 + i);
    if (p.wide > 5) for (const t of [0.24, 0.78]) putBush(mesh, bank.on(beside('up', -1, s + 1.2, p.wide * t), -0.05), 0.55 + chance(i, t) * 0.2, 370 + i * 2 + (t > 0.5 ? 1 : 0));
  }
  const m = beside('hill', -1, 107.8, 1.4), side = [m, beside('up', -1, 8.5, 0.85)];
  if (depth(m) > 0.7) putHedge(mesh, side.map(p => ({ ...p, half: 0.45, high: 0.75 })), (x, z) => bank.on({ x, z }).y, { low: 0.1, seed: 211 });
}
const PAINTED = [0.95, 0.55, 0.03], RED_LEAF = [0.9, 0.05, 0.17], STRAP = [1, 1, 0.72];
/** A place `aside` metres from the middle of a small road, towards the hand of `rx`, `rz`. */
const onRoad = (road, s, aside = 0) => { const { x, z, rx, rz } = resortFrame(road, s); return { x: x + rx * aside, z: z + rz * aside }; };

/** A plant of long bent leaves. */
function putTuft(mesh, foot, high, seed, color, leaves) {
  const tile = color === RED_LEAF ? 'back' : 'turf', { u0, v0, u1, v1 } = mesh.uv[tile];
  for (let i = 0; i < leaves; i++) {
    const turn = (i + chance(seed, i)) / leaves * Math.PI * 2, out = new Vector3(Math.cos(turn), 0, Math.sin(turn)), aside = new Vector3(-out.z, 0, out.x), wide = color === RED_LEAF ? 0.075 : 0.032, reach = high * (0.75 + chance(seed, i + 9) * 0.45);
    const at = (o, y, w) => foot.clone().addScaledVector(out, o * reach).addScaledVector(UP, y * high).addScaledVector(aside, w * wide), shade = color.map(v => v * (0.72 + chance(seed, i + 20) * 0.28));
    const a = at(0.05, 0, -1), b = at(0.05, 0, 1), c = at(0.45, 0.85, 1), d = at(0.45, 0.85, -1), tip = at(1, 0.62, 0), u = u0 + (u1 - u0) * chance(seed, i + 30) * 0.8, v = v0 + (v1 - v0) * 0.1, uvs = [[u, v], [u + (u1 - u0) * 0.15, v], [u + (u1 - u0) * 0.15, v + (v1 - v0) * 0.6], [u, v + (v1 - v0) * 0.6]];
    // Seen from both sides, and lit from above on either.
    for (const [points, n] of [[[a, b, c, d], 4], [[d, c, b, a], 4], [[d, c, tip], 3], [[tip, c, d], 3]]) mesh.face(points, uvs.slice(0, n), n === 3 ? shade : points.map(p => p === a || p === b ? shade.map(w => w * 0.5) : shade), points.map(() => UP));
  }
}
/** A violet flower on a thin stem: narrow petals that rise from its middle, crossed so that it shows from every side. */
function putFlower(mesh, foot, high, seed) {
  const up = y => foot.clone().addScaledVector(UP, y), PETALS = 5, LONG = 0.055, { u0, v0, u1, v1 } = mesh.uv.back;
  mesh.tube([up(0.1), up(high)], [0.007, 0.005], 3, 'turf', STRAP, U);
  for (let i = 0; i < PETALS; i++) {
    const turn = (i / PETALS + chance(seed, 41)) * Math.PI * 2, out = new Vector3(Math.cos(turn), 0, Math.sin(turn)), aside = new Vector3(-out.z, 0, out.x), color = [0.62, 0.3, 1].map(v => v * (0.8 + chance(seed, i + 42) * 0.2));
    const points = [up(high - 0.01), up(high + LONG * 0.45).addScaledVector(out, LONG * 0.55).addScaledVector(aside, LONG * 0.24), up(high + LONG * 0.8).addScaledVector(out, LONG), up(high + LONG * 0.45).addScaledVector(out, LONG * 0.55).addScaledVector(aside, -LONG * 0.24)];
    for (const side of [points, points.toReversed()]) mesh.face(side, [[0.4, 0.4], [0.5, 0.5], [0.45, 0.6], [0.4, 0.5]].map(([u, v]) => [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v]), color, side.map(() => UP));
  }
}
/** A conifer in tiers. */
function putConifer(mesh, foot, high, seed, slim = 0.3) {
  const up = y => foot.clone().addScaledVector(UP, y), TIERS = 6, low = high * 0.13;
  mesh.tube([up(-0.3), up(low + 0.4)], [0.11, 0.08], 5, 'timber', [1, 0.85, 0.7], U);
  for (let i = 0; i < TIERS; i++) {
    const t = i / TIERS, y = low + (high - low) * t, wide = high * slim * (1 - t) ** 0.8 * (0.88 + chance(seed, i) * 0.24), tall = (high - low) / TIERS * 1.75, lean = up(y).addScaledVector(U, (chance(seed, i + 7) - 0.5) * 0.22).addScaledVector(V, (chance(seed, i + 14) - 0.5) * 0.22), shade = DEEP_GREEN.map(v => v * (0.75 + 0.4 * t + chance(seed, i + 21) * 0.15));
    mesh.tube([lean.clone().addScaledVector(UP, tall * 0.12), lean, lean.clone().addScaledVector(UP, tall * 0.45), up(Math.min(high, y + tall))], [0.05, wide, wide * 0.62, 0.02], 7, 'leaves', shade, U);
  }
}
/** A small tree clipped to a ball on its stem. */
function putStandard(mesh, foot, high, radius, seed) {
  mesh.tube([foot.clone().addScaledVector(UP, -0.2), foot.clone().addScaledVector(UP, high - radius)], [0.07, 0.05], 5, 'timber', [1, 0.85, 0.7], U);
  putBush(mesh, foot.clone().addScaledVector(UP, high - radius * 1.5), radius, seed);
}

/** A low palm: a scarred stem and arching fronds with rows of narrow leaflets on either side. */
function putPalm(mesh, foot, high, seed) {
  const FRONDS = 26, PAIRS = 9, lean = chance(seed, 90) * Math.PI * 2, bend = 0.12 + chance(seed, 91) * 0.16, { u0, v0, u1, v1 } = mesh.uv.turf, top = foot.clone().addScaledVector(UP, high).add(new Vector3(Math.cos(lean) * bend * high, 0, Math.sin(lean) * bend * high));
  mesh.tube([foot.clone().addScaledVector(UP, -0.3), foot.clone().lerp(top, 0.3).addScaledVector(UP, high * 0.12), foot.clone().lerp(top, 0.65).addScaledVector(UP, high * 0.06), top.clone().addScaledVector(UP, 0.12)], [0.12, 0.085, 0.08, 0.1], 7, 'concrete', [0.42, 0.34, 0.27], U);
  for (let i = 0; i < FRONDS; i++) {
    const turn = (i + chance(seed, i) * 0.7) / FRONDS * Math.PI * 2 * 3, out = new Vector3(Math.cos(turn), 0, Math.sin(turn)), aside = new Vector3(-out.z, 0, out.x), rise = 1 - i / FRONDS, long = 1.35 + chance(seed, i + 20) * 0.35;
    const on = t => top.clone().addScaledVector(out, long * t * (0.55 + 0.45 * (1 - rise))).addScaledVector(UP, long * ((0.25 + rise * 0.95) * t - (0.75 + 0.25 * rise) * t * t)), shade = [0.8, 0.98, 0.66].map(v => v * (0.55 + 0.28 * rise + chance(seed, i + 40) * 0.17));
    mesh.tube([on(0), on(0.4), on(0.75), on(1)], [0.022, 0.016, 0.01, 0.004], 3, 'turf', shade, aside);
    for (let k = 1; k <= PAIRS; k++) for (const side of [-1, 1]) {
      const t = 0.12 + 0.86 * k / PAIRS, a = on(t - 0.05), b = on(t + 0.03), wide = 0.42 * Math.sin(Math.PI * (0.18 + 0.78 * t)), tip = on(Math.min(1.08, t + 0.16)).addScaledVector(aside, side * wide).addScaledVector(UP, -wide * 0.3);
      const u = u0 + (u1 - u0) * chance(seed, i * 20 + k) * 0.8, v = v0 + (v1 - v0) * 0.2, uvs = [[u, v], [u + (u1 - u0) * 0.08, v], [u, v + (v1 - v0) * 0.4]];
      for (const face of [[a, b, tip], [b, a, tip]]) mesh.face(face, uvs, face.map(p => p === tip ? shade : shade.map(w => w * 0.62)), face.map(() => UP));
    }
  }
}

/** Where the hill meets the main road, after the user's photo: a hedge in a dark kerb between the ways in and out with a yellow block and a sign at its end, and palms over low plants in the garden beside the main road. */
function buildMouth(mesh, solid, groundAt) {
  putKerb(mesh, solid, DIVIDER, 0.004, 'turf', 'concrete', WHITE, () => true);
  const line = [...PARTING_LINE.slice(5, 23), mixed(PARTING_LINE[22], PARTING_LINE[23], 0.3)], end = PARTING_LINE[23], before = PARTING_LINE[22], look = new Vector3(end.x - before.x, 0, end.z - before.z).normalize(), side = UP.clone().cross(look);
  putHedge(mesh, line.map(({ x, z }) => ({ x, z, half: 0.4, high: 0.62 })), roadSurfaceHeightAt, { low: -0.1, seed: 260 });
  const at = mixed(before, end, 0.7), own = { origin: ground(at.x, at.z), x: side, z: look };
  mesh.box(own, [-0.34, 0.34], [0.1, 0.66], [-0.26, 0.26], 'concrete', PAINTED);
  const p = (a, y, o) => own.origin.clone().addScaledVector(side, a).addScaledVector(UP, y).addScaledVector(look, o);
  putPost(mesh, p(0, 0.2, -0.42), 2.9);
  /** Pieces of a plate as seen from its front, with a grey back. */
  const board = (corners, o, tile, color, way = 1) => { const points = corners.map(([a, y]) => p(a * way, y, o)); mesh.quad(points, tile, color); };
  const R = 0.36, Y = 1.35, N = 8, FACE = -0.33, disc = Array.from({ length: N }, (_, i) => { const [low, high] = [i, i + 1].map(k => -Math.cos(k / N * Math.PI) * R), [a, b] = [low, high].map(y => Math.sqrt(Math.max(1e-4, R * R - y * y))); return [[-a, Y + low], [a, Y + low], [b, Y + high], [-b, Y + high]]; });
  for (const piece of disc) { board(piece, FACE, 'metal', [0.02, 0.1, 0.42]); board(piece, FACE - 0.02, 'back', WHITE, -1); }
  // Its arrow points down to the left, where one drives.
  const c = Math.SQRT1_2, arrow = list => list.map(([ahead, a]) => [-c * ahead + c * a, Y - c * ahead - c * a]);
  board(arrow([[-0.25, -0.045], [-0.25, 0.045], [0.06, 0.045], [0.06, -0.045]]).toReversed(), FACE + 0.008, 'metal', [0.95, 0.95, 0.95]);
  board(arrow([[0.04, -0.13], [0.04, 0.13], [0.27, 0.001], [0.27, -0.001]]).toReversed(), FACE + 0.008, 'metal', [0.95, 0.95, 0.95]);
  // The diamond above it looks up the hill.
  const diamond = [[0, 2.02], [0.42, 2.44], [0, 2.86], [-0.42, 2.44]];
  board(diamond, FACE - 0.16, 'back', WHITE); board(diamond, FACE - 0.18, 'metal', PAINTED, -1);

  const away = (x, z) => Math.min(outsideSideRoads(x, z), nearestLoopPoint(x, z).away - HALF), isGarden = (x, z) => { const place = resortPlaces(x, z).find(q => q.name === 'rampIn'); return place && place.side > 0 && place.s > 66 && place.s < 104 && outsideOf(place) < 11 && away(x, z) > 0.4 && outsideOf(place) + nearestLoopPoint(x, z).away - HALF > 2.4; };
  const level = (x, z) => { const near = resortPlaces(x, z).find(q => q.name === 'rampIn'), out = outsideOf(near), edge = onRoad('rampIn', near.s, halfAt('rampIn', near.s, 1)); return Math.max(groundAt(x, z), roadSurfaceHeightAt(edge.x, edge.z) - 0.1 - out * 0.12, away(x, z) < 1.9 ? roadSurfaceHeightAt(x, z) + 0.16 : -Infinity); }, foot = (x, z) => new Vector3(x, level(x, z), z);
  const palms = [];
  for (let s = 72.5, i = 0; s < 90; s += 3.6, i++) for (const inset of [1.7, 4.4]) {
    const q = onRoad('rampIn', s + (inset > 2 ? 1.8 : 0), halfAt('rampIn', s, 1) + inset + chance(i, inset) * 0.5);
    if (isGarden(q.x, q.z) && away(q.x, q.z) > 1.1) { palms.push(q); putPalm(mesh, foot(q.x, q.z), 1.5 + chance(i, inset + 1) * 0.8, 800 + palms.length); }
  }
  // Dark leaves close over the ground right up to the kerb.
  const BED = 0.8;
  for (let i = 0; i * BED < 34; i++) for (let k = 0; k * BED < 46; k++) {
    const corners = [[0, 1], [1, 1], [1, 0], [0, 0]].map(([a, b]) => [694 + (i + a) * BED, -1588 + (k + b) * BED]);
    if (corners.every(([x, z]) => isGarden(x, z))) mesh.quad(corners.map(([x, z]) => foot(x, z)), 'turf', [0.3, 0.42, 0.24]);
  }
  const GAP = 0.45;
  for (let i = 0; i * GAP < 34; i++) for (let k = 0; k * GAP < 46; k++) {
    const seed = i * 157 + k, x = 694 + i * GAP + chance(seed) * 0.5, z = -1588 + k * GAP + chance(seed, 1) * 0.5;
    if (!isGarden(x, z)) continue;
    putTuft(mesh, foot(x, z), Math.min(0.26 + chance(seed, 2) * 0.16, away(x, z) * 0.75), seed, STRAP, 5);
    if (chance(seed, 3) < 0.03) putFlower(mesh, foot(x, z), 0.42, seed);
  }
}

/** Clipped hedges in the troughs before the hotel's arcade. */
function buildTroughs(mesh) {
  HOTEL_TROUGHS.forEach(([a, b], i) => putHedge(mesh, Array.from({ length: 9 }, (_, k) => { const [x, z] = hotelFrontAt(a - 0.35 + (b - a + 0.7) * k / 8, 0.65); return { x, z, half: 0.4, high: 1.3 }; }), roadSurfaceHeightAt, { low: 0.4, seed: 300 + i }));
}

/** Low walls beside the lanes, footways before them, and what grows behind. */
function buildWalls(mesh, solid, groundAt) {
  WALLS.forEach(({ road, side, from, to, out, high, plants, white, laid, line }, w) => {
    const last = line.length - 1, at = i => from + (to - from) * i / last, lane = line.map((_, i) => { const p = onRoad(road, at(i), side * (halfAt(road, at(i), side) - 0.05)); return roadSurfaceHeightAt(p.x, p.z); });
    /** A place across the lane, in metres outside its asphalt. */
    const place = (i, o, y) => { const { x, z } = onRoad(road, at(i), side * (halfAt(road, at(i), side) + o)); return new Vector3(x, y, z); }, near = out, far = out + WALL_HALF * 2;
    const quad = (points, tile, color, part) => { const n = points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])); return look => mesh.quad(n.dot(look) < 0 ? points.toReversed() : points, tile, color, part); };
    const wide = out > 1, foot = i => Math.min(lane[i], groundAt(line[i].x, line[i].z), groundAt(...Object.values(onRoad(road, at(i), side * (halfAt(road, at(i), side) + far + 0.4))))) - 0.4, tile = white ? 'plaster' : 'rubble', tint = white ? WHITE : ROCK, cap = white ? PLASTER : MOSSY.map(v => v * 1.3);
    for (let i = 0; i < last; i++) {
      const j = i + 1, outward = place(i, 1, 0).sub(place(i, 0, 0)), u = i % 2 / 2;
      const upright = (o, low0, low1, high0, high1, look) => { const rows = Math.max(1, Math.round((high0 - low0) / 1.1)); for (let r = 0; r < rows; r++) { const y = (a, b, t) => a + (b - a) * t; quad([place(i, o, y(low0, high0, r / rows)), place(j, o, y(low1, high1, r / rows)), place(j, o, y(low1, high1, (r + 1) / rows)), place(i, o, y(low0, high0, (r + 1) / rows))], tile, tint, [u, 0, u + 0.5, 1])(look); } };
      upright(near, lane[i] - 0.3, lane[j] - 0.3, lane[i] + high, lane[j] + high, outward.clone().negate());
      upright(far, foot(i), foot(j), lane[i] + high, lane[j] + high, outward);
      quad([place(i, near - 0.03, lane[i] + high), place(j, near - 0.03, lane[j] + high), place(j, far + 0.03, lane[j] + high), place(i, far + 0.03, lane[i] + high)], 'concrete', cap, [u, 0, u + 0.5, 0.3])(UP);
      if (wide && !laid) quad([place(i, 0.34, lane[i] + 0.11), place(j, 0.34, lane[j] + 0.11), place(j, near, lane[j] + 0.13), place(i, near, lane[i] + 0.13)], 'tollSlab', [0.72, 0.7, 0.62], [u, 0, u + 0.5, 0.7])(UP);
      const block = [[near, outward.clone().negate(), lane[i] - 0.3, lane[j] - 0.3], [far, outward, foot(i), foot(j)]], top = y => y + Math.max(1.1, high);
      for (const [o, look, a, b] of block) { const points = [place(i, o, a), place(j, o, b), place(j, o, top(lane[j])), place(i, o, top(lane[i]))], n = points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])); solid.quad(n.dot(look) < 0 ? points.toReversed() : points, 'white', WHITE); }
      const lid = [place(i, near, top(lane[i])), place(j, near, top(lane[j])), place(j, far, top(lane[j])), place(i, far, top(lane[i]))];
      solid.quad(lid[1].clone().sub(lid[0]).cross(lid[3].clone().sub(lid[0])).y < 0 ? lid.toReversed() : lid, 'white', WHITE);
    }
    for (const [i, k] of [[0, 1], [last, last - 1]]) {
      const look = place(i, 0, 0).sub(place(k, 0, 0)), end = (a, b, low, top) => { const points = [place(i, a, low), place(i, b, low), place(i, b, top), place(i, a, top)]; return points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])).dot(look) < 0 ? points.toReversed() : points; };
      mesh.quad(end(near, far, foot(i), lane[i] + high), tile, tint, [0, 0, 0.2, 1]);
      solid.quad(end(near, far, foot(i), lane[i] + Math.max(1.1, high)), 'white', WHITE);
      if (wide && !laid) mesh.quad(end(0.34, near, lane[i] - 0.4, lane[i] + 0.11), 'concrete', CONCRETE, [0, 0, 1, 0.3]);
    }
    // Plants stand on the land behind it, where that is neither far below nor another road.
    const behind = (s, o) => { const p = onRoad(road, s, side * (halfAt(road, s, side) + far + o)), y = groundAt(p.x, p.z), i = Math.min(last, Math.max(0, Math.round((s - from) / (to - from) * last))); return { p, y, fits: r => outsideSideRoads(p.x, p.z) > r + 0.4 && Math.abs(y - lane[i]) < 4 && outsideSolids(p.x, p.z) > r * 0.4 && !isPadPart(p, r) }; };
    if (plants === 'hedge') putHedge(mesh, line.map(({ x, z }, i) => ({ x, z, half: 0.4, high: 0.85, y: lane[i] + high - 0.06 })), (x, z, t) => { const i = Math.min(last - 1, Math.floor(t)); return lane[i] + (lane[i + 1] - lane[i]) * (t - i) + high - 0.06; }, { low: 0.05, seed: 220 + w });
    if (plants === 'bushes' || road === 'down' && plants === 'hedge') for (let s = from + 1.5, i = 0; s < to - 1; s += 3.1, i++) {
      const { p, y, fits } = behind(s, plants === 'hedge' ? 1.7 : 1.1), foot = new Vector3(p.x, y - 0.1, p.z);
      if (!fits(0.8)) continue;
      if (i % 4 === 2) putStandard(mesh, foot, 2.6 + chance(i, w) * 0.6, 0.95, 500 + w * 40 + i); else putBush(mesh, foot, 0.66 + chance(i, w + 3) * 0.24, 500 + w * 40 + i);
    }
    if (plants === 'conifers') for (let s = from + 2, i = 0; s < to - 1; s += 4.3, i++) {
      const { p, y, fits } = behind(s, 1.7 + i % 2 * 0.9);
      if (fits(1.2)) putConifer(mesh, new Vector3(p.x, y - 0.2, p.z), 3.4 + chance(i, w) * 3, 700 + w * 40 + i);
    }
    // The arrow to the way in, on the white wall beside the ramp.
    if (road === 'roofWest') {
      const i = 2, j = 3, a = place(i, near - 0.02, lane[i]), b = place(j, near - 0.02, lane[j]), RED = [0.9, 0.03, 0.03], on = (t, y) => a.clone().lerp(b, t).addScaledVector(UP, y), look = place(i, 0, 0).sub(place(i, 1, 0));
      for (const points of [[on(0, 0.34), on(0.6, 0.34), on(0.6, 0.46), on(0, 0.46)], [on(0.6, 0.22), on(1, 0.4), on(1, 0.4), on(0.6, 0.58)]]) mesh.quad(points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])).dot(look) < 0 ? points.toReversed() : points, 'metal', RED);
    }
  });
}
/** Whether a place is taken by the landing pad, its ramp or its guardhouse. */
const isPadPart = ({ x, z }, more) => { const [along, aside] = onRamp(x, z), { center: [cx, cz], drum } = HELIPAD, [hx, hz] = HELIPAD_HOUSE.center; return Math.hypot(x - cx, z - cz) < drum + 2.6 + more || along > 0 && along < 53 && aside < HELIPAD_RAMP.half + more || Math.hypot(x - hx, z - hz) < 3.6 + more; };

/** A box along `x` whose tile lies on its side, so that its bands run across it. */
function putBar(mesh, { origin, x, z }, [x0, x1], [y0, y1], [z0, z1], tile, color = WHITE) {
  const p = (a, b, c) => origin.clone().addScaledVector(x, a).addScaledVector(UP, b).addScaledVector(z, c);
  for (const [a, b, c, d] of [[p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], [p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)], [p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)], [p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)]]) mesh.quad([b, c, d, a], tile, color);
}
/** A post of `high` metres in bands of black and white. */
function putPost(mesh, foot, high, thick = 0.05) {
  for (const [ox, oz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let y = 0; y < high; y += 0.6) {
    const p = (a, h) => foot.clone().add(new Vector3(ox * thick - oz * a * thick, h, oz * thick + ox * a * thick)), top = Math.min(high, y + 0.6);
    mesh.quad([p(-1, y), p(-1, top), p(1, top), p(1, y)], 'kerbBlocks', WHITE, [0, 0, (top - y) / 0.6, 0.6]);
  }
}

/** Barriers across the ways into two car parks, the islands between their lanes, and the pale concrete before them. */
function buildGates(mesh, solid) {
  /** Paving over the asphalt of a road, in pieces that repeat. */
  const pave = (road, from, to, color, tile = 'tollSlab', lift = 0.022) => {
    const count = Math.ceil((to - from) / 1.2), rows = Array.from({ length: count + 1 }, (_, i) => { const s = from + (to - from) * i / count, left = 0.4 - halfAt(road, s, -1), right = halfAt(road, s, 1) - 0.4; return Array.from({ length: 7 }, (_, k) => { const { x, z } = onRoad(road, s, left + (right - left) * k / 6); return ground(x, z, lift); }); });
    for (let i = 1; i <= count; i++) for (let k = 0; k < 6; k++) mesh.quad([rows[i - 1][k], rows[i][k], rows[i][k + 1], rows[i - 1][k + 1]], tile, color, [(i - 1) % 2 / 2, k % 2 / 2, (i - 1) % 2 / 2 + 0.5, k % 2 / 2 + 0.5]);
  };
  pave('roofWest', 8.5, 38, [0.92, 0.91, 0.86]);
  pave('roofEast', 7, 41, [0.74, 0.76, 0.76]);
  // Its threshold is striped in white and grey.
  { const FROM = 5.8, DEEP = 1.3, WIDE = 0.55, p = (s, a) => { const { x, z } = onRoad('roofEast', s, a); return ground(x, z, LIFT); }, right = halfAt('roofEast', FROM + DEEP, 1) - 0.4; for (let a = 0.4 - halfAt('roofEast', FROM + DEEP, -1), k = 0; a + WIDE * 1.7 < right; a += WIDE, k++) { const points = [p(FROM, a), p(FROM, a + WIDE), p(FROM + DEEP, a + WIDE * 1.7), p(FROM + DEEP, a + WIDE * 0.7)]; mesh.quad(points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])).y < 0 ? points.toReversed() : points, 'concrete', k % 2 ? [0.3, 0.3, 0.3] : [0.95, 0.95, 0.92]); } }
  for (const island of GATE_ISLANDS) {
    const { road, tip, from, to, aside, half, outline } = island, planted = half > 0.5;
    putKerb(mesh, solid, outline, 0.01, planted ? 'turf' : 'concrete', planted ? 'kerbBlocks' : 'tollKerb', planted ? WHITE : [0.4, 0.4, 0.39]);
    if (planted) putHedge(mesh, Array.from({ length: 12 }, (_, i) => ({ ...onRoad(road, from + 1.3 + (to - from - 5.5) * i / 11, aside), half: half - 0.25, high: 0.62 })), roadSurfaceHeightAt, { low: -0.1, seed: 240 });
    // Yellow blocks across the narrow one.
    else {
      const block = (d0, d1, wide, lift, color) => mesh.quad([[d0, wide], [d0, -wide], [d1, -wide], [d1, wide]].map(([d, a]) => { const { x, z } = onRoad(road, d, aside + a); return ground(x, z, lift); }).reverse(), 'concrete', color);
      for (let s = from + 0.6; s < to - 0.4; s += 0.9) block(s, s + 0.42, half - 0.17, 0.185, PAINTED);
      // The low plinth before it, with a kerb as flat as paint.
      const LOW = 0.05, edge = (d, side, lift) => { const wide = half * Math.min(1, Math.sqrt(Math.max(0, d - tip) / half + 0.06)), { x, z } = onRoad(road, d, aside + side * wide); return ground(x, z, lift); }, count = Math.round((from - tip) / 0.45), at = k => tip + (from - tip) * k / count;
      for (let k = 0; k < count; k++) {
        const [a, b] = [at(k), at(k + 1)];
        mesh.quad([edge(b, -1, LOW), edge(b, 1, LOW), edge(a, 1, LOW), edge(a, -1, LOW)], 'concrete', k % 2 ? [0.4, 0.4, 0.39] : PAINTED);
        for (const side of [1, -1]) { const [p, q] = side > 0 ? [b, a] : [a, b]; mesh.quad([edge(q, side, 0), edge(p, side, 0), edge(p, side, LOW), edge(q, side, LOW)].toReversed(), 'tollKerb', WHITE, [k % 4 / 4, 0, k % 4 / 4 + 0.25, 1]); }
      }
    }
  }
  for (const { road, s } of GATES) {
    const { x, z, tx, tz, rx, rz } = resortFrame(road, s), across = new Vector3(rx, 0, rz), ahead = new Vector3(tx, 0, tz), island = GATE_ISLANDS.find(item => item.road === road), left = -halfAt(road, s, -1) - 0.05, right = halfAt(road, s, 1) + 0.05;
    const frame = { origin: ground(x, z), x: across, z: ahead }, box = (a, y, b, tile, color) => mesh.box(frame, a, y, b, tile, color);
    // Arms go from their machines to a rest at the kerb: two from an island, or one across the whole mouth.
    const arms = island ? [[island.aside - 0.2, left], [island.aside + 0.2, right]] : [[left, right]];
    for (const [pivot, rest] of arms) {
      const way = Math.sign(rest - pivot), long = Math.abs(rest - pivot), pieces = Math.round(long / 1.1);
      for (let i = 0; i < pieces; i++) { const ends = [pivot + way * long * i / pieces, pivot + way * long * (i + 1) / pieces].sort((a, b) => a - b); putBar(mesh, frame, ends, [0.93, 1.05], [-0.04, 0.04], 'postBands'); }
      box([rest - 0.06, rest + 0.06], [-0.1, 0.94], [-0.06, 0.06], 'metal', PANEL);
    }
    const middle = island ? island.aside : left;
    box([middle - 0.24, middle + 0.24], [0, 1.18], [-0.2, 0.2], 'metal', PAINTED);
    box([middle - 0.27, middle + 0.27], [1.18, 1.24], [-0.23, 0.23], 'metal', [0.12, 0.12, 0.13]);
    // The box for tickets stands before it.
    if (island) { box([middle - 0.2, middle + 0.2], [0.1, 1.35], [-2.6, -2.2], 'metal', PAINTED); for (const side of [-1, 1]) box([middle + side * 0.2 - 0.01, middle + side * 0.2 + 0.01], [0.85, 1.2], [-2.53, -2.27], 'back', [0.1, 0.11, 0.12]); }
    const own = new Mesh(mesh.uv);
    own.box(frame, [left, right], [-0.3, 1.5], [-WALL_HALF, WALL_HALF], 'white', WHITE);
    const { positions, indices } = own;
    for (let i = 0; i < indices.length; i += 3) solid.face([0, 1, 2].map(k => new Vector3(...positions.slice(indices[i + k] * 3, indices[i + k] * 3 + 3))), [[0, 0], [0, 0], [0, 0]]);
  }
}

/** Amber boards with a black mark on banded posts: two diamonds beside the top of the hill, and two chevrons at its bends. */
function putSigns(mesh) {
  const board = (foot, look, high, draw) => {
    const front = new Vector3(look.x - foot.x, 0, look.z - foot.z).normalize(), right = UP.clone().cross(front), p = (a, y, o = 0) => foot.clone().addScaledVector(right, a).addScaledVector(UP, high + y).addScaledVector(front, 0.07 + o);
    putPost(mesh, foot, high + 0.1);
    draw(p);
  };
  const plate = (p, corners, color, tile = 'metal') => { mesh.quad(corners.map(([a, y]) => p(a, y)), tile, color); mesh.quad(corners.toReversed().map(([a, y]) => p(a, y, -0.02)), 'back', WHITE); };
  const BLACK = [0.02, 0.02, 0.02], mark = (p, corners) => mesh.quad(corners.map(([a, y]) => p(a, y, 0.006)), 'back', BLACK);
  const diamond = p => {
    plate(p, [[0, -0.42], [0.42, 0], [0, 0.42], [-0.42, 0]], PAINTED);
    // A car on a slope.
    mark(p, [[-0.22, -0.14], [0.22, -0.06], [0.22, -0.02], [-0.22, -0.1]]); mark(p, [[-0.17, -0.04], [0.15, 0.02], [0.14, 0.1], [-0.18, 0.04]]); mark(p, [[-0.09, 0.05], [0.07, 0.08], [0.03, 0.17], [-0.06, 0.15]]);
    plate(p, [[-0.24, -0.66], [0.24, -0.66], [0.24, -0.48], [-0.24, -0.48]], PAINTED);
    mark(p, [[-0.18, -0.59], [0.18, -0.59], [0.18, -0.55], [-0.18, -0.55]]);
  };
  const chevron = way => p => { plate(p, [[-0.24, -0.32], [0.24, -0.32], [0.24, 0.32], [-0.24, 0.32]], PAINTED); for (const y of [1, -1]) { const arm = [[way * -0.15, y * 0.25], [way * 0.03, y * 0.25], [way * 0.17, 0], [way * -0.01, 0]]; mark(p, way * y > 0 ? arm.toReversed() : arm); } };
  const from = (road, s, side, out) => { const { x, z } = onRoad(road, s, side * (halfAt(road, s, side) + out)); return ground(x, z); }, hedge = ISLANDS[0].line[5];
  board(ground(hedge.x, hedge.z, 0.8), onRoad('up', 125), 2, diamond);
  board(from('down', 9, 1, 1.25), onRoad('down', 26), 2.2, diamond);
  board(from('up', 143, -1, 1.1), onRoad('down', 2), 1.5, chevron(1));
  board(from('up', 99, -1, 0.75), onRoad('up', 116), 1.3, chevron(-1));
}

/** Middles of the roads round the car park, in the way one drives there, after OpenStreetMap: past the screen, past Genting Grand on either side of the garden, and along the hotel. */
const ROUND = [
  { line: [[-5, 40.5], [35.1, 39.7], [91.3, 39.4], [103, 43.3], [112.4, 50.8], [120.4, 62.8], [133.7, 92.8]], lanes: 2 },
  { line: [[171.1, -10.3], [176.1, 0.7]], lanes: 2 },
  { line: [[173.8, 57], [171, 66], [165.7, 78.2], [159.2, 88.2], [146, 99.6]], lanes: 2 },
  { line: [[142.1, 89.1], [151.9, 80.9], [157.2, 56.8], [150.4, 30.9], [148.2, 14.3], [148.4, 8.3], [151.4, -4.7]], lanes: 1 },
  { line: [[126.8, -11.7], [114.2, -7.9], [91.5, -4.6], [-2, -3.2]], lanes: 3 },
];
/** Yellow bars straight across a road, and white ones: a place on it and the way they run. */
const BARS = [
  [150.4, 5.8, 1, 0.16], [151, 2.4, 1, 0.16], [151.8, -1, 1, 0.16], [151.6, 29.9, 1, -0.17], [152.4, 33, 1, -0.17], [153.2, 36.1, 1, -0.17], [156.8, 53.3, 1, -0.28], [157.4, 56.4, 1, -0.28], [157.6, 59.4, 1, -0.28],
  [144.6, 101, 0.62, 0.78], [147.4, 98.8, 0.62, 0.78], [150.2, 96.6, 0.62, 0.78],
];
/** Bands of slanting yellow bars across a road: a place on it, the way across, and how deep they are. */
const BANDS = [
  [153, -4.4, 1, 0.1, 1.8], [150.4, 25.2, 1, 0, 1.8], [155.4, 49.4, 1, -0.2, 1.8], [178.4, 6.6, 1, 0.1, 1.8], [137, 91.4, 0.4, 0.92, 1.8],
  [13, -5, 0, 1, 2], [57, -5, 0, 1, 2], [111.8, -7.6, 0, 1, 3.4], [116.8, -8.6, 0, 1, 3.4],
  [72, 41, 0, 1, 1.8], [112.6, 52, -0.8, 0.6, 1.8], [126.6, 77, -0.9, 0.42, 1.8],
];
/** White crossings: the same. */
const ZEBRAS = [[149.6, 22, 1, 0, 2.2], [178.6, 9.6, 1, 0, 2.2], [122.9, -10.6, 0.1, 1, 3.4, 8]];
/** Strokes of the letters at the way in, from 0 to 1 to the right and up. */
const LETTERS = { I: [[0.5, 0, 0.5, 1]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], Z: [[0, 1, 1, 1], [1, 1, 0, 0], [0, 0, 1, 0]], S: [[1, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 1, 0.5], [1, 0.5, 1, 0], [1, 0, 0, 0]], L: [[0, 1, 0, 0], [0, 0, 1, 0]], W: [[0, 1, 0.22, 0], [0.22, 0, 0.5, 0.75], [0.5, 0.75, 0.78, 0], [0.78, 0, 1, 1]], O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]], E: [[0, 0, 0, 1], [0, 1, 1, 1], [0, 0.5, 0.8, 0.5], [0, 0, 1, 0]] };

/** Where the asphalt of a road ends on either side of a place, looking along x, z, at most `reach` metres away. */
function across({ x, z }, dx, dz, reach = 9) {
  const long = Math.hypot(dx, dz), end = way => { let s = 0; while (s < reach) { const px = x + dx / long * (s + 0.1) * way, pz = z + dz / long * (s + 0.1) * way; if (outsideSolids(px, pz) < 0.3 || outsideYard(px, pz) > -0.7) break; s += 0.1; } return { x: x + dx / long * s * way, z: z + dz / long * s * way }; };
  return [end(-1), end(1)];
}
const mixed = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const wayOf = (du, dv) => ({ x: U.x * du + V.x * dv, z: U.z * du + V.z * dv });

/** Round the paved island: yellow hatching before its tip towards Genting Grand and bars across the lane along the hotel, white hatching where the two roads to the hotel meet, and dashes. */
function paintIsland(mesh, stripe) {
  const at = ([u, v]) => yardAt(u, v), line = (points, wide) => points.slice(1).forEach((p, i) => stripe(at(points[i]), at(p), YELLOW, wide, LIFT + i % 2 * 0.002));
  // Measured in the user's photo of May 2024. One side is bowed, the other runs straight on along the kerb of the island; they meet in a sharp tip.
  line([[153.9, -31], [154.7, -28.6], [155.5, -26], [156.5, -23], [157.7, -20.2], [159, -17.7], [160.1, -16.1], [161.1, -14.9]], 0.15);
  line([[161.2, -14.8], [157.7, -16.4], [154.3, -17.75], [149.2, -19.95], [144.2, -22.3]], 0.15);
  // Short bars before the blunt side of the island. Past its corner three more end in a bend back along the other line, each shorter than the last.
  for (const [a, b] of [[[154.75, -28.4], [153.9, -28.1]], [[155.3, -26.7], [154.2, -26.3]], [[155.85, -25], [154.5, -24.5]], [[156.4, -23.3], [154.8, -22.7]], [[157, -21.8], [155.2, -21.1]], [[157.6, -20.4], [155.8, -19.7]]]) stripe(at(a), at(b), YELLOW, 0.24);
  for (const bend of [[[158.2, -19.2], [156.3, -18.4], [156.5, -17.2]], [[159, -17.7], [157.6, -17.1], [157.8, -16.6]], [[159.9, -16.3], [159, -15.95], [159.1, -15.75]]]) line(bend, 0.28);
  for (const [u, v] of [[139.6, -26.4], [142.2, -27.8], [144.8, -29.2], [147.4, -30.5], [150, -31.6]]) { const way = wayOf(0.42, -0.9), [a, b] = across(at([u, v]), way.x, way.z, 3.4); stripe(a, b, YELLOW, 0.4); }
  const corners = [[129.6, -13.7], [143.6, -16.9], [133.2, -18.1]].map(at), [a, b, c] = corners;
  corners.forEach((p, i) => stripe(p, corners[(i + 1) % 3], WHITE, 0.14));
  for (let t = 0.12; t < 0.95; t += 0.12) stripe(mixed(a, b, t), mixed(c, b, t), WHITE, 0.24, LIFT + 0.002);
  for (const [from, to] of [[[168.6, -6.8], [152, -13.4]], [[172, -17], [163, -31]]]) { const p = at(from), q = at(to), long = Math.hypot(q.x - p.x, q.z - p.z); for (let d = 0; d + 2 < long; d += 5) stripe(mixed(p, q, d / long), mixed(p, q, (d + 2) / long), WHITE); }
}

function paintYard(mesh) {
  /** A line of paint between two places. */
  const stripe = (a, b, color, wide = 0.12, lift = LIFT) => {
    const x = -(b.z - a.z), z = b.x - a.x, long = Math.hypot(x, z) * 2 / wide, p = (q, k) => ground(q.x + k * x / long, q.z + k * z / long, lift);
    // The red-brown path keeps its even colour; everything else is worn.
    const tile = color === CLAY ? 'white' : 'worn', pieces = tile === 'worn' ? Math.max(1, Math.ceil(long * wide / 2 / 2.5 - 0.1)) : 1, wear = Math.abs(Math.round(a.x * 7 + a.z * 13)), across = Math.min(1, wide / 0.5), from = chance(wear) * (1 - across);
    for (let i = 0; i < pieces; i++) { const [q, r] = [i, i + 1].map(k => mixed(a, b, k / pieces)), share = Math.min(1, long * wide / 2 / pieces / 2.5), start = chance(wear, i + 1) * (1 - share); mesh.quad([p(q, 1), p(r, 1), p(r, -1), p(q, -1)], tile, color, tile === 'worn' ? [start, from, start + share, from + across] : undefined); }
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

  const crossings = [];
  for (const [u, v, du, dv] of BARS) { const p = yardAt(u, v), { x, z } = wayOf(du, dv); stripe(...across(p, x, z, 5.6), YELLOW, 0.42); crossings.push(p); }
  for (const [list, color] of [[BANDS, YELLOW], [ZEBRAS, WHITE]]) for (const [u, v, du, dv, deep, reach = 5.6] of list) {
    const p = yardAt(u, v), way = wayOf(du, dv), [a, b] = across(p, way.x, way.z, reach), long = Math.hypot(b.x - a.x, b.z - a.z), slant = color === YELLOW ? deep * 0.6 : 0, x = (b.x - a.x) / long, z = (b.z - a.z) / long;
    for (let s = 0.4; s + slant < long - 0.2; s += 1.05) stripe({ x: a.x + x * s - z * deep / 2, z: a.z + z * s + x * deep / 2 }, { x: a.x + x * (s + slant) + z * deep / 2, z: a.z + z * (s + slant) - x * deep / 2 }, color, color === YELLOW ? 0.36 : 0.5);
    crossings.push(p);
  }

  // Large slanted blocks across the road before the ramp of the landing pad and the way up to the roof.
  { const [a, b] = across(yardAt(29.5, 41), V.x, V.z), long = Math.hypot(b.x - a.x, b.z - a.z), DEEP = 3, at = (d, o) => { const p = mixed(a, b, d / long); return ground(p.x + U.x * o, p.z + U.z * o, LIFT); }; for (let d = 0.5; d + 1.85 < long; d += 1.85) mesh.quad([at(d, -DEEP / 2), at(d + 0.75, -DEEP / 2), at(d + 1.65, DEEP / 2), at(d + 0.9, DEEP / 2)].reverse(), 'worn', YELLOW); crossings.push(yardAt(29.5, 41)); }
  paintIsland(mesh, stripe);
  // A yellow line along the kerbs of the car park and the gardens, on the side of the roads round it.
  const kerbLine = (line, out, closed) => { const at = i => { const n = line.length, k = closed ? (i + n) % n : i, p = line[k], a = line[closed ? (k + n - 1) % n : Math.max(0, k - 1)], b = line[closed ? (k + 1) % n : Math.min(n - 1, k + 1)], long = Math.hypot(b.x - a.x, b.z - a.z); return { x: p.x + (b.z - a.z) / long * out, z: p.z - (b.x - a.x) / long * out }; }; for (let i = 1; i < line.length + (closed ? 1 : 0); i++) { const a = at(i - 1), b = at(i), m = mixed(a, b, 0.5); if (outsideSolids(m.x, m.z) > 0.2) stripe(a, b, YELLOW, 0.11, LIFT - 0.004); } };
  const centre = yardAt(70, 20);
  for (const { line, half } of ISLANDS.slice(0, 2)) { const [a, b] = line, way = (b.x - a.x) * (centre.z - a.z) - (b.z - a.z) * (centre.x - a.x) > 0 ? 1 : -1; kerbLine(line, way * (half + 0.4)); if (line === ISLANDS[0].line) kerbLine(line.slice(WEST_END[0], WEST_END[1] + 1), way * (half + 0.65)); }
  for (const { outline } of GARDENS.slice(0, 4)) kerbLine(outline, areaOf(outline) > 0 ? 0.4 : -0.4, true);

  /** A yellow line `wide` metres from a kerb and slanted bars between the two. The kerb is a line of places, each with the way to the road. */
  const hatch = (kerb, wide, gap = 2.6) => {
    const at = (i, o) => ({ x: kerb[i].x + kerb[i].ox * o, z: kerb[i].z + kerb[i].oz * o });
    let walked = gap;
    for (let i = 1; i < kerb.length; i++) {
      stripe(at(i - 1, wide), at(i, wide), YELLOW, 0.12, LIFT + 0.002);
      walked += Math.hypot(kerb[i].x - kerb[i - 1].x, kerb[i].z - kerb[i - 1].z);
      const k = Math.min(kerb.length - 1, i + Math.round(wide * 0.8 / Math.hypot(kerb[i].x - kerb[i - 1].x, kerb[i].z - kerb[i - 1].z)));
      if (walked >= gap && k > i) { walked = 0; stripe(at(i, 0.3), at(k, wide - 0.06), YELLOW, 0.24, LIFT + 0.001); }
    }
  };
  /** The kerb of a garden, in places half a metre apart, where a test holds. */
  const kerbOf = (outline, isPart) => {
    const line = areaOf(outline) > 0 ? outline : outline.toReversed(), places = line.flatMap((a, i) => { const b = line[(i + 1) % line.length], long = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(long / 0.5)); return Array.from({ length: n }, (_, k) => ({ ...mixed(a, b, k / n), ox: (b.z - a.z) / long, oz: -(b.x - a.x) / long })); });
    // Round the corners the way to the road turns by and by.
    const soft = places.map((p, i) => { const near = [-3, -2, -1, 0, 1, 2, 3].map(k => places[(i + k + places.length) % places.length]), ox = near.reduce((s, q) => s + q.ox, 0), oz = near.reduce((s, q) => s + q.oz, 0), long = Math.hypot(ox, oz); return { ...p, ox: ox / long, oz: oz / long }; });
    const start = soft.findIndex((p, i) => isPart(...toYard(p)) && !isPart(...toYard(soft.at(i - 1))));
    return [...soft.slice(start), ...soft.slice(0, start)].filter(p => isPart(...toYard(p)));
  };
  const outer = isPart => YARD_EDGE.filter(p => isPart(...toYard(p))).map(p => ({ ...p, ox: -p.ox, oz: -p.oz }));
  // Past Genting Grand cars stand one behind the other along the building: a white line beside them and a bar between two. One lane is left, and hatching before the garden.
  { const row = outer((u, v) => u > 165 && v > 13 && v < 58), at = (p, o) => ({ x: p.x + p.ox * o, z: p.z + p.oz * o }), WIDE = 2.6; row.forEach((p, i) => { if (i) stripe(at(row[i - 1], WIDE), at(p, WIDE), WHITE, 0.13); if (i % 6 === 0) stripe(at(p, 0.5), at(p, WIDE), WHITE, 0.13, LIFT + 0.003); }); }
  hatch(kerbOf(GARDENS[0].outline, (u, v) => u > 170 && v > -4 && v < 50.5), 1.3);
  // The link between the two roads, one lane wide.
  hatch(kerbOf(GARDENS[1].outline, (u, v) => v < 70 && u > 161.6), 1.2, 1.9);
  // And where cars turn off to the porch.
  hatch(outer((u, v) => v < 0 && u > 98 && u < 120), 1.7, 1.7);

  /** An arrow of `long` metres that starts at a place. */
  const arrow = (p, x, z, long = 3.3) => {
    const at = (a, b) => ground(p.x + x * a - z * b, p.z + z * a + x * b, LIFT), neck = long - 1.3;
    stripe(p, { x: p.x + x * neck, z: p.z + z * neck }, WHITE, 0.24);
    const tip = at(long, 0);
    mesh.quad([at(neck, 0.6), tip, tip, at(neck, -0.6)], 'worn', WHITE);
  };
  // Dashes between two lanes, and an arrow in each every 40 m.
  for (const { line, lanes } of ROUND) {
    const points = world(line), DASH = 2, GAP = 5;
    let walked = 0, dashed = 0, last = -20;
    points.slice(1).forEach((b, i) => {
      const a = points[i], long = Math.hypot(b.x - a.x, b.z - a.z), x = (b.x - a.x) / long, z = (b.z - a.z) / long;
      for (; dashed < walked + long - DASH; dashed += GAP) {
        const s = Math.max(0, dashed - walked), p = { x: a.x + x * s, z: a.z + z * s }, [m, n] = across(p, -z, x), wide = Math.hypot(n.x - m.x, n.z - m.z), q = mixed(m, n, 0.5);
        if (crossings.some(c => Math.hypot(c.x - q.x, c.z - q.z) < 7)) continue;
        const split = lanes > 1 && wide > lanes * (lanes > 2 ? 2.9 : 2.6) && wide < 15 ? lanes : lanes > 2 ? 2 : 1;
        for (let k = 1; k < split; k++) { const r = mixed(m, n, k / split); stripe(r, { x: r.x + x * DASH, z: r.z + z * DASH }, WHITE); }
        if (walked + s - last < 40) continue;
        for (const t of Array.from({ length: split }, (_, k) => (k + 0.5) / split)) { const r = mixed(m, n, t); arrow({ x: r.x, z: r.z }, x, z); }
        last = walked + s;
      }
      walked += long;
    });
  }
  // Arrows along the aisles.
  for (const [u, v, way] of [[22, 9.8, 1], [84, 11.6, 1], [112, 12.3, 1], [30, 28.4, -1], [90, 28.8, -1], [134, 30.6, -1], [140, 66.4, -1]]) arrow(yardAt(u, v), U.x * way, U.z * way);
  // And on the lanes round the paved island.
  for (const [u, v, du, dv] of [[169.6, -19.4, -0.45, -0.9], [162.4, -24, -0.2, -0.98], [147, -12.6, -1, 0.1], [140, -11.2, -1, 0.15], [136.4, -25, 0.86, -0.5], [177.4, 28, 0, 1], [174.5, 48.4, -0.3, 0.95]]) { const { x, z } = wayOf(du, dv), long = Math.hypot(x, z); arrow(yardAt(u, v), x / long, z / long); }

  // The way in: read by who drives in from the road past Genting Grand.
  const right = U.clone().negate().cross(UP);
  const word = (text, u, v, wide, high) => Array.from(text).forEach((letter, i) => {
    const step = wide * 1.45, first = (i - (text.length - 1) / 2) * step - wide / 2, foot = yardAt(u, v), p = (a, b) => ({ x: foot.x + right.x * (first + a * wide) - U.x * b * high, z: foot.z + right.z * (first + a * wide) - U.z * b * high });
    LETTERS[letter].forEach(([a, b, c, d], k) => stripe(p(a, b), p(c, d), WHITE, 0.2, LIFT + k * 0.002));
  });
  word('IN', 148.6, 48.4, 0.9, 2.4);
  arrow(yardAt(144.8, 48.4), -U.x, -U.z);
  // On the link one reads it on the way to the car park, before a row of short blocks.
  word('SLOW', 166.2, 61.4, 0.62, 2.2);
  for (let v = 59.5; v < 63.6; v += 0.95) stripe(yardAt(162.9, v), yardAt(162, v), WHITE, 0.5);
  word('ZONE', 140.2, 48.4, 0.8, 2.4);

  // Footpaths across the rows: white bars at the end near Genting Grand, and red-brown with white edges at the other.
  for (let v = 4.4; v < 46; v += 1) { const a = yardAt(122.1, v), b = yardAt(124.9, v); if (Math.min(outsideSolids(a.x, a.z), outsideSolids(b.x, b.z)) > 0.3) stripe(a, b, WHITE, 0.4); }
  const [from, to] = [[34, 2.2], [35.2, 36.4]];
  for (let i = 0; i < 17; i++) { const [a, b] = [i / 17, (i + 1) / 17].map(t => yardAt(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t)); stripe(a, b, CLAY, 2.2, LIFT - 0.008); for (const s of [-1.1, 1.1]) stripe({ x: a.x + U.x * s, z: a.z + U.z * s }, { x: b.x + U.x * s, z: b.z + U.z * s }, WHITE); }
}

/** Lamps with two arms in the hedges every 30 m or so, and along the outer side of the road past Genting Grand. */
function putLamps(mesh) {
  for (const [u, v] of [[15, 1], [45, 1.47], [75, 1.94], [105, 2.42], [135, 2.42], [15, 18.26], [45, 18.99], [77, 19.76], [105, 20.43], [135, 21.17], [5, 37.55], [35, 37.55], [65, 37.55], [94, 37.55], [130, 40.4], [121.8, 61.5], [139, 81]]) putTwinLamp(mesh, inYard(u, v, 0.1), V, U);
  let last = null;
  for (const p of YARD_EDGE) {
    const u = (p.x - base.x) * U.x + (p.z - base.z) * U.z;
    if (u < 150 || last && Math.hypot(p.x - last.x, p.z - last.z) < 30) continue;
    if (outsideSideRoads(p.x + p.ox * 2, p.z + p.oz * 2) < 1) continue;
    putTwinLamp(mesh, ground(p.x + p.ox * 2, p.z + p.oz * 2, -0.1), new Vector3(p.ox, 0, p.oz), new Vector3(-p.oz, 0, p.ox));
    last = p;
  }
}

/** The lower front of Genting Grand along the road: metres outside the asphalt, how far it reaches back, and the heights of its slats, its windows and its top. Its storeys are level, the road is not. */
const GRAND = { from: 1, to: 83, out: 2.4, deep: 19, sill: 476.3, window: [478.1, 479.65], top: 481.5 };
function isGrandFront(p) { const [u, v] = toYard(p); return u > 165 && v > GRAND.from - 3 && v < GRAND.to; }
/** A footway, a wall of upright grey slats with white concrete and dark windows above, and a flat roof back to the building: they stand before the hillside. */
function buildGrandFront(mesh, groundAt) {
  const edge = YARD_EDGE.filter(p => { const [u, v] = toYard(p); return u > 165 && v > GRAND.from && v < GRAND.to; }), { out, deep, sill, window: [w0, w1], top } = GRAND, at = ({ x, z, ox, oz }, o, y) => new Vector3(x + ox * o, y, z + oz * o), PALE = [0.8, 0.81, 0.8], GREY = [0.62, 0.64, 0.66];
  const lobby = edge.reduce((best, p, i) => Math.abs(toYard(p)[1] - 51) < Math.abs(toYard(edge[best])[1] - 51) ? i : best, 0);
  const low = p => Math.min(roadSurfaceHeightAt(p.x, p.z), groundAt(p.x + p.ox * out, p.z + p.oz * out)) - 0.4, walk = (p, o) => at(p, o, roadSurfaceHeightAt(p.x, p.z) + 0.1);
  edge.slice(1).forEach((b, i) => {
    const a = edge[i], u = i % 4 / 4, face = (o, y0, y1, tile, color, part = [u, 0, u + 0.25, 1]) => mesh.quad([at(a, o, y0(a)), at(b, o, y0(b)), at(b, o, y1), at(a, o, y1)], tile, color, part), flat = y => () => y;
    const entry = Math.abs(i + 0.5 - lobby) < 10;
    mesh.quad([walk(a, 0.35), walk(b, 0.35), walk(b, out), walk(a, out)], 'tollSlab', [0.72, 0.7, 0.62], [i % 2 / 2, 0, i % 2 / 2 + 0.5, 0.85]);
    const slats = sill - 1.15;
    if (entry) {
      const lobbyFace = out + 0.85, ground = p => walk(p, lobbyFace).y + 0.08;
      face(lobbyFace, low, w0, 'plaster', PALE);
      face(lobbyFace - 0.035, ground, sill + 0.45, 'metal', i % 4 === 0 ? [0.24, 0.29, 0.28] : [0.115, 0.15, 0.15]);
      if (i % 4 === 0) face(lobbyFace - 0.06, flat(sill + 0.45), sill + 0.65, 'metal', GREY);
      mesh.quad([walk(a, out), walk(b, out), walk(b, lobbyFace), walk(a, lobbyFace)], 'tollSlab', CONCRETE);
    } else {
      face(out, low, slats, 'metal', GREY.map(v => v * 0.34));
    }
    for (let k = 0; !entry && k < 3; k++) {
      const p = (t, o, y) => { const { x, z } = mixed(at(a, o, 0), at(b, o, 0), t); return new Vector3(x, y ?? low(a), z); }, t0 = (k + 0.2) / 3, t1 = (k + 0.75) / 3, near = out - 0.12;
      mesh.quad([p(t0, near), p(t1, near), p(t1, near, slats), p(t0, near, slats)], 'metal', GREY, [0, 0, 0.2, 1]);
      mesh.quad([p(t1, near), p(t1, out), p(t1, out, slats), p(t1, near, slats)], 'metal', GREY.map(v => v * 0.8), [0, 0, 0.1, 1]);
      mesh.quad([p(t0, out), p(t0, near), p(t0, near, slats), p(t0, out, slats)], 'metal', GREY.map(v => v * 0.8), [0, 0, 0.1, 1]);
    }
    // Curtain glass over the grilles and the continuous dark ribbon above the white fascia.
    const LEDGE = out - 0.3;
    if (!entry) {
      face(out + 0.02, flat(slats), sill + 1, 'metal', i % 5 === 0 ? [0.48, 0.51, 0.51] : [0.32, 0.35, 0.36]);
      face(LEDGE, flat(sill + 1), w0, 'plaster', PALE, [u, 0, u + 0.25, 0.2]);
    }
    mesh.quad([at(b, LEDGE, sill), at(a, LEDGE, sill), at(a, out, sill), at(b, out, sill)], 'plaster', PALE.map(v => v * 0.7));
    mesh.quad([at(a, LEDGE, w0), at(b, LEDGE, w0), at(b, out, w0), at(a, out, w0)], 'plaster', PALE);
    face(out, flat(w0), w1, 'metal', [0.14, 0.17, 0.18], [u, 0, u + 0.25, 1]);
    face(LEDGE, flat(w1), w1 + 0.38, 'plaster', PALE);
    face(LEDGE, flat(w1 + 0.38), top, 'plaster', GREY, [u, 0, u + 0.25, 1]);
    mesh.quad([at(b, LEDGE, w1), at(a, LEDGE, w1), at(a, out, w1), at(b, out, w1)], 'plaster', PALE.map(v => v * 0.6));
    mesh.quad([at(a, LEDGE, top), at(b, LEDGE, top), at(b, deep, top + 0.35), at(a, deep, top + 0.35)], 'concrete', CONCRETE, [u, 0, u + 0.25, 1]);
  });
  // Its two ends, back to the building.
  for (const [p, turned] of [[edge[0], true], [edge.at(-1), false]]) for (let o = out - 0.3; o < deep; o += 3) for (let y = low(p); y < top; y += 3) {
    const far = Math.min(deep, o + 3), high = Math.min(top, y + 3), points = [at(p, o, y), at(p, far, y), at(p, far, high), at(p, o, high)];
    mesh.quad(turned ? points.toReversed() : points, 'plaster', PALE);
  }

  // The lobby canopy is a row of swept, pointed gables, with dark ribs and a pale underside.
  const brown = [0.16, 0.115, 0.08], soffit = [0.48, 0.37, 0.25];
  const canopy = (i, o, y) => {
    const k = Math.floor(i), t = i - k;
    return at(edge[k], o, y).lerp(at(edge[k + 1], o, y), t);
  };
  const floor = walk(edge[lobby], out).y, eave = floor + 5.4;
  for (let k = 0; k < 4; k++) {
    const start = lobby - 10 + k * 5, middle = start + 2.5, end = start + 5;
    const tips = [canopy(middle, -1.6, eave + (k === 0 ? 3.8 : 6)), canopy(middle, 8, eave + 1.5)];
    const left = canopy(start, -0.1, eave - 0.1), right = canopy(end, -0.1, eave - 0.1);
    const peak = tips[0].clone().addScaledVector(UP, -0.36), seam = left.clone().lerp(right, 0.5);
    for (const end of [left, right]) {
      const triangle = [end, seam, seam.clone().lerp(peak, 0.6), peak];
      mesh.quad(triangle, 'plaster', soffit);
      mesh.quad(triangle.toReversed(), 'plaster', soffit);
    }
    for (const side of [start, end]) {
      const flank = [canopy(side, -0.1, eave), canopy(side, 8, eave - 0.15)];
      const top = [flank[0], flank[1], tips[1], tips[0]];
      const upward = top[1].clone().sub(top[0]).cross(top[3].clone().sub(top[0])).y > 0;
      mesh.quad(upward ? top : top.toReversed(), 'metal', brown);
      mesh.quad((upward ? top.toReversed() : top).map(p => p.clone().addScaledVector(UP, -0.22)), 'plaster', soffit);
      for (const [a, b] of [[flank[0], tips[0]], [tips[0], tips[1]]]) {
        const rib = [a, b, b.clone().addScaledVector(UP, -0.45), a.clone().addScaledVector(UP, -0.45)];
        mesh.quad(rib, 'metal', brown);
        mesh.quad(rib.toReversed(), 'metal', brown);
      }
    }
    const post = canopy(start, out + 0.7, 0), here = edge[Math.round(start)];
    const frame = { origin: post, x: new Vector3(-here.oz, 0, here.ox), z: new Vector3(here.ox, 0, here.oz) };
    mesh.box(frame, [-0.19, 0.19], [walk(here, out).y - 0.15, eave], [-0.22, 0.22], 'plaster', PALE);
  }
}

/** Below the west end of the car park two walls of rubble with a grass bank between them, before the bare concrete that carries its edge: metres outside the asphalt of the upper and the lower one, and how high they are. */
const BANK = { near: 1.29, far: 12.5, high: 1.5, low: 1.5 };
function buildBank(mesh, groundAt) {
  const edge = YARD_EDGE.filter(({ x, z }) => x < 778 && z < -1568 && z > -1591), { near, far, high, low } = BANK, ROWS = 8, rows = edge.map(p => {
    const place = o => ({ x: p.x + p.ox * o, z: p.z + p.oz * o }), top = roadSurfaceHeightAt(p.x, p.z) - 0.05, end = place(far), least = groundAt(end.x, end.z) + low;
    const bank = Array.from({ length: ROWS + 1 }, (_, k) => { const o = near + (far - near) * k / ROWS, { x, z } = place(o); return new Vector3(x, Math.max(top - high + (least - top + high) * k / ROWS, groundAt(x, z) + 0.12), z); }), foot = place(far + 0.2);
    return { out: new Vector3(p.ox, 0, p.oz), top: bank[0].clone().setY(top), bank, foot: new Vector3(foot.x, Math.min(bank[ROWS].y - 0.2, groundAt(foot.x, foot.z) - 0.5), foot.z) };
  });
  const quad = (points, look, tile, color, part) => { const n = points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0])); mesh.quad(n.dot(look) < 0 ? points.toReversed() : points, tile, color, part); };
  /** A wall in pieces as high as the stones of its tile. */
  const wall = (a, b, c, d, look, u) => { const n = Math.max(1, Math.round((a.y - c.y) / 1.2)); for (let k = 0; k < n; k++) quad([c.clone().lerp(a, k / n), d.clone().lerp(b, k / n), d.clone().lerp(b, (k + 1) / n), c.clone().lerp(a, (k + 1) / n)], look, 'rubble', ROCK, [u, 0, u + 0.5, 1]); };
  rows.slice(1).forEach((b, i) => {
    const a = rows[i], u = i % 2 / 2;
    wall(a.top, b.top, a.bank[0].clone().setY(a.bank[0].y - 0.3), b.bank[0].clone().setY(b.bank[0].y - 0.3), a.out, u);
    wall(a.bank[ROWS], b.bank[ROWS], a.foot, b.foot, a.out, u);
    for (let k = 1; k <= ROWS; k++) quad([a.bank[k], b.bank[k], b.bank[k - 1], a.bank[k - 1]], UP, 'turf', WHITE, [u, k % 2 / 2, u + 0.5, k % 2 / 2 + 0.5]);
  });
  // Where the ground at its ends lies lower, a face closes the space below.
  for (const [row, look] of [[rows[0], rows[0].top.clone().sub(rows[1].top)], [rows.at(-1), rows.at(-1).top.clone().sub(rows.at(-2).top)]]) for (let k = 0; k < ROWS; k++) {
    const [a, b] = [row.bank[k], row.bank[k + 1]], under = v => v.clone().setY(Math.min(v.y - 0.1, groundAt(v.x, v.z) - 0.4));
    quad([under(a), under(b), b, a], look, 'turf', WHITE, [k % 2 / 2, 0, k % 2 / 2 + 0.5, 1]);
  }
}
