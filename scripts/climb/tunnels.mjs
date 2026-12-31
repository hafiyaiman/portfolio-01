// The tunnels under First World and SkyAvenue: road, walls and roof with the light of their lamps painted on, because no daylight falls in there, and the concrete round them.
// The hotels stand on top, and resort.mjs opens their walls where `tunnelPieces` says.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { ROOF_OUTLINE } from '../../components/game/environment/roofDeck.ts';
import { halfAt, inTunnel, resortFrame, resortPlaces, roadLength, TUNNEL, tunnelAt, tunnelClear, TUNNELS, WORKSHOP_ROADS } from '../../components/game/environment/resortRoads.ts';
import { roadSurfaceHeightAt } from '../../components/game/environment/track.ts';

/** Thickness of the concrete: beside the tunnel and above it, and of the beam over a portal. */
const SIDE = 0.55, DECK = 0.7, BEAM = 1.35, DEEP = 0.5;
/** Metres from one lamp to the next, and their size. */
const LAMP = { gap: 8, long: 2.6, wide: 0.32 };
const ROAD = [0.2, 0.195, 0.19], WALK = [0.3, 0.3, 0.28], TILES = [0.62, 0.64, 0.6], BAND = [0.05, 0.16, 0.22], UPPER = [0.3, 0.3, 0.29], ROOF = [0.2, 0.2, 0.2], LIGHT = [1, 0.95, 0.82];
const YELLOW = [0.7, 0.4, 0.02], BLACK = [0.03, 0.032, 0.034], CONCRETE = [0.4, 0.39, 0.36], PAINT = [0.6, 0.6, 0.56];
/** Rows up a wall, from the walkway: metres above the road, and the colour from there to the next. */
const WALL_ROWS = [[0.15, TILES], [1.4, TILES], [2.5, BAND], [2.75, UPPER], [4, UPPER]];

/** Where ledges of buildings hang over the kerbs of the open road before the portals. */
const LEDGES = [['tunnel', [240, 300]], ['tunnel', [627, 640]]];

/** Lamps in the roofs: { x, y, z, tx, tz }. */
export const tunnelLamps = () => Object.entries(TUNNELS).flatMap(([name, [from, to]]) => {
  const count = Math.floor((to - from - 6) / LAMP.gap);
  return Array.from({ length: count + 1 }, (_, i) => { const { x, z, tx, tz } = resortFrame(name, from + (to - from) / 2 + (i - count / 2) * LAMP.gap); return { x, y: roadSurfaceHeightAt(x, z) + tunnelClear(name) - 0.06, z, tx, tz }; });
});

/** The room that the buildings leave free: upright blocks about 3 m long, each { corners: four places from above, anticlockwise, low, high }. */
export function tunnelPieces() {
  return [...Object.entries(TUNNELS), ...LEDGES].flatMap(([name, [from, to]]) =>
    clearancePieces(name, from, to, tunnelClear(name) + DECK * 0.8));
}

function clearancePieces(name, from, to, clear) {
  const count = Math.ceil((to - from) / 3);
  return Array.from({ length: count }, (_, i) => {
    const rows = [i, i + 1].map(k => {
      const s = from + (to - from) * k / count, { x, z, rx, rz } = resortFrame(name, s), wide = halfAt(name, s) + TUNNEL.wall + SIDE / 2;
      return [-wide, wide].map(o => [x + rx * o, z + rz * o]);
    }), corners = [rows[0][0], rows[0][1], rows[1][1], rows[1][0]], heights = corners.map(p => roadSurfaceHeightAt(...p));
    return { corners, low: Math.min(...heights) - 1.2, high: Math.max(...heights) + clear };
  });
}

/** The part of a polygon on one side of a plane, corners being [x, y, z, ...anything]. `side(corner)` is positive on that side. */
export function cut(polygon, side) {
  return polygon.flatMap((b, i) => {
    const a = polygon.at(i - 1), p = side(a), q = side(b), kept = q >= 0 ? [b] : [];
    return p >= 0 === q >= 0 ? kept : [a.map((v, k) => v + (b[k] - v) * p / (p - q)), ...kept];
  });
}
let blocks;
/** A mesh of a building, { positions, normals, uvs, colors, indices }, without what stands in a tunnel. */
export const openTunnels = mesh => openBlocks(mesh, blocks ??= blocksOf(tunnelPieces()));
let roads;
/** Where the surveyed surface roads meet the existing, less precise building outlines. */
export const openWorkshopRoads = mesh => openBlocks(mesh, roads ??= blocksOf(WORKSHOP_ROADS
  .filter(name => name !== 'roofWest' && name !== 'roofEast')
  .flatMap(name => {
    const [from, to] = TUNNELS[name] ?? [0, 0], length = roadLength(name);
    const pieces = [...clearancePieces(name, 0, from, 4.85), ...clearancePieces(name, Math.max(0, to - 1.75), length, 4.85)];
    // The wall of the car park stands aslant across the end of its lower road, so it is open some metres farther on.
    if (name === 'roofLower') { const { tx, tz } = resortFrame(name, length), last = pieces.at(-1); pieces.push({ ...last, corners: last.corners.map(([x, z]) => [x + tx * 3, z + tz * 3]) }); }
    return pieces;
  })));
