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

/** What the picture is drawn with. `auto` says that Auto chose it. */
export type Shown = { quality: Quality; auto: boolean };

type GraphicsState = {
  settings: GraphicsSettings;
  autoLevel: Level;
  /** Follows the settings. During a drive it does so only once the shaders are there; see holdPicture(). */
  shown: Shown;
  // Live percentage after adaptive changes. Not saved.
  renderScale: number;
  setPreset: (preset: Preset) => void;
  setQuality: (change: Partial<Quality>) => void;
  setOption: (change: Partial<Pick<GraphicsSettings, "frameLimit" | "adaptiveResolution" | "showFps">>) => void;
  setAutoLevel: (autoLevel: Level) => void;
  setRenderScale: (renderScale: number) => void;
  /** Shows what the settings ask for. */
  showChosen: () => void;
};

function save(settings: GraphicsSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch { /* Settings still apply for this session when storage is blocked. */ }
}

export const chosenOf = ({ settings, autoLevel }: Pick<GraphicsState, "settings" | "autoLevel">): Shown =>
  ({ quality: resolveQuality(settings, autoLevel), auto: settings.preset === "auto" });

/** Whether two looks need the same shaders. The resolution needs none and is applied by itself. */
function sameLook(a: Shown, b: Shown) {
  return a.auto === b.auto && (Object.keys(a.quality) as (keyof Quality)[]).every(key => key === "resolutionScale" || a.quality[key] === b.quality[key]);
}

/** Whether the picture still has to follow the settings. */
export const isPreparing = (state: Pick<GraphicsState, "settings" | "autoLevel" | "shown">) => !sameLook(state.shown, chosenOf(state));

let held = false;
/** While the picture is held, a change in the settings waits for showChosen(). Whoever holds it must call that, or let go. */
export function holdPicture(hold: boolean) {
  held = hold;
  if (!hold) useGraphicsStore.getState().showChosen();
}

// An adapted scale is only meaningful against the maximum it was adapted from.
function apply(state: GraphicsState, settings: GraphicsSettings, autoLevel = state.autoLevel, wait = held) {
  const chosen = chosenOf({ settings, autoLevel }), shown = wait || sameLook(state.shown, chosen) ? state.shown : chosen;
  const max = resolveQuality(settings, autoLevel).resolutionScale;
  const keepScale = settings.adaptiveResolution && max === resolveQuality(state.settings, state.autoLevel).resolutionScale;
  return { settings, autoLevel, shown, renderScale: keepScale ? state.renderScale : max };
}

export const useGraphicsStore = create<GraphicsState>((set, get) => {
  const change = (settings: GraphicsSettings) => {
    set(state => apply(state, settings));
    save(settings);
  };
  return {
    settings: DEFAULT_SETTINGS,
    autoLevel: "medium",
    shown: chosenOf({ settings: DEFAULT_SETTINGS, autoLevel: "medium" }),
    renderScale: resolveQuality(DEFAULT_SETTINGS, "medium").resolutionScale,
    setPreset: preset => change({ ...get().settings, preset }),
    setQuality: quality => change(withQuality(get().settings, get().autoLevel, quality)),
    setOption: option => change({ ...get().settings, ...option }),
    // Auto has built the shaders before it changes the level.
    setAutoLevel: autoLevel => set(state => apply(state, state.settings, autoLevel, false)),
    setRenderScale: renderScale => set({ renderScale }),
    showChosen: () => set(state => isPreparing(state) ? { shown: chosenOf(state) } : state),
  };
});

/** The quality that is drawn now, which may be behind the one in the settings. */
export function useQuality(): Quality {
  return useGraphicsStore(state => state.shown.quality);
}

export function loadGraphicsSettings() {
  try {
    const settings = parseSettings(localStorage.getItem(STORAGE_KEY));
    useGraphicsStore.setState(state => apply(state, settings));
  } catch { /* Keep the current settings when storage is blocked. */ }
}
