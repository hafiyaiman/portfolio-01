import type { Material } from "three";
import type { Quality } from "./quality";

/** Defined in the shaders of the course while they leave out what small, slow screens cannot afford:
 * reflections, highlights, relief, and the second reading of the ground texture. */
export const PLAIN = "PLAIN_SHADING";

export const isPlain = ({ vegetation, shadows }: Quality) => vegetation === "potato" && shadows === "off";

/** Every shader that changes is built again, so nothing happens when it already is as wanted. */
export function setPlain(materials: Record<string, Material>, plain: boolean) {
  for (const material of new Set(Object.values(materials))) {
    const defines = material.defines ??= {};
    if (PLAIN in defines === plain) continue;
    if (plain) defines[PLAIN] = "";
    else delete defines[PLAIN];
    material.needsUpdate = true;
  }
}

const PLACE = "in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight";
const LIGHT = /* glsl */ `
#ifdef ${PLAIN}
void RE_Direct_Plain(const in IncidentLight directLight, const ${PLACE}) {
  reflectedLight.directDiffuse += saturate(dot(geometryNormal, directLight.direction)) * directLight.color * BRDF_Lambert(material.diffuseContribution);
}
void RE_IndirectSpecular_Plain(const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const ${PLACE}) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseContribution);
}
#undef RE_Direct
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Plain
#define RE_IndirectSpecular RE_IndirectSpecular_Plain
#endif
`;

// The glow of the sky still counts, but not its picture in the surface.
const SKY = /* glsl */ `
#ifdef ${PLAIN}
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
iblIrradiance += getIBLIrradiance(geometryNormal);
#endif
#else
#include <lights_fragment_maps>
#endif
`;

/** Lets a shader of three's standard material be plain. It is as it was until PLAIN is defined. */
export function allowPlain(shader: { fragmentShader: string }) {
  for (const [chunk, text] of [["lights_physical_pars_fragment", `#include <lights_physical_pars_fragment>\n${LIGHT}`], ["lights_fragment_maps", SKY]]) {
    const include = `#include <${chunk}>`;
    if (!shader.fragmentShader.includes(include)) throw new Error(`This shader has no ${chunk}`);
    shader.fragmentShader = shader.fragmentShader.replace(include, () => text);
  }
}
