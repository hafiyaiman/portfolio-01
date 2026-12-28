import { parseWeather, type RainStep, type Weather } from "../components/game/weather/weather.ts";

const PLACES = [{ latitude: 3.4224, longitude: 101.7929, elevation: 1720 }, { latitude: 3.352, longitude: 101.784, elevation: 680 }];
const list = (key: keyof (typeof PLACES)[number]) => PLACES.map(place => place[key]).join();
/** The resort and Genting Sempah. Free for sites without advertising; the game names the service in its credits. */
const FORECAST = `https://api.open-meteo.com/v1/forecast?latitude=${list("latitude")}&longitude=${list("longitude")}&elevation=${list("elevation")}`
  + "&current=temperature_2m,relative_humidity_2m,cloud_cover_low,cloud_cover,visibility&minutely_15=precipitation,weather_code&past_minutely_15=8&forecast_minutely_15=14&timeformat=unixtime";
/** From the same people, for the haze. */
const AIR = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${PLACES[0].latitude}&longitude=${PLACES[0].longitude}&current=pm2_5&timeformat=unixtime`;
const ASK_EVERY_MS = 15 * 60_000, ASK_AIR_EVERY_MS = 60 * 60_000, ANSWER_WITHIN_MS = 5000;
/** After this long the last answer about the air is no longer believed. */
const AIR_GOOD_FOR_MS = 3 * 60 * 60_000;
/** Weather codes of a thunderstorm. */
const THUNDER = [95, 96, 99];

async function ask(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
  if (!response.ok) throw new Error(`The weather service answered ${response.status}`);
  return response.json();
}
export const fetchForecast = () => ask(FORECAST);
export const fetchAir = () => ask(AIR);

type Current = { time?: unknown; temperature_2m?: unknown; relative_humidity_2m?: unknown; cloud_cover_low?: unknown; cloud_cover?: unknown; visibility?: unknown };
type Quarters = { time?: unknown; precipitation?: unknown; weather_code?: unknown };
type Place = { current?: Current; minutely_15?: Quarters } | null;

/** Rain of the whole road: always that of the wetter place. */
function readRain(places: Place[]): RainStep[] {
  const known = places.flatMap(place => {
    const { time, precipitation, weather_code: codes } = place?.minutely_15 ?? {};
    return Array.isArray(time) && Array.isArray(precipitation) ? [{ time: time as unknown[], mm: precipitation as unknown[], codes: Array.isArray(codes) ? codes as unknown[] : [] }] : [];
  });
  return (known[0]?.time ?? []).map((at, i) => {
    const here = known.filter(({ time, mm }) => time[i] === at && typeof mm[i] === "number");
    // Without any number this is -Infinity, which parseWeather refuses.
    return { at: Number(at) * 1000, mm: Math.max(...here.map(({ mm }) => mm[i] as number)), storm: known.some(({ codes }) => THUNDER.includes(codes[i] as number)) };
  });
}

export function readDust(answer: unknown): number | null {
  const dust = (answer as { current?: { pm2_5?: unknown } } | null)?.current?.pm2_5;
  return typeof dust === "number" ? dust : null;
}

export function readForecast(answer: unknown, dust: number | null = null): Weather | null {
  if (!Array.isArray(answer) || answer.length !== 2) return null;
  const [top, foot] = (answer as Place[]).map(place => place?.current);
  if (typeof top?.time !== "number") return null;
  const sample = (now?: Current) => now && { temperature: now.temperature_2m, humidity: now.relative_humidity_2m, lowCloud: now.cloud_cover_low, visibility: now.visibility ?? null };
  return parseWeather({ at: top.time * 1000, top: sample(top), foot: sample(foot), cloud: top.cloud_cover, rain: readRain(answer), dust });
}

type Air = { dust: number | null; /** Of the last answer. */ at: number; asked: number };
/** A server from before the haze saved no `air`, and weather without rain. */
export type Saved = { weather: Weather | null; asked: number; air?: Air };

/** Asks the weather service for all players together. */
export class WeatherDesk {
  private state: Saved & { air: Air };
  private asking: Promise<void> | null = null;
  private readonly forecast: () => Promise<unknown>;
  private readonly now: () => number;
  private readonly save: (state: Saved) => void;
  private readonly fetchAir: () => Promise<unknown>;

  constructor(saved: Saved | null | undefined, forecast: () => Promise<unknown>, now: () => number, save: (state: Saved) => void, air: () => Promise<unknown> = async () => null) {
    this.state = { asked: saved?.asked ?? -Infinity, weather: parseWeather(saved?.weather), air: saved?.air ?? { dust: null, at: -Infinity, asked: -Infinity } };
    this.fetchAir = air;
    this.forecast = forecast;
    this.now = now;
    this.save = save;
  }

  async ask(): Promise<Weather | null> {
    if (this.now() - this.state.asked >= ASK_EVERY_MS) this.asking ??= this.renew().finally(() => { this.asking = null; });
    await this.asking;
    return this.state.weather;
  }

  private async renew() {
    const asked = this.now();
    // The old answers stay when there are no new ones.
    const [forecast, air] = await Promise.all([this.forecast().catch(() => null), this.renewAir(asked)]);
    const dust = asked - air.at < AIR_GOOD_FOR_MS ? air.dust : null, old = this.state.weather;
    this.state = { weather: readForecast(forecast, dust) ?? (old && { ...old, dust }), asked, air };
    this.save(this.state);
  }

  private async renewAir(asked: number): Promise<Air> {
    const { air } = this.state;
    if (asked - air.asked < ASK_AIR_EVERY_MS) return air;
    const dust = readDust(await this.fetchAir().catch(() => null));
    return dust === null ? { ...air, asked } : { dust, at: asked, asked };
  }
}
