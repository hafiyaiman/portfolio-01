import {
  ClampToEdgeWrapping, DataTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, MeshBasicMaterial, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, RGBAFormat, Vector2, Vector3, Vector4, type Material, type Side, type Texture,
} from "three";
import { CLIMB_LENGTH, climbFrame, TURNAROUND } from "../environment/climb.ts";
import { lowerWallAt, medianAt, plazaExtra, plazaOpen, SPLIT, splitAt } from "../environment/toll.ts";
import { LANE_WIDTH, NARROW_LANE, ROAD_LENGTH, ROAD_WIDTH, roadCurve, thirdLaneAt } from "../environment/track.ts";
import { addLamps, lightByLamps } from "../graphics/nightLights.ts";
import { allowPlain, PLAIN as PLAIN_SHADING } from "../graphics/plainShading.ts";
import { edgeFogFragment, thickUniforms } from "../graphics/thickMist.ts";
import { WET_ROAD, wetUniforms } from "../graphics/wetRoad.ts";
import { TUNNEL_SURFACE, weather, WEATHERING, type Wear } from "../graphics/weathering.ts";

export const GROUND_TEXTURE = "/maps/genting/scenery/ground.webp";

/** The channels of ground.webp are plain numbers and the tile repeats. */
export function configureGroundTexture(texture: Texture) {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  // The road is seen at the flattest angle of all.
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Metres from the centreline that the road map covers, and as many from the edge of the wide pavement at the toll. */
export const ROAD_REACH = 24;
const STEP = 3;
// Metres driven until the along-road value turns back, so that it stays precise and continuous.
const FOLD = 100;
// Metres from the line between the climb and the loop where wear is gone, and where it is whole again.
const WEAR_GONE = 5, WEAR_WHOLE = 32;
// Share of the darkest wheel tracks that straight road has.
const STRAIGHT_WEAR = 0.44;
// Added to the number of the fold where the road has three lanes.
const THREE = 32;
// Texels along the loop's longer side, which gives about 2 m each. The climb uses the same grid.
const LOOP_TEXELS = 1024;
const TILE_BITS = 4, TILE = 1 << TILE_BITS, STORED = TILE + 2, ATLAS_WIDTH = 32 * STORED;

// How far from the centreline an extra lane counts as being: beside the wheel tracks, but not yet where dirt gathers.
const PLAIN = 3.6;

type RoadLine = { points: Vector3[]; closed: boolean; along: (index: number) => number };

function roadLines(): RoadLine[] {
  const laps = Math.round(ROAD_LENGTH / STEP), climbs = Math.round(CLIMB_LENGTH / STEP);
  return [
    { points: Array.from({ length: laps }, (_, i) => roadCurve.getPointAt(i / laps)), closed: true, along: i => i * ROAD_LENGTH / laps },
    // Counts up to 0 at the join, where the loop starts.
    { points: Array.from({ length: climbs + 1 }, (_, i) => climbFrame(i * CLIMB_LENGTH / climbs).point), closed: false, along: i => (i / climbs - 1) * CLIMB_LENGTH },
  ];
}

/** Corners and tightness (0-0.9) of every 3 m piece of a road. */
function roadPieces({ points, closed, along }: RoadLine) {
  const own = (i: number, of: (distance: number) => number) => closed ? 0 : of(along(i + 0.5) + CLIMB_LENGTH);
  const count = points.length;
  const at = (i: number) => points[closed ? (i + count) % count : Math.min(count - 1, Math.max(0, i))];
  return Array.from({ length: closed ? count : count - 1 }, (_, i) => {
    const a = at(i), b = at(i + 1), before = at(i - 3), after = at(i + 4);
    const turn = Math.abs(Math.atan2(after.z - b.z, after.x - b.x) - Math.atan2(a.z - before.z, a.x - before.x));
    const bend = 0.9 * Math.min(1, Math.max(0, (Math.min(turn, 2 * Math.PI - turn) / (4 * STEP) - 0.01) / 0.03));
    const third = closed ? thirdLaneAt(along(i + 0.5)) : 0;
    return { a, b, bend, third, from: along(i), to: along(i + 1), plus: own(i, d => plazaExtra(d, 1)), minus: own(i, d => plazaExtra(d, -1)), wall: own(i, medianAt), lower: own(i, lowerWallAt), dashes: SPLIT * own(i, splitAt), booths: own(i, plazaOpen) };
  });
}

export type RoadMap = { texture: DataTexture; area: Vector4; grid: Vector2 };
let roadMap: RoadMap | null = null;

/** How much wear shows around the line where the climb's pavement meets the loop's: 0 at the line, where the lanes of
 * the two roads do not match. Texels far from it are absent. */
function wearNearJoin(owner: Uint16Array, nearest: Float32Array, width: number, texel: number, loopPieces: number) {
  const wear = new Map<number, number>(), reach = Math.ceil(WEAR_WHOLE / texel), paved = (ROAD_WIDTH / 2 + 1) ** 2;
  const onLoop = (at: number) => owner[at] <= loopPieces;
  for (let at = 0; at < owner.length - width; at++) {
    if (!owner[at] || nearest[at] > paved) continue;
    const other = [at + 1, at + width].find(next => owner[next] && nearest[next] <= paved && onLoop(next) !== onLoop(at));
    if (other === undefined) continue;
    for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) {
      const share = MathUtils.smoothstep(Math.hypot(u, v) * texel, WEAR_GONE, WEAR_WHOLE), to = at + v * width + u;
      if (share < (wear.get(to) ?? 1)) wear.set(to, share);
    }
  }
  return wear;
}

