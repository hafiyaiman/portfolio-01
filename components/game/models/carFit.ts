import { S15 } from "../physics/s15Physics.ts";

export const LOW_CAR_FILE = "/models/silvia-drive-low.glb?v=1";
export const PAINT = "Silvia pearl silver";
/** Fits the model to the real car's size. */
export const BODY_SCALE: [number, number, number] = [1.695 / 1.8295, 1.285 / 1.3026, 4.445 / 4.425326];
export const WHEEL_SCALE: [number, number, number] = [0.205 / 0.24615, S15.radius / 0.323445, S15.radius / 0.323445];
