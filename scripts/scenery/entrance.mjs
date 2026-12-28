// The entrance at Genting Sempah: guardhouse, island, chains, and the wall with the name, painted from the toll's picture. ../climb/entrance.mjs says where all of it stands.
import { Vector3 } from 'three';
import { climbFrame, climbSurfaceAt } from '../../components/game/environment/climb.ts';
import { bandAt } from '../../components/game/environment/toll.ts';
import { besideRoad, CHAIN, GUARDHOUSE, GUARDHOUSE_FRAME, ISLAND, placeAt, SIGN } from '../climb/entrance.mjs';
import { putBush, putHedge } from './hedge.mjs';
import { Mesh, UP, WHITE } from './roadside.mjs';

const PLASTER = [0.8, 0.79, 0.74], RUST = [0.3, 0.17, 0.1];
/** Height of the island's kerb. */
const KERB = 0.32;
const middleAt = d => -bandAt(d) / 2, on = (d, across, up = 0) => { const { x, z } = placeAt(d, across); return new Vector3(x, climbSurfaceAt(d, x, z) + up, z); };

/** Black and white kerb with turf inside, pointed towards the drivers going up. */
function buildIsland(mesh) {
  const half = d => (bandAt(d) / 2 + 0.28) * Math.min(1, 0.35 + 0.65 * Math.sqrt(Math.min(1, (d - ISLAND.from) / 1.6))), stops = [0, 0.15, 0.5, 1, 1.6].map(s => ISLAND.from + s);
  while (stops.at(-1) < ISLAND.to - 0.01) stops.push(Math.min(ISLAND.to, stops.at(-1) + 1.2));
  const edge = (d, side, up, inside = 0) => on(d, middleAt(d) + side * (half(d) - inside), up), BLOCK = 2.4;
  stops.slice(1).forEach((b, i) => {
    const a = stops[i], part = [(a - ISLAND.from) % BLOCK / BLOCK, 0, (a - ISLAND.from) % BLOCK / BLOCK + (b - a) / BLOCK, 1].map((v, k, all) => k === 2 ? Math.min(1, all[2]) : v);
    for (const side of [1, -1]) {
      // Seen from its lane, the kerb on the left of a driver going up runs downhill from left to right.
      const [p, q] = side > 0 ? [b, a] : [a, b], own = side > 0 ? [part[2], 0, part[0], 1] : part;
      mesh.quad([edge(p, side, -0.12), edge(q, side, -0.12), edge(q, side, KERB), edge(p, side, KERB)], 'kerbBlocks', WHITE, own);
      mesh.quad([edge(p, side, KERB), edge(q, side, KERB), edge(q, side, KERB, 0.16), edge(p, side, KERB, 0.16)], 'kerbBlocks', WHITE, [own[0], 0, own[2], 0.3]);
    }
    mesh.quad([edge(a, -1, KERB - 0.03, 0.16), edge(b, -1, KERB - 0.03, 0.16), edge(b, 1, KERB - 0.03, 0.16), edge(a, 1, KERB - 0.03, 0.16)], 'turf', WHITE);
  });
  const { from, to } = ISLAND;
  mesh.quad([edge(from, 1, -0.12), edge(from, -1, -0.12), edge(from, -1, KERB), edge(from, 1, KERB)], 'kerbBlocks', WHITE, [0, 0, 0.5, 1]);
  mesh.quad([edge(to, -1, -0.12), edge(to, 1, -0.12), edge(to, 1, KERB), edge(to, -1, KERB)], 'kerbBlocks', WHITE);
  const level = (x, z, t, base, gap) => on(base + t * gap, 0).y + KERB - 0.05;
  const hedge = (a, b, across, half, high, seed) => { const gap = (b - a) / 6; putHedge(mesh, Array.from({ length: 7 }, (_, i) => { const d = a + gap * i, { x, z } = placeAt(d, middleAt(d) + across); return { x, z, half, high }; }), (x, z, t) => level(x, z, t, a, gap), { low: 0.1, seed }); };
  hedge(ISLAND.house + 3.6, ISLAND.to - 1.2, -0.75, 0.85, 0.72, 71);
  hedge(ISLAND.house + 3.6, ISLAND.to - 1.2, 0.75, 0.85, 0.72, 72);
  for (const [d, across, radius] of [[ISLAND.from + 1.5, 0, 0.42], [ISLAND.from + 2.5, 0.75, 0.38], [ISLAND.from + 2.5, -0.75, 0.4]]) putBush(mesh, on(d, middleAt(d) + across, KERB - 0.05), radius, Math.round(d * 7 + across * 10));
}

