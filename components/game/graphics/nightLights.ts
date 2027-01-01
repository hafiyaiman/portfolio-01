import { Color, DataTexture, FloatType, Matrix4, RGBAFormat, Vector3, Vector4, type Material } from "three";
import { climbFrame, climbSurfaceAt } from "../environment/climb.ts";
import { PLAZA, TOLL } from "../environment/toll.ts";
import { ENTRANCE_LIGHTS } from "./entranceLights.ts";
import { PER_SQUARE, REACH, SQUARE, TEXELS } from "./lampMap.ts";
import { allowPlain, PLAIN } from "./plainShading.ts";
import { sunlight } from "./sunlight.ts";

/** Heads of the lamps that burn, made by scripts/build-lamps.mjs: { heads, glows, floods }, each x, y, z in turn. */
export const LAMPS = "/maps/genting/scenery/lamps.json?v=10";
export { REACH };
/** How many lamps the wet road mirrors and the air shows at once. What they light takes all of them from the map of lamps. */
export const LIT = 8;
/** Metres that the reverse lamps reach. */
export const REVERSE_REACH = 12;
/** How many police cars light their surroundings at once, and how far the flash of one reaches. */
export const BEACONS = 2, BEACON_REACH = 55;

/** Shared by every material that lamps light. StreetLamps.tsx updates it every frame. */
export const nightUniforms = {
  uNight: { value: 0 },
  /** All lamps and the squares of ground that they reach (lampMap.ts): its west and north end and its squares each way, and its rows of lamps. */
  uLampMap: { value: new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType) },
  uLampArea: { value: new Vector4() },
  uLampRows: { value: 1 },
  uLamps: { value: Array.from({ length: LIT }, () => new Vector4()) },
  uLampColor: { value: new Color("#ffd3a0") },
  /** From the world into the player's car as it is drawn, and the half sizes and heights of its body and cabin, which stand in the light of lamps. VehicleLights.tsx writes them. */
  uShadeFrom: { value: new Matrix4() },
  uShadeAt: { value: new Vector4() },
  uShadeBody: { value: new Vector4() },
  uShadeCabin: { value: new Vector4() },
  /** The reverse lamps of the player's car: their place and strength, and the way they shine. VehicleLights.tsx writes them. */
  uReverse: { value: new Vector4() },
  uReverseWay: { value: new Vector3() },
  /** Roof lights of police cars that shine now, by day too: place and strength. beaconCast.ts writes them. */
  uBeacons: { value: Array.from({ length: BEACONS }, () => new Vector4()) },
};

/** The light of now. Lighting.tsx writes it every frame. */
export const daylight = { night: 0, dusk: 0, dawn: 0, cover: 0, gloom: 0, haze: 0, storm: 0 };
/** A number that changes in steps while night falls, clouds gather or the sun moves on, for what is too slow to follow it. */
export const daylightStep = () => [daylight.night * 8, daylight.dusk * 8, daylight.cover * 5, daylight.gloom * 5, daylight.haze * 5]
  .reduce((sum, part) => sum * 9 + Math.round(part), sunlight.step);

const BEACON_POWER = 36;
/** Metres. A roof light this near to a place in a car is on its own roof. */
export const OWN_LIGHTS = 2.5;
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

const number = (value: number) => value.toFixed(3);
/** The lamps under the roof of the toll as one bright ceiling, which costs less than each of them: its middle, the way across the road, and half its size across and along the road. */
const { point: tollPoint, right: tollRight } = climbFrame(TOLL.distance), tollMiddle = (PLAZA.left + PLAZA.right) / 2;
export const CEILING = {
  x: tollPoint.x + tollRight.x * tollMiddle, z: tollPoint.z + tollRight.z * tollMiddle, floor: climbSurfaceAt(TOLL.distance, tollPoint.x, tollPoint.z), height: 5.5,
  across: [tollRight.x, tollRight.z], half: [(PLAZA.left - PLAZA.right) / 2 - 1, 9], reach: 34,
};
/** Half the size of the toll's roof, across and along the road. */
export const TOLL_ROOF = { across: (PLAZA.left - PLAZA.right) / 2 + 0.6, along: 4.9 };
const TOLL_LIGHT = /* glsl */ `
/** A place seen from the middle of the toll: across the road, above it, and back towards the drivers. */
vec3 tollPlace(vec3 place) {
  vec3 from = place - vec3(${number(CEILING.x)}, ${number(CEILING.floor)}, ${number(CEILING.z)});
  vec2 across = vec2(${CEILING.across.map(number).join(", ")});
  return vec3(dot(from.xz, across), from.y, dot(from.xz, vec2(across.y, -across.x)));
}
/** The way to the nearest part of the bright ceiling, and in w how much light comes from there. */
vec4 tollLight(vec3 place) {
  vec3 at = tollPlace(place), away = vec3(clamp(at.x, -${number(CEILING.half[0])}, ${number(CEILING.half[0])}) - at.x, ${number(CEILING.height)} - at.y, clamp(at.z, -${number(CEILING.half[1])}, ${number(CEILING.half[1])}) - at.z);
  float squared = dot(away, away), edge = max(0.0, 1.0 - squared / ${number(CEILING.reach ** 2)});
  if (edge == 0.0) return vec4(0.0);
  vec2 across = vec2(${CEILING.across.map(number).join(", ")});
  away /= sqrt(squared + 0.01);
  return vec4(across.x * away.x + across.y * away.z, away.y, across.y * away.x - across.x * away.z, edge * edge * smoothstep(-0.1, 0.4, away.y) / (squared + 30.0));
}
`;

