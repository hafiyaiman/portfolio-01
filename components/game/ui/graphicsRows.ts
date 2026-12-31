import {
  LEVELS,
  resolveQuality,
  type FrameLimit,
  type GraphicsSettings,
  type Level,
  type Preset,
  type Quality,
} from "../graphics/quality.ts";
import { WEATHER_CHOICES, type WeatherChoice } from "../weather/skies.ts";
import { TIME_CHOICES, type TimeChoice } from "../weather/times.ts";
import type { MenuRow } from "./RowList";

type Actions = {
  setPreset: (preset: Preset) => void;
  setQuality: (change: Partial<Quality>) => void;
  setOption: (change: Partial<Pick<GraphicsSettings, "frameLimit" | "adaptiveResolution" | "showFps">>) => void;
};

// Custom is left out: it is reached by changing a quality row, not chosen.
const PRESETS: readonly Preset[] = ["auto", ...LEVELS];
const FRAME_LIMITS: readonly FrameLimit[] = ["display", 30, 45, 60, 90, 120, "unlimited"];
const VIEW_DISTANCES: readonly Quality["viewDistance"][] = [250, 400, 650, 1100, 1800];
const SHADOWS: readonly Quality["shadows"][] = ["off", "basic", "medium", "high", "ultra"];
const REFLECTIONS: readonly Quality["reflections"][] = ["static", "basic", "medium", "high"];
const EFFECTS: readonly Quality["effects"][] = ["low", "medium", "high"];

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

function step<T>(options: readonly T[], current: T, direction: 1 | -1): T {
  const index = options.indexOf(current);
  // Custom is not in the list: next starts at the first option, previous at the last.
  if (index < 0) return options[direction === 1 ? 0 : options.length - 1];
  return options[(index + direction + options.length) % options.length];
}

function cycler<T>(label: string, help: string, value: string, options: readonly T[], current: T, set: (value: T) => void): MenuRow {
  const next = () => set(step(options, current, 1));
  return { label, help, value, isCycler: true, run: next, next, prev: () => set(step(options, current, -1)) };
}

function toggle(label: string, help: string, on: boolean, set: (on: boolean) => void): MenuRow {
  return cycler(label, help, on ? "On" : "Off", [true, false], on, set);
}

function frameLimitName(limit: FrameLimit) {
  if (limit === "display") return "Match display";
  return limit === "unlimited" ? "Unlimited" : `${limit} FPS`;
}

export function buildGraphicsRows(
  { settings, autoLevel }: { settings: GraphicsSettings; autoLevel: Level },
  { setPreset, setQuality, setOption }: Actions,
  /** The picture does not show these settings yet. */
  preparing = false,
): { rows: MenuRow[]; advanced: MenuRow[] } {
  const quality = resolveQuality(settings, autoLevel);
  const preset = settings.preset === "auto" ? `Auto (${autoLevel})` : capital(settings.preset);
  const scale = (change: number) => () => {
    const resolutionScale = Math.max(50, Math.min(110, quality.resolutionScale + change));
    if (resolutionScale !== quality.resolutionScale) setQuality({ resolutionScale });
  };

  const helpNow = (help: string) => preparing ? "Getting this ready. The picture changes in a few seconds, and you can drive on meanwhile." : help;

  const rows = [
    cycler("Quality", helpNow("Sets everything under Advanced at once. Auto picks what suits this device and adjusts while you drive."),
      preset, PRESETS, settings.preset, setPreset),
    cycler("Frame limit", "Match display is smoothest, up to 60 on a phone with Potato. Lower limits save battery and heat.",
      frameLimitName(settings.frameLimit), FRAME_LIMITS, settings.frameLimit, frameLimit => setOption({ frameLimit })),
    toggle("Show FPS", "Shows the frame rate while driving.",
      settings.showFps, showFps => setOption({ showFps })),
  ];
  const advanced: MenuRow[] = [
    toggle("Adaptive resolution", "Lowers sharpness briefly when the frame rate drops.",
      settings.adaptiveResolution, adaptiveResolution => setOption({ adaptiveResolution })),
    {
      label: "Resolution scale", help: "Lower is faster and softer.", value: `${quality.resolutionScale}%`,
      isCycler: true, run: scale(5), next: scale(5), prev: scale(-5),
    },
    cycler("View distance", helpNow("How far you can see before the mist."),
      `${quality.viewDistance} m`, VIEW_DISTANCES, quality.viewDistance, viewDistance => setQuality({ viewDistance })),
    cycler("Vegetation", helpNow("Tree detail and density."),
      capital(quality.vegetation), LEVELS, quality.vegetation, vegetation => setQuality({ vegetation })),
    cycler("Shadows", helpNow("Basic draws a soft shadow under the car only."),
      capital(quality.shadows), SHADOWS, quality.shadows, shadows => setQuality({ shadows })),
    cycler("Reflections", helpNow("Static uses a fixed sky. Higher settings reflect the road around you."),
      capital(quality.reflections), REFLECTIONS, quality.reflections, reflections => setQuality({ reflections })),
    cycler("Effects", helpNow("Amount of tyre smoke and mist."),
      capital(quality.effects), EFFECTS, quality.effects, effects => setQuality({ effects })),
  ];
  return { rows, advanced };
}