/** A top-down map of both roads, made once. Per texel: metres right of the line between two lanes, with the extra lanes of the toll left out; metres along the road, folding
 * at ±50; number of the fold, 32 more on three lanes, plus strength of the wear (0-0.9, more in tight bends); metres from the centreline.
 * Only tiles near a road are stored, each with a border of one texel so that filtering has no seams. The first rows
 * hold the place of every tile, or -1. `area` is x, z and texels per metre; `grid` is the size in tiles. */
export function getRoadMap(): RoadMap {
  if (roadMap) return roadMap;
  const [loop, climb] = roadLines(), pieces = [...roadPieces(loop), ...roadPieces(climb)], loopPieces = loop.points.length;
  const margin = ROAD_REACH + 4;
  const low = (points: Vector3[], axis: "x" | "z") => Math.min(...points.map(p => p[axis])) - margin;
  const high = (points: Vector3[], axis: "x" | "z") => Math.max(...points.map(p => p[axis])) + margin;
  const x0 = low(loop.points, "x"), z0 = low(loop.points, "z");
  const texel = Math.max(high(loop.points, "x") - x0, high(loop.points, "z") - z0) / LOOP_TEXELS;
  // Whole texels from the loop's corner, so that the climb does not shift the loop's samples.
  const left = x0 - Math.max(0, Math.ceil((x0 - low(climb.points, "x")) / texel)) * texel;
  const top = z0 - Math.max(0, Math.ceil((z0 - low(climb.points, "z")) / texel)) * texel;
  const columns = Math.ceil((Math.max(high(loop.points, "x"), high(climb.points, "x")) - left) / texel / TILE);
  const rows = Math.ceil((Math.max(high(loop.points, "z"), high(climb.points, "z")) - top) / texel / TILE);
  const width = columns * TILE, height = rows * TILE;

  const nearest = new Float32Array(width * height).fill(Infinity), owner = new Uint16Array(width * height);
  const used = new Uint8Array(columns * rows);
  pieces.forEach(({ a, b, plus, minus }, i) => {
    const dx = b.x - a.x, dz = b.z - a.z, squared = dx * dx + dz * dz, far = ROAD_REACH + Math.max(plus, minus);
    const u0 = Math.ceil((Math.min(a.x, b.x) - far - left) / texel - 0.5), u1 = (Math.max(a.x, b.x) + far - left) / texel - 0.5;
    const v0 = Math.ceil((Math.min(a.z, b.z) - far - top) / texel - 0.5), v1 = (Math.max(a.z, b.z) + far - top) / texel - 0.5;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const x = left + (u + 0.5) * texel - a.x, z = top + (v + 0.5) * texel - a.z;
      const t = Math.min(1, Math.max(0, (x * dx + z * dz) / squared)), px = x - t * dx, pz = z - t * dz;
      const distance = px * px + pz * pz, index = v * width + u;
      const own = ROAD_REACH + (x * dz - z * dx > 0 ? plus : minus);
      if (distance >= nearest[index] || distance >= own * own) continue;
      // The loop's pavement carries on through the join.
      if (i >= loopPieces && owner[index] && owner[index] <= loopPieces && nearest[index] < (ROAD_WIDTH / 2) ** 2) continue;
      nearest[index] = distance;
      // A tile's border reaches one texel into its neighbours.
      if (!owner[index]) for (const du of [-1, 1]) for (const dv of [-1, 1]) used[((v + dv) >> TILE_BITS) * columns + ((u + du) >> TILE_BITS)] = 1;
      owner[index] = i + 1;
    }
  });

  const wear = wearNearJoin(owner, nearest, width, texel, loopPieces);
  const places = Array.from(used.keys()).filter(cell => used[cell]);
  const half = DataUtils.toHalfFloat, reach = half(ROAD_REACH), indexRows = Math.ceil(columns * rows / ATLAS_WIDTH);
  const atlasHeight = indexRows + Math.ceil(places.length * STORED / ATLAS_WIDTH) * STORED;
  const data = new Uint16Array(ATLAS_WIDTH * atlasHeight * 4), end = climb.points[0];
  for (let i = 0; i < columns * rows; i++) data[i * 4] = half(-1);

  const write = (to: number, u: number, v: number) => {
    const index = v * width + u, i = u < 0 || v < 0 || u >= width || v >= height ? -1 : owner[index] - 1;
    if (i < 0) {
      data[to] = data[to + 3] = reach;
      return;
    }
    const { a, b, bend, third, from, to: until, plus, minus, wall, lower, dashes, booths } = pieces[i], dx = b.x - a.x, dz = b.z - a.z;
    const worldX = left + (u + 0.5) * texel, worldZ = top + (v + 0.5) * texel, x = worldX - a.x, z = worldZ - a.z;
    const t = Math.min(1, Math.max(0, (x * dx + z * dz) / (dx * dx + dz * dz)));
    let distance = Math.sqrt(nearest[index]);
    const positive = x * dz - z * dx > 0, extra = positive ? plus : minus;
    // On a divided road the line runs between the two lanes of each way, so both sides count from there: down to minus `dashes` at the wall.
    let across = positive ? distance : -distance;
    if (extra) {
      const lane = (across > (wall + lower) / 2 ? Math.abs(across - wall) : Math.abs(across - lower)) - dashes, plain = across > wall ? booths : 0;
      across = Math.min(ROAD_REACH, Math.max(Math.min(lane + (PLAIN - lane) * plain, PLAIN), distance - extra));
      distance = Math.abs(across);
    }
    // The turning circle at the lower end has its edge farther out.
    if (i >= loopPieces) distance = Math.min(distance, Math.max(0, Math.hypot(worldX - end.x, worldZ - end.z) - TURNAROUND + ROAD_WIDTH / 2));
    across = Math.sign(across) * Math.min(Math.abs(across), distance);
    const along = from + t * (until - from), fold = Math.floor(along / FOLD), rest = along - fold * FOLD - FOLD / 2;
    data[to] = half(across);
    data[to + 1] = half(fold % 2 ? -rest : rest);
    // The number only seeds the repairs. Small numbers keep the wear precise. While a lane begins or ends there are no tracks.
    data[to + 2] = half((fold < 0 ? fold + 2 * FOLD : fold) % 32 + (third > 0.5 ? THREE : 0) + Math.abs(2 * third - 1) * (0.9 * STRAIGHT_WEAR + (1 - STRAIGHT_WEAR) * bend) * (wear.get(index) ?? 1));
    data[to + 3] = half(distance);
  };
  places.forEach((cell, i) => {
    const column = cell % columns, row = Math.floor(cell / columns);
    const u0 = i * STORED % ATLAS_WIDTH, v0 = indexRows + Math.floor(i * STORED / ATLAS_WIDTH) * STORED;
    data[cell * 4] = half(u0 + 1);
    data[cell * 4 + 1] = half(v0 + 1);
    for (let v = 0; v < STORED; v++) for (let u = 0; u < STORED; u++)
      write(((v0 + v) * ATLAS_WIDTH + u0 + u) * 4, column * TILE + u - 1, row * TILE + v - 1);
  });
  const texture = new DataTexture(data, ATLAS_WIDTH, atlasHeight, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return roadMap = { texture, area: new Vector4(left, top, 1 / texel, 0), grid: new Vector2(columns, rows) };
}

