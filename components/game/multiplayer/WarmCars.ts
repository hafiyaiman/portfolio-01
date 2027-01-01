import { Group, InstancedMesh, Matrix4, type Object3D } from "three";
import { DEFAULT_BUILD } from "../garage/catalog.ts";
import { buildRemoteBody, type RemoteBody, type RemoteParts } from "./remoteModel.ts";

/** Frames until the shaders are first used. The driver builds them in the background meanwhile. */
const BUILD_FRAMES = 90, DRAW_FRAMES = 3;

/** Builds and uses the shaders of solid and see-through cars before a friend needs them,
 * which would otherwise stop the picture while driving side by side. */
export class WarmCars {
  private readonly solid = new Group();
  private readonly ghost = new Group();
  private readonly bodies: RemoteBody[] = [];
  private readonly wheels: InstancedMesh[] = [];
  private readonly compile: (group: Object3D) => void;
  private at = 0;

  constructor(parts: RemoteParts, solidWheels: InstancedMesh[], ghostWheels: InstancedMesh[], blobs: InstancedMesh, compile: (group: Object3D) => void) {
    this.compile = compile;
    for (const [group, meshes] of [[this.solid, [...solidWheels, blobs]], [this.ghost, ghostWheels]] as const) {
      const body = buildRemoteBody(parts, { ...DEFAULT_BUILD, car: parts.car.id });
      body.setGhost(group === this.ghost);
      this.bodies.push(body);
      group.add(body.group);
      for (const { geometry, material } of meshes) {
        const mesh = new InstancedMesh(geometry, material, 1);
        mesh.setMatrixAt(0, new Matrix4());
        this.wheels.push(mesh);
        group.add(mesh);
      }
      // Drawn, but too small to see.
      group.scale.setScalar(0);
      group.traverse(object => { object.frustumCulled = false; });
    }
  }

  /** Whether a car can appear without stopping the picture. */
  get done() { return this.at > BUILD_FRAMES + DRAW_FRAMES; }

  frame(parent: Object3D) {
    const at = this.at++;
    if (at === 1) {
      this.compile(this.solid);
      this.compile(this.ghost);
    } else if (at === BUILD_FRAMES) parent.add(this.solid, this.ghost);
    else if (at === BUILD_FRAMES + DRAW_FRAMES) {
      this.solid.removeFromParent();
      this.ghost.removeFromParent();
    }
  }

  /** Not earlier: three.js deletes a shader with the last material that uses it. */
  dispose() {
    this.solid.removeFromParent();
    this.ghost.removeFromParent();
    for (const body of this.bodies) body.dispose();
    for (const mesh of this.wheels) mesh.dispose();
  }
}
