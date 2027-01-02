import { Vector3 } from "three";
import { CHASE_FLEET } from "./chaseFleet.ts";
import { routeFrame, ROUTE_LENGTH } from "../components/game/environment/route.ts";
import { CLIMB_LENGTH } from "../components/game/environment/climb.ts";
import { drivingOffset, hasWall, lowerWallAt, medianAt, WALL } from "../components/game/environment/toll.ts";
import { standAt } from "../components/game/hunt/huntRoad.ts";
import { boxOf, type Box } from "../components/game/packs/contactBox.ts";
import { FIRST_UNIT, LAST_UNIT, POLICE_UNITS } from "../components/game/chase/chaseMessages.ts";
import { unitCar } from "../components/game/chase/chaseCars.ts";
import type { CarState } from "../components/game/multiplayer/protocol.ts";

export const cap = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
export type RoadCar = { slot: number; at: number; aside: number; way: 1 | -1; speed: number; box: Box };
export type Suspect = RoadCar & { level: number };
type Tactic = "patrol" | "pursue" | "pit" | "intercept" | "block" | "search";

export type Unit = {
  slot: number; at: number; side: number; way: 1 | -1; pace: number; lateral: number;
  target: number | null; last: number; seen: number; tactic: Tactic; change: number; jump: number;
  lane: number; brake: boolean; disabled: number; turn?: number;
  contain?: number;
};
export const isPatrol = (slot: number) => slot < FIRST_UNIT + POLICE_UNITS;
const bike = (slot: number) => slot >= LAST_UNIT - 2;
const range = (a: Box, b: Box) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function lanes(at: number, way: 1 | -1) {
  if (at >= CLIMB_LENGTH) return [-2, 2];
  return [drivingOffset(at, way) - way * 1.4, drivingOffset(at, way) + way * 1.4];
}

function roadSide(at: number, way: 1 | -1, side: number) {
  if (!hasWall(at)) return cap(side, -4.65, 4.65);
  const middle = drivingOffset(at, way);
  return way === 1 ? cap(side, medianAt(at) + 1.05, Math.max(4.65, middle + 1.6))
    : cap(side, Math.min(-4.65, middle - 1.6), lowerWallAt(at) - 1.05);
}

const limitAt = (at: number) => cap(at, 24, ROUTE_LENGTH - 15);
const carriageway = (at: number, side: number): 1 | -1 => side >= medianAt(at) ? 1 : -1;

/** Heading and carriageway are independent for police. Change carriageway through a gap in the divider. */
function crossingOrder(unit: Unit, target: Suspect, roadWay: 1 | -1) {
  if (carriageway(target.at, target.aside) === roadWay || unit.at < WALL.from || unit.at > WALL.to) return;
  const gap = Math.min(Infinity, ...WALL.gaps.map(at => (at - unit.at) * unit.way)
    .filter(delta => delta > -WALL.gap / 2 + 2 && delta < 42));
  if (!Number.isFinite(gap)) return;
  const centre = roadWay === 1 ? medianAt(unit.at) : lowerWallAt(unit.at);
  const intoGap = gap < WALL.gap / 2 - 0.4;
  return {
    pace: intoGap ? 4 : Math.sqrt(16 + 10 * Math.max(0, gap - WALL.gap / 2)),
    side: centre + roadWay * (intoGap ? -1.45 : 1.12),
  };
}

function acquire(unit: Unit, suspects: Suspect[]) {
  // Keep the current suspect while visible, unless a much better target appears.
  return suspects.reduce<{ who: Suspect; score: number } | null>((best, who) => {
    const delta = Math.abs(who.at - unit.at);
    if (delta > 200 + who.level * 24) return best;
    const a = routeFrame(unit.at).tangent, b = routeFrame(who.at).tangent;
    if (delta > 38 && a.dot(b) < 0.25) return best;
    const score = delta - who.level * 13 - (unit.target === who.slot ? 42 : 0) + (who.way !== unit.way ? 23 : 0);
    return !best || score < best.score ? { who, score } : best;
  }, null)?.who;
}