/** The same without what stands in upright blocks like those of `tunnelPieces`. */
export const openPieces = (mesh, pieces) => openBlocks(mesh, blocksOf(pieces));
/** The roof car park is hollow: its floors stand where the old land lay. Leaves out the ground in the building. */
export function outsideCarpark({ positions, normals, indices }) {
  const hollow = ShapeUtils.triangulateShape(ROOF_OUTLINE.map(p => new Vector2(...p)), []).map(face => ({ corners: [...face, face[2]].map(i => ROOF_OUTLINE[i]), low: 440, high: 480 }));
  const ground = openPieces({ positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices), uvs: new Float32Array(positions.length / 3 * 2), colors: new Float32Array(positions.length) }, hollow);
  return { positions: ground.positions, normals: ground.normals, indices: ground.indices };
}
function blocksOf(pieces) {
  return pieces.map(({ corners, low, high }) => {
    const xs = corners.map(p => p[0]), zs = corners.map(p => p[1]), [mx, mz] = [xs, zs].map(list => list.reduce((a, b) => a + b) / 4);
    const sides = corners.map(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 4], way = Math.sign((bz - az) * (mx - ax) - (bx - ax) * (mz - az));
      return ([x, , z]) => way * ((bz - az) * (x - ax) - (bx - ax) * (z - az));
    });
    return { box: [[Math.min(...xs), Math.max(...xs)], [low, high], [Math.min(...zs), Math.max(...zs)]], sides: [...sides, ([, y]) => y - low, ([, y]) => high - y] };
  });
}
function openBlocks(mesh, blocks) {
  const keys = [['positions', 3], ['normals', 3], ['uvs', 2], ['colors', 3]], indices = [], made = keys.map(() => []);
  const bounds = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  for (let i = 0; i < mesh.positions.length; i++) {
    const range = bounds[i % 3], value = mesh.positions[i];
    range[0] = Math.min(range[0], value);
    range[1] = Math.max(range[1], value);
  }
  const near = blocks.filter(({ box }) => box.every(([from, to], axis) => bounds[axis][1] > from && bounds[axis][0] < to));
  if (!near.length) return mesh;
  let count = mesh.positions.length / 3;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const ids = [0, 1, 2].map(k => mesh.indices[t + k]), triangle = ids.map(v => keys.flatMap(([key, size]) => Array.from({ length: size }, (_, k) => mesh[key][v * size + k])));
    let left = [triangle], touched = false;
    for (const { box, sides } of near) {
      if (box.some(([from, to], axis) => triangle.every(p => p[axis] <= from) || triangle.every(p => p[axis] >= to))) continue;
      left = left.flatMap(polygon => {
        const outside = [];
        let inside = polygon;
        for (const side of sides) {
          if (inside.length < 3) break;
          const out = cut(inside, p => -side(p));
          if (out.length > 2 && inside.some(p => side(p) < -1e-6)) outside.push(out);
          inside = cut(inside, side);
        }
        if (inside.length < 3) return [polygon];
        touched = true;
        return outside;
      });
    }
    if (!touched) { indices.push(...ids); continue; }
    for (const polygon of left) {
      for (const corner of polygon) { let from = 0; keys.forEach(([, size], k) => { made[k].push(...corner.slice(from, from + size)); from += size; }); }
      for (let i = 2; i < polygon.length; i++) indices.push(count, count + i - 1, count + i);
      count += polygon.length;
    }
  }
  return { ...mesh, indices: Uint32Array.from(indices), ...Object.fromEntries(keys.map(([key], k) => [key, Float32Array.from([...mesh[key], ...made[k]])])) };
}

