import type { MeshStandardMaterial } from "three";

type Kind = "paint" | "glass" | "window" | "rubber" | null;
/** The models name their materials, such as "Myvi paint", "Smoked glass" and "S70 tire". */
export function kindOf({ name, transparent }: Pick<MeshStandardMaterial, "name" | "transparent">): Kind {
  if (/paint|pearl/i.test(name)) return "paint";
  if (/glass/i.test(name)) return transparent ? "glass" : "window";
  return /tire|rubber/i.test(name) ? "rubber" : null;
}

/** Glass is clear where one looks straight through it, and a mirror at a flat angle. What shines on it is never see-through. */
const CLEAR = /* glsl */ `
float glassEdge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
diffuseColor.a = clamp(max(mix(diffuseColor.a, 1.0, 0.85 * glassEdge * glassEdge * glassEdge * glassEdge), dot(totalSpecular, vec3(0.3333)) * 1.4), 0.0, 1.0);
#include <opaque_fragment>`;

/** Gives a car's paint, glass and tyres the way they answer light. Call it on the car's own copy of a material, before wetCar. */
export function finishCar<M extends MeshStandardMaterial>(material: M, kind = kindOf(material)): M {
  if (kind === "paint") {
    // A clear, hard coat over colour with metal in it, which is softer.
    const coated = material as unknown as { clearcoat?: number; clearcoatRoughness?: number };
    if (coated.clearcoat !== undefined) { coated.clearcoat = 1; coated.clearcoatRoughness = 0.035; }
    material.roughness = Math.max(material.roughness, 0.36);
    material.envMapIntensity = 1.15;
  } else if (kind === "window") {
    // No model has seats behind these. Coated glass before a dark cabin: a tenth of the sky, and hardly any light from inside.
    material.color.setRGB(0.1, 0.115, 0.12);
    material.metalness = 0.88;
    material.roughness = 0.045;
    material.envMapIntensity = 1.1;
  } else if (kind === "rubber") {
    material.color.setRGB(0.022, 0.022, 0.024);
    material.roughness = 0.82;
  } else if (kind === "glass") {
    material.metalness = 0.1;
    material.roughness = 0.05;
    const { onBeforeCompile } = material, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      if (!shader.fragmentShader.includes("#include <opaque_fragment>")) throw new Error("Shader marker opaque_fragment is missing");
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", CLEAR);
    };
    material.customProgramCacheKey = () => `${key}-glass`;
  }
  return material;
}
