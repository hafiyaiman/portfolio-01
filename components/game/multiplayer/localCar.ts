import type { Siren } from "../models/beacons.ts";
import type { CarState, Lights } from "./protocol.ts";

/** This player's car as others should see it. CarController fills it every frame;
 * slot and time are set when it is sent. */
export const localCar: { state: CarState; ready: boolean; held: boolean } = {
  ready: false,
  /** Waiting for the ground to load. */
  held: false,
  state: {
    slot: 0, status: "driving", braking: false, reversing: false, handbrake: false, horn: false, highBeam: false, lightsOff: false, siren: 0, teleport: 0, time: 0,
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
  // The lights go on flashing beside the road, without the noise.
  if (state.siren) state.siren = 1;
}

const SHORTEST_HONK_MS = 150;
let pressed = false, honkUntil = -Infinity;

const SIREN_TAP_MS = 250;
let siren: Siren = 1, pressedSince = 0;

/** Call every frame. A quick tap still sounds, here and for friends.
 * In a police car a tap goes from the flashing lights to lights and siren to nothing, and only holding it sounds the horn. */
export function honk(down: boolean, now: number, police = false) {
  localCar.state.siren = police ? siren : 0;
  if (police) {
    if (down && !pressed) pressedSince = now;
    if (!down && pressed && now - pressedSince <= SIREN_TAP_MS) localCar.state.siren = siren = (siren + 1) % 3 as Siren;
    pressed = down;
    localCar.state.horn = down && now - pressedSince > SIREN_TAP_MS;
    return;
  }
  if (down && !pressed) honkUntil = now + SHORTEST_HONK_MS;
  pressed = down;
  localCar.state.horn = down || now < honkUntil;
}

const FLASH_MS = 250;
const AFTER = { low: "high", high: "off", off: "low" } as const;
/** So long a flash shows at least. */
const FLASH_SHOWN_MS = 400;
let lights: Lights = "low", beamPressed = false, beamSince = 0, flashUntil = -Infinity;

/** Call every frame. One control for all: a tap goes from low to high to off, and holding it flashes.
 * With `flashOnly` every press is a flash from low, and what the player had chosen waits. */
export function turnBeam(down: boolean, now: number, flashOnly = false) {
  if (flashOnly) {
    if (down && !beamPressed) flashUntil = now + FLASH_SHOWN_MS;
    beamPressed = down;
    // A press that ends after the hunt is no tap.
    beamSince = -Infinity;
    localCar.state.highBeam = down || now < flashUntil;
    localCar.state.lightsOff = false;
    return;
  }
  if (down && !beamPressed) beamSince = now;
  if (!down && beamPressed && now - beamSince <= FLASH_MS) lights = AFTER[lights];
  beamPressed = down;
  // From low, a tap and a flash both begin with the high beam, so it shows at once. Otherwise it is only shown once the finger is known to hold.
  const flashing = down && (lights === "low" || now - beamSince > FLASH_MS);
  localCar.state.highBeam = (lights === "high") !== flashing;
  localCar.state.lightsOff = lights === "off";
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
  private highBeam = false;
  private lightsOff = false;
  private siren: Siren = 0;

  due(now: number, state: CarState): boolean {
    if (state.status !== "driving") return false;
    if (now - this.sentAt < SHORTEST_MS) return false;
    const parked = Math.hypot(...state.velocity) < 0.1 && state.throttle < 0.02 && Math.abs(state.steer) < 0.02;
    const interval = parked ? PARKED_MS : MOVING_MS;
    // `next` runs on its own beat, so the rate does not depend on the frame rate.
    const due = now >= Math.min(this.next, this.sentAt + interval) || state.teleport !== this.teleport || state.horn !== this.horn || state.highBeam !== this.highBeam || state.lightsOff !== this.lightsOff || state.siren !== this.siren;
    if (!due) return false;
    this.next = Math.max(this.next + interval, now);
    if (this.next > now + interval) this.next = now + interval;
    if (parked) this.next = now + interval;
    this.sentAt = now;
    this.teleport = state.teleport;
    this.horn = state.horn;
    this.highBeam = state.highBeam;
    this.lightsOff = state.lightsOff;
    this.siren = state.siren;
    return true;
  }
}