/** buildTunnels(edges, road, paint) -> { Tunnel, TunnelShell, TunnelRoof, open }, the roof being what stops a car that climbs a wall, each { positions, normals, colors, indices }, Tunnel with uvs too: metres along the road, then up a wall or across the road. `edges` are the lines round the pavement, their places marked with `walled`; `road` is the pavement below the roofs, `paint` the meshes of its lines. */
export function buildTunnels(edges, road, paint) {
  const made = () => ({ positions: [], normals: [], colors: [], uvs: [], indices: [] }), inner = made(), outer = made(), roof = made(), lamps = tunnelLamps(), bins = new Map();
  for (const lamp of lamps) { const key = `${Math.floor(lamp.x / 16)}:${Math.floor(lamp.z / 16)}`; bins.set(key, [...bins.get(key) ?? [], lamp]); }
  /** Light of the lamps at a place. */
  const shine = ([x, y, z]) => {
    let sum = 0.16;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const lamp of bins.get(`${Math.floor(x / 16) + i}:${Math.floor(z / 16) + j}`) ?? []) sum += 1.25 / (1 + ((lamp.x - x) ** 2 + (lamp.y - y) ** 2 + (lamp.z - z) ** 2) / 7);
    return Math.min(1, sum);
  };
  /** Metres along the road and across it for the corners of a face, all by the road of its middle. */
  const nearTunnel = corners => {
    const x = corners.reduce((sum, p) => sum + p[0], 0) / corners.length;
    const z = corners.reduce((sum, p) => sum + p[2], 0) / corners.length;
    const places = resortPlaces(x, z);
    return places.filter(place => inTunnel(place.name, place.s)).sort((a, b) => a.away - b.away)[0] ?? places[0];
  };
  const placed = corners => {
    const near = nearTunnel(corners);
    return corners.map(p => { const { s } = resortPlaces(p[0], p[2]).find(place => place.name === near.name), at = resortFrame(near.name, s); return [s, (p[0] - at.x) * at.rx + (p[2] - at.z) * at.rz]; });
  };
  /** A face that looks the way `toward` points, lit by the lamps unless `lit` is false. `ups` are the heights of its corners on a wall. */
  const face = (mesh, corners, color, toward, lit = mesh === inner, ups) => {
    const [a, b, c] = corners.map(p => new Vector3(...p)), last = new Vector3(...corners.at(-1)), n = c.clone().sub(a).cross((corners.length > 3 ? last : c).clone().sub(b));
    if (corners.length === 3) n.copy(b.clone().sub(a).cross(c.clone().sub(a)));
    if (n.length() < 1e-7) return;
    n.normalize();
    const flip = n.x * toward[0] + n.y * toward[1] + n.z * toward[2] < 0, first = mesh.positions.length / 3;
    if (flip) n.negate();
    for (const p of corners) { const light = lit ? shine(p) : 1; mesh.positions.push(...p); mesh.normals.push(n.x, n.y, n.z); mesh.colors.push(...color.map(v => v * light)); }
    if (mesh === inner) placed(corners).forEach(([s, across], k) => mesh.uvs.push(s, ups ? ups[k] : across));
    const order = corners.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    mesh.indices.push(...(flip ? order.toReversed() : order).map(i => first + i));
  };
  const UP = [0, 1, 0], DOWN = [0, -1, 0];

  // The road, the roof as its copy above it, and the top of the concrete.
  for (let i = 0; i < road.indices.length; i += 3) {
    const corners = [0, 1, 2].map(k => Array.from(road.positions.subarray(road.indices[i + k] * 3, road.indices[i + k] * 3 + 3))), raised = up => corners.map(([x, y, z]) => [x, y + up, z]);
    const clear = tunnelClear(nearTunnel(corners).name);
    face(inner, corners, ROAD, UP); face(inner, raised(clear), ROOF, DOWN); face(roof, raised(clear), ROOF, DOWN); face(outer, raised(clear + DECK), CONCRETE, UP);
  }
  for (const { places } of edges) places.forEach((b, i) => {
    const a = places.at(i - 1);
    if (!a.walled || !b.walled) return;
    const at = (p, out, up) => [p.x + p.ox * out, p.y + up, p.z + p.oz * out], strip = (mesh, [o0, y0], [o1, y1], color, toward) => face(mesh, [at(a, o0, y0), at(b, o0, y0), at(b, o1, y1), at(a, o1, y1)], color, toward, mesh === inner, toward[1] ? undefined : [y0, y0, y1, y1]);
    const out = [b.ox, 0, b.oz], inward = [-b.ox, 0, -b.oz], { wall } = TUNNEL, clear = tunnelClear(b.road), kerb = b.block ? BLACK : YELLOW, back = wall + SIDE;
    strip(inner, [0, 0], [0, 0.15], kerb, inward); strip(inner, [0, 0.15], [0.3, 0.15], kerb, UP); strip(inner, [0.3, 0.15], [wall, 0.15], WALK, UP);
    const rows = [...WALL_ROWS.filter(([height]) => height < clear), [clear, null]];
    rows.slice(1).forEach(([top], k) => strip(inner, [wall, rows[k][0]], [wall, top], rows[k][1], inward));
    for (const mesh of [inner, roof]) strip(mesh, [0, clear], [wall, clear], ROOF, DOWN);
    strip(outer, [0, clear + DECK], [back, clear + DECK], CONCRETE, UP); strip(outer, [back, clear + DECK], [back, -1.6], CONCRETE, out);
  });
  // Lines lie on this road as unlit as the road itself, so they leave the meshes of the others.
  const open = paint.map(mesh => {
    const indices = [];
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const ids = [0, 1, 2].map(k => mesh.indices[i + k]), corners = ids.map(v => Array.from(mesh.positions.subarray(v * 3, v * 3 + 3))), [x, , z] = [0, 1, 2].map(axis => corners.reduce((sum, p) => sum + p[axis], 0) / 3);
      const tunnel = tunnelAt(x, z);
      if (tunnel && Math.abs(corners.reduce((sum, p) => sum + p[1], 0) / 3 - roadSurfaceHeightAt(x, z)) < 0.5) face(inner, corners, PAINT, UP); else indices.push(...ids);
    }
    return { ...mesh, indices: Uint32Array.from(indices) };
  });
  for (const { x, y, z, tx, tz } of lamps) {
    const at = (s, o) => [x + tx * s + tz * o, y, z + tz * s - tx * o], { long, wide } = LAMP;
    face(inner, [at(-long / 2, -wide / 2), at(long / 2, -wide / 2), at(long / 2, wide / 2), at(-long / 2, wide / 2)], LIGHT, DOWN, false);
  }

  // A frame round each portal, with a black and yellow beam.
  for (const [name, ends] of Object.entries(TUNNELS)) ends.forEach((s, end) => {
    if (s <= 0 || s >= roadLength(name)) return;
    const { x, z, tx, tz, rx, rz } = resortFrame(name, s), way = end ? 1 : -1, open = halfAt(name, s) + TUNNEL.wall, wide = open + SIDE, front = [tx * way, 0, tz * way];
    const at = (o, y, deep) => { const px = x + rx * o, pz = z + rz * o; return [px + front[0] * deep, roadSurfaceHeightAt(px, pz) + y, pz + front[2] * deep]; };
    const block = (o0, o1, y0, y1, color) => {
      face(outer, [at(o0, y0, DEEP), at(o1, y0, DEEP), at(o1, y1, DEEP), at(o0, y1, DEEP)], color, front);
      face(outer, [at(o0, y1, DEEP), at(o1, y1, DEEP), at(o1, y1, 0), at(o0, y1, 0)], color, UP); face(outer, [at(o0, y0, DEEP), at(o1, y0, DEEP), at(o1, y0, 0), at(o0, y0, 0)], color, DOWN);
      face(outer, [at(o0, y0, 0), at(o1, y0, 0), at(o1, y1, 0), at(o0, y1, 0)], color, front.map(v => -v));
      for (const [o, side] of [[o0, Math.sign(o0 - o1)], [o1, Math.sign(o1 - o0)]]) face(outer, [at(o, y0, 0), at(o, y0, DEEP), at(o, y1, DEEP), at(o, y1, 0)], color, [rx * side, 0, rz * side]);
    };
    const clear = tunnelClear(name), blocks = 12;
    block(-wide, -open, -1.2, clear, CONCRETE); block(open, wide, -1.2, clear, CONCRETE);
    for (let i = 0; i < blocks; i++) block(-wide + 2 * wide * i / blocks, -wide + 2 * wide * (i + 1) / blocks, clear, clear + 0.55, i % 2 ? BLACK : YELLOW);
    block(-wide, wide, clear + 0.55, clear + BEAM, CONCRETE);
  });
  const packed = ({ positions, normals, colors, uvs, indices }) => ({ ...(uvs.length && { uvs: Float32Array.from(uvs) }), positions: Float32Array.from(positions), normals: Float32Array.from(normals), colors: Float32Array.from(colors), indices: Uint32Array.from(indices) });
  return { Tunnel: packed(inner), TunnelShell: packed(outer), TunnelRoof: packed(roof), open };
}
