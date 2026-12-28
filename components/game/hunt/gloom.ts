import { Color } from "three";
import type { Air } from "../graphics/lightingSettings";
import { hunt } from "./huntControl";

const NIGHT = new Color("#04070b");
/** Fog in the dark at its thickest: a place 100 m away keeps a third of its light. */
const THICK = 0.0105;
let shown = 0;

/** The share of their light that lit pictures beside the road keep. Bright ones would spoil the dark. */
export const signsLit = () => 1 - 0.92 * Math.min(1, shown * 2.2);

/** The night of a hunt, which closes in slowly. Leaves the air as it is without one. */
export function gloomAir(air: Air, seconds: number) {
  shown += (hunt.gloom - shown) * (1 - Math.exp(-Math.min(seconds, 0.1) * 1.4));
  if (shown < 0.002) return;
  const left = 1 - 0.72 * shown;
  air.fill *= left;
  air.sun *= left;
  air.haze.lerp(NIGHT, 0.8 * shown);
  air.horizon.lerp(NIGHT, 0.75 * shown);
  air.zenith.lerp(NIGHT, 0.75 * shown);
  air.cloud.multiplyScalar(left);
  air.land.multiplyScalar(left);
  air.density = Math.max(air.density, air.density + (THICK - air.density) * shown);
}
