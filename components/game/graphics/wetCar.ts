import type { Material } from "three";
import { lightByLamps } from "./nightLights.ts";
import { PLAIN } from "./plainShading.ts";
import { wetUniforms } from "./wetRoad.ts";

/** Metres: the squares that hold one bead each, big and fine ones, and the widest radius in them. Larger than life, or nobody saw them from where one drives. */
export const BEADS = { big: { square: 0.034, radius: 0.0115 }, fine: { square: 0.0145, radius: 0.0044 } };
/** Drops that run: metres between their ways, how far apart they follow each other on one, their radius and the length of their trail. */
export const RUNS = { apart: 0.082, after: 0.9, radius: 0.0098, trail: 0.42 };
const metres = (value: number) => value.toFixed(5);

const DROPS = /* glsl */ `
uniform float uWet, uRain, uRings, uDropTime, uDropsRun;
uniform vec3 uWetSky;
uniform mat4 modelMatrix;
uniform mat3 normalMatrix;
varying vec3 vCarPlace;
varying vec3 vCarFace;
vec4 dropHash(vec3 p) {
  vec4 q = fract(p.xyzx * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
/** One drop seen from \`from\` its middle: its slope, how much of a pixel it covers, and how far out in it one is.
 * Water meets paint at a steep angle, so a drop is a cap of a ball. */
vec4 dropCap(vec2 from, float wide, float pixel) {
  float d = length(from) / max(wide, 1e-5);
  if (d > 1.3 || wide < pixel * 0.3) return vec4(0.0);
  float inside = min(d, 0.99) * 0.86;
  return vec4(from / max(length(from), 1e-6) * inside / sqrt(1.0 - inside * inside), 1.0 - smoothstep(1.0 - min(0.6, pixel / wide), 1.0 + min(0.3, pixel / wide), d), d);
}
/** A bead in its square. \`v\` counts downhill. It grows where fine rain meets, and on a steep panel it gets too heavy at last and slides off. */
vec4 beadAt(vec2 at, float square, float radius, float share, float steep, float pixel, float layer) {
  vec2 stretch = vec2(1.0, 1.0 + 0.45 * steep), grid = at / (square * stretch), cell = floor(grid);
  vec4 own = dropHash(vec3(cell, layer));
  // Whole lives in each turn of the clock, so that nothing jumps at its end.
  float lives = 2.0 + floor(own.w * 4.0), life = uDropTime * lives / 100.0 + own.z, turn = floor(life), age = life - turn;
  vec4 chance = dropHash(vec3(cell + 17.0, layer + mod(turn, lives)));
  if (chance.w > share) return vec4(0.0);
  float leaves = smoothstep(0.95, 1.0, age), wide = radius * (0.32 + 0.68 * chance.z * chance.z) * smoothstep(0.0, 0.35, age) * (1.0 - leaves);
  vec2 room = 0.5 * square * stretch - radius * stretch;
  vec2 from = (grid - cell - 0.5) * square * stretch - (chance.xy * 2.0 - 1.0) * max(room, vec2(0.0));
  from.y -= leaves * steep * room.y;
  // No drop is quite round. On a steep panel its water hangs down: a full foot and a drawn out head.
  float way = atan(from.y, from.x);
  wide *= 1.0 + 0.09 * sin(way * 2.0 + own.x * 6.3) + 0.06 * sin(way * 3.0 + own.y * 6.3);
  float hangs = steep * (from.y < 0.0 ? 0.42 : 0.12);
  return dropCap(from * vec2(1.0 + 0.12 * steep, 1.0 / (1.0 + hangs)), wide, pixel);
}
/** A drop that runs down its own way in small starts, and the beads that it leaves behind. \`wiped\` tells where it took the others along. */
vec4 runAt(vec2 at, float steep, float pixel, out float wiped) {
  wiped = 0.0;
  float lane = floor(at.x / ${metres(RUNS.apart)});
  vec4 own = dropHash(vec3(lane, 5.0, 91.0));
  float busy = smoothstep(own.x, own.x + 0.12, steep * uDropsRun * (0.12 + 0.78 * uRain));
  if (busy <= 0.0) return vec4(0.0);
  // It stops, gathers water and goes on.
  float turns = 7.0 + floor(own.y * 14.0), clock = uDropTime * turns / 100.0 + own.z;
  clock += 0.75 * sin(clock * 25.13274) / 25.13274 + 0.2 * sin(clock * 56.54867 + own.w * 6.0) / 56.54867;
  float behind = fract(clock - at.y / ${metres(RUNS.after)}) * ${metres(RUNS.after)};
  float middle = (0.5 + 0.34 * (own.w - 0.5)) * ${metres(RUNS.apart)} + 0.0035 * sin(at.y * 23.0 + own.x * 40.0) + 0.0016 * sin(at.y * 71.0 + own.y * 40.0);
  float aside = at.x - lane * ${metres(RUNS.apart)} - middle, wide = ${metres(RUNS.radius)} * (0.7 + 0.5 * own.z) * busy;
  // The foot of the drop lies before its middle.
  float along = behind > ${metres(RUNS.after * 0.5)} ? behind - ${metres(RUNS.after)} : behind;
  float past = smoothstep(${metres(RUNS.trail)}, 0.0, behind) * busy;
  wiped = past * (1.0 - smoothstep(wide * 0.9, wide * 1.5, abs(aside)));
  vec4 head = dropCap(vec2(aside, along > 0.0 ? -along / 2.1 : -along), wide * (along > 0.0 ? 1.0 - 0.35 * smoothstep(0.0, 0.02, along) : 1.0), pixel);
  if (head.z > 0.0) { wiped = 1.0; return head; }
  float bit = floor(at.y / 0.0165);
  vec4 left = dropHash(vec3(lane, mod(bit, 1000.0), 37.0));
  float keep = wide * (0.22 + 0.36 * left.x) * sqrt(past) * step(0.25, left.z);
  if (behind < 0.008) return vec4(0.0);
  vec4 bead = dropCap(vec2(aside - (left.y - 0.5) * wide * 0.5, (at.y - (bit + 0.5) * 0.0165) / 1.35), keep, pixel);
  if (bead.z > 0.0) return bead;
  // Between them a thin film is still wet.
  float over = aside / (wide * 0.62);
  return vec4(over * 0.55, 0.0, 0.75 * past * past * (1.0 - smoothstep(0.75, 1.0, abs(over))), 0.3);
}
// A windscreen with wipers brings its own waterLeft(), uPaneWay and uFlow: see cockpit/windscreen.ts.
/** The water on the paint: how much it leans the surface, in the car's own metres, and how much of a pixel it covers. */
vec4 carWater(out float rim, out float low, out float spark) {
  rim = low = spark = 0.0;
  vec3 scale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)), place = vCarPlace * scale;
  float pixel = max(length(dFdx(place)), length(dFdy(place)));
  if (uWet <= 0.0 || uRings <= 0.0 || pixel > 0.012) return vec4(0.0);
  vec3 face = normalize(vCarFace / scale);
#ifdef DOUBLE_SIDED
  // The paint of some models is inside out. Water lies on the side that is seen.
  if (!gl_FrontFacing) face = -face;
#endif
  vec3 side = abs(face), pull = normalize(-vec3(modelMatrix[0].y, modelMatrix[1].y, modelMatrix[2].y) / scale);
  // Below the car hardly anything gets wet.
  float open = smoothstep(-0.55, -0.1, -dot(face, pull)) * uWet;
  vec3 downhill = pull - face * dot(face, pull);
  // Seen flat along the axis that the panel faces most. Drops shrink where two such views meet, or the seam would cut them.
  vec3 across, down;
  float clear;
  if (side.y > max(side.x, side.z)) { across = vec3(1.0, 0.0, 0.0); down = vec3(0.0, 0.0, downhill.z < 0.0 ? -1.0 : 1.0); clear = side.y - max(side.x, side.z); }
  else {
    across = side.x > side.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    down = vec3(0.0, pull.y < 0.0 ? -1.0 : 1.0, 0.0);
    clear = min(max(side.x, side.z) - side.y, abs(side.x - side.z));
  }
#ifdef WIPED
  // The windscreen leans about half way, where the two views would meet, so it has its own.
  bool front = abs(dot(face, uPaneWay)) > 0.7;
  if (front) { across = vec3(1.0, 0.0, 0.0); down = vec3(0.0, -uPaneWay.z, uPaneWay.y); clear = 1.0; }
  float left = front ? waterLeft(vCarPlace) : 1.0;
  open *= left;
#endif
  float size = open * smoothstep(0.0, 0.07, clear);
  if (size <= 0.0) return vec4(0.0);
  // A bead holds on to a gentle slope.
  float steep = smoothstep(0.1, 0.55, dot(downhill, down)) * uDropsRun;
#ifdef WIPED
  if (front) { steep *= abs(uFlow) * left; if (uFlow < 0.0) down = -down; }
#endif
  vec2 at = vec2(dot(place, across), dot(place, down));
  float wiped;
  vec4 drop = runAt(at, steep * smoothstep(0.0, 0.12, clear), pixel, wiped);
  if (drop.z <= 0.0) {
    drop = beadAt(at, ${metres(BEADS.big.square)}, ${metres(BEADS.big.radius)} * size * (1.0 - wiped), 0.62, steep, pixel, 1.0);
    if (drop.z <= 0.0) drop = beadAt(at + 3.7, ${metres(BEADS.fine.square)}, ${metres(BEADS.fine.radius)} * size * (1.0 - wiped), 0.72, steep, pixel, 2.0);
  }
  drop.z *= smoothstep(0.012, 0.005, pixel);
  if (drop.z <= 0.0) return vec4(0.0);
  rim = drop.z * smoothstep(0.55, 0.98, drop.w);
  // The sky, small and upside down in each drop.
  vec2 to = drop.xy / sqrt(1.0 + dot(drop.xy, drop.xy)) / 0.86 - vec2(0.2, -0.42);
  spark = drop.z * (1.0 - smoothstep(0.1, 0.42, length(to))) * step(0.31, drop.w);
  low = drop.z * clamp(drop.y, -1.0, 1.0) * mix(0.35, 1.0, steep);
  vec3 lean = across * drop.x + down * drop.y;
  return vec4((lean - face * dot(lean, face)) * scale, drop.z);
}
`;