function spawn(slot: number, anchor: RoadCar, patrol: boolean, generation: number, now: number, ahead: boolean, extra = 0): Unit {
  const index = slot - FIRST_UNIT;
  const way = patrol || anchor.at > CLIMB_LENGTH || index % 3 !== 0 ? anchor.way : -anchor.way as 1 | -1;
  const at = limitAt(anchor.at + anchor.way * (ahead ? 180 + index * 13 + extra : patrol ? -52 - index * 13 - extra : 85 + (index % 5) * 28));
  const lane = index % 2;
  return {
    slot, at, side: lanes(at, way)[lane], way, pace: patrol ? 19 : bike(slot) ? 16 : 11, lateral: 0,
    target: ahead ? anchor.slot : null, last: anchor.at, seen: now, tactic: ahead ? "intercept" : "patrol", change: now + 1800 + index * 520,
    jump: generation % 256, lane, brake: false, disabled: 0,
  };
}

function policeOrder(unit: Unit, target: Suspect | undefined, backup: number, now: number, canBlock: boolean, roadWay: 1 | -1) {
  const lane = lanes(unit.at, roadWay)[unit.lane];
  if (!target) {
    const searching = unit.target !== null && now - unit.seen < 10_000;
    unit.tactic = searching ? "search" : "patrol";
    if (!searching) unit.target = null;
    return { pace: searching ? cap((unit.last - unit.at) * unit.way, 3, 18) : 15, side: lane };
  }
  const along = (target.at - unit.at) * unit.way, sameWay = unit.way === target.way;
  const newTarget = unit.target !== target.slot;
  unit.target = target.slot;
  unit.last = target.at;
  unit.seen = now;
  if (canBlock && sameWay && target.level >= 4 && along < -12 && along > -250 && (unit.tactic === "block" || newTarget || unit.tactic === "intercept")) {
    unit.tactic = "block";
    return { pace: Math.abs(target.at - unit.at) > 175 ? 5 : 0, side: (lanes(unit.at, roadWay)[0] + lanes(unit.at, roadWay)[1]) / 2 };
  }
  if (backup > 0) {
    unit.tactic = "pursue";
    const gap = 9 + backup * 8;
    const [left, right] = lanes(unit.at, roadWay);
    const side = Math.abs(target.aside - left) <= Math.abs(target.aside - right) ? right : left;
    return { pace: target.speed + cap((along - gap) * 0.75, -20, 20), side };
  }
  if (sameWay && target.level >= 3 && along > -1 && along < 7 && target.speed > 6) {
    unit.tactic = "pit";
    return { pace: target.speed + 4, side: target.aside };
  }
  if (!sameWay && (along < -4 || along < 18 && target.speed < 3) &&
    (!hasWall(unit.at) || carriageway(target.at, target.aside) === roadWay)) {
    if (unit.pace < 2) unit.turn = 0;
    return { pace: 0, side: unit.side };
  }
  if (!sameWay) {
    unit.tactic = "intercept";
    return { pace: 23, side: lane };
  }
  unit.tactic = "pursue";
  return { pace: target.speed + cap((along - 6) * 0.65, -20, 21), side: target.aside };
}

/** Brake for real obstacles, including a stopped or sideways car in either direction. */
function spaceForVehicle(unit: Unit, order: { pace: number; side: number }, cars: RoadCar[], suspect: Suspect | undefined, roadWay: 1 | -1, tangent: Vector3) {
  let side = roadSide(unit.at, roadWay, order.side), pace = order.pace;
  const own = CHASE_FLEET[unitCar(unit.slot)].floor.half;
  const length = Math.hypot(tangent.x, tangent.z);
  const forwardX = tangent.x / length, forwardZ = tangent.z / length;
  const across = (box: Box) => Math.abs(box.ax * forwardX + box.az * forwardZ) * box.wide +
    Math.abs(box.az * forwardX - box.ax * forwardZ) * box.long;
  const ownWidth = bike(unit.slot) ? 0.35 : own[0], ownLength = bike(unit.slot) ? 1 : own[2];
  const lookout = Math.max(55, unit.pace ** 2 / 12 + 12);
  for (const car of cars) {
    if (car.slot === unit.slot || car.slot === suspect?.slot) continue;
    const gap = (car.at - unit.at) * unit.way;
    if (Math.abs(gap) >= 8) continue;
    const clearance = ownWidth + across(car.box) + 0.3;
    if (Math.abs(side - unit.side) > 0.45 &&
      car.aside > Math.min(unit.side, side) - clearance && car.aside < Math.max(unit.side, side) + clearance) side = unit.side;
  }
  for (const car of cars) {
    if (car.slot === unit.slot || car.slot === suspect?.slot) continue;
    const gap = (car.at - unit.at) * unit.way;
    if (gap < 0 || gap > lookout) continue;
    const clearance = ownWidth + across(car.box) + 0.3;
    if (Math.abs(car.aside - unit.side) >= clearance && Math.abs(car.aside - side) >= clearance) continue;
    const extent = Math.abs(car.box.ax * forwardX + car.box.az * forwardZ) * car.box.long +
      Math.abs(car.box.az * forwardX - car.box.ax * forwardZ) * car.box.wide;
    const space = gap - ownLength - extent - 2;
    const ahead = Math.max(0, (car.box.vx * forwardX + car.box.vz * forwardZ) * unit.way);
    const limit = ahead < 0.4 && space < 0.6 ? 0 : ahead + space * 0.8;
    pace = Math.min(pace, limit, Math.sqrt(ahead ** 2 + 12 * Math.max(0, space)));
  }
  return { pace, side };
}

