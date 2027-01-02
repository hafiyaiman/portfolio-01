// What stands along the edge of the real road: walls of rubble, clipped hedges, parapets, footways and verges, by the runs that edgeRuns() of climb/road.mjs reads from the table.
// Every wall has a plain core for the distance, where the picture of the roadside is not drawn. dividers.mjs uses the same walls and cores.
import { Vector3 } from 'three';
import { climbFrame } from '../../components/game/environment/climb.ts';
import { ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { LEDGE } from '../climb/road.mjs';
import { putHedge } from './hedge.mjs';
import { LEFT, RIGHT } from './roadside.mjs';
import { hash } from './signs.mjs';

/** Colours of the cores: about the mean of what covers them. `concrete` is also the dividing wall, dark with rain and moss. */
export const CORES = { stone: [0.2, 0.19, 0.16], hedge: [0.06, 0.11, 0.035], concrete: [0.2, 0.2, 0.175], chevron: [0.55, 0.36, 0.03] };
/** Height above the road at which every wall has a seam: what lies above goes when a car breaks through (DRAWN in breakaway/cut.ts). */
export const SEAM = 0.12;
/** Metres from the barrier to a wall, its greatest thickness, its foot under the road, the length of a piece, metres from a wall to its core, and the most that a piece may stray from the line. */
const GAP = 0.025, THICK = 0.345, FOOT = -0.2, PIECE = 1.2, INSET = 0.04, STRAY = 0.01;
/** Metres that a picture covers along and up a wall. Concrete is cast in panels as long as its picture, which does not repeat: some show it mirrored. */
export const LONG = 2 * PIECE;
const HIGH = 1.2;
export const STONE = [1, 1, 0.97], CONCRETE = [0.66, 0.66, 0.6];
const RUST = [0.62, 0.3, 0.1], YELLOW = [1, 0.66, 0.05], BLACK = [0.07, 0.07, 0.075];
/** Width of a band on a chevron wall, along it. */
const BAND = PIECE / 2;

const mix = (a, b, t) => a + (b - a) * t, blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), within = t => Math.max(0, Math.min(1, t));
/** 0 to 1 and back again, for pictures that do not repeat. */
const fold = n => { const t = Math.abs(n) % 2; return t > 1 ? 2 - t : t; };
/** Tone of old stone and concrete: it changes slowly along a wall, and the foot is dark with dirt. */
export const weathered = (color, seed) => (s, high) => {
  const k = Math.floor(s / 3), tone = (0.84 + 0.16 * mix(hash(k, seed, 983), hash(k + 1, seed, 983), s / 3 - k)) * (high <= SEAM ? mix(0.6, 0.85, within(high / SEAM)) : 1);
  return color.map(v => v * tone);
};