const linear = (hex: string) => {
  const channel = (at: number) => {
    const s = parseInt(hex.slice(at, at + 2), 16) / 255;
    return (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4).toFixed(4);
  };
  return `vec3(${channel(1)}, ${channel(3)}, ${channel(5)})`;
};

const GROUND_HASH = /* glsl */`
float groundHash(ivec2 cell) {
  uint h = uint(cell.x) * 374761393u + uint(cell.y) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float((h ^ (h >> 16)) & 65535u) / 65535.0;
}
`;

const VERTEX_DECLARATIONS = /* glsl */`
varying vec3 vGroundPosition;
varying vec3 vGroundNormal;
varying vec2 vGroundTone;

${GROUND_HASH}
float groundNoise(vec2 p) {
  ivec2 cell = ivec2(floor(p));
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  return mix(
    mix(groundHash(cell), groundHash(cell + ivec2(1, 0)), f.x),
    mix(groundHash(cell + ivec2(0, 1)), groundHash(cell + ivec2(1, 1)), f.x), f.y);
}
`;

const VERTEX_MAIN = /* glsl */`
vGroundPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGroundNormal = mat3(modelMatrix) * objectNormal;
vGroundTone = vec2(groundNoise(vGroundPosition.xz / 71.0), groundNoise(vGroundPosition.xz / 19.0 + 40.0));
`;

