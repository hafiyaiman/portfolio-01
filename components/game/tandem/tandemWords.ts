import { LEVEL_NAMES, TARGETS, type Level } from "./levels.ts";
import type { TandemSaves } from "./tandemSaves.ts";
import { isOpen } from "./tandemSaves.ts";
import type { Role } from "./tandemLine.ts";

export const inPoints = (points: number) => Math.round(points).toLocaleString("en-US");

type Moment = { gap: number; ownSlide: number; push: number; off: boolean; driving: boolean };
/** The one thing to know now. */
export function hintFor({ gap, ownSlide, push, off, driving }: Moment): string {
  if (!driving) return "Get ready to slide";
  if (off) return "Back onto the track";
  if (push > 0.6) return "Give it some room";
  if (ownSlide < 0.3) return "Slide!";
  return gap < 0.9 ? "Door to door" : gap < 2.2 ? "Close" : gap < 4 ? "Get closer" : "Too far apart";
}

export const roleWords = (role: Role): [title: string, text: string] => role === "chase"
  ? ["You chase", "Slide when it slides, and stay at its door."]
  : ["You lead", "Slide through every bend. The other car comes to your door."];

export function resultWords({ points, target, beat, opened, newBest, name, before }: { points: number; target: number | null; beat: boolean; opened: Level | null; newBest: boolean; name: string; before: boolean }) {
  if (target === null) return { title: newBest ? "Your best together" : "Well driven", line: `You and ${name}, over both runs.` };
  if (beat) return { title: `You beat ${name}`, line: opened ? `${LEVEL_NAMES[opened]} is open.` : before || newBest ? `Target ${inPoints(target)}.` : "Every driver is beaten." };
  return { title: "Not yet", line: `${inPoints(target - points)} more points beat ${name}.` };
}

/** What the player has done against a driver. */
export function levelState(saves: TandemSaves, level: Level, before: Level | null): string {
  if (!isOpen(saves, level)) return `Beat ${LEVEL_NAMES[before!]} to open`;
  const best = saves.best[level];
  return `${saves.beaten.includes(level) ? "Beaten. " : ""}${best ? `Best ${inPoints(best)} of ${inPoints(TARGETS[level])}` : `Target ${inPoints(TARGETS[level])}`}`;
}