const DECLARE = /* glsl */ `
uniform float uNight;
uniform vec4 uLamps[${LIT}];
uniform vec3 uLampColor;
uniform highp sampler2D uLampMap;
uniform vec4 uLampArea;
uniform float uLampRows;
/** The first four lamps of a square of ground, or none beyond the last street. */
ivec2 lampSquare(vec3 place) {
  vec2 square = floor((place.xz - uLampArea.xy) / ${number(SQUARE)});
  return any(lessThan(square, vec2(0.0))) || any(greaterThanEqual(square, uLampArea.zw)) ? ivec2(-1) : ivec2(int(square.x) * ${TEXELS}, int(square.y + uLampRows));
}
vec4 lampOf(float number_) {
  int at = int(number_ + 0.5) - 1, wide = int(uLampArea.z) * ${TEXELS};
  return texelFetch(uLampMap, ivec2(at % wide, at / wide), 0);
}
${TOLL_LIGHT}`;

const EACH_LAMP = (text: string) => /* glsl */ `
  ivec2 lampAt = lampSquare(lampPlace);
  vec4 lampIds = vec4(0.0);
  if (lampAt.x >= 0) for (int i = 0; i < ${PER_SQUARE}; i++) {
    if (i % 4 == 0) lampIds = texelFetch(uLampMap, lampAt + ivec2(i / 4, 0), 0);
    float lampId = lampIds[i % 4];
    if (lampId < 0.5) break;
    vec4 lamp = lampOf(lampId);
    vec3 toLamp = lamp.xyz - lampPlace;
    float squared = dot(toLamp, toLamp);
    if (lamp.w <= 0.0 || squared > ${(REACH * REACH).toFixed(1)}) continue;
    float away = sqrt(squared) + 0.01, edge = 1.0 - squared / ${(REACH * REACH).toFixed(1)};
    float lampLight = lamp.w * edge * edge * smoothstep(-0.02, 0.62, toLamp.y / away) / (squared + 14.0);
${text}
  }
`;

/** The shadow of the player's car under a lamp: two blocks, softer the farther the ground is from them. */
const SHADE = /* glsl */ `
uniform mat4 uShadeFrom;
uniform vec4 uShadeAt, uShadeBody, uShadeCabin;
float blockShade(vec3 from, vec3 way, vec3 half_) {
  vec3 over = 1.0 / (way + vec3(1e-4) * (step(0.0, way) * 2.0 - 1.0)), middle = -from * over, reach = abs(over) * half_;
  vec3 enter = middle - reach, leave = middle + reach;
  float in_ = max(max(enter.x, enter.y), enter.z), out_ = min(min(leave.x, leave.y), leave.z);
  float soft = 0.05 + 0.09 * max(in_, 0.0);
  return out_ < 0.0 ? 1.0 : 1.0 - smoothstep(-soft * 0.4, soft * 2.2, out_ - max(in_, 0.0));
}
float carShade(vec3 place, vec3 toLamp) {
  vec3 from = place - uShadeAt.xyz;
  if (uShadeAt.w <= 0.0 || dot(from, from) > 200.0) return 1.0;
  from = (uShadeFrom * vec4(place, 1.0)).xyz;
  // The car does not shade itself, and its wheels stand in the open.
  if (all(lessThan(abs(from.xz), uShadeBody.xz + vec2(0.2))) && from.y > uShadeBody.w - uShadeBody.y - 0.12) return 1.0;
  vec3 way = normalize(mat3(uShadeFrom) * toLamp);
  float shade = min(blockShade(from - vec3(0.0, uShadeBody.w, 0.0), way, uShadeBody.xyz), blockShade(from - vec3(0.0, uShadeCabin.w, 0.0), way, uShadeCabin.xyz));
  return mix(0.12, 1.0, shade);
}
`;