/** What changes along a line. `lip` is how much lower turf lies at the asphalt, where a line has it. */
const KEYS = ['x', 'y', 'z', 'ox', 'oz', 'lip'], between = (a, b, t) => Object.fromEntries(['s', ...KEYS].filter(key => key in a).map(key => [key, mix(a[key], b[key], t)]));
/** Cuts a line of { x, y, z, ox, oz } into sections: every `piece` metres, at `more`, and at those of its own places where a straight piece would leave it. Each has `s`, its metres along the line. */
export function sectionsOf(line, { piece = PIECE, more = [] } = {}) {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
  const to = at.at(-1), marks = [0, to, ...more];
  for (let s = piece; s < to; s += piece) marks.push(s);
  let next = 1;
  const on = s => {
    while (next < line.length - 1 && at[next] < s) next++;
    while (next > 1 && at[next - 1] > s) next--;
    return { ...between(line[next - 1], line[next], within((s - at[next - 1]) / (at[next] - at[next - 1] || 1))), s };
  };
  const sections = [], follow = (a, b) => {
    let worst = STRAY, place;
    for (let i = next; i < line.length && at[i] < b.s; i++) if (at[i] > a.s + 1e-3 && at[i] < b.s - 1e-3) {
      const t = (at[i] - a.s) / (b.s - a.s), off = Math.hypot(...KEYS.filter(key => key in a).map(key => mix(a[key], b[key], t) - line[i][key]));
      if (off > worst) { worst = off; place = at[i]; }
    }
    if (place === undefined) { sections.push(b); return; }
    const middle = on(place);
    on(a.s); follow(a, middle); on(place); follow(middle, b);
  };
  for (const s of marks.filter(s => s >= 0 && s <= to).sort((a, b) => a - b)) {
    const last = sections.at(-1);
    if (!last) { sections.push(on(s)); continue; }
    if (s - last.s < 1e-3) continue;
    const end = on(s);
    on(last.s); follow(last, end);
  }
  return sections;
}
/** The sections without the first and the last `trim` metres, on the same straight pieces. */
function trimmed(sections, trim) {
  const from = trim, to = sections.at(-1).s - trim, at = s => { const i = Math.max(1, sections.findIndex(section => section.s >= s)), [a, b] = [sections[i - 1], sections[i]]; return between(a, b, (s - a.s) / (b.s - a.s)); };
  return from < to ? [at(from), ...sections.filter(({ s }) => s > from + 1e-3 && s < to - 1e-3), at(to)] : [];
}
const pointOn = ({ x, y, z, ox, oz }, [out, high]) => new Vector3(x + ox * out, y + high, z + oz * out);
/** Whether a line has its outside on the other hand than faces need that run along it and then up. */
const isTurned = ([a, b]) => (b.x - a.x) * a.oz - (b.z - a.z) * a.ox > 0;
/** Faces of a profile: its points two by two, with the way each looks. */
const facesOf = profile => profile.slice(1).map((b, i) => {
  const a = profile[i], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, b, long, looks: [-(b[1] - a[1]) / long, (b[0] - a[0]) / long] };
});
const normalAt = ({ ox, oz }, [out, up]) => new Vector3(ox * out, up, oz * out).normalize();

/** Lays the faces of a profile along sections. `vertex(mesh, section, face, end, piece)` adds what a point needs besides place and normal; neighbours share their points unless `breaks(i)`. */
function putFaces(mesh, sections, profile, vertex, breaks = () => false) {
  const turned = isTurned(sections);
  facesOf(profile).forEach((face, f) => {
    const put = (section, piece) => [face.a, face.b].map((point, end) => {
      mesh.positions.push(...pointOn(section, point).toArray());
      mesh.normals.push(...normalAt(section, face.looks).toArray());
      vertex(section, f, end, piece);
      return mesh.positions.length / 3 - 1;
    });
    let before = put(sections[0], 0);
    for (let i = 1; i < sections.length; i++) {
      const now = put(sections[i], i - 1), [a, d, b, c] = [...before, ...now];
      mesh.indices.push(...turned ? [a, c, b, a, d, c] : [a, b, c, a, c, d]);
      before = i + 1 < sections.length && breaks(i) ? put(sections[i], i) : now;
    }
  });
}

/** Parts of the rectangle from s0 to s1 and w0 to w1 between the lines s - lean * w = k * BAND: { corners: [s, w][], k }. */
function bandsIn(s0, s1, w0, w1, lean) {
  const along = ([s, w]) => (s - lean * w) / BAND, parts = [];
  let rest = [[s0, w0], [s1, w0], [s1, w1], [s0, w1]];
  const half = (corners, k, way) => corners.flatMap((p, i) => {
    const q = corners[(i + 1) % corners.length], [a, b] = [p, q].map(v => way * (along(v) - k)), cut = a * b < -1e-12 ? [[mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]] : [];
    return a >= -1e-9 ? [p, ...cut] : cut;
  });
  const values = rest.map(along), last = Math.ceil(Math.max(...values) - 1e-6);
  for (let k = Math.floor(Math.min(...values) + 1e-6) + 1; k <= last; k++) {
    const part = half(rest, k, -1);
    if (part.length > 2) parts.push({ corners: part, k: k - 1 });
    rest = half(rest, k, 1);
  }
  return parts;
}