const FRAGMENT_DECLARATIONS = /* glsl */`
uniform sampler2D groundMap;
uniform sampler2D roadMap;
uniform vec4 roadArea;
uniform vec2 roadGrid;
varying vec3 vGroundPosition;
varying vec3 vGroundNormal;
varying vec2 vGroundTone;

vec2 groundTurn(vec2 p, vec2 turn) {
  return vec2(p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x);
}

// Explicit gradients allow sampling inside branches.
vec4 groundTexel(vec2 p, vec2 dx, vec2 dy, vec2 turn) {
#ifdef ${PLAIN_SHADING}
  // One size for both directions. Phones read this much faster than with gradients.
  float wide = dot(turn, turn) * float(textureSize(groundMap, 0).x * textureSize(groundMap, 0).x);
  return textureLod(groundMap, groundTurn(p, turn), 0.25 * log2(max(1e-6, dot(dx, dx) * wide) * max(1e-6, dot(dy, dy) * wide)));
#else
  return textureGrad(groundMap, groundTurn(p, turn), groundTurn(dx, turn), groundTurn(dy, turn));
#endif
}

const float ROAD_TILE = ${TILE.toFixed(1)};
const float ROAD_REACH = ${ROAD_REACH.toFixed(1)};

/** Where the road map stores a position, in texels, or -1 when no road is near. */
vec2 roadPlace(vec2 p) {
  vec2 at = (p - roadArea.xy) * roadArea.z;
  vec2 tile = floor(at / ROAD_TILE);
  if (tile.x < 0.0 || tile.y < 0.0 || tile.x >= roadGrid.x || tile.y >= roadGrid.y) return vec2(-1.0);
  int entry = int(tile.y * roadGrid.x + tile.x);
  int across = textureSize(roadMap, 0).x;
  vec2 stored = texelFetch(roadMap, ivec2(entry % across, entry / across), 0).xy;
  return stored.x < 0.0 ? vec2(-1.0) : stored + at - tile * ROAD_TILE;
}

vec4 roadTexel(vec2 place) {
  if (place.x < 0.0) return vec4(ROAD_REACH, 0.0, 0.0, ROAD_REACH);
  return textureLod(roadMap, place / vec2(textureSize(roadMap, 0)), 0.0);
}
`;

/** Ground colours by projection from the sides, for faces too steep to paint from above. Both sides blend where a face
 * turns from one to the other. */
const GROUND_SIDE = /* glsl */`
vec4 groundSide(vec3 p, vec3 face, vec3 dx, vec3 dy, vec2 turn) {
  float facing = smoothstep(-0.18, 0.18, face.x - face.z);
  vec4 color = vec4(0.0);
  if (facing > 0.001) color += facing * groundTexel(p.zy, dx.zy, dy.zy, turn);
  if (facing < 0.999) color += (1.0 - facing) * groundTexel(p.xy, dx.xy, dy.xy, turn);
  return color;
}
`;

