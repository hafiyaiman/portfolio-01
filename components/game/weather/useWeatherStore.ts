"use client";

import { create } from "zustand";
import type { Road } from "../multiplayer/raceMessages.ts";
import { weatherUrl } from "../multiplayer/connection.ts";
import { skiesOf, WEATHER_CHOICES, type Skies, type WeatherChoice } from "./skies.ts";
import { instantOf, TIME_CHOICES, type TimeChoice } from "./times.ts";
import { parseWeather, temperatureAt, usualWeather, weatherAt, type Weather } from "./weather.ts";

const TIME_KEY = "genting_drift_time", WEATHER_KEY = "genting_drift_weather";
/** Degrees by which heavy rain cools the air. */
const RAIN_COOLS = 3;
const ASK_EVERY_MS = 15 * 60_000, TRY_AGAIN_MS = 55_000, ANSWER_WITHIN_MS = 8000;
/** A clock that is wrong by less than this is left alone. */
const RIGHT_ENOUGH = 60_000;

export const useWeatherStore = create<{
  time: TimeChoice;
  choice: WeatherChoice;
  /** The last answer of the server. */
  weather: Weather | null;
  /** What this device's clock lacks, in milliseconds. */
  behind: number;
  /** For pictures and measurements only: an instant and weather that stand still. */
  pretend: { now: number; weather: Weather | null } | null;
  /** What a hunt puts in place of the player's own choice, which stays as it is. */
  forced: { time: TimeChoice; choice: WeatherChoice } | null;
  setTime: (time: TimeChoice) => void;
  setChoice: (choice: WeatherChoice) => void;
  setBoth: (time: TimeChoice, choice: WeatherChoice) => void;
}>(set => ({
  time: "real",
  choice: "real",
  weather: null,
  behind: 0,
  pretend: null,
  forced: null,
  setTime: time => { set({ time }); keep(); },
  setChoice: choice => { set({ choice }); keep(); },
  setBoth: (time, choice) => { set({ time, choice }); keep(); },
}));

/** Always both: weather that was kept without a time comes from an older game. */
function keep() {
  const { time, choice } = useWeatherStore.getState();
  try {
    localStorage.setItem(TIME_KEY, time);
    localStorage.setItem(WEATHER_KEY, choice);
  } catch { /* It still holds for this visit. */ }
}

export function loadWeather() {
  try {
    const time = localStorage.getItem(TIME_KEY), weather = localStorage.getItem(WEATHER_KEY);
    const choice = WEATHER_CHOICES.find(choice => choice === weather) ?? "real";
    // The clear day of the older game was always an afternoon.
    useWeatherStore.setState({ choice, time: time === null && choice === "clear" ? "afternoon" : TIME_CHOICES.find(choice => choice === time) ?? "real" });
  } catch { /* As if nothing was kept. */ }
}

/** The true time, the same for everybody. Rain and wet roads go by it. */
export function serverNow() {
  const { pretend, behind } = useWeatherStore.getState();
  return pretend?.now ?? Date.now() + behind;
}

/** The time and the weather that hold now. */
export const chosenNow = () => { const { forced, time, choice } = useWeatherStore.getState(); return forced ?? { time, choice }; };

/** The time of day in this game, which the player may have chosen. */
export const gentingNow = () => instantOf(chosenNow().time, serverNow());

/** The weather at Genting, or the usual one of this hour while it is not known. */
export function weatherNow(): Weather {
  const { pretend, weather } = useWeatherStore.getState();
  return weatherAt(pretend ? pretend.weather : weather, serverNow());
}

/** The sky and the road at a height on the mountain. `race` is the road of the race being driven. */
export const skiesNow = (height: number, race: Road | null): Skies => skiesOf(chosenNow().choice, weatherNow(), serverNow(), height, race);

/** From this on a road counts as wet: it has lost about a tenth of its grip. */
const WET_FROM = 0.4;
/** The road of the player's own weather, as a race would name it. */
export const roadNow = (): Road => (skiesNow(0, null).wet >= WET_FROM ? "wet" : "dry");

/** Degrees at a height. A time or rain that was chosen has the temperature that goes with it. */
export function temperatureNow(height: number): number {
  const { time, choice } = chosenNow();
  const air = temperatureAt(time === "real" ? weatherNow() : usualWeather(gentingNow()), height);
  return time === "real" && choice === "real" ? air : air - RAIN_COOLS * skiesNow(height, null).rain;
}

/** Whether the server answered. */
export async function askWeather(): Promise<boolean> {
  try {
    const response = await fetch(weatherUrl(), { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
    if (!response.ok) return false;
    const answer = await response.json() as { now?: unknown; weather?: unknown } | null, weather = parseWeather(answer?.weather);
    const behind = typeof answer?.now === "number" ? answer.now - Date.now() : NaN;
    if (Number.isFinite(behind)) useWeatherStore.setState({ behind: Math.abs(behind) < RIGHT_ENOUGH ? 0 : behind });
    if (weather) useWeatherStore.setState({ weather });
    return true;
  } catch { return false; /* The usual weather stands in. */ }
}

/** Asks now, every quarter of an hour, after a minute when nobody answered, and when the page comes back after longer than that. Returns how to stop. */
export function followWeather() {
  let asked = -Infinity, pause = ASK_EVERY_MS;
  const ask = () => {
    // The device's clock may be set back.
    if (document.hidden || Math.abs(Date.now() - asked) < pause) return;
    asked = Date.now();
    pause = ASK_EVERY_MS;
    void askWeather().then(answered => { if (!answered) pause = TRY_AGAIN_MS; });
  };
  ask();
  const timer = setInterval(ask, 60_000);
  document.addEventListener("visibilitychange", ask);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", ask);
  };
}
