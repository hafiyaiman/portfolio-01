import { create } from "zustand";
import { useRaceStore } from "../race/useRaceStore.ts";
import type { PackView } from "./packMessages.ts";

/** The packs as the referee last told of them. */
export const usePackStore = create<{ view: PackView | null }>(() => ({ view: null }));

export const receivePacks = (view: PackView | null) => usePackStore.setState({ view });

/** The view, when it is of the race on this page. */
export function packsOf(view: PackView | null, race: { id: number; kind: string } | null): PackView | null {
  return view && race?.kind === "pack" && race.id === view.race ? view : null;
}
export const ownPacks = () => packsOf(usePackStore.getState().view, useRaceStore.getState().race);
