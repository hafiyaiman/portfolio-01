"use client";

import { create } from "zustand";
import { weatherUrl } from "../multiplayer/connection.ts";
import { parseWeather, weatherAt, type Weather } from "./weather.ts";

/** Genting as it is now, or always the same clear afternoon. */
export type WeatherMode = "real" | "clear";

const KEY = "genting_drift_weather";
const ASK_EVERY_MS = 15 * 60_000, TRY_AGAIN_MS = 55_000, ANSWER_WITHIN_MS = 8000;
/** A clock that is wrong by less than this is left alone. */
const RIGHT_ENOUGH = 60_000;

export const useWeatherStore = create<{
  mode: WeatherMode;
  /** The last answer of the server. */
  weather: Weather | null;
  /** What this device's clock lacks, in milliseconds. */
  behind: number;
  /** For pictures and measurements only: an instant and weather that stand still. */
  pretend: { now: number; weather: Weather | null } | null;
  setMode: (mode: WeatherMode) => void;
}>(set => ({
  mode: "real",
  weather: null,
  behind: 0,
  pretend: null,
  setMode: mode => {
    set({ mode });
    try { localStorage.setItem(KEY, mode); } catch { /* It still holds for this visit. */ }
  },
}));

export function loadWeatherMode() {
  try {
    const mode = localStorage.getItem(KEY);
    if (mode === "real" || mode === "clear") useWeatherStore.setState({ mode });
  } catch { /* As if nothing was kept. */ }
}

export function gentingNow() {
  const { pretend, behind } = useWeatherStore.getState();
  return pretend?.now ?? Date.now() + behind;
}

/** The weather at Genting, or the usual one of this hour while it is not known. */
export function weatherNow(): Weather {
  const { pretend, weather } = useWeatherStore.getState();
  return weatherAt(pretend ? pretend.weather : weather, gentingNow());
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