/** Returns colour and relief in metres. `surface` receives roughness and how strongly relief shows. */
const TERRAIN_COLOR = GROUND_SIDE + /* glsl */`
vec4 terrainColor(vec3 p, vec3 n, vec2 tone, float away, vec3 dx, vec3 dy, inout vec2 surface) {
  float road = roadTexel(roadPlace(p.xz)).w + (tone.y - 0.5) * 5.0;
  float steep = 1.0 - smoothstep(0.64, 0.8, n.y + (tone.x - 0.5) * 0.2);
  float canopy = smoothstep(55.0, 105.0, away) * smoothstep(${(ROAD_WIDTH / 2 + 5).toFixed(1)}, ${(ROAD_WIDTH / 2 + 14).toFixed(1)}, road);
  // The face itself, because on sharp cliffs the smoothed normal can point far away from it.
  vec3 face = abs(inverseTransformDirection(cross(dFdx(vViewPosition), dFdy(vViewPosition)), viewMatrix));
  // From above, the ground would be stretched to 1.4 times its size at 0.72 and to twice its size at 0.5.
  float wall = 1.0 - smoothstep(0.48, 0.72, face.y);
  if (GROUND_IS_VERGE) {
    canopy = 0.0;
    steep = 0.0;
    wall = 0.0;
  }
  vec3 nearColor = vec3(0.0);
  vec3 farColor = vec3(0.0);
  float nearRelief = 0.0;
  float farRelief = 0.0;

  if (canopy < 0.999) {
    vec4 a = vec4(0.0);
    vec4 b = vec4(0.0);
    if (wall < 0.999) {
      a = groundTexel(p.xz, dx.xz, dy.xz, vec2(0.111, 0.0));
#ifndef ${PLAIN_SHADING}
      b = groundTexel(p.xz, dx.xz, dy.xz, vec2(-0.0336, 0.0431));
#endif
    }
    if (wall > 0.001) {
      a = mix(a, groundSide(p, face, dx, dy, vec2(0.111, 0.0)), wall);
#ifndef ${PLAIN_SHADING}
      b = mix(b, groundSide(p, face, dx, dy, vec2(-0.0336, 0.0431)), wall);
#endif
    }
#ifdef ${PLAIN_SHADING}
    b = a;
#endif
    float plants = mix(a.r, b.r, smoothstep(0.42, 0.58, tone.y + (a.b - 0.55) * 0.5));
    float blades = mix(a.g, b.g, 0.4);
    vec3 leaves = mix(${linear("#1f2c1a")}, ${linear("#4d6038")}, smoothstep(0.4, 0.7, plants));
    leaves = mix(leaves, mix(${linear("#a0a765")}, ${linear("#7f9258")}, tone.x), smoothstep(0.62, 0.95, plants));
    vec3 litter = mix(${linear("#211b13")}, ${linear("#7a674c")}, smoothstep(0.04, 0.4, plants));
    litter = mix(litter, ${linear("#46522a")}, smoothstep(0.3, 0.6, b.g) * 0.55);
    nearColor = mix(litter, leaves, smoothstep(0.36, 0.42, plants));
    nearRelief = plants * 0.16;

    float mown = GROUND_IS_VERGE ? 1.0 : 1.0 - smoothstep(${(ROAD_WIDTH / 2 + 4).toFixed(1)}, ${(ROAD_WIDTH / 2 + 9).toFixed(1)}, road);
    vec3 lawn = mix(${linear("#33331a")}, ${linear("#56683a")}, smoothstep(0.12, 0.42, blades));
    lawn = mix(lawn, mix(${linear("#86974a")}, ${linear("#a39c55")}, tone.x), smoothstep(0.4, 0.8, blades) * 0.8);
    float bare = smoothstep(0.55, 0.8, tone.y + (0.45 - b.g) * 0.7) * 0.7;
    lawn = mix(lawn, ${linear("#7d5a3a")} * (0.5 + a.a), bare);
    nearColor = mix(nearColor, lawn, mown);
    nearRelief = mix(nearRelief, blades * 0.07, mown);

    if (steep > 0.001) {
      // Rain washes soil downhill, so its marks are a little longer than wide.
      vec3 run = vec3(1.0, 0.55, 1.0);
#ifdef ${PLAIN_SHADING}
      float rill = a.b;
#else
      float rill = groundSide(p * run, face, dx * run * 1.5, dy * run * 1.5, vec2(0.093, 0.0)).b;
#endif
      vec3 soil = mix(${linear("#4c3324")}, ${linear("#94643f")}, smoothstep(0.1, 0.65, rill));
      soil = mix(soil, ${linear("#b39270")}, smoothstep(0.65, 0.95, rill) * 0.5) * (0.6 + 0.8 * a.a);
      float open = smoothstep(0.5, 0.72, tone.y * 0.7 + tone.x * 0.5 + (rill - 0.55) * 0.5 - (plants - 0.45) * 0.35);
      float cover = steep * open;
      nearColor = mix(nearColor, soil, cover);
      nearRelief = mix(nearRelief, rill * 0.3, cover);
    }
  }

  if (canopy > 0.001) {
    float crown = 0.0;
    if (wall < 0.999) crown = groundTexel(p.xz, dx.xz * 1.6, dy.xz * 1.6, vec2(0.0104, 0.0)).b;
    if (wall > 0.001) crown = mix(crown, groundSide(p, face, dx * 1.6, dy * 1.6, vec2(0.0104, 0.0)).b, wall);
#ifdef ${PLAIN_SHADING}
    float group = tone.x;
#else
    float group = groundTexel(p.xz, dx.xz, dy.xz, vec2(0.0026, 0.0035)).b;
#endif
    float top = crown * (0.72 + 0.5 * group);
    farColor = mix(${linear("#14261b")}, ${linear("#36552f")}, smoothstep(0.1, 0.55, top));
    vec3 sunny = mix(${linear("#7f9845")}, ${linear("#a8a24a")}, smoothstep(0.5, 0.9, tone.y));
    farColor = mix(farColor, sunny, smoothstep(0.5, 0.95, top) * (0.35 + 0.4 * tone.x));
    farColor = mix(farColor, ${linear("#80583e")} * (0.5 + top), steep * smoothstep(0.55, 0.75, tone.y) * 0.7);
    farRelief = top * 4.0;
  }
  // Screen derivatives cannot shade lumps of only a few pixels, so relief flattens there.
  float pixel = max(length(dx), length(dy)) * 2.8;
  surface = vec2(0.95, mix(min(1.0, 16.0 / away), 1.0 / (1.0 + pixel * pixel), canopy));
  return vec4(mix(nearColor, farColor, canopy), mix(nearRelief, farRelief, canopy));
}
`;

/** Metres from the centreline: the two wheel tracks of a lane, and where dirt gathers beside the edge line. */
export const TRACKS = { lane: LANE_WIDTH / 2, wheel: 0.78 }, GRIME = [ROAD_WIDTH / 2 - 1.3, ROAD_WIDTH / 2];
/** Metres by which grime and repairs lie farther out on three lanes. */
export const THIRD = { grime: 0.6, repairs: NARROW_LANE * 1.5 - LANE_WIDTH };

