import { S15 } from "../physics/s15Physics.ts";

export const LOW_CAR_FILE = "/models/silvia-drive-low.glb?v=2";
export const PAINT = "Silvia pearl silver";
/** Fits the model to the real car's size. */
export const BODY_SCALE: [number, number, number] = [1.695 / 1.8295, 1.285 / 1.3026, 4.445 / 4.425326];
export const WHEEL_SCALE: [number, number, number] = [0.205 / 0.24615, S15.radius / 0.323445, S15.radius / 0.323445];
/** How bright the lamps are. Brighter red turns orange on screen. */
export const LAMP_LIGHT = { head: 4.8, signal: 3.2, tail: 0.12, braking: 1.8, reversing: 3.5 };
