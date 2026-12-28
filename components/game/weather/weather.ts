import { USUAL } from "./usualWeather.ts";

/** °C, percent, percent, and metres one can see where that is known. */
export type Sample = { temperature: number; humidity: number; lowCloud: number; visibility: number | null };
/** Rain of a quarter of an hour: when it ends in milliseconds, the millimetres that fall in it, and whether there is thunder. */
export type RainStep = { at: number; mm: number; storm: boolean };
/** At the resort and at Genting Sempah, at an instant in milliseconds. */
export type Weather = {
  at: number; top: Sample; foot: Sample;
  /** Percent of the sky over the top, where that is known. */
  cloud: number | null;
  /** Before and after `at`, in order. Empty when nothing is known. It is the same for the whole road. */
  rain: RainStep[];
  /** Fine dust in millionths of a gram per cubic metre, where that is known. */
  dust: number | null;
};

const HOUR = 3_600_000;
/** After this long the usual weather is a better guess. */
const GOOD_FOR = 3 * HOUR;
/** Heights in the game where the two places are. */
const FOOT_Y = -593, TOP_Y = 429;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const ease = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

const within = (value: unknown, low: number, high: number): value is number => typeof value === "number" && value >= low && value <= high;

export function parseSample(value: unknown): Sample | null {
  if (typeof value !== "object" || value === null) return null;
  const { temperature, humidity, lowCloud, visibility } = value as { [K in keyof Sample]?: unknown };
  // It has never been outside these limits in Malaysia's hills.
  if (!within(temperature, 0, 45) || !within(humidity, 0, 100) || !within(lowCloud, 0, 100)) return null;
  if (visibility !== null && !within(visibility, 0, 1e6)) return null;
  return { temperature, humidity, lowCloud, visibility };
}

const MOST_STEPS = 40;

function parseRain(value: unknown): RainStep[] {
  if (!Array.isArray(value) || value.length > MOST_STEPS) return [];
  const steps: RainStep[] = [];
  for (const step of value as unknown[]) {
    const { at, mm, storm } = (step ?? {}) as { [K in keyof RainStep]?: unknown };
    // One broken step makes the others doubtful.
    if (!within(at, (steps.at(-1)?.at ?? -1) + 1, Number.MAX_SAFE_INTEGER) || !within(mm, 0, 100) || typeof storm !== "boolean") return [];
    steps.push({ at, mm, storm });
  }
  return steps;
}

/** Without the two places it is no weather. What else is missing or broken counts as not known. */
export function parseWeather(value: unknown): Weather | null {
  if (typeof value !== "object" || value === null) return null;
  const { at, top, foot, cloud, rain, dust } = value as { [K in keyof Weather]?: unknown };
  const above = parseSample(top), below = parseSample(foot);
  return within(at, 0, Number.MAX_SAFE_INTEGER) && above && below
    ? { at, top: above, foot: below, cloud: within(cloud, 0, 100) ? cloud : null, rain: parseRain(rain), dust: within(dust, 0, 2000) ? dust : null } : null;
}

/** The hour of the day in Malaysia, 0 to 24. It has no summer time. */
export const malaysiaHour = (now: number) => (now / HOUR + 8) % 24;

function usual(place: "top" | "foot", now: number): Sample {
  const hour = malaysiaHour(now), before = Math.floor(hour), a = USUAL[place][before], b = USUAL[place][(before + 1) % 24];
  const [temperature, humidity, lowCloud] = a.map((value, i) => mix(value, b[i], hour - before));
  return { temperature, humidity, lowCloud, visibility: null };
}

export const usualWeather = (now: number): Weather => ({ at: now, top: usual("top", now), foot: usual("foot", now), cloud: null, rain: [], dust: null });

/** Whether the answer still says something about this instant. */
export const isFresh = (live: Weather, now: number) => now - live.at < GOOD_FOR;
export const weatherAt = (live: Weather | null, now: number): Weather => (live && isFresh(live, now) ? live : usualWeather(now));

/** 0 at Sempah, 1 at the Papan Suhu and a little more above it. */
export const climbed = (height: number) => clamp((height - FOOT_Y) / (TOP_Y - FOOT_Y), 0, 1.1);

export const temperatureAt = ({ top, foot }: Weather, height: number) => mix(foot.temperature, top.temperature, climbed(height));

/** How much kabus there is, 0 to 1. Damp air brings it, and low cloud, short sight and cold make it thicker. */
export function kabusOf({ temperature, humidity, lowCloud, visibility }: Sample, usualTemperature: number): number {
  const cloud = lowCloud / 100, haze = visibility === null ? cloud : 1 - ease(visibility, 1000, 10_000);
  // By day the air can be less than damp around a cloud that lies on the road.
  const damp = Math.max(ease(humidity, 80, 99), cloud * haze);
  const cold = ease(usualTemperature - temperature, -2, 3);
  return clamp(damp * (0.35 + 0.35 * cloud + 0.3 * haze + 0.2 * cold), 0, 1);
}

/** Kabus at a height on the mountain. */
export function kabusAt(weather: Weather, now: number, height: number): number {
  const normal = usualWeather(now);
  return mix(kabusOf(weather.foot, normal.foot.temperature), kabusOf(weather.top, normal.top.temperature), clamp(climbed(height), 0, 1));
}