/** Patched asphalt. Shares are per 12 m of lane; lengths are metres. */
export const REPAIRS = { share: 0.05, halfLength: [0.5, 1.5], halfWidth: [0.35, 0.75], middle: [1.3, 2.2], strength: 0.4, ragged: 0.36 };

const ROAD_COLOR = /* glsl */`
${GROUND_HASH}
vec4 roadColor(vec3 p, vec3 n, vec2 tone, float away, vec3 dx, vec3 dy, inout vec2 surface) {
  vec2 place = roadPlace(p.xz);
  vec4 road = roadTexel(place);
  // Fold number and wear share this value, so blending two folds would read as heavy wear.
  float foldAndWear = texelFetch(roadMap, ivec2(max(place, 0.0)), 0).z;
  vec4 a = groundTexel(p.xz, dx.xz, dy.xz, vec2(0.19, 0.0));
#ifdef ${PLAIN_SHADING}
  vec4 b = a;
#else
  vec4 b = groundTexel(p.xz, dx.xz, dy.xz, vec2(0.052, 0.067));
#endif
  float side = abs(road.x);
  float fold = floor(foldAndWear);
  float wear = clamp((foldAndWear - fold) / 0.9, 0.0, 1.0);
  bool three = fold >= 32.0;
  if (three) fold -= 32.0;
  // 0 where the lanes of two roads meet and every mark along them would bend.
  float settled = min(1.0, wear / ${STRAIGHT_WEAR});
  float soft = 0.02 + length(dx.xz) + length(dy.xz);

  vec3 color = mix(${linear("#666360")}, ${linear("#a19c96")}, smoothstep(0.3, 0.8, a.a));
  color *= 0.86 + 0.28 * tone.y;
  float rough = 0.82;

  vec2 slot = vec2(floor(road.y / 12.0), road.x > 0.0 ? 1.0 : 0.0);
  float chance = groundHash(ivec2(slot.x + fold * 8.0, slot.y));
  if (chance > 1.0 - ${REPAIRS.share.toFixed(3)} && settled > 0.0 && abs(road.y) < 47.0) {
    float seed = (1.0 - chance) / ${REPAIRS.share.toFixed(3)};
    vec2 center = vec2((slot.x + 0.5) * 12.0, mix(${REPAIRS.middle.map(v => v.toFixed(3)).join(", ")}, seed));
    vec2 reach = vec2(mix(${REPAIRS.halfLength.map(v => v.toFixed(3)).join(", ")}, seed), mix(${REPAIRS.halfWidth.map(v => v.toFixed(3)).join(", ")}, fract(seed * 7.3)));
    if (three) center.y += ${THIRD.repairs.toFixed(3)};
    vec2 inside = reach - abs(vec2(road.y, side) - center);
    float gap = min(inside.x, inside.y) + ((a.b - 0.5) + (a.a - 0.5) * 0.6) * ${REPAIRS.ragged.toFixed(3)};
    color = mix(color, ${linear("#5a5855")} * (0.6 + 0.8 * a.a), smoothstep(-0.06 - soft, 0.06 + soft, gap) * settled * ${REPAIRS.strength.toFixed(3)});
  }

  float aside = three ? min(side, abs(side - ${NARROW_LANE.toFixed(3)})) : abs(side - ${TRACKS.lane.toFixed(3)});
  float wheel = abs(aside - ${TRACKS.wheel.toFixed(3)});
  float worn = (1.0 - smoothstep(0.1, 0.55, wheel)) * (0.55 + 0.6 * b.a);
  color *= 1.0 - worn * 0.54 * wear;
  rough -= worn * 0.14 * settled;

  float crack = (1.0 - smoothstep(0.2, 0.36, b.a)) * smoothstep(0.68, 0.88, tone.x);
  color *= 1.0 - 0.32 * crack;

  float damp = smoothstep(0.62, 0.85, tone.x + (b.b - 0.55) * 0.35);
  color *= 1.0 - 0.3 * damp;
  rough -= 0.3 * damp;

  float grime = smoothstep(${GRIME.map(v => v.toFixed(3)).join(", ")}, side - (three ? ${THIRD.grime.toFixed(3)} : 0.0) + (b.g - 0.4) * 1.2);
  // The small roads begin beyond the edge. This one's dirt does not lie on them.
  grime *= 1.0 - smoothstep(${(ROAD_WIDTH / 2 + 0.3).toFixed(1)}, ${(ROAD_WIDTH / 2 + 1.8).toFixed(1)}, side);
  color = mix(color, mix(${linear("#4a4030")}, ${linear("#46562c")}, tone.y) * (0.6 + 0.8 * a.a), grime * settled * 0.6);
  surface = vec2(rough, min(1.0, 16.0 / away));
  // Water stands in the wheel tracks and along the edges, more in some places than in others.
  float track = (1.0 - smoothstep(0.05, 0.6, wheel)) * settled;
  float edge = smoothstep(${(GRIME[0] - 0.6).toFixed(1)}, ${GRIME[1].toFixed(1)}, side) * (1.0 - smoothstep(${(ROAD_WIDTH / 2 + 0.3).toFixed(1)}, ${(ROAD_WIDTH / 2 + 1.8).toFixed(1)}, side));
  groundPool = 0.22 * track + 0.3 * edge + 0.7 * b.b + 0.4 * (tone.y - 0.5) + 0.1 * (a.b - 0.5);
  return vec4(color, (a.a - crack * 0.6) * 0.012);
}
`;

