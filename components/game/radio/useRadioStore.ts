import { create } from "zustand";
import { STATIONS, stationOf, type StationId } from "./stations.ts";
import type { Signal } from "./tuner.ts";

const STORAGE = "genting_drift_radio";
/** The dial goes this long after the last turn, or after it was opened to look at. */
const TURNED_MS = 2500, OPENED_MS = 6000;

type RadioState = {
  /** Null is off. */
  station: StationId | null;
  volume: number;
  dial: boolean;
  signal: Signal;
  setVolume: (volume: number) => void;
};
export const useRadioStore = create<RadioState>(set => ({
  station: null, volume: 0.5, dial: false, signal: "off",
  setVolume: volume => { set({ volume: Math.round(Math.max(0, Math.min(1, volume)) * 100) / 100 }); save(); },
}));

function save() {
  const { station, volume } = useRadioStore.getState();
  try { localStorage.setItem(STORAGE, JSON.stringify({ station, volume })); } catch { /* Private windows may keep nothing. */ }
}

export function loadRadio() {
  try {
    const { station, volume } = JSON.parse(localStorage.getItem(STORAGE) ?? "{}");
    useRadioStore.setState({ station: stationOf(station)?.id ?? null, ...(typeof volume === "number" && volume >= 0 && volume <= 1 && { volume }) });
  } catch { /* As if nothing was kept. */ }
}

export function pickStation(station: StationId | null) {
  useRadioStore.setState({ station });
  save();
}

let closing: ReturnType<typeof setTimeout> | undefined, held = false;
function showDial(ms: number) {
  clearTimeout(closing);
  useRadioStore.setState({ dial: true });
  if (!held) closing = setTimeout(closeDial, ms);
}
/** While the keyboard is in it. */
export function holdDial() {
  held = true;
  clearTimeout(closing);
}
export const openDial = () => showDial(OPENED_MS);
export function closeDial() {
  held = false;
  clearTimeout(closing);
  useRadioStore.setState({ dial: false });
}

const ORDER = [null, ...STATIONS.map(({ id }) => id)];
/** To the next place on the dial, where off is one of them. */
export function stepStation(step: 1 | -1) {
  pickStation(ORDER[(ORDER.indexOf(useRadioStore.getState().station) + step + ORDER.length) % ORDER.length]);
}
/** The same while driving, with the dial to see it. */
export function turnRadio(step: 1 | -1) {
  stepStation(step);
  showDial(TURNED_MS);
}
/** One touched on the dial. */
export function touchStation(station: StationId | null) {
  pickStation(station);
  showDial(TURNED_MS);
}

const SIGNALS: Record<Signal, string> = {
  off: "Off.", tuning: "Tuning in.", on: "Live now.", lost: "No signal. It tries again by itself.", blocked: "Press anything to hear it.",
};
type Game = { muted: boolean; volume: number };
/** From 0 to 1. Ears hear steps like these as even. */
export const loudness = (radio: number, { muted, volume }: Game) => (muted ? 0 : (radio * volume) ** 1.5);
/** What becomes of the chosen station. */
export function radioLine({ signal, volume }: Pick<RadioState, "signal" | "volume">, game: Game): string {
  if (loudness(1, game) === 0) return "The game's sound is off.";
  return volume === 0 ? "The radio volume is at 0." : SIGNALS[signal];
}