function trafficOrder(unit: Unit, cars: RoadCar[], sirens: RoadCar[], now: number) {
  const ahead = cars.filter(car => car.slot !== unit.slot && car.way === unit.way && Math.abs(car.aside - unit.side) < 1.85)
    .map(car => ({ car, gap: (car.at - unit.at) * unit.way })).filter(({ gap }) => gap > 0 && gap < 35)
    .sort((a, b) => a.gap - b.gap)[0];
  const yieldForSiren = sirens.some(car => Math.abs(car.at - unit.at) < 42);
  if (!yieldForSiren && now >= unit.change) {
    const otherLane = lanes(unit.at, unit.way)[1 - unit.lane];
    if (!cars.some(car => Math.abs(car.at - unit.at) < 10 && Math.abs(car.aside - otherLane) < 1.8)) unit.lane = 1 - unit.lane;
    unit.change = now + 2600 + ((unit.slot * 431 + Math.floor(now / 1000) * 613) % 7300);
  }
  const filtering = bike(unit.slot) && !yieldForSiren && !!ahead;
  const cruise = bike(unit.slot) ? 20 : 12 + (unit.slot % 5);
  const follow = ahead && !filtering
    ? ahead.car.speed < 0.4 && ahead.gap < 8.5 ? 0 : ahead.car.speed + (ahead.gap - 8) * 0.65
    : cruise;
  const road = drivingOffset(unit.at, unit.way);
  const side = filtering ? road : yieldForSiren ? road + unit.way * 2.2 : lanes(unit.at, unit.way)[unit.lane];
  return { pace: Math.min(follow, yieldForSiren ? 7 : cruise), side };
}

