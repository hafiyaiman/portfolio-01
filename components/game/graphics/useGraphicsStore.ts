"use client";

import { create } from "zustand";
import {
  DEFAULT_SETTINGS,
  parseSettings,
  resolveQuality,
  withQuality,
  type GraphicsSettings,
  type Level,
  type Preset,
  type Quality,
} from "./quality.ts";

const STORAGE_KEY = "genting_drift_graphics";

type GraphicsState = {
  settings: GraphicsSettings;
  autoLevel: Level;
  // Live percentage after adaptive changes. Not saved.
  renderScale: number;
  setPreset: (preset: Preset) => void;
  setQuality: (change: Partial<Quality>) => void;
  setOption: (change: Partial<Pick<GraphicsSettings, "frameLimit" | "adaptiveResolution" | "showFps">>) => void;
  setAutoLevel: (autoLevel: Level) => void;
  setRenderScale: (renderScale: number) => void;
};

function save(settings: GraphicsSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch { /* Settings still apply for this session when storage is blocked. */ }
}

// An adapted scale is only meaningful against the maximum it was adapted from.
function apply(state: GraphicsState, settings: GraphicsSettings, autoLevel = state.autoLevel) {
  const max = resolveQuality(settings, autoLevel).resolutionScale;
  const keepScale = settings.adaptiveResolution && max === resolveQuality(state.settings, state.autoLevel).resolutionScale;
  return { settings, autoLevel, renderScale: keepScale ? state.renderScale : max };
}

export const useGraphicsStore = create<GraphicsState>((set, get) => {
  const change = (settings: GraphicsSettings) => {
    set(state => apply(state, settings));
    save(settings);
  };
  return {
    settings: DEFAULT_SETTINGS,
    autoLevel: "medium",
    renderScale: resolveQuality(DEFAULT_SETTINGS, "medium").resolutionScale,
    setPreset: preset => change({ ...get().settings, preset }),
    setQuality: quality => change(withQuality(get().settings, get().autoLevel, quality)),
    setOption: option => change({ ...get().settings, ...option }),
    setAutoLevel: autoLevel => set(state => apply(state, state.settings, autoLevel)),
    setRenderScale: renderScale => set({ renderScale }),
  };
});

export function useQuality(): Quality {
  return useGraphicsStore(state => resolveQuality(state.settings, state.autoLevel));
}

export function loadGraphicsSettings() {
  try {
    const settings = parseSettings(localStorage.getItem(STORAGE_KEY));
    useGraphicsStore.setState(state => apply(state, settings));
  } catch { /* Keep the current settings when storage is blocked. */ }
}