/**
 * A closed wall along a line of { x, y, z, ox, oz }. `profile` are points [metres to the side of ox, oz; metres above y] from the foot on the near side over the top to the other foot; its second and its last but one lie at the seam.
 * `tint(s, high)` gives the colour over the tile, `piece` is the longest piece, at most LONG, and `more` are places for further cuts. With `blocks` every piece is a block of its own, whose middle `tint` gets too. With `lean(s)`, 1 or -1, black bands at 45 degrees cover it, their tops ahead on the line or behind.
 */
export function putWall(mesh, line, profile, { tile, tint, piece, more, blocks, lean, closed = false }) {
  const { u0, v0, u1, v1 } = mesh.uv[tile], sections = sectionsOf(line, { piece, more });
  if (sections.length < 2) return;
  const cellAt = i => Math.floor((sections[i].s + sections[i + 1].s) / 2 / LONG), turnedRound = cell => tile === 'concrete' && hash(cell, Math.round(line[0].x), 997) > 0.5;
  const across = (s, cell) => { const t = within(s / LONG - cell); return mix(u0, u1, turnedRound(cell) ? 1 - t : t); }, down = w => mix(v0, v1, within(w / HIGH));
  // The picture hangs from the top edge on either side.
  const top = Math.max(...profile.map(p => p[1])), first = profile.findIndex(p => p[1] === top), last = profile.findLastIndex(p => p[1] === top), walked = [0];
  facesOf(profile).forEach((face, i) => walked.push(walked[i] + face.long));
  const hang = (f, w) => f < first ? walked[first] - w : f < last ? w - walked[first] : w - walked[last];
  if (!lean) putFaces(mesh, sections, profile, ({ s }, f, end, piece) => {
    mesh.uvs.push(across(s, cellAt(piece)), down(hang(f, walked[f + end])));
    mesh.colors.push(...tint(s, profile[f + end][1], (sections[piece].s + sections[piece + 1].s) / 2));
  }, i => blocks || cellAt(i) !== cellAt(i - 1));
  else {
    const turned = isTurned(sections);
    for (let i = 0; i + 1 < sections.length; i++) facesOf(profile).forEach((face, f) => {
      const a = sections[i], b = sections[i + 1], way = lean((a.s + b.s) / 2);
      for (const { corners, k } of bandsIn(a.s, b.s, walked[f], walked[f + 1], way)) {
        if (turned) corners.reverse();
        // Where the lean changes, the bands of both sides meet in a point of one colour.
        const black = (k + (way > 0 ? 1 : 0)) % 2 === 0;
        const spots = corners.map(([s, w]) => { const t = (s - a.s) / (b.s - a.s), u = (w - walked[f]) / face.long; return { s, w, section: between(a, b, t), point: [mix(face.a[0], face.b[0], u), mix(face.a[1], face.b[1], u)] }; });
        mesh.face(spots.map(({ section, point }) => pointOn(section, point)), spots.map(({ s, w }) => [across(s, cellAt(i)), down(hang(f, w))]),
          spots.map(({ s, point }) => tint(s, point[1]).map((v, c) => black ? v * BLACK[c] : v * YELLOW[c])), spots.map(({ section }) => normalAt(section, face.looks)));
      }
    });
  }
  if (closed) return;
  /** Points of the faces from `f` up to `to` at an end, with those where a band crosses it, so that no crack opens. */
  const rim = (s, f, to) => Array.from({ length: to - f }, (_, i) => f + i).flatMap(f => {
    const [a, b] = [profile[f], profile[f + 1]], long = walked[f + 1] - walked[f], way = lean?.(Math.min(s, sections.at(-1).s - 1e-3)), crossed = [];
    if (lean) for (let k = Math.floor(Math.min(s - way * walked[f], s - way * walked[f + 1]) / BAND); k <= (s + walked[f + 1]) / BAND; k++) { const u = ((s - k * BAND) / way - walked[f]) / long; if (u > 1e-6 && u < 1 - 1e-6) crossed.push(u); }
    return [a, ...crossed.sort((u, v) => u - v).map(u => [mix(a[0], b[0], u), mix(a[1], b[1], u)])];
  });
  const end = profile.length - 1;
  for (const [section, ahead] of [[sections[0], false], [sections.at(-1), true]]) for (const shape of [[...rim(section.s, 0, 1), profile[1], ...rim(section.s, end - 1, end), profile[end]], [...rim(section.s, 1, end - 1), profile[end - 1]]]) {
    const points = ahead === isTurned(sections) ? shape : shape.toReversed();
    mesh.face(points.map(p => pointOn(section, p)), points.map(([out, up]) => [mix(u0, u1, within((out - profile[0][0]) / LONG)), down(top - up)]), points.map(([, up]) => lean ? tint(section.s, up).map((v, c) => v * YELLOW[c]) : tint(section.s, up)));
  }
}

