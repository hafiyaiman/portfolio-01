import type { CarId } from "../garage/catalog.ts";

/** Kilometres per hour. The signs, the summons and the server all go by it. */
export const SPEED_LIMIT = 60;

export type AwasCamera = {
  /** 1 catches cars on the way up, -1 those on the way down. */
  way: 1 | -1;
  /** Metres from Genting Sempah: where the top speed begins to count, where the picture is taken, and where the pole stands. */
  from: number; shoot: number; pole: number;
};
/** Both on the straight at Gohtong Jaya, the longest of the whole route: 400 m that turn by less than 12 degrees. */
export const AWAS_CAMERAS: readonly AwasCamera[] = [
  { way: 1, from: 7400, shoot: 7672, pole: 7688 },
  { way: -1, from: 7700, shoot: 7428, pole: 7412 },
];

export type Caught = { camera: AwasCamera; kmh: number };

/** A car that moves farther than this between two looks was put somewhere else. */
const JUMP = 40;

/** Follows the car through the straight and says when a camera has caught it. */
export class AwasWatch {
  private last: number | null = null;
  private car = 0;
  private readonly tops: (number | null)[] = AWAS_CAMERAS.map(() => null);

  private forget() { this.tops.fill(null); }

  /** `distance` is null away from the road. Only a free drive counts. `car` is another number for every car put on the road, which begins without the speed of the one before. */
  step(distance: number | null, kmh: number, free: boolean, car = 0): Caught | null {
    const before = car === this.car ? this.last : null;
    this.car = car;
    this.last = free ? distance : null;
    if (!free || distance === null || before === null || Math.abs(distance - before) > JUMP) { this.forget(); return null; }
    let caught: Caught | null = null;
    AWAS_CAMERAS.forEach((camera, i) => {
      const { way, from, shoot } = camera, moved = (distance - before) * way;
      // Whoever turns round has to begin again.
      if ((distance - from) * way < 0 || (before - shoot) * way >= 0 || moved < -0.5) { this.tops[i] = null; return; }
      const top = this.tops[i] = Math.max(this.tops[i] ?? 0, kmh);
      if ((distance - shoot) * way < 0) return;
      this.tops[i] = null;
      if (top > SPEED_LIMIT) caught = { camera, kmh: Math.round(top * 10) / 10 };
    });
    return caught;
  }
}

/** Faster than this no car is on that straight. Each is above what its engine and the hill can do, so the server may refuse the rest. */
export const MOST_KMH: Record<CarId, number> = { s15: 290, s70: 240, saga: 200, x50: 235, axia: 180, myvi: 205, civic: 305, satria: 235 };
export const believable = (car: CarId, kmh: number) => kmh > SPEED_LIMIT && kmh <= MOST_KMH[car];