const WEATHERS: Record<WeatherChoice, string> = {
  real: "Real Genting", clear: "Clear", cloudy: "Cloudy", kabus: "Kabus", drizzle: "Drizzle", sunshower: "Rain and sun", wetkabus: "Rain and kabus", heavy: "Heavy rain", storm: "Thunderstorm", haze: "Haze",
};

/** Hours and weather that belong together. */
export const CONDITIONS = [
  { name: "Clear day", time: "noon", choice: "clear" },
  { name: "Light rain", time: "noon", choice: "drizzle" },
  { name: "Heavy rain", time: "noon", choice: "heavy" },
  { name: "Rainy sunset", time: "sunset", choice: "sunshower" },
  { name: "Clear sunset", time: "sunset", choice: "clear" },
  { name: "Subuh with kabus", time: "dawn", choice: "kabus" },
  { name: "Foggy, rainy morning", time: "morning", choice: "wetkabus" },
  { name: "Overcast", time: "noon", choice: "cloudy" },
] as const satisfies readonly { name: string; time: TimeChoice; choice: WeatherChoice }[];

/** Sets the time and the weather together. "Real" is Genting now, and any other mix is the player's own. */
export function conditionsRow(time: TimeChoice, choice: WeatherChoice, set: (time: TimeChoice, choice: WeatherChoice) => void): MenuRow {
  const all = [{ name: "Genting now", time: "real", choice: "real" }, ...CONDITIONS] as readonly { name: string; time: TimeChoice; choice: WeatherChoice }[];
  const at = all.findIndex(one => one.time === time && one.choice === choice);
  const turn = (by: 1 | -1) => () => { const next = all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]; set(next.time, next.choice); };
  return {
    label: "Conditions", help: at < 0 ? "Your own mix of the time and the weather below. Turn this to pick a ready one. Only for you." : "Sets the time and the weather together. The change takes a few seconds. Only for you.",
    value: all[at]?.name ?? "Your own mix", isCycler: true, run: turn(1), next: turn(1), prev: turn(-1),
  };
}

export const timeRow = (time: TimeChoice, setTime: (time: TimeChoice) => void): MenuRow =>
  cycler("Time", time === "real" ? "The hour at Genting now. Only on your screen." : "It stays this time. Only on your screen.",
    time === "real" ? "Real time" : capital(time), TIME_CHOICES, time, setTime);

export const weatherRow = (choice: WeatherChoice, setChoice: (choice: WeatherChoice) => void): MenuRow =>
  cycler("Weather", choice === "real" ? "Genting as it is now, rain and all. In a free drive rain also changes your grip. Only for you."
    : "Only for you. In a free drive rain also changes your grip, in a race never.", WEATHERS[choice], WEATHER_CHOICES, choice, setChoice);