/** The profile `by` metres inside another one; its feet stay as deep. Its top lies a little deeper, for where the road drops steeply. */
const insideOf = (profile, by) => {
  const faces = facesOf(profile), top = Math.max(...profile.map(p => p[1]));
  return profile.map(([out, high], i) => {
    const a = (faces[i - 1] ?? faces[i]).looks, b = (faces[i] ?? faces[i - 1]).looks, share = by / (1 + a[0] * b[0] + a[1] * b[1]);
    return [out - (a[0] + b[0]) * share, high - (a[1] + b[1]) * share * (high === top ? 1.35 : 1)];
  });
};
/** The plain core of a wall: front, top and back, just inside `profile`. `trim` metres are left out at both ends; `piece` is the longest piece where nothing ever breaks. */
export function putCore(flat, line, profile, color, { piece, trim = 0.1, inset = INSET } = {}) {
  const sections = trimmed(sectionsOf(line, { piece }), trim);
  if (sections.length > 1) putFaces(flat, sections, insideOf(profile, inset), () => flat.colors.push(...color));
}
/** An empty collector for cores. */
export const createFlat = () => ({ positions: [], normals: [], indices: [], colors: [] });

/** A wall with an upright back, `slope` metres thinner at the top in front. */
const upright = (high, slope = 0, from = GAP) => [[from, FOOT], [from, SEAM], [from + slope, high], [from + THICK, high], [from + THICK, SEAM], [from + THICK, FOOT]];
/** The clipped hedge on its wall: half its width, its greatest height above the road, and half the width and the height of its core, inside the lowest crease. */
const HEDGE = { base: 0.5, half: 0.17, high: 1.2, core: 0.05, coreHigh: 0.9 };
/** By how much a line turns at a place. In a tight corner a hedge is slimmer, or its straight pieces would reach over the barrier. */
const sharp = (line, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; return Math.hypot(a.ox - b.ox, a.oz - b.oz); };
/** putHedge lets its highest shrub stand 3% over the height it is given. */
const TALLEST = 1.03;
/** Metres at either end of a hedge where its round end is lower than its core. */
const ROUND = 0.6;
/**
 * A clipped hedge on top of a wall, `middle` metres to the side of its line, and its plain core. `base` is the top of the wall, `half` half the width of the hedge and `high` its greatest height above the road, a number or what gives one for each place of the line.
 * `core` and `coreHigh` are half the width and the height of the core, inside the lowest crease; `piece` is as for putCore.
 */
