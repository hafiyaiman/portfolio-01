import type { Siren } from "../multiplayer/protocol.ts";
/** What the roof lights of a police car do: nothing, flash, or flash with the siren. */
export type { Siren };
export type BeaconRole = "beaconLeft" | "beaconRight";
export const isBeacon = (role: string): role is BeaconRole => role === "beaconLeft" || role === "beaconRight";

export const BEACON_LIGHT = { off: 0.04, steady: 2.4, flash: 12 };
/** Two short flashes on one side, then two on the other. Seconds. Together that is no more than three flashes a second, the most that is safe for people with photosensitive epilepsy. */
const ROUND = 1.36, FLASH = 0.11, AGAIN = 0.2;

/** How bright one half of the bar is. `still` is for players who asked for less motion: lit, without flashing. */
export function beaconLight(role: BeaconRole, siren: Siren, seconds: number, still = false): number {
  if (!siren) return BEACON_LIGHT.off;
  if (still) return BEACON_LIGHT.steady;
  const at = (seconds + (role === "beaconRight" ? ROUND / 2 : 0)) % ROUND;
  return at < FLASH || (at >= AGAIN && at < AGAIN + FLASH) ? BEACON_LIGHT.flash : BEACON_LIGHT.off;
}

let query: MediaQueryList | undefined;
export function calmBeacons(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return (query ??= window.matchMedia("(prefers-reduced-motion: reduce)")).matches;
}