/** A car's lit material: street lamps shine on it, and rain leaves it darker, smoother and full of drops that run down it.
 * On a wheel, which turns, they only sit. */
export function wetCar<M extends Material>(material: M, turns = false): M {
  lightByLamps(material);
  const { onBeforeCompile } = material, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    const { uWet, uRain, uRings, uDropTime, uWetSky } = wetUniforms;
    Object.assign(shader.uniforms, { uWet, uRain, uRings, uDropTime, uWetSky, uDropsRun: { value: turns ? 0 : 1 } });
    const add = (source: string, marker: string, text: string) => {
      if (!source.includes(marker)) throw new Error(`Shader marker ${marker} is missing`);
      return source.replace(marker, () => `${marker}\n${text}`);
    };
    shader.vertexShader = add(add(shader.vertexShader, "#include <common>", "varying vec3 vCarPlace;\nvarying vec3 vCarFace;"), "#include <project_vertex>", "vCarPlace = transformed;\nvCarFace = objectNormal;");
    let fragment = add(shader.fragmentShader, "#include <common>", `#ifndef ${PLAIN}\n${DROPS}#else\nuniform float uWet;\n#endif`);
    // A drop is a lens that turns the light upside down: dark at its head and round its edge, bright at its foot.
    fragment = add(fragment, "#include <color_fragment>", /* glsl */ `
if (uWet > 0.0) diffuseColor.rgb *= 1.0 - 0.16 * uWet;
#ifndef ${PLAIN}
float dropRim, dropLow, dropSpark;
vec4 carDrop = carWater(dropRim, dropLow, dropSpark);
diffuseColor.rgb *= 1.0 - 0.1 * carDrop.w - 0.42 * dropRim * (1.0 - 0.7 * max(0.0, dropLow)) + 0.28 * dropLow;
#endif`);
    fragment = add(fragment, "#include <roughnessmap_fragment>", "if (uWet > 0.0) roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.16), 0.75 * uWet);");
    shader.fragmentShader = add(fragment, "#include <clearcoat_normal_fragment_maps>", /* glsl */ `
#ifndef ${PLAIN}
if (carDrop.w > 0.0) {
  roughnessFactor = mix(roughnessFactor, 0.05, carDrop.w);
  reflectedLight.indirectSpecular += uWetSky * (0.85 * dropSpark + 0.16 * max(0.0, dropLow));
  vec3 lean = normalMatrix * carDrop.xyz * carDrop.w;
  normal = normalize(normal + lean);
#ifdef USE_CLEARCOAT
  // The drops lie on the coat, which has the clearest reflection.
  clearcoatNormal = normalize(clearcoatNormal + lean);
#endif
}
#endif`);
  };
  material.customProgramCacheKey = () => `${key}-wet`;
  return material;
}