// Lamps shine down in a wide cone. In a lamp's own light a surface counts as standing beside it even when it faces away a little.
// They also glint in paint, glass and the grain of the road, which is most of what shows how something is shaped at night.
const SHINE = (gloss: string) => /* glsl */ `
if (uNight > 0.0) {
  vec3 lampPlace = cameraPosition - vViewPosition * mat3(viewMatrix), lampFace = inverseTransformDirection(normal, viewMatrix);
  float lampSum = 0.0;
  vec3 lampGlint = vec3(0.0);
${EACH_LAMP(/* glsl */ `
    toLamp /= away;
#ifndef ${PLAIN}
    lampLight *= carShade(lampPlace, toLamp);
#endif
    lampSum += lampLight * max(0.0, 0.15 + 0.85 * dot(lampFace, toLamp));
#if defined(STANDARD) && !defined(${PLAIN})
    vec3 lampWay = normalize((viewMatrix * vec4(toLamp, 0.0)).xyz);
    lampGlint += lampLight * saturate(dot(normal, lampWay)) * BRDF_GGX(lampWay, geometryViewDir, normal, material);
#ifdef USE_CLEARCOAT
    clearcoatSpecularDirect += min(uNight * lampLight * 195.0 * saturate(dot(clearcoatNormal, lampWay)) * BRDF_GGX_Clearcoat(lampWay, geometryViewDir, clearcoatNormal, material), vec3(6.0)) * uLampColor;