/** Rubble below, windows with many panes, dark timber on white plaster, and a hipped roof of grey tiles with a small gable on every side. */
function buildHouse(mesh) {
  const { half: [HX, HZ], floor: FLOOR, sill: SILL, head: HEAD, eaves: EAVES } = GUARDHOUSE, own = GUARDHOUSE_FRAME;
  // Towards the drivers going up, whose right hand is the frame's x.
  const origin = new Vector3(own.origin.x, own.origin.y, own.origin.z), x = new Vector3(own.x.x, 0, own.x.z), z = new Vector3(own.z.x, 0, own.z.z), frame = { origin, x, z };
  const at = (a, b, c) => origin.clone().addScaledVector(x, a).addScaledVector(UP, b).addScaledVector(z, c), box = (...rest) => mesh.box(frame, ...rest);
  box([-HX - 0.2, HX + 0.2], [-0.2, FLOOR], [-HZ - 0.3, HZ + 0.3], 'concrete', [0.75, 0.75, 0.72], { skip: 'bottom' });
  /** The four walls: way out, way to the right of who looks at it, half the width, depth. */
  const sides = [[z, x, HX, HZ], [x, z.clone().negate(), HZ, HX], [z.clone().negate(), x.clone().negate(), HX, HZ], [x.clone().negate(), z, HZ, HX]];
  sides.forEach(([out, side, half, deep], k) => {
    const p = (a, b, c = 0) => origin.clone().addScaledVector(side, a).addScaledVector(UP, b).addScaledVector(out, deep + c), face = (a, b, y0, y1, tile, color = WHITE, part, c = 0) => mesh.quad([p(a, y0, c), p(b, y0, c), p(b, y1, c), p(a, y1, c)], tile, color, part);
    const inner = half - 0.16, wide = half * 2 / 3.2;
    face(-half, half, FLOOR, SILL, 'rubble', [0.92, 0.9, 0.86], [0, 0, wide * 0.8, 0.6]);
    // The door is on the side of the way down, in the half farther from the drivers going up.
    const door = k === 1;
    face(-inner, door ? 0.15 : inner, SILL, HEAD, 'kioskWindow', WHITE, [0, 0, door ? 0.5 : 1, 1], -0.05);
    if (door) face(0.15, inner, FLOOR, HEAD, 'kioskDoor', WHITE, undefined, 0.012);
    face(-half, half, HEAD, EAVES, 'kioskBand', WHITE, undefined, 0.004);
    const frameOf = { origin: origin.clone().addScaledVector(out, deep), x: side, z: out };
    mesh.box(frameOf, [-half, door ? 0.12 : half], [SILL - 0.07, SILL + 0.03], [-0.02, 0.07], 'concrete', PLASTER);
  });
  // Corner posts from the slab to the eaves.
  for (const a of [-1, 1]) for (const c of [-1, 1]) box([a * HX - 0.13, a * HX + 0.13], [FLOOR - 0.02, EAVES], [c * HZ - 0.13, c * HZ + 0.13], 'plaster', WHITE, { skip: 'top bottom' });

  const OX = HX + 0.52, OZ = HZ + 0.62, RIDGE = 4.72, LONG = 0.35, low = EAVES - 0.1;
  box([-OX, OX], [low - 0.14, low], [-OZ, OZ], 'timber', WHITE, { skip: 'top' });
  const c = [at(-OX, low, OZ), at(OX, low, OZ), at(OX, low, -OZ), at(-OX, low, -OZ)], r = [at(0, RIDGE, LONG), at(0, RIDGE, -LONG)];
  const slope = (points, uvs) => { const { u0, v0, u1, v1 } = mesh.uv.roofTiles; mesh.face(points, uvs.map(([s, t]) => [u0 + (u1 - u0) * s, v1 + (v0 - v1) * t]), [0.92, 0.93, 0.95]); };
  slope([c[0], c[1], r[0]], [[0, 0], [1, 0], [0.5, 1]]);
  slope([c[2], c[3], r[1]], [[0, 0], [1, 0], [0.5, 1]]);
  slope([c[1], c[2], r[1], r[0]], [[0, 0], [1, 0], [0.62, 1], [0.38, 1]]);
  slope([c[3], c[0], r[0], r[1]], [[0, 0], [1, 0], [0.62, 1], [0.38, 1]]);
  // Round ridge tiles.
  const ridge = (a, b) => mesh.tube([a, a.clone().lerp(b, 0.5), b], [0.085, 0.085, 0.085], 6, 'ridgeTile', WHITE, UP.clone().addScaledVector(x, 0.31).normalize());
  for (const [a, b] of [[c[0], r[0]], [c[1], r[0]], [c[2], r[1]], [c[3], r[1]], [r[0], r[1]]]) ridge(a, b);
  // A gable out of every slope.
  for (const [out, side, reach, run] of [[z, x, OZ, OZ - LONG], [x, z.clone().negate(), OX, OX], [z.clone().negate(), x.clone().negate(), OZ, OZ - LONG], [x.clone().negate(), z, OX, OX]]) {
    const y0 = low + (RIDGE - low) * 0.3, y1 = low + (RIDGE - low) * 0.86, back = y => reach - run * (y - low) / (RIDGE - low), front = back(y0) + 0.02, HALF = 0.62;
    const g = (a, y, o) => origin.clone().addScaledVector(side, a).addScaledVector(UP, y).addScaledVector(out, o), tri = (points, uvs, tile) => { const t = mesh.uv[tile]; mesh.face(points, uvs.map(([s, v]) => [t.u0 + (t.u1 - t.u0) * s, t.v1 + (t.v0 - t.v1) * v]), WHITE); };
    tri([g(-HALF, y0, front), g(HALF, y0, front), g(0, y1, front)], [[0, 0], [1, 0], [0.5, 1]], 'kioskGable');
    const far = back(y1) - 0.03, over = front + 0.14, W = HALF + 0.14, foot = y0 - 0.14, top = y1 + 0.05, end = back(foot);
    for (const s of [1, -1]) {
      const own = [g(s * W, foot, over), g(s * W, foot, end), g(0, top, far), g(0, top, over)], uvs = [[0, 0], [0.12, 0], [0.4, 0.5], [0, 0.5]];
      tri(s > 0 ? own : own.toReversed(), s > 0 ? uvs : uvs.toReversed(), 'roofTiles');
      // Barge board under its front edge, seen from below and in front.
      const board = [g(s * W, foot - 0.1, over), g(s * W, foot + 0.02, over), g(0, top + 0.02, over), g(0, top - 0.12, over)];
      mesh.quad(s > 0 ? board : board.toReversed(), 'timber', WHITE);
    }
    ridge(g(0, top, over), g(0, top, far));
  }
  // What it is, on a blue plate below the window towards the drivers going up, and a pole for the barrier that stands open.
  mesh.quad([at(-0.75, 0.86, HZ + 0.03), at(0.75, 0.86, HZ + 0.03), at(0.75, 1.22, HZ + 0.03), at(-0.75, 1.22, HZ + 0.03)], 'policePost', WHITE);
}

