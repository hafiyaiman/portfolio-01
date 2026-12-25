import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from "three";

export const WARM_FRAMES = 30;

/** Draws every course material on an invisible triangle while the game loads. A shader is built when its
 * material is first drawn, which would otherwise stop the picture for 150 ms in the middle of a drive. */
export class WarmMaterials {
  readonly group = new Group();
  private readonly geometry = new BufferGeometry();
  private left = WARM_FRAMES;

  constructor(materials: Record<string, Material>) {
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) this.geometry.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
    for (const material of Object.values(materials)) {
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Call once per frame. They stay until some frames after the ground is ready, when light and shadows are settled. */
  frame(ready: boolean) {
    if (ready && this.left > 0 && --this.left === 0) this.group.visible = false;
  }

  /** Other graphics settings need other shaders. */
  restart() {
    this.left = WARM_FRAMES;
    this.group.visible = true;
  }

  dispose() {
    this.geometry.dispose();
  }
}
