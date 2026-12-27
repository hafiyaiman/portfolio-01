import type { StartPoint } from "../environment/route";
import { START_ORDER } from "../stores/useGameStore.ts";
import type { PauseRow } from "./PauseMenuView";

// The route itself stays out of the first page load, so its labels are repeated here.
const LABELS: Record<StartPoint, string> = { sempah: "Genting Sempah", gohtong: "Gohtong Jaya", resort: "Resort loop", papanSuhu: "Papan Suhu" };

/** What the confirmation step says when a chosen start would end the current run. */
export const newStartQuestion = (start: StartPoint, runStart: StartPoint, scored = true) => ({
  title: "Start a new run?",
  text: `Start again at ${LABELS[start]}? Your ${scored ? "drift score and your " : ""}place on the road will be lost.`,
  start: `Start at ${LABELS[start]}`,
  startHelp: `Clear this run and begin at ${LABELS[start]}.`,
  keepHelp: `Continue this run. The start point goes back to ${LABELS[runStart]}.`,
});

export function startPointRow(start: StartPoint, runStart: StartPoint, choose: (start: StartPoint) => void): PauseRow {
  const step = (by: number) => () => choose(START_ORDER[(START_ORDER.indexOf(start) + by + START_ORDER.length) % START_ORDER.length]);
  return {
    label: "Start point",
    value: LABELS[start],
    isCycler: true,
    help: start === runStart
      ? "Where a new run begins. Restart brings you back here."
      : `Resume to start a new run at ${LABELS[start]}. You are asked first if a score or a long drive would be lost.`,
    run: step(1), next: step(1), prev: step(-1),
  };
}
