import { useEffect } from "react";
import { BackSide, DoubleSide, FrontSide, HalfFloatType, MeshDepthMaterial, Object3D, Scene, WebGLRenderTarget, type Camera, type Material, type Mesh, type MeshLambertMaterial, type MeshStandardMaterial, type WebGLRenderer } from "three";
import { compileAhead, shadersReady } from "./compileAhead.ts";
import { REFLECTION_LAYER, SHADOWS } from "./lightingSettings.ts";
import { isLight, preparePicture } from "./picture.ts";
import type { Quality } from "./quality.ts";

/** Makes the scene look to the renderer as it will at another quality, where that needs other shaders. `auto` says that Auto chooses it. Returns what puts it back. */
export type Part = (quality: Quality, auto: boolean) => () => void;
const parts = new Set<Part>();

/** Takes part in every rehearsal while mounted. `part` must stay the same function. */
export function useRehearsal(part: Part) {
  useEffect(() => {
    parts.add(part);
    return () => { parts.delete(part); };
  }, [part]);
}

export function pretendQuality(quality: Quality, auto: boolean, look: () => void) {
  const undo: (() => void)[] = [];
  try {
    for (const part of parts) undo.push(part(quality, auto));
    look();
  } finally {
    undo.reverse().forEach(back => back());
  }
}

type Lit = MeshStandardMaterial | MeshLambertMaterial;
/** The trees are Lambert, all else that casts a shadow is standard. */
const isLit = (material: Material | Material[]): material is Lit => "isMeshStandardMaterial" in material || "isMeshLambertMaterial" in material;

const depths = new WeakMap<Material, MeshDepthMaterial>();
/** What three.js draws a material with into a shadow map. It keeps its own to itself, but one that is made the same has the same shader. */
export function depthOf(material: Lit) {
  let depth = depths.get(material);
  if (!depth) depths.set(material, depth = new MeshDepthMaterial());
  const { map, alphaMap, alphaTest, alphaToCoverage, displacementMap, side, shadowSide } = material;
  return Object.assign(depth, {
    map, alphaMap, displacementMap, alphaTest: alphaToCoverage ? 0.5 : alphaTest,
    side: shadowSide ?? (side === DoubleSide ? DoubleSide : side === FrontSide ? BackSide : FrontSide),
  });
}

/** Some things cast a shadow only at the higher levels. */
function askShadows(gl: WebGLRenderer, scene: Scene, camera: Camera) {
  const casters = Object.assign(new Object3D(), {
    traverse: (call: (object: Object3D) => void) => scene.traverse(object => {
      const { isMesh, material } = object as Mesh;
      if (isMesh && isLit(material)) call(Object.create(object, { material: { value: depthOf(material) } }));
    }),
  });
  // Shadow maps are drawn with the lights of the scene, but without its fog.
  const clear = Object.assign(new Scene(), { traverseVisible: (call: (object: Object3D) => void) => scene.traverseVisible(call) });
  gl.compile(casters, camera, clear);
}

function ask(gl: WebGLRenderer, scene: Scene, camera: Camera, quality: Quality, auto: boolean) {
  preparePicture(gl, quality);
  // The fixed sky stands in until the first live reflection is complete.
  if (quality.reflections !== "static") pretendQuality({ ...quality, reflections: "static" }, auto, () => compileAhead(gl, scene, camera, isLight(quality)));
  pretendQuality(quality, auto, () => {
    compileAhead(gl, scene, camera, isLight(quality));
    const live = quality.reflections !== "static", shadows = SHADOWS[quality.shadows].method === "sun";
    if (!live && !shadows) return;
    // Shaders for a texture differ from those for the screen.
    const texture = new WebGLRenderTarget(1, 1, { type: HalfFloatType }), target = gl.getRenderTarget();
    gl.setRenderTarget(texture);
    if (live) {
      const mirror = camera.clone();
      mirror.layers.set(REFLECTION_LAYER);
      compileAhead(gl, scene, mirror);
    }
    if (shadows) askShadows(gl, scene, camera);
    gl.setRenderTarget(target);
    texture.dispose();
  });
  // An unlit material does not notice that the lights are back, and would be drawn at once with its unfinished shader.
  compileAhead(gl, scene, camera);
}

/** The first use of a finished shader still takes a moment, so only a few have it in one frame. */
const FIRST_USE_MS = 3;
type Program = { getUniforms(): unknown };

/** Builds the shaders of another quality while the present one is still drawn. Call `step` once per frame until it returns true. */
export class Rehearsal {
  readonly quality: Quality;
  private readonly auto: boolean;
  private asked = false;
  private readonly used = new Set<Program>();

  constructor(quality: Quality, auto = false) {
    this.quality = quality;
    this.auto = auto;
  }

  step(gl: WebGLRenderer, scene: Scene, camera: Camera): boolean {
    if (!this.asked) {
      this.asked = true;
      ask(gl, scene, camera, this.quality, this.auto);
      return false;
    }
    if (!shadersReady(gl)) return false;
    const end = performance.now() + FIRST_USE_MS;
    for (const program of (gl.info.programs ?? []) as unknown as Program[]) {
      if (this.used.has(program)) continue;
      if (performance.now() > end) return false;
      program.getUniforms();
      this.used.add(program);
    }
    return true;
  }
}