export function moveUnits(units: Unit[], drivers: RoadCar[], suspects: Suspect[], police: RoadCar[], now: number, dt: number, sounding = police) {
  if (!drivers.length) return;
  const heat = Math.max(0, ...suspects.map(person => person.level));
  const wanted = Math.min(POLICE_UNITS, heat + (drivers.length >= 4 && heat > 1 ? 1 : 0));
  const cars = [...drivers, ...units.map(unitRoadCar)];
  const sirens = [...sounding, ...cars.filter(car => units.some(unit => unit.slot === car.slot && isPatrol(unit.slot) && unit.tactic !== "patrol"))];
  // Keep one patrol slot available to close the front of a stopped pursuit.
  const interceptor = FIRST_UNIT + POLICE_UNITS - 1;
  const stopped = suspects.find(suspect => suspect.speed < 3.1 && suspect.level > 0 &&
    [...police, ...cars.filter(car => car.slot >= FIRST_UNIT && isPatrol(car.slot))].some(car => {
      const along = (car.at - suspect.at) * suspect.way;
      return along >= -36 && along < -2.5 && Math.abs(car.aside - suspect.aside) < 3.5;
    }));
  if (stopped && !units.some(unit => unit.slot === interceptor)) {
    const at = limitAt(stopped.at + 55 * stopped.way), side = roadSide(at, carriageway(stopped.at, stopped.aside), stopped.aside);
    if ((at - stopped.at) * stopped.way > 24 && !cars.some(car => Math.abs(car.at - at) < 8 && Math.abs(car.aside - side) < 2)) {
      units.push({ ...spawn(interceptor, stopped, true, Math.floor(now / 100) % 256, now, true),
        at, side, way: stopped.way === 1 ? -1 : 1, pace: 13, tactic: "intercept", contain: stopped.slot });
    }
  }
  const targets = new Map<number, Suspect>(), backup = new Map<number, number>();
  for (const unit of units) {
    if (!isPatrol(unit.slot) || unit.turn !== undefined || unit.contain !== undefined) continue;
    const suspect = acquire(unit, suspects);
    if (suspect) targets.set(unit.slot, suspect);
  }
  for (const suspect of suspects) {
    const closing = units.filter(unit => targets.get(unit.slot) === suspect && unit.way === suspect.way &&
      (suspect.at - unit.at) * unit.way >= -3 && now >= unit.disabled)
      .sort((a, b) => (b.at - a.at) * suspect.way || a.slot - b.slot);
    closing.forEach((unit, rank) => backup.set(unit.slot, rank));
  }
  let blocking = units.some(unit => unit.tactic === "block");
  for (let slot = FIRST_UNIT; slot < LAST_UNIT; slot++) {
    const patrol = isPatrol(slot), index = units.findIndex(unit => unit.slot === slot);
    let unit = units[index];
    const contain = unit?.contain === undefined ? undefined : suspects.find(person => person.slot === unit.contain);
    if (slot === interceptor && !unit) continue;
    const retiring = unit?.contain !== undefined && (!contain || contain.way === unit.way || contain.speed > 8 || Math.abs(contain.at - unit.at) > 100);
    if (retiring && unit.pace < 1.3 && unit.turn === undefined) unit.turn = 0;
    if (patrol && slot - FIRST_UNIT >= wanted && !unit) continue;
    const group = patrol && suspects.length ? suspects : drivers;
    const anchor = group[(slot - FIRST_UNIT) % group.length];
    const current = unit && cars.find(car => car.slot === slot);
    const remote = current && drivers.every(car => Math.abs(car.at - current.at) > 265 && distanceBetween(car.box, current.box) > 190);
    if (remote && patrol && (slot - FIRST_UNIT >= wanted || slot === interceptor)) {
      units.splice(index, 1);
      continue;
    }
    const joining = !unit || remote;
    if (!unit || remote) {
      const ahead = patrol && slot - FIRST_UNIT >= 3 && heat >= 4 && !blocking;
      const generation = unit ? unit.jump + 1 : Math.floor(now / 100) % 256;
      unit = spawn(slot, anchor, patrol, generation, now, ahead);
      if (patrol) {
        const occupied = (arrival: Unit) => cars.some(car => car.slot !== slot &&
          Math.abs(car.at - arrival.at) < 7 && Math.abs(car.aside - arrival.side) < 2);
        for (let extra = 8; extra <= 24 && occupied(unit); extra += 8) unit = spawn(slot, anchor, patrol, generation, now, ahead, extra);
        if (occupied(unit) || Math.abs(unit.at - anchor.at) > 265) continue;
        cars.push(unitRoadCar(unit));
      }
      if (index < 0) units.push(unit);
      else units[index] = unit;
    }
    if (unit.turn !== undefined) {
      unit.turn += dt / 2.1;
      unit.pace = Math.max(0, unit.pace - dt * 4);
      unit.lateral = 0;
      if (unit.turn >= 1) {
        unit.way = -unit.way as 1 | -1;
        unit.turn = undefined;
        delete unit.contain;
      }
      continue;
    }
    const suspect = patrol ? contain ?? (joining ? acquire(unit, suspects) : targets.get(slot)) : undefined;
    const roadWay = patrol ? carriageway(unit.at, unit.side) : unit.way;
    const crossing = suspect && unit.contain === undefined ? crossingOrder(unit, suspect, roadWay) : undefined;
    if (crossing && suspect) {
      unit.target = suspect.slot;
      unit.last = suspect.at;
      unit.seen = now;
      unit.tactic = "intercept";
    }
    const desired = patrol
      ? retiring ? { pace: 0, side: unit.side } : contain
        ? { pace: cap(((unit.at - contain.at) * contain.way - 5.4) * 1.3, 0, 15), side: contain.aside }
        : crossing ?? policeOrder(unit, suspect, joining ? 0 : backup.get(slot) ?? 0, now, !blocking || unit.tactic === "block", roadWay)
      : trafficOrder(unit, cars, sirens, now);
    const here = routeFrame(unit.at);
    const order = spaceForVehicle(unit, desired, cars, suspect, roadWay, here.tangent);
    blocking ||= unit.tactic === "block";
    // The existing road supplies grade and curve radius. Vehicles have bounded braking,
    // acceleration and lateral speed, including while steering towards a moving target.
    const preview = routeFrame(limitAt(unit.at + unit.way * (9 + unit.pace * 0.35)));
    const bend = Math.acos(cap(here.tangent.dot(preview.tangent), -1, 1));
    const spec = CHASE_FLEET[unitCar(slot)].spec;
    const curveSpeed = Math.sqrt((patrol ? 8 : 5) * (9 + unit.pace * 0.35) / Math.max(0.015, bend));
    const target = now < unit.disabled ? 0 : cap(order.pace, 0, Math.min(curveSpeed, patrol ? 43 : 22));
    const accel = cap((target - unit.pace) * 2 - here.tangent.y * unit.way * 2, -9, (patrol ? 8800 : 4100) / spec.mass);
    unit.brake = target === 0 || accel < -2;
    unit.pace = target === 0 && unit.pace < 0.25 ? 0 : Math.max(0, unit.pace + dt * accel);
    const at = limitAt(unit.at + dt * unit.pace * unit.way);
    if (at === unit.at && unit.pace >= 1) unit.pace = 0;
    unit.at = at;
    const goal = roadSide(at, roadWay, order.side);
    const lateral = cap((goal - unit.side) * 2, -Math.min(3.8, unit.pace / 2), Math.min(3.8, unit.pace / 2));
    unit.lateral += cap(lateral - unit.lateral, -6 * dt, 6 * dt);
    unit.side = roadSide(at, roadWay, unit.side + unit.lateral * dt);
  }
}

