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

const impacts = new Map<number | undefined, ChaseImpact & { received: number }>();

export function receiveImpact(word: ChaseImpact) {
  if (useChaseStore.getState().view?.id !== word.id) return;
  const now = performance.now(), prior = impacts.get(word.against);
  const same = prior?.id === word.id && now - prior.received < 60 ? prior : null;
  const cap = (n: number, max: number) => Math.max(-max, Math.min(max, n));
  impacts.set(word.against, { ...word, x: cap(word.x + (same?.x ?? 0), 18), z: cap(word.z + (same?.z ?? 0), 18),
    yaw: cap(word.yaw + (same?.yaw ?? 0), 2), received: same?.received ?? now });
}

/** Give the local solver time to register the same hit before using the server impulse as a fallback. */
export function takeChaseImpacts(now: number) {
  const view = useChaseStore.getState().view, ready: ChaseImpact[] = [];
  for (const [slot, hit] of impacts) {
    const age = now - hit.received;
    const current = view?.phase === "running" && view.id === hit.id && age < 310;
    if (current && age < 60) continue;
    impacts.delete(slot);
    if (current) ready.push(hit);
  }
  return ready;
}
