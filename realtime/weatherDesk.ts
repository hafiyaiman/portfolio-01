import { parseWeather, type Weather } from "../components/game/weather/weather.ts";

const PLACES = [{ latitude: 3.4224, longitude: 101.7929, elevation: 1720 }, { latitude: 3.352, longitude: 101.784, elevation: 680 }];
const list = (key: keyof (typeof PLACES)[number]) => PLACES.map(place => place[key]).join();
/** The resort and Genting Sempah. Free for sites without advertising; the game names the service in its credits. */
const FORECAST = `https://api.open-meteo.com/v1/forecast?latitude=${list("latitude")}&longitude=${list("longitude")}&elevation=${list("elevation")}`
  + "&current=temperature_2m,relative_humidity_2m,cloud_cover_low,visibility&timeformat=unixtime";
const ASK_EVERY_MS = 15 * 60_000, ANSWER_WITHIN_MS = 5000;

export async function fetchForecast(): Promise<unknown> {
  const response = await fetch(FORECAST, { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
  if (!response.ok) throw new Error(`The weather service answered ${response.status}`);
  return response.json();
}

type Current = { time?: unknown; temperature_2m?: unknown; relative_humidity_2m?: unknown; cloud_cover_low?: unknown; visibility?: unknown };

export function readForecast(answer: unknown): Weather | null {
  if (!Array.isArray(answer) || answer.length !== 2) return null;
  const [top, foot] = answer.map((place: { current?: Current } | null) => place?.current);
  if (typeof top?.time !== "number") return null;
  const sample = (now?: Current) => now && { temperature: now.temperature_2m, humidity: now.relative_humidity_2m, lowCloud: now.cloud_cover_low, visibility: now.visibility ?? null };
  return parseWeather({ at: top.time * 1000, top: sample(top), foot: sample(foot) });
}

export type Saved = { weather: Weather | null; asked: number };

/** Asks the weather service for all players together. */
export class WeatherDesk {
  private state: Saved;
  private asking: Promise<void> | null = null;
  private readonly forecast: () => Promise<unknown>;
  private readonly now: () => number;
  private readonly save: (state: Saved) => void;

  constructor(saved: Saved | null | undefined, forecast: () => Promise<unknown>, now: () => number, save: (state: Saved) => void) {
    this.state = saved ?? { weather: null, asked: -Infinity };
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
    // The old answer stays when there is no new one.
    const weather = await this.forecast().then(readForecast).catch(() => null) ?? this.state.weather;
    this.state = { weather, asked };
    this.save(this.state);
  }
}
