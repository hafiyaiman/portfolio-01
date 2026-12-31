import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';
import { drivingFrame } from '../environment/route.ts';
import { gripOf, powerOf } from './carPoints.ts';
import { car, course, dt, R } from './climbDriver.mjs';

/** Drives a car with its setup as fast as it can go, found by the same search for every car. */

/** From and to, in metres from Genting Sempah. The last one goes down. */
export const STRETCHES = [[1000, 4000], [8250, 11250], [11250, 8250]];
/** Metres between two speeds of a profile, and the fastest one, in m/s. No car goes faster. */
const STEP = 5, FASTEST = 76;
/** Sideways pull in m/s2 of the profiles that a search begins with. No car holds the first one; the fastest result is
 *  not always the one that began bravest. Braking is a share of it. */
const SIDEWAYS = [13, 11, 9, 7], BRAKING = 0.62;
/** After each loss, slower by 6% from this many metres before it. */
const TRIES = 60, SLOWER = 0.94, BEFORE = 100;
/** The car is lost when it is this many metres from its line, leans this far over, slides at more than this angle in
 *  radians, or stands for this many seconds. */
const LOST = { aside: 5, upright: 0.7, slide: 0.6, standing: 5 };

const wayOf = ([from, to]) => Math.sign(to - from);
const flat = ({ x, z }) => Math.hypot(x, z);

/** A speed for every 5 m of a stretch, from its bends. */
function profileOf(stretch, sideways) {
  const [from, to] = stretch, way = wayOf(stretch);
  return brakeInTime(Array.from({ length: Math.abs(to - from) / STEP + 1 }, (_, i) => {
    const [p, q] = [0, 12].map(ahead => drivingFrame(from + way * (i * STEP + ahead), way)), a = p.tangent, b = q.tangent;
    const bend = Math.acos(Math.min(1, (a.x * b.x + a.z * b.z) / (flat(a) * flat(b)))) / p.point.distanceTo(q.point);
    return Math.min(FASTEST, Math.sqrt(sideways / Math.max(bend, 1e-4)));
  }), sideways * BRAKING);
}

/** Slower before every slow place, as far as the brakes need. Tenths are enough, and keep the record short. */
function brakeInTime(profile, braking) {
  const speeds = [...profile];
  for (let i = speeds.length - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * braking * STEP));
  return speeds.map(speed => Math.round(speed * 10) / 10);
}

/** The same profile with its speeds between two places, in metres from the start, changed by a factor. */
const change = (profile, from, to, by) => profile.map((speed, i) => i * STEP >= from && i * STEP <= to ? Math.min(FASTEST, speed * by) : speed);

const roads = new Map();
/** The road of a stretch before any car was on it, so that a time does not depend on what ran before. */
async function roadOf([from, to]) {
  const low = Math.min(from, to), high = Math.max(from, to);
  if (!roads.has(low)) roads.set(low, emptyRoad(low - 50, high + 100));
  return R.World.restoreSnapshot(await roads.get(low));
}

/** The cells come in the order in which their files are read, which changes how a car drives by a hair, and in the end
 *  its time by seconds. Here they are put in one order. */
async function emptyRoad(from, to) {
  const loose = await course(from, to), world = new R.World(loose.gravity), pieces = [];
  loose.colliders.forEach(collider => pieces.push({ ...collider.shape, friction: collider.friction() }));
  const order = (a, b, i = 0) => a.vertices.length - b.vertices.length || (i < a.vertices.length ? a.vertices[i] - b.vertices[i] || order(a, b, i + 1) : a.friction - b.friction);
  for (const { vertices, indices, friction } of pieces.sort((a, b) => order(a, b))) world.createCollider(R.ColliderDesc.trimesh(vertices, indices).setFriction(friction));
  world.timestep = dt;
  world.step();
  const empty = world.takeSnapshot();
  loose.free();
  world.free();
  return empty;
}

/** Drives a stretch once from a standstill at the speeds of a profile. `lost` is where the car was lost, or null.
 *  After `most` seconds it stops, which is `late`: not finished either, and `lost` is how far it got. */
export async function drive({ car: id, setup }, stretch, profile, most = 600) {
  const [from, to] = stretch, way = wayOf(stretch), world = await roadOf(stretch);
  world.timestep = dt;
  const vehicle = CARS[id].create({ ...DEFAULT_BUILD, car: id, setups: { ...DEFAULT_BUILD.setups, [id]: setup } });
  const driver = car(world, from, way, 0, vehicle);
  let steps = 0, standing = 0, pace = 0, lost = null;
  for (; way * (to - driver.tracker.distance) > 0 && steps * dt < most; steps++) {
    const { distance } = driver.tracker;
    if (steps % 12 === 0) {
      const { x, z } = driver.position, { point } = drivingFrame(distance, way);
      standing = vehicle.speed < 0.5 ? standing + 12 * dt : 0;
      if (Math.hypot(x - point.x, z - point.z) > LOST.aside || driver.up.y < LOST.upright || standing > LOST.standing || (vehicle.speed > 3 && Math.abs(vehicle.beta) > LOST.slide)) { lost = distance; break; }
      pace = profile[Math.max(0, Math.floor(way * (distance - from) / STEP))];
    }
    driver.towards(drivingFrame(distance + way * (7 + vehicle.speed * 0.45), way).point, pace);
  }
  const late = lost === null && way * (to - driver.tracker.distance) > 0;
  if (late) lost = driver.tracker.distance;
  // The place on the road is known ten times a second, so at the end the car is already a little past it.
  const past = Math.max(0, way * (driver.tracker.distance - to)), seconds = steps * dt - past / Math.max(1, vehicle.speed);
  driver.remove();
  world.free();
  return { seconds: Math.round(seconds * 100) / 100, lost, late };
}

/** The best time of a ride, and the speeds that give it. The same search for every ride. */
export async function bestTime(ride, stretch) {
  let best = { seconds: 600, profile: null }, lost = 0;
  for (const sideways of SIDEWAYS) {
    let profile = profileOf(stretch, sideways);
    for (let tries = 0; tries < TRIES; tries++) {
      const run = await drive(ride, stretch, profile, best.seconds);
      if (run.lost === null) {
        if (run.seconds < best.seconds) best = { seconds: run.seconds, profile };
        break;
      }
      lost = run.lost;
      // Slower than the best so far, and slowing down would not help.
      if (run.late) break;
      const at = Math.abs(lost - stretch[0]);
      profile = brakeInTime(change(profile, at - BEFORE, at, SLOWER), sideways * BRAKING);
    }
  }
  if (!best.profile) throw new Error(`${ride.car} ${ride.setup} does not get from ${stretch.join(' to ')}: lost at ${lost.toFixed(0)} m`);
  return best;
}

/** The numbers of the formula in carPoints.ts: least squares of ln(sum of the three times) on 1, ln(power) and ln(grip). */
export function fitTo(recorded) {
  const rows = recorded.map(({ car, setup, seconds }) => [1, Math.log(powerOf({ car, setup })), Math.log(gripOf({ car, setup })), Math.log(seconds.reduce((a, b) => a + b))]);
  const sums = [0, 1, 2].map(i => [0, 1, 2, 3].map(j => rows.reduce((sum, row) => sum + row[i] * row[j], 0)));
  for (let i = 0; i < 3; i++) {
    sums[i] = sums[i].map(value => value / sums[i][i]);
    for (let k = 0; k < 3; k++) if (k !== i) sums[k] = sums[k].map((value, j) => value - sums[k][i] * sums[i][j]);
  }
  const [base, power, grip] = sums.map(row => row[3]);
  return { base, power, grip };
}