#endif
#endif`)}
  vec4 ceiling = tollLight(lampPlace);
  reflectedLight.directDiffuse += uNight * (lampSum * 62.0 * uLampColor + ceiling.w * max(0.0, 0.3 + 0.7 * dot(lampFace, ceiling.xyz)) * 95.0 * vec3(0.9, 0.97, 1.0)) * material.diffuseColor;
  // 62 times pi, since the light above already is what a white wall sends back.
  reflectedLight.directSpecular += min(uNight * 195.0 * lampGlint * (${gloss}), vec3(6.0)) * uLampColor;
}
`;

// Two small bulbs that show others the car is backing up, and just reach the road behind it. A light of its own would
// cost every material, and taking one of the headlights changes the road ahead.
const REVERSE = /* glsl */ `
if (uReverse.w > 0.0) {
  vec3 toBack = uReverse.xyz - (cameraPosition - vViewPosition * mat3(viewMatrix));
  float squared = dot(toBack, toBack);
  if (squared < ${(REVERSE_REACH * REVERSE_REACH).toFixed(1)}) {
    float away = sqrt(squared) + 0.01, edge = 1.0 - squared / ${(REVERSE_REACH * REVERSE_REACH).toFixed(1)};
    float spread = smoothstep(0.1, 0.9, dot(toBack, -uReverseWay) / away);
    reflectedLight.directDiffuse += uReverse.w * spread * edge * edge * max(0.0, dot(inverseTransformDirection(normal, viewMatrix), toBack) / away) / (away * sqrt(away) + 0.5) * vec3(1.0, 0.97, 0.9) * material.diffuseColor;
  }
}
`;

/** The same light without a direction, for plants, once per corner: float lampsAt(vec3 place). */
export const LAMPS_AT = /* glsl */ `${DECLARE}
float lampsAt(vec3 place) {
  float sum = 0.0;
  if (uNight > 0.0) {
    vec3 lampPlace = place;
${EACH_LAMP("    sum += lampLight;")}
  }
  return (sum + (uNight > 0.0 ? tollLight(place).w : 0.0)) * uNight * 34.0;
}
`;

const BEACON = /* glsl */ `
uniform vec4 uBeacons[${BEACONS}];
const vec3 beaconBlue = vec3(0.03, 0.2, 1.0);
/** The way to a roof light, and in w how much of its flash arrives. */
vec4 beaconLight(int i, vec3 place) {
  vec4 lamp = uBeacons[i];
  vec3 way = lamp.xyz - place;
  float squared = dot(way, way);
  if (lamp.w <= 0.0 || squared > ${(BEACON_REACH ** 2).toFixed(1)}) return vec4(0.0);
  float edge = 1.0 - squared / ${(BEACON_REACH ** 2).toFixed(1)};
  return vec4(way / sqrt(squared + 0.01), lamp.w * edge * edge * ${BEACON_POWER.toFixed(1)} / (squared * 0.12 + 7.0));
}
`;
/** For plants and rain, once per corner: float beaconsAt(vec3 place), to be coloured with beaconBlue. */
export const BEACONS_AT = /* glsl */ `${BEACON}
float beaconsAt(vec3 place) {
  float sum = 0.0;
  for (int i = 0; i < ${BEACONS}; i++) sum += beaconLight(i, place).w;
  return sum * 0.5;
}
`;
// So strong a light also shows on red and yellow things, which would swallow pure blue.
const BEACON_SHINE = /* glsl */ `
for (int i = 0; i < ${BEACONS}; i++) {
  if (uBeacons[i].w <= 0.0) continue;
  vec3 beaconTo = cameraPosition - vViewPosition * mat3(viewMatrix);
#ifdef IN_CABIN
  // So near, it is on the roof over this very cabin.
  if (distance(uBeacons[i].xyz, beaconTo) < ${OWN_LIGHTS.toFixed(1)}) continue;
#endif
  vec4 flash = beaconLight(i, beaconTo);
  float facing = max(0.0, 0.12 + 0.88 * dot(inverseTransformDirection(normal, viewMatrix), flash.xyz));
  reflectedLight.directDiffuse += flash.w * facing * beaconBlue * mix(material.diffuseColor, vec3(dot(material.diffuseColor, vec3(0.333))), 0.4);
}
`;

type Shader = { uniforms: Record<string, unknown>; fragmentShader: string };

/** Adds the light of the lamps to a shader of three's lit materials. `gloss` is how much of their glint it shows. */
export function addLamps(shader: Shader, glow = "", gloss = "1.0") {
  if (!shader.fragmentShader.includes("#include <lights_fragment_end>")) throw new Error("This material is not lit");
  Object.assign(shader.uniforms, nightUniforms);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${DECLARE}${SHADE}${BEACON}\nuniform vec4 uReverse;\nuniform vec3 uReverseWay;`)
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${SHINE(gloss)}${REVERSE}${BEACON_SHINE}${glow}`);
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

// The toll's own lights, after photos of it at night: blue letters, the signs over the lanes lit from behind, green arrows, the red line of text and the white lamps. Only the strong colours of its picture shine by themselves.
const TOLL_SIGNS = /* glsl */ `
if (uNight > 0.0) {
  vec3 sign = tollPlace(cameraPosition - vViewPosition * mat3(viewMatrix));
  if (abs(sign.z) < 6.3 && sign.y > 3.3) {
    float high = max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)), low = min(sampledDiffuseColor.r, min(sampledDiffuseColor.g, sampledDiffuseColor.b));
    if (low > 0.97) totalEmissiveRadiance += uNight * 2.2 * step(0.97, min(vColor.r, min(vColor.g, vColor.b)));
    else if (sign.y < 4.95) totalEmissiveRadiance += uNight * 0.42 * sampledDiffuseColor.rgb;
    else totalEmissiveRadiance += uNight * sampledDiffuseColor.rgb * mix(vec3(0.05), 2.4 * sampledDiffuseColor.rgb / max(high, 0.02), smoothstep(0.35, 0.8, (high - low) / max(high, 0.02)));
  }
}
`;
// The entrance at Genting Sempah is painted from the picture of the toll.
const GLOWS = { "": "", windows: WINDOWS, toll: TOLL_SIGNS + ENTRANCE_LIGHTS };

/** For a material inside a car: the lamps on its own roof do not reach it. */
export function inCabin<M extends Material>(material: M): M {
  material.defines = { ...material.defines, IN_CABIN: "" };
  return material;
}

/** For materials without a shader of their own. `glow` also lights rooms behind glass, or the signs of the toll and the entrance. */
export function lightByLamps(material: Material, glow: keyof typeof GLOWS = "") {
  material.onBeforeCompile = shader => {
    addLamps(shader, GLOWS[glow]);
    allowPlain(shader);
  };
  material.customProgramCacheKey = () => `lamps-${glow}`;
}
