import { Color, MathUtils, ShaderChunk, ShaderLib, type Vector3 } from "three";
import { unfilm } from "./film.ts";
import type { Air } from "./lightingSettings.ts";
import type { Skies } from "../weather/skies.ts";
import { HIGH_FALL, LOW_FALL } from "../models/headlights.ts";

/** The air between the eye and everything else, for all materials at once: three's own fog, thicker in low places,
 * and brighter and warmer towards the sun. Off (all zero) it is exactly three's fog. Every material holds this same array:
 * 0 the haze away from the sun as light, and 1 when it is on
 * 1 the haze towards the sun, and how thick the mist in low places is, per metre
 * 2 the way to the glow of the sun, and the density of the fog
 * 3 height of the low mist, one over its thickness, how strongly the shadows of clouds show, and metres they have drifted
 * 4 headlights: 0 as three has them, 1 the pattern of a low beam, 2 of a high beam; how foggy it is for lamps; seconds */
export const air = new Float32Array(20);

export const AIR = /* glsl */ `
/** The colour of far air in a direction, as light. */
vec3 airColor(vec3 way) {
  float toward = clamp(dot(way, uAir[2].xyz), 0.0, 1.0), wide = 0.5 + 0.5 * dot(way.xz, uAir[2].xz);
  return mix(uAir[0].rgb, uAir[1].rgb, clamp(0.62 * wide * wide + 0.6 * toward * toward * toward * toward, 0.0, 1.25));
}
/** How much of what lies at the end of the way is hidden. */
float airHides(vec3 way) {
  float far = length(way), thick = uAir[2].w * far;
  // Mist gets thinner evenly with height, so the sum along the way has an exact answer.
  float rise = way.y * uAir[3].y, low = exp(clamp((uAir[3].x - cameraPosition.y) * uAir[3].y, -8.0, 1.2));
  float mean = abs(rise) < 0.01 ? 1.0 : (1.0 - exp(-clamp(rise, -5.0, 8.0))) / clamp(rise, -5.0, 8.0);
  return 1.0 - exp(-thick * thick - uAir[1].w * low * mean * max(0.0, far - 6.0));
}
/** Large soft clouds between the sun and a place. */
float cloudShade(vec3 place) {
  vec2 at = (place.xz - uAir[2].xz / max(uAir[2].y, 0.25) * place.y + vec2(uAir[3].w, uAir[3].w * 0.4)) / 190.0;
  float cloud = sin(at.x + 1.7 * sin(at.y * 0.71 + 0.4)) + sin(at.y * 1.27 + 1.3 * sin(at.x * 0.83)) + 0.45 * sin(at.x * 2.9 + at.y * 2.1);
  return 1.0 - uAir[3].z * smoothstep(0.1, 1.5, cloud);
}
`;

const swap = (chunk: keyof typeof ShaderChunk, from: string, to: string) => {
  const text = ShaderChunk[chunk];
  if (text.includes(to)) return;
  if (!text.includes(from)) throw new Error(`three.js has changed its ${chunk}`);
  ShaderChunk[chunk] = text.replace(from, () => to);
};

// Metres sideways and up per metre ahead, seen from the lamp. A dipped beam ends at the horizon, is wide, and sends most of its light far ahead.
const BEAM = /* glsl */ `getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
#if defined(USE_FOG) && defined(FOG_EXP2)
		if (uAir[4].x > 0.5) {
			vec3 beamAhead = -spotLight.direction, beamUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), beamSide = normalize(cross(beamAhead, beamUp));
			beamUp = cross(beamSide, beamAhead);
			float ahead = max(-dot(light.direction, beamAhead), 0.001);
			vec2 off = -vec2(dot(light.direction, beamSide), dot(light.direction, beamUp)) / ahead;
			bool full = uAir[4].x > 1.5;
			float across = exp(-off.x * off.x * (full ? 11.0 : 5.0)) + 0.22 * exp(-off.x * off.x * 1.3);
			float upright = full ? exp(-(off.y > 0.02 ? (off.y - 0.02) * 9.0 : (0.02 - off.y) * ${HIGH_FALL.toFixed(1)})) + 0.02 : (0.03 + 0.95 * exp(min(off.y, 0.0) * ${LOW_FALL.toFixed(1)})) * smoothstep(0.05, -0.025, off.y);
			spotAttenuation = across * upright * smoothstep(0.05, 0.3, ahead);
		}
#endif`;

/** Changes the shaders of three.js. Has to run before the first material is used. */
function install() {
  swap("fog_pars_vertex", "varying float vFogDepth;", "varying float vFogDepth;\n\tvarying vec3 vAirWay;");
  swap("fog_vertex", "vFogDepth = - mvPosition.z;", "vFogDepth = - mvPosition.z;\n\tvAirWay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;");
  swap("fog_pars_fragment", "uniform float fogDensity;", `uniform float fogDensity;\n\t\tuniform vec4 uAir[5];\n\t\tvarying vec3 vAirWay;\n${AIR}`);
  swap("fog_fragment", "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );", /* glsl */ `#ifdef FOG_EXP2
	if (uAir[0].w > 0.5) gl_FragColor.rgb = mix( gl_FragColor.rgb, airColor(normalize(vAirWay)), airHides(vAirWay) );
	else
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );`);
  swap("lights_fragment_begin", "getDirectionalLightInfo( directionalLight, directLight );", /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
		#if defined(USE_FOG) && defined(FOG_EXP2)
		if (uAir[3].z > 0.0) directLight.color *= cloudShade(cameraPosition + vAirWay);
		#endif`);
  swap("lights_pars_begin", "getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );", BEAM);
  // three copies these for every material, but keeps a plain array as it is, so all share this one.
  for (const { uniforms } of Object.values(ShaderLib)) if ("fogDensity" in uniforms) uniforms.uAir = { value: air };
}
install();

const away = new Color(), toward = new Color();

/** Metres over which the low mist loses two thirds, and how far below the road of now it lies on a dry day. */
const MIST_HEIGHT = 26;

/** Writes the air of this frame. `on` is false where the picture is drawn straight to the screen. */
export function setAirFog(on: boolean, now: Air, glow: Vector3, { mist, rain, wet }: Skies, dawn: number, ground: number, seconds: number) {
  if (!on) { air.fill(0); return; }
  unfilm(now.away, away).toArray(air, 0);
  air[3] = 1;
  unfilm(now.toward, toward).toArray(air, 4);
  const kabus = MathUtils.smoothstep(mist ?? 0.12, 0, 1);
  air[7] = 0.0011 * kabus + 0.0008 * rain + 0.0016 * dawn * (0.35 + 0.65 * kabus) + 0.0005 * wet * (1 - rain);
  glow.toArray(air, 8);
  // Haze in front of a dark slope is as bright as real haze here, so less of it hides as much.
  air[11] = now.density * 0.86;
  air[12] = ground - 4;
  air[13] = 1 / MIST_HEIGHT;
  air[14] = 0.62 * now.shade;
  air[15] = (air[15] + Math.min(seconds, 0.1) * 7) % 100_000;
  air[17] = MathUtils.clamp(0.12 + 0.75 * kabus + 0.55 * rain + 0.25 * dawn, 0, 1);
  air[18] = (air[18] + Math.min(seconds, 0.1)) % 1000;
}
/** 1 for a low beam, 2 for a high one. */
export function setBeamPattern(kind: 0 | 1 | 2) { air[16] = air[3] ? kind : 0; }
