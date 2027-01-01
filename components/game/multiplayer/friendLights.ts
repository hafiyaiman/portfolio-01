import { AdditiveBlending, Color, DataTexture, DoubleSide, InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type Camera, type Scene } from "three";
import type { Car } from "../garage/cars.ts";
import { pavementHeightAt, placeBlob } from "../graphics/lightingSettings.ts";
import { GLARE, glareOf } from "../models/headlights.ts";
import { MAX_PLAYERS, type Lights } from "./protocol.ts";

const FRIENDS = MAX_PLAYERS - 1, LAMP_SIDE = 0.5;
/** The light on the road before a friend's car: where it begins, its length and width, and its strength. */
const POOL = { low: { from: 0.6, long: 15, wide: 7, light: 0.2 }, high: { from: 0.6, long: 30, wide: 9, light: 0.34 } };

export function texture(width: number, height: number, light: (x: number, y: number) => number) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
    pixels.fill(255 * Math.min(1, Math.max(0, light((x + 0.5) / width * 2 - 1, (y + 0.5) / height))), (y * width + x) * 4, (y * width + x) * 4 + 4);
  const map = new DataTexture(pixels, width, height);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Light that is added to the picture. It carries no haze of its own, so it fades by hand. */
export function added(map: DataTexture, count: number) {
  const material = new MeshBasicMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, count);
  mesh.setColorAt(0, new Color(0));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

const WARM = new Color("#fff0d8"), color = new Color(), matrix = new Matrix4(), size = new Vector3();
const forward = new Vector3(), side = new Vector3(), up = new Vector3(), lamp = new Vector3(), toEye = new Vector3(), eye = new Vector3(), middle = new Vector3(), back = new Vector3();
const ground = { point: new Vector3(), normal: new Vector3() };

/** The high beams that shine at the player now, for the mirrors of the cockpit. */
export const highBeams: { position: Vector3; shine: number }[] = [];

/** Headlights of friends without real lights, which would make every shader slower: a glare in the eyes, and a pool of light on the road.
 * Two draw calls for the whole room. */
export class FriendLights {
  readonly glare = added(texture(64, 64, (x, y) => {
    const edge = Math.max(0, 1 - Math.hypot(x, y * 2 - 1));
    return edge ** 3 * 0.7 + Math.max(0, edge * 2.2 - 1.2);
  }), FRIENDS * 2);
  readonly pool = added(texture(32, 64, (x, y) => {
    const wide = 0.3 + 0.7 * Math.min(1, y * 2.2), across = Math.max(0, 1 - (x / wide) ** 2);
    return across ** 1.5 * Math.min(1, y * 9) * (1 - y) ** 1.6;
  }), FRIENDS);
  private readonly beams: typeof highBeams;
  private glares = 0;
  private pools = 0;

  // The cards face the eye's own way, so those of a car behind it show the mirrors their back.
  constructor(beams: typeof highBeams = []) {
    this.beams = beams;
    (this.glare.material as MeshBasicMaterial).side = DoubleSide;
  }

  begin() { this.glares = this.pools = this.beams.length = 0; }

  add({ position, rotation }: { position: Vector3; rotation: Quaternion }, { beam, spec }: Car, lights: Lights, night: number, grounded: boolean, strength: number, camera: Camera, density: number) {
    if (lights === "off") return;
    const high = lights === "high";
    forward.set(0, 0, 1).applyQuaternion(rotation);
    side.set(1, 0, 0).applyQuaternion(rotation);
    up.set(0, 1, 0).applyQuaternion(rotation);
    eye.setFromMatrixPosition(camera.matrixWorld);
    const away = eye.distanceTo(position), clear = strength * Math.exp(-((away * density) ** 2));
    for (const at of [-LAMP_SIDE, LAMP_SIDE]) {
      lamp.copy(position).addScaledVector(up, beam.y - spec.cgHeight).addScaledVector(side, at).addScaledVector(forward, beam.z);
      toEye.copy(eye).sub(lamp).normalize();
      const shine = glareOf(lights, night, forward.dot(toEye)) * clear;
      if (shine < 0.01) continue;
      if (high) this.beams.push({ position: lamp.clone(), shine });
      // Never smaller than a few pixels, so that a flash is seen from far away.
      const wide = 2 * Math.max(high ? GLARE.high : GLARE.low, away * (high ? 0.014 : 0.006));
      matrix.compose(lamp.addScaledVector(toEye, 0.35), camera.quaternion, size.setScalar(wide));
      this.glare.setMatrixAt(this.glares, matrix);
      this.glare.setColorAt(this.glares++, color.copy(WARM).multiplyScalar(shine));
    }
    const { from, long, wide, light } = high ? POOL.high : POOL.low;
    if (!grounded || night * clear < 0.02) return;
    middle.copy(position).addScaledVector(forward, beam.z + from + long / 2);
    if (placeBlob(ground, middle, up, 4, pavementHeightAt, spec.cgHeight) < 0.3) return;
    side.crossVectors(ground.normal, forward);
    if (side.lengthSq() < 0.01) return;
    side.normalize();
    back.crossVectors(ground.normal, side).negate();
    // The plane's y runs away from the car.
    matrix.makeBasis(side.negate().multiplyScalar(wide), back.multiplyScalar(long), ground.normal).setPosition(ground.point.addScaledVector(ground.normal, 0.06));
    this.pool.setMatrixAt(this.pools, matrix);
    this.pool.setColorAt(this.pools++, color.copy(WARM).multiplyScalar(light * night * clear));
  }

  end() {
    for (const [mesh, count] of [[this.glare, this.glares], [this.pool, this.pools]] as const) {
      // Drawn even when empty: its shader is then ready before the first flash.
      mesh.count = count;
      if (!count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  dispose() {
    for (const mesh of [this.glare, this.pool]) {
      mesh.dispose();
      mesh.geometry.dispose();
      const material = mesh.material as MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    }
  }
}

export const fogDensity = (scene: Scene) => scene.fog && "density" in scene.fog ? scene.fog.density : 0;
