export type Level = "potato" | "low" | "medium" | "high" | "ultra";
export type Preset = "auto" | Level | "custom";
export type FrameLimit = "display" | 30 | 45 | 60 | 90 | 120 | "unlimited";
export type Quality = {
  resolutionScale: number; // 50-110, step 5
  viewDistance: 250 | 400 | 650 | 1100 | 1800;
  vegetation: Level;
  shadows: "off" | "basic" | "medium" | "high" | "ultra";
  reflections: "static" | "basic" | "medium" | "high";
  effects: "low" | "medium" | "high";
};
export type GraphicsSettings = {
  preset: Preset;
  frameLimit: FrameLimit;
  adaptiveResolution: boolean;
  showFps: boolean;
  custom: Quality;
};

export const LEVELS: readonly Level[] = ["potato", "low", "medium", "high", "ultra"];

export const PRESETS: Record<Level, Quality> = {
  potato: { resolutionScale: 60, viewDistance: 250, vegetation: "potato", shadows: "off", reflections: "static", effects: "low" },
  low: { resolutionScale: 75, viewDistance: 400, vegetation: "low", shadows: "basic", reflections: "static", effects: "low" },
  medium: { resolutionScale: 90, viewDistance: 650, vegetation: "medium", shadows: "medium", reflections: "basic", effects: "medium" },
  high: { resolutionScale: 100, viewDistance: 1100, vegetation: "high", shadows: "high", reflections: "medium", effects: "high" },
  ultra: { resolutionScale: 100, viewDistance: 1800, vegetation: "ultra", shadows: "ultra", reflections: "high", effects: "high" },
};

export const DEFAULT_SETTINGS: GraphicsSettings = {
  preset: "auto",
  frameLimit: "display",
  adaptiveResolution: true,
  showFps: false,
  custom: PRESETS.medium,
};

const PRESET_NAMES: readonly Preset[] = ["auto", ...LEVELS, "custom"];
const FRAME_LIMITS: readonly FrameLimit[] = ["display", 30, 45, 60, 90, 120, "unlimited"];
const VIEW_DISTANCES: readonly Quality["viewDistance"][] = [250, 400, 650, 1100, 1800];
const SHADOWS: readonly Quality["shadows"][] = ["off", "basic", "medium", "high", "ultra"];
const REFLECTIONS: readonly Quality["reflections"][] = ["static", "basic", "medium", "high"];
const EFFECTS: readonly Quality["effects"][] = ["low", "medium", "high"];

type Unknown<T> = { [K in keyof T]?: unknown };

function isOneOf<T>(options: readonly T[], value: unknown): value is T {
  return (options as readonly unknown[]).includes(value);
}

function parseQuality(value: unknown): Quality | null {
  if (typeof value !== "object" || value === null) return null;
  const { resolutionScale, viewDistance, vegetation, shadows, reflections, effects } = value as Unknown<Quality>;
  if (
    typeof resolutionScale !== "number" || resolutionScale < 50 || resolutionScale > 110 || resolutionScale % 5 !== 0 ||
    !isOneOf(VIEW_DISTANCES, viewDistance) ||
    !isOneOf(LEVELS, vegetation) ||
    !isOneOf(SHADOWS, shadows) ||
    !isOneOf(REFLECTIONS, reflections) ||
    !isOneOf(EFFECTS, effects)
  ) return null;
  return { resolutionScale, viewDistance, vegetation, shadows, reflections, effects };
}

export function parseSettings(raw: string | null): GraphicsSettings {
  let value: unknown;
  try {
    value = JSON.parse(raw || "null");
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof value !== "object" || value === null) return DEFAULT_SETTINGS;
  const saved = value as Unknown<GraphicsSettings>;
  const { preset, frameLimit, adaptiveResolution, showFps } = saved;
  const custom = parseQuality(saved.custom);
  if (
    !custom ||
    !isOneOf(PRESET_NAMES, preset) ||
    !isOneOf(FRAME_LIMITS, frameLimit) ||
    typeof adaptiveResolution !== "boolean" ||
    typeof showFps !== "boolean"
  ) return DEFAULT_SETTINGS;
  return { preset, frameLimit, adaptiveResolution, showFps, custom };
}

export function resolveQuality(s: GraphicsSettings, autoLevel: Level): Quality {
  if (s.preset === "custom") return s.custom;
  return PRESETS[s.preset === "auto" ? autoLevel : s.preset];
}

export function withQuality(s: GraphicsSettings, autoLevel: Level, change: Partial<Quality>): GraphicsSettings {
  return { ...s, preset: "custom", custom: { ...resolveQuality(s, autoLevel), ...change } };
}
