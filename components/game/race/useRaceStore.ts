"use client";

import { create } from "zustand";
import type { Racer, RaceView } from "../multiplayer/raceMessages.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";

/** Races driven alone count down from -1. Rooms count up. */
export const isSolo = (race: RaceView) => race.id < 0;

type RaceState = {
  /** The race of the room, or the one driven alone. */
  race: RaceView | null;
  /** This player's `grid`. Null when not in the race. */
  own: number | null;
  /** Joined, declined or left, so nothing has to be asked. */
  answered: boolean;
  resultOpen: boolean;
  newBest: boolean;
};
export const useRaceStore = create<RaceState>(() => ({ race: null, own: null, answered: false, resultOpen: false, newBest: false }));

export const ownRacer = ({ race, own }: RaceState): Racer | null => race?.racers.find(({ grid }) => grid === own) ?? null;

/** From the countdown until this player has finished or is out. */
export function racing(state: RaceState): boolean {
  const phase = state.race?.phase;
  return (phase === "countdown" || phase === "racing") && ownRacer(state)?.outcome === "racing";
}
export const isRacing = () => racing(useRaceStore.getState());
export const startable = ({ race }: RaceState) => !race || race.phase === "finished";
export const canStart = () => startable(useRaceStore.getState());

/** The race as the room server knows it now. */
export function receiveRace(race: RaceView | null) {
  const before = useRaceStore.getState();
  if (!race) return useRaceStore.setState({ race, own: null, answered: false, resultOpen: false, newBest: false });
  const same = before.race?.id === race.id;
  // Seats are given to others later, so a racer is found by seat only until the start line is set.
  const own = same && before.race!.phase !== "joining" ? before.own
    : race.racers.find(({ slot }) => slot !== null && slot === useRoomStore.getState().slot)?.grid ?? null;
  const wasRacing = racing(before);
  useRaceStore.setState({ race, own, answered: own !== null || (same && before.answered), ...(!same && { resultOpen: false, newBest: false }) });
  if (same && wasRacing && !isRacing()) useRaceStore.setState({ resultOpen: true });
}

/** The race this page would like to go on with after a lost connection. */
export function raceToResume(): number | undefined {
  const { race, own } = useRaceStore.getState();
  return race && !isSolo(race) && own !== null ? race.id : undefined;
}
