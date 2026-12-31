import type { Material } from "three";
import { lightByLamps } from "./nightLights.ts";
import { PLAIN } from "./plainShading.ts";
import { wetUniforms } from "./wetRoad.ts";

const DROPS = /* glsl */ `
uniform float uWet, uRings;
varying vec3 vCarPlace;
varying vec3 vCarFace;
/** Height of the drops on the paint, in metres. Some places are bare. */
float carDrops(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec2 at = (a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy) * 26.0, cell = floor(at);
  vec3 chance = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
  float wide = 0.16 + 0.26 * chance.z, d = length(at - cell - 0.5 - (chance.xy - 0.5) * (1.0 - 2.0 * wide)) / wide;
  return step(0.35, fract(chance.x * 17.0)) * sqrt(max(0.0, 1.0 - d * d)) * wide / 26.0;
}
`;

/** A car's lit material: street lamps shine on it, and rain leaves it darker, smoother and full of drops. */
export function wetCar<M extends Material>(material: M): M {
  lightByLamps(material);
  const { onBeforeCompile } = material, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uWet: wetUniforms.uWet, uRings: wetUniforms.uRings });
    const add = (source: string, marker: string, text: string) => {
      if (!source.includes(marker)) throw new Error(`Shader marker ${marker} is missing`);
      return source.replace(marker, () => `${marker}\n${text}`);
    };
    shader.vertexShader = add(add(shader.vertexShader, "#include <common>", "varying vec3 vCarPlace;\nvarying vec3 vCarFace;"), "#include <project_vertex>", "vCarPlace = transformed;\nvCarFace = objectNormal;");
    let fragment = add(shader.fragmentShader, "#include <common>", DROPS);
    fragment = add(fragment, "#include <color_fragment>", "if (uWet > 0.0) diffuseColor.rgb *= 1.0 - 0.16 * uWet;");
    fragment = add(fragment, "#include <roughnessmap_fragment>", "if (uWet > 0.0) roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.16), 0.75 * uWet);");
    shader.fragmentShader = add(fragment, "#include <clearcoat_normal_fragment_maps>", /* glsl */ `
#ifndef ${PLAIN}
if (uWet > 0.0) {
  float size = length(fwidth(vCarPlace)), shown = uRings * uWet * smoothstep(0.02, 0.006, size);
  if (shown > 0.0) {
    float drops = carDrops(vCarPlace, vCarFace);
    vec3 dropX = dFdx(-vViewPosition), dropY = dFdy(-vViewPosition), across = cross(dropY, normal), along = cross(normal, dropX);
    float area = dot(dropX, across);
    vec3 slope = sign(area) * (dFdx(drops) * across + dFdy(drops) * along) / max(abs(area), 1e-9);
    vec3 lean = shown * 0.8 * slope / max(1.0, length(slope));
    normal = normalize(normal - lean);
#ifdef USE_CLEARCOAT
    // The drops lie on the coat, which has the clearest reflection.
    clearcoatNormal = normalize(clearcoatNormal - lean);
#endif
  }
}
#endif`);
  };
  material.customProgramCacheKey = () => `${key}-wet`;
  return material;
}
