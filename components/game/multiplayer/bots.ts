import { Matrix4, Quaternion, Vector3 } from "three";
import { routeFrame } from "../environment/route.ts";
import { drivingOffset, plazaOpen } from "../environment/toll.ts";
import { encodeBuild } from "../garage/buildCode.ts";
import type { Siren } from "../models/beacons.ts";
import { CAR_IDS, CARS } from "../garage/cars.ts";
import { DEFAULT_BUILD, PAINTS, type CarId } from "../garage/catalog.ts";
import { decodeState, encodeState, type CarState, type Player } from "./protocol.ts";

// Every car in turn, so tests see friends in each.
const carAt = (index: number): CarId => CAR_IDS[index % CAR_IDS.length];
const SPEED = 14, SPACING = 7, SWING = 2.4;

function placeAt(index: number, start: number, time: number) {
  const s = time / 1000, distance = start + index * SPACING + SPEED * s;
  const { point, tangent, right } = routeFrame(distance);
  const phase = s * 0.9 + index * 0.7;
  return { distance, tangent, phase, point: point.addScaledVector(right, drivingOffset(distance, 1) + Math.sin(phase) * SWING * (1 - 0.9 * plazaOpen(distance))).add(new Vector3(0, CARS[carAt(index)].spec.cgHeight, 0)) };
}

/** A driver who slides from side to side along the route. */
export function botState(index: number, start: number, time: number): CarState {
  const here = placeAt(index, start, time), next = placeAt(index, start, time + 20);
  const velocity = next.point.sub(here.point).divideScalar(0.02);
  const facing = (place: { tangent: Vector3; phase: number }) => {
    const forward = place.tangent.clone().applyAxisAngle(new Vector3(0, 1, 0), 0.6 * Math.cos(place.phase)).normalize();
    const left = new Vector3(0, 1, 0).cross(forward).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(left, forward.clone().cross(left), forward));
  };
  const rotation = facing(here), slide = Math.cos(here.phase);
  return {
    slot: index, status: "driving", braking: Math.abs(slide) < 0.25, reversing: false, handbrake: false, horn: index === 1 && time % 5000 < 600, siren: (CARS[carAt(index)].police ? 2 : index % 3) as Siren, highBeam: index === 1 && time % 4000 < 2000, lightsOff: index === 2, teleport: 0, time,
    position: here.point.toArray(), rotation: [rotation.x, rotation.y, rotation.z, rotation.w], velocity: velocity.toArray(),
    spin: [0, -0.6 * 0.9 * Math.sin(here.phase), 0], steer: -0.6 * slide, contacts: 15,
    rpm: 4500 + 1500 * slide, throttle: 0.8, rearOmega: SPEED / CARS[carAt(index)].spec.radius + 15 * Math.abs(slide), routeDistance: here.distance,
  };
}

export const botPlayers = (count: number): Player[] => Array.from({ length: count }, (_, i) => ({
  slot: i + 1, name: `Bot ${i + 1}`, build: encodeBuild({ ...DEFAULT_BUILD, car: carAt(i + 1), paint: PAINTS[i % PAINTS.length].color }), plate: `BOT ${i + 1}`,
}));

/** Drivers for `?perf&bots=7`. Their packets are encoded, delayed and shaken like real ones. */
export class Bots {
  private start: number | null = null;
  private began = 0;
  private teleport = 0;
  private next = 0;
  private arriving: { at: number; data: ArrayBuffer }[] = [];

  private readonly count: number;

  constructor(count: number) {
    this.count = count;
  }

  /** `now` in ms, `near` is the local car's distance along the route. */
  step(now: number, near: number, receive: (state: CarState) => void) {
    const gone = this.start === null ? Infinity : Math.abs(this.start + SPEED * (now - this.began) / 1000 - near);
    if (gone > 120) {
      // Start again next to the player.
      this.start = near;
      this.began = now;
      this.teleport = (this.teleport + 1) % 256;
    }
    if (now >= this.next) {
      this.next = now + 1000 / 15;
      for (let i = 1; i <= this.count; i++) {
        const data = encodeState({ ...botState(i, this.start!, now - this.began), time: now % 2 ** 32, teleport: this.teleport });
        this.arriving.push({ at: now + 60 + Math.random() * 30, data });
      }
    }
    while (this.arriving.length && this.arriving[0].at <= now) {
      const state = decodeState(this.arriving.shift()!.data);
      if (state) receive(state);
    }
  }
}