export function unitState(unit: Unit, now: number): CarState {
  const { slot, at, side, way, pace, lateral, brake } = unit;
  const model = CHASE_FLEET[unitCar(slot)], patrol = isPatrol(slot);
  const road = routeFrame(at);
  const pose = standAt(at, side - drivingOffset(at, 1), way, bike(slot) ? 0.65 : model.spec.cgHeight);
  const yaw = unit.turn === undefined ? cap(Math.atan2(lateral, Math.max(4, pace)), -0.34, 0.34) * way : unit.turn * Math.PI;
  pose.rotation.premultiply(pose.rotation.clone().setFromAxisAngle(new Vector3(0, 1, 0), yaw));
  return {
    slot, status: "driving", time: now % 2 ** 32, teleport: unit.jump,
    position: pose.point.toArray(), rotation: pose.rotation.toArray(),
    velocity: road.tangent.multiplyScalar(pace * way).addScaledVector(road.right, lateral).toArray(),
    spin: [0, unit.turn === undefined ? 0 : Math.PI / 2.1, 0], steer: cap(yaw, -0.45, 0.45), contacts: 15, rpm: 950 + pace * 100, throttle: brake ? 0 : 0.55,
    rearOmega: pace / model.spec.radius, routeDistance: at, braking: brake, reversing: false,
    handbrake: false, horn: false, highBeam: false, lightsOff: false,
    siren: patrol ? unit.tactic === "patrol" ? 1 : 2 : 0,
  };
}

export function stateBox(state: CarState, car: keyof typeof CHASE_FLEET): Box {
  const [x, y, z] = state.position, [rx, ry, rz, w] = state.rotation, [vx, , vz] = state.velocity;
  const box = boxOf({ x, y, z }, { x: rx, y: ry, z: rz, w }, { x: vx, z: vz }, CHASE_FLEET[car]);
  if (bike(state.slot)) { box.wide = 0.35; box.long = 1; }
  return box;
}

function unitRoadCar(unit: Unit): RoadCar {
  const state = unitState(unit, 0);
  return { slot: unit.slot, at: unit.at, aside: unit.side, way: unit.way, speed: unit.pace, box: stateBox(state, unitCar(unit.slot)) };
}

export function knockUnit(unit: Unit, x: number, z: number, now: number) {
  const { tangent, right } = routeFrame(unit.at);
  unit.pace = cap(unit.pace + (tangent.x * x + tangent.z * z) * unit.way, 0, 45);
  unit.lateral = cap(unit.lateral + right.x * x + right.z * z, -5, 5);
  if (!isPatrol(unit.slot) && Math.hypot(x, z) > 2) unit.disabled = now + 950;
}

export const distanceBetween = range;