/** Posts in red and white with a chain hanging between them, and what stops a car there. */
function buildChains(mesh, solid) {
  const GAP = 2.4, posts = [];
  for (let d = CHAIN.from; d <= CHAIN.to; d += GAP) posts.push(on(d, middleAt(d)));
  posts.forEach((p, i) => {
    const up = y => p.clone().addScaledVector(UP, y), side = climbFrame(CHAIN.from + i * GAP).right;
    mesh.tube([up(-0.05), up(0.95)], [0.055, 0.055], 8, 'postBands', WHITE, side);
    mesh.tube([up(0.95), up(0.97)], [0.055, 0.002], 8, 'metal', RUST, side);
    mesh.tube([up(-0.02), up(0.05)], [0.14, 0.12], 8, 'concrete', WHITE, side);
    const next = posts[i + 1];
    if (!next) return;
    const hang = Array.from({ length: 9 }, (_, k) => { const t = k / 8, q = up(0.82).lerp(next.clone().addScaledVector(UP, 0.82), t); q.y -= 0.34 * (1 - (2 * t - 1) ** 2); return q; });
    mesh.tube(hang, hang.map(() => 0.018), 4, 'chain', WHITE, side);
    const high = (q, y) => q.clone().addScaledVector(UP, y);
    solid.quad([high(p, -0.1), high(next, -0.1), high(next, 1), high(p, 1)], 'concrete', WHITE);
  });
}

