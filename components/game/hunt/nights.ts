/** The three nights of the hunt, as plain numbers. The second is the hunt as it was first played. */

export type Night = 1 | 2 | 3;
export type NightRules = {
  /** Every wait of the hidden phase is multiplied by this, and is never shorter than `least` seconds. Two waits are exact in every night: the first 9 s, and the 2.4 s of the straight return. */
  waits: number; least: number;
  /** m/s faster than the player in a lunge, at the start and at the end of the road. */
  faster: [number, number];
  /** Metres behind the player where it sounds the horn and holds its line. */
  line: number;
  /** Share of the passes in which it brakes in front, at the start and at the end. */
  brakes: [number, number];
  /** Share of the other passes after which it comes straight back. */
  returns: number;
  /** Seconds between two scares, from and to. */
  pause: [number, number];
  blackouts: boolean;
};

export const NIGHT_IDS: readonly Night[] = [1, 2, 3];
export const NIGHTS: Record<Night, NightRules> = {
  1: { waits: 1.7, least: 2.4, faster: [3, 4.5], line: 19, brakes: [0.1, 0.3], returns: 0, pause: [2, 4], blackouts: false },
  2: { waits: 1, least: 0, faster: [4.5, 6.5], line: 16, brakes: [0.35, 0.7], returns: 0, pause: [0.3, 0.9], blackouts: true },
  3: { waits: 0.8, least: 2.4, faster: [5, 7], line: 15, brakes: [0.45, 0.8], returns: 0.5, pause: [0.3, 0.9], blackouts: true },
};
