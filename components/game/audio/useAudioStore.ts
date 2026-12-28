"use client";

import { create } from "zustand";

const KEYS = { engine: "genting_drift_engine", tires: "genting_drift_tires", weather: "genting_drift_rain" };
function kept(name: keyof typeof KEYS, wanted: number) {
  const volume = Math.round(Math.max(0, Math.min(1, wanted)) * 100) / 100;
  try { localStorage.setItem(KEYS[name], String(volume)); } catch { /* Private windows may keep nothing. */ }
  return { [name]: volume };
}

export const useAudioStore = create<{
  muted: boolean;
  volume: number;
  /** The own engine, turbo and exhaust beside the other sounds. Remembered. */
  engine: number;
  /** The own tyres in a slide. Remembered. */
  tires: number;
  /** Rain and thunder. Remembered. */
  weather: number;
  /** Whether friends in the room are heard. */
  friends: boolean;
  status: "locked" | "ready" | "unavailable";
  toggleMuted: () => void;
  toggleFriends: () => void;
  setVolume: (volume: number) => void;
  setEngine: (engine: number) => void;
  setTires: (tires: number) => void;
  setWeather: (weather: number) => void;
}>((set) => ({
  muted: false,
  volume: 0.65,
  engine: 1,
  tires: 1,
  weather: 1,
  friends: true,
  status: "locked",
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
  toggleFriends: () => set((state) => ({ friends: !state.friends })),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  setEngine: (wanted) => set(kept("engine", wanted)),
  setTires: (wanted) => set(kept("tires", wanted)),
  setWeather: (wanted) => set(kept("weather", wanted)),
}));

export function loadCarVolumes() {
  try {
    for (const name of ["engine", "tires", "weather"] as const) {
      const text = localStorage.getItem(KEYS[name]), volume = Number(text);
      if (text && volume >= 0 && volume <= 1) useAudioStore.setState({ [name]: volume });
    }
  } catch { /* As if nothing was kept. */ }
}