export function putHedgeOn(mesh, flat, line, { base, half, high, middle = 0, core, coreHigh, piece, seed }) {
  const level = (x, z, t) => { const i = Math.min(line.length - 2, Math.floor(t)); return mix(line[i].y, line[i + 1].y, t - i) + base; }, highAt = typeof high === 'function' ? high : () => high;
  putHedge(mesh, line.map(({ x, z, ox, oz }, i) => ({ x: x + ox * middle, z: z + oz * middle, half: half - Math.min(0.04, sharp(line, i) * 0.2), high: (highAt(i) - base) / TALLEST })), level, { low: 0.05, seed, sprigs: false });
  // Round a corner as sharp as a hairpin's inner edge the leaves take a short cut, and the core stops on either side of it.
  const parts = [[line[0]]];
  line.slice(1).forEach((p, i) => { parts.at(-1).push(p); if (sharp(line, i + 1) > 0.6) parts.push([p]); });
  for (const part of parts) if (part.length > 1) putCore(flat, part, [[middle - core, base - INSET], [middle - core, coreHigh], [middle + core, coreHigh], [middle + core, base - INSET]], CORES.hedge, { piece, trim: ROUND, inset: 0 });
}

/** Rust that runs down from the top of a parapet: the colour, and where its streaks begin, peak and end. */
function rusty(line, seed) {
  const plain = weathered(CONCRETE, seed), streaks = [];
  for (let s = 0.4, k = 0; s < lengthOf(line); s += 0.9 + 1.8 * hash(k, seed, 991), k++) streaks.push({ s, wide: 0.07 + 0.2 * hash(k, seed, 992), strong: 0.45 + 0.55 * hash(k, seed, 993) });
  const tint = (s, high) => {
    const share = streaks.reduce((most, streak) => Math.max(most, streak.strong * (1 - Math.abs(s - streak.s) / streak.wide)), 0);
    return blend(plain(s, high), RUST, share * mix(0.45, 1, within(high / 0.95)));
  };
  return { tint, more: streaks.flatMap(({ s, wide }) => [s - wide, s, s + wide]) };
}
const lengthOf = line => line.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0, 0);

/** Which way the bands of a chevron wall lean along its line: as the bend turns, seen from the road. Every change falls where a band begins. */
function leanOf({ road, side }, line) {
  const frame = road === 'climb' ? climbFrame : d => roadFrame(((d % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH / ROAD_LENGTH), CELL = PIECE;
  const ahead = Math.sign(line.at(-1).d - line[0].d), turns = [];
  // Drivers keep left, so on the climb those going down pass the walls of side -1.
  const travel = road === 'climb' && side === RIGHT ? -1 : 1;
  for (const { s, d } of cellsOf(line, CELL)) {
    const a = frame(d - 12).tangent, b = frame(d + 12).tangent, bend = a.x * b.z - a.z * b.x;
    turns[Math.round(s / CELL)] = Math.abs(bend) < 0.06 ? 0 : bend > 0 ? RIGHT : LEFT;
  }
  const leans = turns.map((_, i) => {
    let turn = 0;
    for (let k = 0; k < turns.length && !turn; k++) turn = turns[i - k] || turns[i + k] || 0;
    // Outside a bend its arrows point onwards, inside it back.
    return (side === -turn ? 1 : -1) * travel * ahead;
  });
  return s => leans[Math.min(leans.length - 1, Math.floor(s / CELL))];
}
/** The route metre of the place nearest to every `cell` metres of a line. */
function cellsOf(line, cell) {
  const found = [];
  let walked = 0;
  line.forEach((p, i) => {
    if (i) walked += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z);
    while (found.length * cell <= walked) found.push({ s: found.length * cell, d: p.d });
  });
  return found;
}

/** A line whose every place looks square away from it, as inside a tight bend those of the pavement do not. Its ends keep their direction, which the next run shares. */
function squared(line) {
  const kept = [line[0]], last = line.at(-1), far = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) > 0.15;
  for (const p of line.slice(1, -1)) if (far(p, kept.at(-1)) && far(p, last)) kept.push(p);
  kept.push(last);
  return kept.map((p, i) => {
    const a = kept[i - 1], b = kept[i + 1];
    if (!a || !b) return p;
    const long = Math.hypot(b.x - a.x, b.z - a.z), x = (b.z - a.z) / long, z = (a.x - b.x) / long, way = x * p.ox + z * p.oz < 0 ? -1 : 1;
    return { ...p, ox: x * way, oz: z * way };
  });
}

