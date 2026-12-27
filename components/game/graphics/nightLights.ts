import { Color, Vector4, type Material } from "three";
import { allowPlain } from "./plainShading.ts";

/** Heads of the lamps that burn, made by scripts/build-lamps.mjs: { heads, glows }, each x, y, z in turn. */
export const LAMPS = "/maps/genting/scenery/lamps.json?v=1";
/** How many lamps light the road at once, and how far one reaches. */
export const LIT = 6, REACH = 32;

/** Shared by every material that lamps light. StreetLamps.tsx updates it every frame. */
export const nightUniforms = {
  uNight: { value: 0 },
  uLamps: { value: Array.from({ length: LIT }, () => new Vector4()) },
  uLampColor: { value: new Color("#ffd3a0") },
};

/** The light of now. Lighting.tsx writes it every frame. */
export const daylight = { night: 0, dusk: 0 };
/** A number that changes in steps while night falls, for what is too slow to follow it. */
export const daylightStep = () => Math.round(daylight.night * 8) * 10 + Math.round(daylight.dusk * 8);

const GROW = 20, best = new Float64Array(LIT + 1), index = new Int32Array(LIT + 1);

/** Writes the lamps nearest to a place as x, y, z and strength. The last ones fade before others take their turn. */
export function litLamps(heads: ArrayLike<number>, x: number, y: number, z: number, out: Float32Array) {
  best.fill(Infinity);
  for (let i = 0; i + 2 < heads.length; i += 3) {
    const away = Math.hypot(heads[i] - x, heads[i + 1] - y, heads[i + 2] - z);
    if (away >= best[LIT]) continue;
    let k = LIT;
    for (; k > 0 && best[k - 1] > away; k--) { best[k] = best[k - 1]; index[k] = index[k - 1]; }
    best[k] = away;
    index[k] = i;
  }
  for (let k = 0; k < LIT; k++) {
    const found = best[k] < Infinity, from = index[k];
    for (let axis = 0; axis < 3; axis++) out[k * 4 + axis] = found ? heads[from + axis] : 0;
    out[k * 4 + 3] = found ? Math.min(1, (best[LIT] - best[k]) / GROW) : 0;
  }
  return out;
}

const DECLARE = /* glsl */ `
uniform float uNight;
uniform vec4 uLamps[${LIT}];
uniform vec3 uLampColor;
`;

// Lamps shine down in a wide cone. In a lamp's own light a surface counts as standing beside it even when it faces away a little.
const SHINE = /* glsl */ `
if (uNight > 0.0) {
  vec3 lampPlace = cameraPosition - vViewPosition * mat3(viewMatrix), lampFace = inverseTransformDirection(normal, viewMatrix);
  float lampSum = 0.0;
  for (int i = 0; i < ${LIT}; i++) {
    vec3 toLamp = uLamps[i].xyz - lampPlace;
    float squared = dot(toLamp, toLamp);
    if (squared > ${(REACH * REACH).toFixed(1)}) continue;
    float away = sqrt(squared), edge = 1.0 - squared / ${(REACH * REACH).toFixed(1)};
    lampSum += uLamps[i].w * edge * edge * smoothstep(-0.1, 0.55, toLamp.y / away) * max(0.0, 0.15 + 0.85 * dot(lampFace, toLamp) / away) / (squared + 14.0);
  }
  reflectedLight.directDiffuse += uNight * lampSum * 62.0 * uLampColor * material.diffuseColor;
}
`;

/** The same light without a direction, for plants, once per corner: float lampsAt(vec3 place). */
export const LAMPS_AT = /* glsl */ `${DECLARE}
float lampsAt(vec3 place) {
  float sum = 0.0;
  if (uNight > 0.0) for (int i = 0; i < ${LIT}; i++) {
    vec3 toLamp = uLamps[i].xyz - place;
    float squared = dot(toLamp, toLamp), edge = max(0.0, 1.0 - squared / ${(REACH * REACH).toFixed(1)});
    sum += uLamps[i].w * edge * edge * smoothstep(-0.1, 0.55, toLamp.y / sqrt(squared + 0.01)) / (squared + 14.0);
  }
  return sum * uNight * 34.0;
}
`;

type Shader = { uniforms: Record<string, unknown>; fragmentShader: string };

/** Adds the light of the lamps to a shader of three's lit materials. */
export function addLamps(shader: Shader, glow = "") {
  if (!shader.fragmentShader.includes("#include <lights_fragment_end>")) throw new Error("This material is not lit");
  Object.assign(shader.uniforms, nightUniforms);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${DECLARE}`)
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${SHINE}${glow}`);
}

// Glass in the pictures of the resort is the only dark blue grey there. A third of the rooms have light, some of it cold.
const WINDOWS = /* glsl */ `
if (uNight > 0.0) {
  vec3 room = floor((cameraPosition - vViewPosition * mat3(viewMatrix)) / vec3(3.1, 3.3, 3.1) + 0.01);
  float chance = fract(sin(dot(room, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float glass = smoothstep(0.004, 0.02, diffuseColor.b - diffuseColor.r) * (1.0 - smoothstep(0.16, 0.3, diffuseColor.g));
  totalEmissiveRadiance += uNight * glass * step(0.62, chance) * mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.88, 1.0), step(0.93, chance)) * (0.5 + 1.1 * fract(chance * 57.0));
}
`;

/** For materials without a shader of their own. `windows` also lights rooms behind glass. */
export function lightByLamps(material: Material, windows = false) {
  material.onBeforeCompile = shader => {
    addLamps(shader, windows ? WINDOWS : "");
    allowPlain(shader);
  };
  material.customProgramCacheKey = () => windows ? "lamps-windows" : "lamps";
}
