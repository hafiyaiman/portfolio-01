import { Vector3, type BufferAttribute, type ShaderMaterial } from "three";
import { drivingFrame, nearestRoute } from "../environment/route.ts";
import { HUNT } from "./hunter.ts";

/** The street lamps as StreetLamps draws them: `heads` light the road, and `glows` are the lamps themselves, which burn at `lit` 1. */
export const streetLamps: { current: { heads: Float32Array; glows: Float32Array; lit: BufferAttribute; material: ShaderMaterial } | null } = { current: null };

/** So deep that it is never among the lamps nearest to the car. */
const GONE = -1e6;
const HEAD = 8, BESIDE = 40;

type Lamp = { at: number; off: boolean; head: boolean; index: number; y: number };

/** Puts out the lamps along the hunt, and lights them again. */
export class DarkLamps {
  private readonly lamps: Lamp[] = [];
  private readonly drawn: NonNullable<typeof streetLamps.current>;

  constructor(drawn: NonNullable<typeof streetLamps.current>) {
    this.drawn = drawn;
    const from = { x: Infinity, z: Infinity }, to = { x: -Infinity, z: -Infinity }, place = new Vector3();
    for (let at = HUNT.from - 300; at < HUNT.to; at += 40) {
      const { point } = drivingFrame(at, 1);
      from.x = Math.min(from.x, point.x); from.z = Math.min(from.z, point.z);
      to.x = Math.max(to.x, point.x); to.z = Math.max(to.z, point.z);
    }
    for (const [head, places] of [[true, drawn.heads], [false, drawn.glows]] as const) for (let i = 0; i + 2 < places.length; i += 3) {
      const [x, y, z] = [places[i], places[i + 1], places[i + 2]];
      if (x < from.x - BESIDE || x > to.x + BESIDE || z < from.z - BESIDE || z > to.z + BESIDE) continue;
      const { point, distance } = nearestRoute(place.set(x, y - HEAD, z));
      if (distance > HUNT.from - 400 && distance < HUNT.to + 60 && Math.hypot(point.x - x, point.z - z) < BESIDE) this.lamps.push({ at: distance, off: false, head, index: i, y });
    }
  }

  /** Every lamp before this place goes out. Returns how many did just now. */
  reach(before: number) {
    let count = 0;
    for (const lamp of this.lamps) if (!lamp.off && lamp.at < before) {
      this.set(lamp, true);
      if (!lamp.head) count++;
    }
    return count;
  }

  restore() {
    for (const lamp of this.lamps) if (lamp.off) this.set(lamp, false);
  }

  private set(lamp: Lamp, off: boolean) {
    const { heads, lit } = this.drawn;
    lamp.off = off;
    if (lamp.head) heads[lamp.index + 1] = off ? GONE : lamp.y;
    else {
      lit.setX(lamp.index / 3, off ? 0 : 1);
      lit.needsUpdate = true;
    }
  }
}
