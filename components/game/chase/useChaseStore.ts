import { create } from "zustand";
import type { Player } from "../multiplayer/protocol.ts";
import type { ChaseCorrection, ChaseImpact, ChaseView } from "./chaseMessages.ts";

export const useChaseStore = create<{ view: ChaseView | null; units: Player[]; dismissed: number | null }>(() => ({ view: null, units: [], dismissed: null }));

let correction: ChaseCorrection | null = null;

export function receiveCorrection(word: ChaseCorrection) {
  if (useChaseStore.getState().view?.id === word.id) correction = word;
}

export function takeChaseCorrection() {
  const word = correction;
  correction = null;
  const view = useChaseStore.getState().view;
  return word && view?.phase === "running" && view.id === word.id ? word : null;
}

let impact: (ChaseImpact & { received: number }) | null = null;

export function receiveImpact(word: ChaseImpact) {
  if (useChaseStore.getState().view?.id !== word.id) return;
  const now = performance.now(), prior = impact?.id === word.id && now - impact.received < 240 ? impact : null;
  const cap = (n: number, max: number) => Math.max(-max, Math.min(max, n));
  impact = { ...word, x: cap(word.x + (prior?.x ?? 0), 12), z: cap(word.z + (prior?.z ?? 0), 12), yaw: cap(word.yaw + (prior?.yaw ?? 0), 2), received: now };
}

export function takeChaseImpact() {
  const hit = impact;
  impact = null;
  const view = useChaseStore.getState().view;
  return hit && view?.phase === "running" && view.id === hit.id && performance.now() - hit.received < 280 ? hit : null;
}
