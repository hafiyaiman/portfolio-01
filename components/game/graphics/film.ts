import { Color, Matrix3, Vector3 } from "three";

/** The film curve that three.js puts on the picture (ACES, in Stephen Hill's fit), and the way back. The picture of the
 * higher levels is kept as light and gets the curve last. Colours that were chosen as they look on the screen, like those of
 * the sky, go through the way back first and so look the same. */
const INTO = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const OUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const BACK_IN = INTO.clone().invert(), BACK_OUT = OUT.clone().invert();
/** What three.js divides the exposure by. */
const BRIGHT = 0.6;
/** Nearer to white the way back has no end. */
const WHITEST = 0.96;

const matrix = (m: Matrix3) => `mat3(${m.elements.map(value => value.toFixed(7)).join(", ")})`;

/** 1 while the picture is kept as light. picture.ts writes it, and everything with colours of the screen reads it. */
export const pictureUniforms = { uAsLight: { value: 0 } };

export const FILM = /* glsl */ `
vec3 film(vec3 light) {
  vec3 v = ${matrix(INTO)} * (light / ${BRIGHT});
  return clamp(${matrix(OUT)} * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)), 0.0, 1.0);
}
`;
export const UNFILM = /* glsl */ `
/** The light that looks like this colour of the screen after the film curve. */
vec3 unfilm(vec3 color) {
  vec3 v = clamp(${matrix(BACK_OUT)} * color, 0.0, ${WHITEST});
  vec3 a = 1.0 - 0.983729 * v, b = 0.0245786 - 0.4329510 * v, c = 0.000090537 + 0.238081 * v;
  return max(${matrix(BACK_IN)} * ((sqrt(b * b + 4.0 * a * c) - b) / (2.0 * a)) * ${BRIGHT}, 0.0);
}
`;
/** `asSeen` turns a linear colour of the screen into what the present target holds. */
export const AS_SEEN = /* glsl */ `
uniform float uAsLight;
${UNFILM}
vec3 asSeen(vec3 color) { return uAsLight > 0.5 ? unfilm(color) : linearToOutputTexel(vec4(color, 1.0)).rgb; }
`;

const v = new Vector3();
/** unfilm() for a colour that is worked out once per frame. */
export function unfilm(color: Color, out: Color): Color {
  v.set(color.r, color.g, color.b).applyMatrix3(BACK_OUT);
  const back = (value: number) => {
    const y = Math.min(WHITEST, Math.max(0, value)), a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = 0.000090537 + 0.238081 * y;
    return (Math.sqrt(b * b + 4 * a * c) - b) / (2 * a) * BRIGHT;
  };
  v.set(back(v.x), back(v.y), back(v.z)).applyMatrix3(BACK_IN);
  return out.setRGB(Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z));
}

/** The film curve itself, for tests. */
export function film(light: Color, out: Color): Color {
  v.set(light.r, light.g, light.b).divideScalar(BRIGHT).applyMatrix3(INTO);
  const fit = (x: number) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(OUT);
  return out.setRGB(...v.toArray().map(value => Math.min(1, Math.max(0, value))) as [number, number, number]);
}

/** A colour of the screen on one of three's unlit materials, such as a lit display. */
export function keepSeen(shader: { uniforms: Record<string, unknown>; fragmentShader: string }) {
  Object.assign(shader.uniforms, pictureUniforms);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uAsLight;\n${UNFILM}`)
    .replace("#include <colorspace_fragment>", "if (uAsLight > 0.5) gl_FragColor.rgb = unfilm(gl_FragColor.rgb);\n#include <colorspace_fragment>");
}