/** Kerbs, paint, walls and dividers have only a colour of their own. It is replaced here, so `diffuseColor` must not count it twice. */
const FLAT_COLOR = WEATHERING + /* glsl */`
vec4 flatColor(vec3 p, vec3 n, vec3 dx, vec3 dy, float away, inout vec2 surface) {
  vec2 at, atX, atY;
  float upright;
  wearPlane(n, p, dx, dy, at, atX, atY, upright);
  vec4 worn = weatheredPaint(vColor.rgb, at, atX, atY, upright);
  surface = vec2(0.88, min(1.0, 12.0 / away));
  groundPool = 0.0;
  return vec4(worn.rgb / max(vColor.rgb, vec3(0.004)), worn.a);
}
`;

/** The body of each material's groundColor. GROUND_KINDS in mergeGround.ts numbers the parts of the joined one. */
const PAINT = {
  Terrain: "return terrainColor(p, n, tone, away, dx, dy, surface);",
  Verge: "return terrainColor(p, n, tone, away, dx, dy, surface);",
  Pavement: "return roadColor(p, n, tone, away, dx, dy, surface);",
  Ground: /* glsl */`
  if (vGroundKind < 1.5) return terrainColor(p, n, tone, away, dx, dy, surface);
  if (vGroundKind < 2.5) return roadColor(p, n, tone, away, dx, dy, surface);
  return flatColor(p, n, dx, dy, away, surface);`,
  Flat: "return flatColor(p, n, dx, dy, away, surface);",
};
const IS_VERGE = { Terrain: "false", Verge: "true", Pavement: "false", Ground: "(vGroundKind > 0.5)", Flat: "false" };

const FRAGMENT_COLOR = /* glsl */`
vec2 groundSurface = vec2(1.0);
vec4 ground = groundColor(vGroundPosition, normalize(vGroundNormal), vGroundTone, length(vViewPosition),
  dFdx(vGroundPosition), dFdy(vGroundPosition), groundSurface);
vec2 groundWater = vec2(0.0);
if (uWet > 0.0) { groundWater = wetSurface(vGroundPosition, normalize(vGroundNormal), ground.rgb, groundSurface); }
diffuseColor.rgb *= ground.rgb;
`;

/** After all light has fallen on the ground. */
const WET_SHINE = /* glsl */`
if (uWet > 0.0) { if (groundWater.x > 0.0) reflectedLight.indirectSpecular += wetMirror(vGroundPosition, inverseTransformDirection(normal, viewMatrix), normalize(vGroundNormal), groundWater); }
`;

// Mikkelsen's bump mapping, as in three's bumpmap_pars_fragment, on relief in metres.
const FRAGMENT_NORMAL = /* glsl */`
#ifndef ${PLAIN_SHADING}
vec3 groundDx = dFdx(-vViewPosition);
vec3 groundDy = dFdy(-vViewPosition);
vec3 groundR1 = cross(groundDy, normal);
vec3 groundR2 = cross(normal, groundDx);
float groundDet = dot(groundDx, groundR1);
vec3 groundSlope = groundSurface.y * sign(groundDet) * (dFdx(ground.w) * groundR1 + dFdy(ground.w) * groundR2) / max(abs(groundDet), 1e-9);
normal = normalize(normal - groundSlope / max(1.0, length(groundSlope)));
#endif
`;

function inject(source: string, marker: string, added: string) {
  if (!source.includes(marker)) throw new Error(`Shader marker ${marker} is missing`);
  return source.replace(marker, () => `${marker}\n${added}`);
}

type GroundName = keyof typeof PAINT;

