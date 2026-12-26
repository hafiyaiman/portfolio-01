import type { CarState } from "./protocol.ts";

/** This player's car as others should see it. CarController fills it every frame;
 * slot and time are set when it is sent. */
export const localCar: { state: CarState; ready: boolean; held: boolean } = {
  ready: false,
  /** Waiting for the ground to load. */
  held: false,
  state: {
    slot: 0, status: "driving", braking: false, reversing: false, handbrake: false, horn: false, teleport: 0, time: 0,
    position: [0, 0, 0], rotation: [0, 0, 0, 1], velocity: [0, 0, 0], spin: [0, 0, 0],
    steer: 0, contacts: 0, rpm: 950, throttle: 0, rearOmega: 0, routeDistance: null,
  },
};

/** A car that stands still in this game must not be predicted onwards in others. */
export function stopLocalCar() {
  const { state } = localCar;
  state.velocity.fill(0);
  state.spin.fill(0);
  state.throttle = 0;
  state.rearOmega = 0;
  state.contacts = 0;
  state.horn = false;
}

const SHORTEST_HONK_MS = 150;
let pressed = false, honkUntil = -Infinity;

/** Call every frame. A quick tap still sounds, here and for friends. */
export function honk(down: boolean, now: number) {
  if (down && !pressed) honkUntil = now + SHORTEST_HONK_MS;
  pressed = down;
  localCar.state.horn = down || now < honkUntil;
}

export function countJump() {
  localCar.state.teleport = (localCar.state.teleport + 1) % 256;
}

const MOVING_MS = 1000 / 15, PARKED_MS = 500, SHORTEST_MS = 1000 / 30;

/** Says when a frame should send the car. Statuses other than driving are sent once, when they change. */
export class SendClock {
  private sentAt = -Infinity;
  private next = -Infinity;
  private teleport = -1;
  private horn = false;

  due(now: number, state: CarState): boolean {
    if (state.status !== "driving") return false;
    if (now - this.sentAt < SHORTEST_MS) return false;
    const parked = Math.hypot(...state.velocity) < 0.1 && state.throttle < 0.02 && Math.abs(state.steer) < 0.02;
    const interval = parked ? PARKED_MS : MOVING_MS;
    // `next` runs on its own beat, so the rate does not depend on the frame rate.
    const due = now >= Math.min(this.next, this.sentAt + interval) || state.teleport !== this.teleport || state.horn !== this.horn;
    if (!due) return false;
    this.next = Math.max(this.next + interval, now);
    if (this.next > now + interval) this.next = now + interval;
    if (parked) this.next = now + interval;
    this.sentAt = now;
    this.teleport = state.teleport;
    this.horn = state.horn;
    return true;
  }
}
