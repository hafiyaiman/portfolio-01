import { forPicture } from "./picture.ts";
import { Object3D, type Camera, type Scene, type WebGLRenderer } from "three";

/** Asks for every shader that `camera` needs to draw the scene, without waiting for them. Drawing would build them one after another and stop the page meanwhile; asked for ahead, the graphics driver builds many at once. Those already asked for cost next to nothing. */
export function compileAhead(gl: WebGLRenderer, scene: Scene, camera: Camera, light?: boolean) {
  // three.js compiles hidden layers too, and the reflection sees only a few things.
  const seen = Object.assign(new Object3D(), {
    traverse: (call: (object: Object3D) => void) => scene.traverse(object => { if (object.layers.test(camera.layers)) call(object); }),
  });
  forPicture(gl, () => gl.compile(seen, camera, scene), light);
}

/** Whether the scene can be drawn without waiting for a shader. */
export const shadersReady = (gl: WebGLRenderer) =>
  // Missing in the types of three.js.
  (gl.info.programs as unknown as { isReady(): boolean }[] | null)?.every(program => program.isReady()) ?? true;
