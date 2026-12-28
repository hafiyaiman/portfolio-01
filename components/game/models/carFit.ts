import { S15 } from "../physics/s15Physics.ts";

export const PAINT = "Silvia pearl silver";
/** Fits the Silvia model to the real car's size. */
export const BODY_SCALE: [number, number, number] = [1.695 / 1.8295, 1.285 / 1.3026, 4.445 / 4.425326];
export const WHEEL_SCALE: [number, number, number] = [0.205 / 0.24615, S15.radius / 0.323445, S15.radius / 0.323445];
/** How bright the lamps are. Brighter red turns orange on screen. */
export const LAMP_LIGHT = { head: 4.8, highBeam: 12, headOff: 0.15, signal: 3.2, tail: 0.12, tailAtNight: 0.8, braking: 1.8, reversing: 1.3 };
export const HEAD_LIGHT = { off: LAMP_LIGHT.headOff, low: LAMP_LIGHT.head, high: LAMP_LIGHT.highBeam };
