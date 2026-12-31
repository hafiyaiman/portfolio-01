// Cones of the roof circuit that cars knock over. They are light, so they never push back: no colliders, only this.
import { Quaternion, Vector3 } from "three";
import { CONES, deckNormal, outsideCircuitSolids } from "./circuitLayout.ts";
import { outsideRoof, roofLevel } from "./roofDeck.ts";
import { outsideStripSolids } from "./roofStrip.ts";

export type ConeCar = { position: readonly number[]; rotation: readonly number[]; velocity: readonly number[] };
export type Cone = { home: Vector3; upright: Quaternion; position: Vector3; rotation: Quaternion; velocity: Vector3; spin: Vector3; /** Seconds since it was hit, null while it stands. */ down: number | null };

/** Half of a car with some of the cone, how high a car may be above the deck to touch one, and the radius at which a fallen cone lies. */
const HALF = { wide: 1.02, long: 2.35 }, REACH_UP = 1.8, LYING = 0.17;
/** Marshals put a cone back after this many seconds, when no car is within so many metres. */
export const BACK_AFTER = 15, FREE = 14;

export const makeCones = (): Cone[] => CONES.map(([x, z]) => {
  const home = new Vector3(x, roofLevel(x, z), z), upright = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...deckNormal(x, z)));
  return { home, upright, position: home.clone(), rotation: upright.clone(), velocity: new Vector3(), spin: new Vector3(), down: null };
});

const local = new Vector3(), turn = new Quaternion(), lying = new Quaternion(), axis = new Vector3(), normal = new Vector3();
/** Moves the cones by one frame. Returns whether any of them moved. */
export function stepCones(cones: readonly Cone[], cars: readonly ConeCar[], dt: number) {
  let moved = false;
  for (const cone of cones) {
    const { position, velocity, spin } = cone;
    let near = Infinity;
    for (const car of cars) {
      local.set(position.x - car.position[0], position.y - car.position[1], position.z - car.position[2]);
      near = Math.min(near, local.length());
      if (near > 5 || Math.abs(local.y) > REACH_UP) continue;
      const [vx, , vz] = car.velocity, speed = Math.hypot(vx, vz);
      turn.set(car.rotation[0], car.rotation[1], car.rotation[2], car.rotation[3]).invert();
      local.applyQuaternion(turn);
      if (speed < 0.4 || Math.abs(local.x) > HALF.wide || Math.abs(local.z) > HALF.long) continue;
      // Away from the car's middle, a little faster than the car, and up.
      const away = Math.hypot(position.x - car.position[0], position.z - car.position[2]) || 1, push = Math.min(3, speed * 0.25);
      velocity.set(vx * 1.1 + (position.x - car.position[0]) / away * push, Math.min(3.5, 0.6 + speed * 0.18), vz * 1.1 + (position.z - car.position[2]) / away * push);
      spin.set(vz, (local.x > 0 ? 1 : -1) * speed * 0.4, -vx).multiplyScalar(1.1);
      cone.down = 0;
    }
    if (cone.down === null) continue;
    moved = true;
    cone.down += dt;
    if (cone.down > BACK_AFTER && near > FREE) {
      position.copy(cone.home); cone.rotation.copy(cone.upright); velocity.setScalar(0); spin.setScalar(0);
      cone.down = null;
      continue;
    }
    velocity.y -= 9.81 * dt;
    const x = position.x + velocity.x * dt, z = position.z + velocity.z * dt;
    // The upstand of the deck and the barriers stop it.
    if (outsideRoof(x, z) > -0.4 || outsideCircuitSolids(x, z) < 0.2 || outsideStripSolids(x, z) < 0.35) { velocity.x *= -0.3; velocity.z *= -0.3; }
    else { position.x = x; position.z = z; }
    position.y += velocity.y * dt;
    const floor = roofLevel(position.x, position.z) + LYING, rate = spin.length();
    if (rate > 1e-3) cone.rotation.premultiply(turn.setFromAxisAngle(axis.copy(spin).divideScalar(rate), rate * dt));
    if (position.y > floor) continue;
    position.y = floor;
    velocity.y = velocity.y < -1 ? velocity.y * -0.3 : 0;
    const drag = Math.exp(-3 * dt);
    velocity.x *= drag; velocity.z *= drag; spin.multiplyScalar(drag);
    // It comes to rest on its side: the axis of the cone lies down along the deck.
    axis.set(0, 1, 0).applyQuaternion(cone.rotation);
    normal.set(...deckNormal(position.x, position.z));
    const flat = axis.clone().addScaledVector(normal, -axis.dot(normal));
    if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
    lying.setFromUnitVectors(axis, flat.normalize()).multiply(cone.rotation);
    cone.rotation.slerp(lying, 1 - Math.exp(-8 * dt));
  }
  return moved;
}
