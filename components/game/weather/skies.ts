import type { Road } from "../multiplayer/raceMessages.ts";
import { rainAt, wetnessAt } from "./rain.ts";
import { climbed, isFresh, kabusAt, type Weather } from "./weather.ts";

/** What the sky and the road are like, all 0 to 1. */
export type Skies = {
  cloud: number; rain: number; storm: number; haze: number;
  /** Water on the road. */
  wet: number;
  /** Kabus. `null` is the light haze of a fine day. */
  mist: number | null;
  /** Only while a fine day comes or goes: its share, 0 to 1. */
  fine?: number;
};

type Chosen = Omit<Skies, "mist"> & { mist: [foot: number, top: number] | null };
const chosen = (cloud: number, rain: number, wet: number, storm: number, haze: number, mist: Chosen["mist"]): Chosen => ({ cloud, rain, wet, storm, haze, mist });
const CHOSEN = {
  clear: chosen(0, 0, 0, 0, 0, null),
  cloudy: chosen(1, 0, 0, 0, 0, [0.1, 0.1]),
  kabus: chosen(0.6, 0, 0, 0, 0, [0.45, 0.9]),
  drizzle: chosen(0.9, 0.3, 0.5, 0, 0, [0.35, 0.35]),
  sunshower: chosen(0.55, 0.4, 0.85, 0, 0, [0.12, 0.2]),
  wetkabus: chosen(1, 0.35, 0.85, 0, 0, [0.55, 0.85]),
  heavy: chosen(1, 0.85, 1, 0, 0, [0.45, 0.45]),
  storm: chosen(1, 1, 1, 1, 0, [0.5, 0.5]),
  haze: chosen(0.2, 0, 0, 0, 0.85, [0, 0]),
};
/** The weather at Genting now, or one that stays. */
export type WeatherChoice = "real" | keyof typeof CHOSEN;
export const WEATHER_CHOICES: readonly WeatherChoice[] = ["real", ...Object.keys(CHOSEN) as (keyof typeof CHOSEN)[]];

/** Fine dust from which the haze shows, and at which it is thickest. */
const DUST = [55, 200];
/** Kabus that rises from a soaked road after the rain. */
const STEAM = 0.4;
/** The least of a wet race. */
const RACE = { rain: 0.85, mist: 0.35 };

const limit = (value: number) => Math.min(1, Math.max(0, value));

function real(live: Weather, now: number, height: number): Skies {
  const mist = kabusAt(live, now, height), cloud = (live.cloud ?? live.top.lowCloud) / 100;
  if (!isFresh(live, now)) return { cloud, rain: 0, wet: 0, storm: 0, haze: 0, mist };
  const { rain, storm } = rainAt(live.rain, now), wet = wetnessAt(live.rain, now);
  return {
    rain, storm, wet, cloud: Math.max(cloud, limit(rain * 2)),
    haze: live.dust === null ? 0 : limit((live.dust - DUST[0]) / (DUST[1] - DUST[0])),
    mist: limit(mist + STEAM * wet * (1 - limit(rain * 10))),
  };
}

function free(choice: WeatherChoice, live: Weather, now: number, height: number): Skies {
  if (choice === "real") return real(live, now, height);
  const { mist, ...rest } = CHOSEN[choice];
  return { ...rest, mist: mist && mist[0] + (mist[1] - mist[0]) * limit(climbed(height)) };
}

/** The sky and the road at a height on the mountain. In a race the road is the one that was agreed on, and the sky goes with it. */
export function skiesOf(choice: WeatherChoice, live: Weather, now: number, height: number, race: Road | null): Skies {
  const own = free(choice, live, now, height);
  if (race === "dry") return { ...own, rain: 0, wet: 0, storm: 0 };
  if (race === "wet") return { cloud: 1, wet: 1, haze: 0, rain: Math.max(own.rain, RACE.rain), storm: own.storm, mist: Math.max(own.mist ?? 0, RACE.mist) };
  return own;
}
