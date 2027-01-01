import { MathUtils, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from "three";

export type PaneName = "middle" | "left" | "right";
/** Which mirror a triangle belongs to, by how far aside it is. */
export const paneOf = (x: number): PaneName => Math.abs(x) < 0.45 ? "middle" : x > 0 ? "left" : "right";

/** Where the driver sees in the middle of each mirror, in the car. The door mirrors are curved: they show more, and smaller.
 * `clear` is how many metres behind its glass the picture begins, past the rim of the housing. */
export const PANES: Record<PaneName, { way: readonly [number, number, number]; curve: number; clear: number; pixels: number }> = {
  middle: { way: [0, -0.03, -1], curve: 1, clear: 0.02, pixels: 512 },
  left: { way: [0.1, -0.05, -1], curve: 1.7, clear: 0.14, pixels: 320 },
  right: { way: [-0.1, -0.05, -1], curve: 1.7, clear: 0.14, pixels: 320 },
};

const UP = new Vector3(0, 1, 0);

/** Which way a piece of glass faces the eye. `corners` are three for each triangle. Some glass has a back as well, so each side counts as turned to the eye. */
export function facingOf(corners: readonly Vector3[], eye: Vector3) {
  const sum = new Vector3(), a = new Vector3(), b = new Vector3();
  for (let i = 0; i < corners.length; i += 3) {
    a.subVectors(corners[i + 1], corners[i]).cross(b.subVectors(corners[i + 2], corners[i]));
    sum.addScaledVector(a, a.dot(b.subVectors(eye, corners[i])) < 0 ? -1 : 1);
  }
  return sum;
}

/**
 * The camera behind the glass that sees what the driver's eye sees in it, and the place on its picture for each of `points`.
 * Either side of the glass may be its front. It is taken as turned so that its middle shows `way`, as a driver would set it. The eye never moves in the car, so this is done once.
 */
export function aimMirror(points: readonly Vector3[], normal: Vector3, eye: Vector3, way: Vector3, curve: number) {
  const low = new Vector3(Infinity, Infinity, Infinity), high = low.clone().negate();
  for (const point of points) { low.min(point); high.max(point); }
  const center = low.add(high).multiplyScalar(0.5), sight = center.clone().sub(eye), away = sight.length();
  const set = way.clone().sub(sight.divideScalar(away)).normalize(), facing = normal.clone().normalize();
  if (facing.dot(sight) > 0) facing.negate();
  const turned = new Quaternion().setFromUnitVectors(facing, set);
  const position = center.clone().addScaledVector(way, -away);
  const turn = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, center, UP)), undo = turn.clone().invert();
  const at = points.map(point => {
    const seen = point.clone().sub(center).applyQuaternion(turned).add(center).sub(position).applyQuaternion(undo);
    return [-seen.x / seen.z, -seen.y / seen.z];
  });
  const wide = Math.max(...at.map(([x]) => Math.abs(x))), tall = Math.max(...at.map(([, y]) => Math.abs(y)));
  return {
    position, turn, away, aspect: wide / tall, fov: 2 * Math.atan(tall * curve) * MathUtils.RAD2DEG,
    uvs: Float32Array.from(at.flatMap(([x, y]) => [x / wide / 2 + 0.5, y / tall / 2 + 0.5])),
  };
}

export type HighBeam = { position: Vector3; shine: number };
const spot = new Vector3();

/** Where on the glass the strongest high beam from behind stands, and how much it dazzles, 0 to 1. */
export function dazzleOf(camera: PerspectiveCamera, beams: readonly HighBeam[]) {
  const worst = { x: 0.5, y: 0.5, strength: 0 };
  for (const { position, shine } of beams) {
    const away = spot.copy(position).applyMatrix4(camera.matrixWorldInverse).length();
    if (spot.z >= 0) continue;
    spot.applyMatrix4(camera.projectionMatrix);
    // Light from just beside the glass still strays over it.
    const beside = Math.max(0, Math.abs(spot.x) - 1, Math.abs(spot.y) - 1), strength = shine * Math.max(0, 1 - beside * 1.5) / (1 + (away / 30) ** 2);
    if (strength > worst.strength) Object.assign(worst, { x: spot.x / 2 + 0.5, y: spot.y / 2 + 0.5, strength });
  }
  return worst;
}

/** Which of the mirrors in sight get a new picture: `most` of them by turns, and any that has none yet. */
export const dueMirrors = <T extends { drawn: boolean }>(seen: readonly T[], turn: number, most: number) =>
  seen.filter(({ drawn }, i) => !drawn || (i - turn * most % seen.length + seen.length) % seen.length < most);
