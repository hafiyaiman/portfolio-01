import { Color, Matrix4, Quaternion, Vector3, Vector4, type Camera, type MeshBasicMaterial } from "three";
import type { Car } from "../garage/cars.ts";
import { BEACON_LIGHT, beaconLight, calmBeacons, type Siren } from "../models/beacons.ts";
import { added, texture } from "../multiplayer/friendLights.ts";
import { MAX_PLAYERS } from "../multiplayer/protocol.ts";
import { BEACON_REACH, BEACONS, nightUniforms, OWN_LIGHTS } from "./nightLights.ts";

/** A flash that lights a place this far from the eye still counts. */
const SEEN = 160;
/** Metres. In a police car one sits right under the lamps, and their glare would lie over the whole view. */
const OWN_ROOF = 1.5;
const flashes: Vector4[] = [];
let count = 0;

/** Tells the next frame of the roof light of a police car. Its halves take turns, so at most one place shines. */
export function addBeacon(position: Vector3, rotation: Quaternion, { police, spec }: Pick<Car, "police" | "spec">, siren: Siren, seconds = performance.now() / 1000, still = calmBeacons()) {
  if (!police || !siren) return;
  const left = beaconLight("beaconLeft", siren, seconds, still), right = beaconLight("beaconRight", siren, seconds, still);
  if (Math.max(left, right) <= BEACON_LIGHT.off) return;
  const side = left === right ? 0 : left > right ? police.x : -police.x;
  place.set(side, police.y - spec.cgHeight + 0.05, police.z).applyQuaternion(rotation).add(position);
  (flashes[count++] ??= new Vector4()).set(place.x, place.y, place.z, Math.max(left, right) / BEACON_LIGHT.flash);
}

/** Draws something without the light of the lamps on the roof over `at`. Otherwise the road under a police car shines blue into its cabin. */
export function withoutOwnRoof({ x, y, z }: { x: number; y: number; z: number }, draw: () => void) {
  const lit = nightUniforms.uBeacons.value, before = lit.map(({ w }) => w);
  for (const lamp of lit) if (Math.hypot(lamp.x - x, lamp.y - y, lamp.z - z) < OWN_LIGHTS) lamp.w = 0;
  try { draw(); } finally { lit.forEach((lamp, i) => { lamp.w = before[i]; }); }
}

const BLUE = new Color(0.12, 0.4, 1), color = new Color(), place = new Vector3(), eye = new Vector3(), toEye = new Vector3(), size = new Vector3(), matrix = new Matrix4();

/** Hands the flashes nearest to the eye to every lit surface, draws the glare of all of them, and forgets them. */
export class BeaconCast {
  readonly glare = added(texture(64, 64, (x, y) => {
    const away = Math.hypot(x, y * 2 - 1), edge = Math.max(0, 1 - away);
    return edge ** 3 * 0.75 + Math.max(0, 1 - away * 5) + 0.35 * Math.max(0, 1 - Math.abs(y * 2 - 1) * 14) * edge ** 2;
  }), MAX_PLAYERS);

  show(camera: Camera, density: number) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    const away = ({ x, y, z }: Vector4) => Math.hypot(x - eye.x, y - eye.y, z - eye.z);
    const near = flashes.slice(0, count).sort((a, b) => away(a) - away(b)), lit = nightUniforms.uBeacons.value;
    for (let i = 0; i < BEACONS; i++) {
      const flash = near[i];
      if (flash) lit[i].copy(flash).setW(flash.w * Math.min(1, Math.max(0, (SEEN - away(flash)) / BEACON_REACH)));
      else lit[i].set(0, 0, 0, 0);
    }
    this.glare.count = Math.min(near.length, MAX_PLAYERS);
    for (let i = 0; i < this.glare.count; i++) {
      const flash = near[i], far = away(flash);
      place.set(flash.x, flash.y, flash.z);
      toEye.copy(eye).sub(place).normalize();
      const seen = Math.min(1, Math.max(0, far / OWN_ROOF - 1));
      // Never smaller than a few pixels, so that the flash is seen from far down the road.
      matrix.compose(place.addScaledVector(toEye, 0.3), camera.quaternion, size.setScalar(2 * Math.max(1.3, far * 0.018)));
      this.glare.setMatrixAt(i, matrix);
      this.glare.setColorAt(i, color.copy(BLUE).multiplyScalar(1.6 * seen * flash.w * Math.exp(-((far * density) ** 2))));
    }
    if (this.glare.count) {
      this.glare.instanceMatrix.needsUpdate = true;
      this.glare.instanceColor!.needsUpdate = true;
    }
    count = 0;
  }

  dispose() {
    this.glare.dispose();
    this.glare.geometry.dispose();
    const material = this.glare.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
  }
}
