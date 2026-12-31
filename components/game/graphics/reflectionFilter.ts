import { BufferGeometry, Camera, HalfFloatType, Mesh, PMREMGenerator, WebGLRenderTarget, type Material, type WebGLRenderer } from "three";

/** What three.js keeps to itself. It makes the material of its filter, which depends on the size, only when the first picture is filtered, and then the page stands still until that shader is there. */
type Inside = { _setSize?: (size: number) => void; _allocateTargets?: () => WebGLRenderTarget; _ggxMaterial?: Material | null };

const filters = new WeakMap<WebGLRenderer, Map<number, PMREMGenerator>>();

/** The filter for live reflections of this size, with its shaders asked for. Asking again costs nothing. */
export function reflectionFilter(gl: WebGLRenderer, size: number): PMREMGenerator {
  let sizes = filters.get(gl);
  if (!sizes) filters.set(gl, sizes = new Map());
  const known = sizes.get(size);
  if (known) return known;
  const filter = new PMREMGenerator(gl), inside = filter as unknown as Inside, before = gl.getRenderTarget(), face = gl.getActiveCubeFace(), level = gl.getActiveMipmapLevel();
  sizes.set(size, filter);
  // Asked for as they are used: for a texture, not for the screen.
  const texture = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  gl.setRenderTarget(texture);
  filter.compileCubemapShader();
  // Another version of three.js may do this in another way. The filter then works as well, only its first use takes longer.
  if (inside._setSize && inside._allocateTargets) {
    inside._setSize(size);
    inside._allocateTargets().dispose();
    if (inside._ggxMaterial) gl.compile(new Mesh(new BufferGeometry(), inside._ggxMaterial), new Camera());
  }
  gl.setRenderTarget(before, face, level);
  texture.dispose();
  return filter;
}

/** Frees the filter of one size, or all of them. */
export function dropReflectionFilter(gl: WebGLRenderer, size?: number) {
  const sizes = filters.get(gl);
  for (const [each, filter] of [...sizes ?? []]) {
    if (size !== undefined && each !== size) continue;
    filter.dispose();
    sizes!.delete(each);
  }
}