/** The walls and hedges of the runs, and their cores in `flat`. Lengths count along the barrier, behind which they stand. */
export function buildEdges(mesh, flat, runs) {
  for (const run of runs) {
    const { type, places, closed } = run, seed = Math.round(places[0].d) + (run.side > 0 ? 0 : 50021);
    const line = squared(places.map(({ x, y, z, ox, oz, rail, d }) => ({ x: x + ox * rail, y, z: z + oz * rail, ox, oz, d })));
    const wall = (profile, look, color) => { putWall(mesh, line, profile, { closed, ...look }); putCore(flat, line, profile, color, closed ? { trim: 0 } : {}); };
    const stone = { tile: 'rubble', tint: weathered(STONE, seed) }, concrete = { tile: 'concrete', tint: weathered(CONCRETE, seed) }, PARAPET = upright(0.95, 0.14);
    if (type === 'stone') wall(upright(0.6), stone, CORES.stone);
    if (type === 'footway') wall(upright(0.9), stone, CORES.stone);
    if (type === 'parapet') wall(PARAPET, concrete, CORES.concrete);
    if (type === 'stained') wall(PARAPET, { tile: 'concrete', ...rusty(line, seed) }, CORES.concrete);
    if (type === 'chevron') wall(PARAPET, { tile: 'concrete', tint: weathered([1, 1, 1], seed), lean: leanOf(run, line) }, CORES.chevron);
    if (type === 'hedge') {
      wall(upright(HEDGE.base), stone, CORES.stone);
      putHedgeOn(mesh, flat, line, { ...HEDGE, middle: GAP + THICK / 2, seed });
    }
  }
}

/** Metres that turf and paving lie above the concrete shoulder, and from the asphalt to them. */
const LIFT = 0.02, BESIDE = 0.02;
/** Turf along verges, in `mesh.turf`, and the paving of footways, from the asphalt to the end of the shoulder; a kerb stands over its edge. */
export function buildEdgeGround(mesh, runs) {
  for (const { type, places } of runs) {
    if (type !== 'verge' && type !== 'footway') continue;
    const wide = LEDGE - ROAD_WIDTH / 2, fall = places[0].ledge - places[0].y, shoulder = out => mix(-0.01, fall, out / wide);
    // At a corner shared with a small road the concrete lies lower.
    const line = places.map(place => ({ ...place, lip: place.step ? shoulder(0) - fall : 0 })), profile = [BESIDE, wide].map(out => [out, shoulder(out) + LIFT]);
    if (type === 'verge') putTurf(mesh, line, profile); else putStrip(mesh, line, profile, 'concrete', weathered(CONCRETE, Math.round(places[0].d)));
  }
}
/** One upward face along a line, from one point of its profile to the other. `vertex(section, end)` adds what a point needs besides place and normal. */
function putUp(mesh, line, profile, piece, vertex) {
  putFaces(mesh, sectionsOf(line, { piece }), profile, (section, f, end) => {
    if (!end) mesh.positions[mesh.positions.length - 2] -= section.lip ?? 0;
    vertex?.(section, end);
  });
}
function putStrip(mesh, line, profile, tile, tint) {
  const { u0, v0, u1, v1 } = mesh.uv[tile];
  putUp(mesh, line, profile, PIECE, ({ s }, end) => {
    mesh.uvs.push(mix(u0, u1, fold(s / LONG)), mix(v0, v1, end * (profile[1][0] - profile[0][0]) / LONG));
    mesh.colors.push(...tint(s, 1));
  });
}
/** A strip of turf. */
export const putTurf = (mesh, line, profile, piece = PIECE) => putUp(mesh.turf, line, profile, piece);