function groundMaterial(name: GroundName, side: Side, ground: Texture) {
  const joined = name === "Ground", material = new MeshStandardMaterial({ name, side, metalness: 0, vertexColors: joined || name === "Flat" });
  const { texture, area, grid } = getRoadMap();
  material.defines!.GROUND_IS_VERGE = IS_VERGE[name];
  material.customProgramCacheKey = () => `ground-lamps-${name}`;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { groundMap: { value: ground }, roadMap: { value: texture }, roadArea: { value: area }, roadGrid: { value: grid } }, wetUniforms);
    const kind = joined ? "varying float vGroundKind;\n" : "";
    shader.vertexShader = inject(shader.vertexShader, "#include <common>", (joined ? `attribute float groundKind;\n${kind}` : "") + VERTEX_DECLARATIONS);
    shader.vertexShader = inject(shader.vertexShader, "#include <project_vertex>", (joined ? "vGroundKind = groundKind;\n" : "") + VERTEX_MAIN);
    const colors = (name === "Pavement" || name === "Flat" ? "" : TERRAIN_COLOR) + (name === "Pavement" || joined ? ROAD_COLOR : "") + (name === "Flat" || joined ? FLAT_COLOR : "");
    const paint = `vec4 groundColor(vec3 p, vec3 n, vec2 tone, float away, vec3 dx, vec3 dy, inout vec2 surface) {\n${PAINT[name]}\n}\n`;
    // After the vertex colour is declared, because the painted parts read it.
    let fragment = inject(shader.fragmentShader, "#include <color_pars_fragment>", kind + FRAGMENT_DECLARATIONS + WET_ROAD + colors + paint);
    fragment = inject(fragment, "#include <color_fragment>", FRAGMENT_COLOR);
    fragment = inject(fragment, "#include <roughnessmap_fragment>", "roughnessFactor *= groundSurface.x;");
    shader.fragmentShader = inject(fragment, "#include <normal_fragment_maps>", FRAGMENT_NORMAL);
    if (name === "Flat" || joined) {
      // Kerbs, lines and walls lead through the mist of a pack.
      Object.assign(shader.uniforms, thickUniforms);
      shader.fragmentShader = inject(shader.fragmentShader, "#include <common>", "uniform float uThick;").replace("#include <fog_fragment>", () => edgeFogFragment(joined ? "(vGroundKind > 2.5)" : "true"));
    }
    // A wet road mirrors the lamps in a way of its own.
    addLamps(shader, WET_SHINE, "1.0 - uWet");
    allowPlain(shader);
  };
  return material;
}

const SOURCE_NAMES = ["Terrain", "Verge", "Pavement", "Flat"] as const;
/** What wears the other materials. */
const WEAR: Record<string, Wear> = { "Galvanized steel": "steel", Roadside: "sheet", Toll: "sheet", Resort: "facade" };

/** No daylight falls into the tunnels and the car park: the light of their lamps is in the vertex colours. */
export function tunnelMaterial(ground: Texture) {
  const material = new MeshBasicMaterial({ name: "Tunnel", vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.groundMap = { value: ground };
    const varyings = "varying vec2 vTunnelPlace;\nvarying vec3 vTunnelFace;\n";
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>", varyings), "#include <project_vertex>", "vTunnelPlace = uv;\nvTunnelFace = normal;");
    shader.fragmentShader = inject(inject(shader.fragmentShader, "#include <common>", `uniform sampler2D groundMap;\n${varyings}${WEATHERING}${TUNNEL_SURFACE}`),
      "#include <color_fragment>", "diffuseColor.rgb = tunnelSurface(diffuseColor.rgb, vTunnelPlace, normalize(vTunnelFace));");
  };
  material.customProgramCacheKey = () => "tunnel";
  return material;
}

/** Replaces the ground materials of the world library, adds the one for joined ground and passes the rest through. */
export function createWorldMaterials(library: Record<string, Material>, ground: Texture): Record<string, Material> {
  const materials = { ...library };
  for (const name of SOURCE_NAMES) if (library[name]) materials[name] = groundMaterial(name, name === "Verge" || name === "Flat" ? DoubleSide : library[name].side, ground);
  // Kerbs and verges are open sheets, so everything joined with them is drawn from both sides.
  if (library.Terrain) materials.Ground = groundMaterial("Ground", DoubleSide, ground);
  if (library.Tunnel) materials.Tunnel = tunnelMaterial(ground);
  for (const [name, material] of Object.entries(library)) if (materials[name] === material) {
    lightByLamps(material, name === "Resort" ? "windows" : name === "Toll" ? "toll" : "");
    if (WEAR[name]) weather(material, ground, WEAR[name], { compile: material.onBeforeCompile, key: material.customProgramCacheKey() });
  }
  // Signs and facades are mostly seen at a flat angle.
  for (const name of ["Roadside", "Toll", "Resort"]) {
    const map = (library[name] as MeshStandardMaterial | undefined)?.map;
    if (map) map.anisotropy = 8;
  }
  return materials;
}

/** Frees what createWorldMaterials made. The library and the ground texture belong to their loaders. */
export function disposeWorldMaterials(materials: Record<string, Material>) {
  for (const name of [...SOURCE_NAMES, "Ground", "Tunnel"]) materials[name]?.dispose();
  roadMap?.texture.dispose();
}