/** Black granite with gold letters in a frame of rough stone, a hedge at its foot, and one along the road on a low wall of rubble. */
function buildSign(mesh, groundAt) {
  const line = SIGN.line(), { nx, nz } = SIGN.facing(), out = new Vector3(nx, 0, nz), grounds = line.map(p => groundAt(p.x, p.z)), base = Math.max(...grounds) - 0.05, foot = Math.min(...grounds) - 0.6, top = base + SIGN.high, long = line.at(-1).s;
  const p = (q, y, o = 0) => new Vector3(q.x + nx * o, y, q.z + nz * o), FRAME = 0.34, stone = (points, u0, u1, v = 1) => mesh.quad(points, 'granite', WHITE, [u0, 0, u1, v]);
  const inner = t => { const s = t * (line.length - 1), i = Math.min(line.length - 2, Math.floor(s)), k = s - i; return { x: line[i].x + (line[i + 1].x - line[i].x) * k, z: line[i].z + (line[i + 1].z - line[i].z) * k }; };
  const cuts = line.map((_, i) => i / (line.length - 1)), edge = FRAME / long, ins = cuts.map(t => edge + (1 - 2 * edge) * t);
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], [m, n] = [inner(ins[i]), inner(ins[i + 1])], [u, w] = [i % 4 / 4, i % 4 / 4 + 0.25];
    mesh.quad([p(m, base + 0.22, -0.1), p(n, base + 0.22, -0.1), p(n, top - FRAME, -0.1), p(m, top - FRAME, -0.1)], 'entranceName', WHITE, [cuts[i], 0, cuts[i + 1], 1]);
    stone([p(a, foot), p(b, foot), p(b, base + 0.22), p(a, base + 0.22)], u, w);
    stone([p(a, top - FRAME), p(b, top - FRAME), p(b, top), p(a, top)], u, w, 0.3);
    // Reveals round the sunken panel, top and back.
    stone([p(m, base + 0.22), p(n, base + 0.22), p(n, base + 0.22, -0.1), p(m, base + 0.22, -0.1)], u, w, 0.1);
    stone([p(m, top - FRAME, -0.1), p(n, top - FRAME, -0.1), p(n, top - FRAME), p(m, top - FRAME)], u, w, 0.1);
    stone([p(a, top), p(b, top), p(b, top, -SIGN.deep), p(a, top, -SIGN.deep)], u, w, 0.4);
    stone([p(b, foot, -SIGN.deep), p(a, foot, -SIGN.deep), p(a, top, -SIGN.deep), p(b, top, -SIGN.deep)], u, w);
  }
  for (const [q, m, left] of [[line[0], inner(edge), true], [line.at(-1), inner(1 - edge), false]]) {
    const y0 = base + 0.22, y1 = top - FRAME;
    const jamb = left ? [p(q, y0), p(m, y0), p(m, y1), p(q, y1)] : [p(m, y0), p(q, y0), p(q, y1), p(m, y1)], side = left ? [p(m, y0), p(m, y0, -0.1), p(m, y1, -0.1), p(m, y1)] : [p(m, y0, -0.1), p(m, y0), p(m, y1), p(m, y1, -0.1)];
    stone(jamb, 0, 0.12); stone(side, 0, 0.05);
    stone(left ? [p(q, foot, -SIGN.deep), p(q, foot), p(q, top), p(q, top, -SIGN.deep)] : [p(q, foot), p(q, foot, -SIGN.deep), p(q, top, -SIGN.deep), p(q, top)], 0, 0.2);
  }
  putHedge(mesh, line.map(q => ({ x: q.x + nx * 0.75, z: q.z + nz * 0.75, half: 0.38, high: 0.5 })), (x, z) => groundAt(x, z) - 0.04, { seed: 73 });

  // Along the road, from before the wall to behind it.
  const stops = Array.from({ length: 21 }, (_, i) => 60 + i * 2), WALL = 2.75, THICK = 0.3, HIGH = 0.42;
  const place = (d, past, up) => { const { x, z } = besideRoad(d, past); return new Vector3(x, climbSurfaceAt(d, x, z) + up, z); }, rubble = (points, part) => mesh.quad(points, 'rubble', [0.95, 0.94, 0.9], part);
  for (let i = 0; i + 1 < stops.length; i++) {
    const [a, b] = [stops[i], stops[i + 1]], u = i % 2 / 2;
    rubble([place(a, WALL, -0.7), place(b, WALL, -0.7), place(b, WALL, HIGH), place(a, WALL, HIGH)], [u, 0.4, u + 0.5, 1]);
    rubble([place(a, WALL, HIGH), place(b, WALL, HIGH), place(b, WALL + THICK, HIGH), place(a, WALL + THICK, HIGH)], [u, 0, u + 0.5, 0.25]);
    rubble([place(b, WALL + THICK, -0.7), place(a, WALL + THICK, -0.7), place(a, WALL + THICK, HIGH), place(b, WALL + THICK, HIGH)], [u, 0.4, u + 0.5, 1]);
  }
  // A paved strip from the kerb to the wall.
  for (let i = 0; i + 1 < stops.length; i++) { const [a, b] = [stops[i], stops[i + 1]]; mesh.quad([place(a, 0.34, 0.09), place(b, 0.34, 0.09), place(b, WALL + 0.02, 0.05), place(a, WALL + 0.02, 0.05)], 'concrete', [0.8, 0.79, 0.74], [0, 0, 1, 1]); }
  for (const [d, first] of [[stops[0], true], [stops.at(-1), false]]) { const end = [place(d, WALL + THICK, -0.7), place(d, WALL, -0.7), place(d, WALL, HIGH), place(d, WALL + THICK, HIGH)]; rubble(first ? end : [end[1], end[0], end[3], end[2]], [0, 0, 0.12, 1]); }
  putHedge(mesh, stops.map(d => ({ ...besideRoad(d, WALL + 0.78), half: 0.5, high: 0.78 })), (x, z) => groundAt(x, z) - 0.02, { seed: 74 });
}

/** buildEntrance(uv, groundAt) -> { drawn, solid }: what is seen, and what cars run into. */
export function buildEntrance(uv, groundAt) {
  const mesh = new Mesh(uv), solid = new Mesh(uv);
  buildIsland(mesh);
  buildHouse(mesh);
  buildChains(mesh, solid);
  buildSign(mesh, groundAt);
  return { drawn: mesh.data(), solid: solid.data() };
}
