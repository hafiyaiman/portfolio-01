import type { Outcome, RacePhase } from "../multiplayer/raceMessages.ts";

type Now = {
  phase: RacePhase | null;
  /** Of this player, or null when not in the race. */
  outcome: Outcome | null;
  /** This car was already put on the start line for this race. */
  placed: boolean;
  carReady: boolean;
  elapsed: number;
};

/** What the car has to do now. */
export function nextStep({ phase, outcome, placed, carReady, elapsed }: Now): "free" | "wait" | "place" | "hold" | "drive" {
  if ((phase !== "countdown" && phase !== "racing") || outcome !== "racing") return "free";
  if (!placed) return carReady ? "place" : "wait";
  return elapsed < 0 ? "hold" : "drive";
}

export type Sign = "3" | "2" | "1" | "Go";
export function countdownSign(elapsed: number): Sign | null {
  if (elapsed < -3000 || elapsed >= 1000) return null;
  return elapsed >= 0 ? "Go" : String(Math.ceil(-elapsed / 1000)) as Sign;
}
