export const PACK_IDS = ["turbo", "payung", "teh", "kabus", "monyet", "durian"] as const;
export type PackId = (typeof PACK_IDS)[number];
export type At = [x: number, y: number, z: number];
const FLYING = ["kabus", "monyet", "durian"] as const;
const WHATS = ["hit", "blocked", "stole", "gone", "dodged", "late", "nobody"] as const;
const EFFECTS = ["turbo", "slide", "mist", "spin"] as const;
export type EffectId = (typeof EFFECTS)[number];

export type Flight = { id: number; pack: (typeof FLYING)[number]; by: number; /** Null for a monkey that found nobody with a pack. */ to: number | null; used: number; /** Null while the target is paused. */ lands: number | null; /** Where the durian will pass. */ mark: At | null };
export type News = { id: number; at: number; what: (typeof WHATS)[number]; pack: PackId; by: number; to: number | null };
/** Everything about the packs of a race that a page has to know. Drivers are named by their `grid`, and moments are the server clock in ms, unsigned 32 bit. */
export type PackView = {
  race: number;
  /** Those still driving, first to last. */
  order: number[];
  /** By grid place. */
  held: (PackId | null)[];
  /** By grid place: who would be hit now. Null without a pack that needs a target, or with nobody to hit. */
  aim: (number | null)[];
  taken: { row: number; box: number; back: number }[];
  shields: { grid: number; until: number }[];
  spills: { id: number; by: number; at: At; from: number; until: number }[];
  flights: Flight[];
  effects: { grid: number; what: EffectId; from: number; until: number }[];
  /** The last six. */
  news: News[];
};

export const PACK_ROW_COUNT = 25, MOST_BOXES = 4;
const DRIVERS = 8, CLOCK_WRAP = 2 ** 32, MOST = 100;

type Fields = Record<string, unknown>;
const isCount = (value: unknown, below = Infinity): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < below;
const isGrid = (value: unknown): value is number => isCount(value, DRIVERS);
const isMoment = (value: unknown): value is number => isCount(value, CLOCK_WRAP);
const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);
const isAt = (value: unknown): value is At => Array.isArray(value) && value.length === 3 && value.every(part => typeof part === "number" && Number.isFinite(part));
const orNull = (is: (value: unknown) => boolean) => (value: unknown) => value === null || is(value);
const isPack = (value: unknown) => isOneOf(PACK_IDS, value);

/** Whether each field is as it should be. */
const shape = (fields: Record<string, (value: unknown) => boolean>) => (value: unknown) =>
  !!value && typeof value === "object" && Object.entries(fields).every(([name, is]) => is((value as Fields)[name]));
const listOf = (is: (value: unknown) => boolean, most = MOST) => (value: unknown) => Array.isArray(value) && value.length <= most && value.every(is);

const isView = shape({
  race: isCount,
  order: listOf(isGrid, DRIVERS),
  held: listOf(orNull(isPack), DRIVERS),
  aim: listOf(orNull(isGrid), DRIVERS),
  taken: listOf(shape({ row: row => isCount(row, PACK_ROW_COUNT), box: box => isCount(box, MOST_BOXES), back: isMoment })),
  shields: listOf(shape({ grid: isGrid, until: isMoment })),
  spills: listOf(shape({ id: isCount, by: isGrid, at: isAt, from: isMoment, until: isMoment })),
  flights: listOf(shape({ id: isCount, pack: pack => isOneOf(FLYING, pack), by: isGrid, to: orNull(isGrid), used: isMoment, lands: orNull(isMoment), mark: orNull(isAt) })),
  effects: listOf(shape({ grid: isGrid, what: what => isOneOf(EFFECTS, what), from: isMoment, until: isMoment })),
  news: listOf(shape({ id: isCount, at: isMoment, what: what => isOneOf(WHATS, what), pack: isPack, by: isGrid, to: orNull(isGrid) })),
});

export const parsePacks = (value: unknown): PackView | null => (isView(value) ? value as PackView : null);

export type PackRequest =
  | { t: "race-pack-claim"; id: number; row: number; box: number }
  | { t: "race-pack-use"; id: number }
  /** This player's own car touches a spill. */
  | { t: "race-pack-touch"; id: number; spill: number }
  /** Whether the durian met this player's own car. */
  | { t: "race-pack-durian"; id: number; flight: number; hit: boolean };

export function parsePackRequest(value: Fields): PackRequest | null {
  const { t, id, row, box, spill, flight, hit } = value;
  if (!isCount(id)) return null;
  if (t === "race-pack-claim") return isCount(row, PACK_ROW_COUNT) && isCount(box, MOST_BOXES) ? { t, id, row, box } : null;
  if (t === "race-pack-use") return { t, id };
  if (t === "race-pack-touch") return isCount(spill) ? { t, id, spill } : null;
  return t === "race-pack-durian" && isCount(flight) && typeof hit === "boolean" ? { t, id, flight, hit } : null;
}
