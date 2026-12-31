import { create } from "zustand";
import { sendEmote } from "../multiplayer/connection.ts";
import { emoteAtStick, type EmoteId } from "../multiplayer/emotes.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { useCrash } from "../physics/crashJokes.ts";
import { closeDial } from "../radio/useRadioStore.ts";
import { useRaceStore, viewOf } from "../race/useRaceStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";

export const useEmoteWheel = create<{ open: boolean; choice: EmoteId | null }>(() => ({
  open: false, choice: null,
}));

export function openEmoteWheel() {
  const room = useRoomStore.getState(), game = useGameStore.getState();
  const race = viewOf(useRaceStore.getState());
  if (!room.emotes || room.status !== "joined" || game.paused || game.loading ||
    race === "asking" || race === "result" || useCrash.getState().joke !== null) return;
  closeDial();
  useEmoteWheel.setState({ open: true, choice: null });
}

export function closeEmoteWheel() {
  if (useEmoteWheel.getState().open) useEmoteWheel.setState({ open: false, choice: null });
}

export function pointEmoteWheel(x: number, y: number) {
  const id = emoteAtStick(x, y);
  if (id && id !== useEmoteWheel.getState().choice) useEmoteWheel.setState({ choice: id });
}

export function confirmEmote(id = useEmoteWheel.getState().choice) {
  if (id && useEmoteWheel.getState().open && sendEmote(id)) closeEmoteWheel();
}
