import { create } from "zustand";
import { createRoom, joinRoom } from "../multiplayer/connection.ts";
import { isRoomCode } from "../multiplayer/protocol.ts";
import { useGameStore } from "../stores/useGameStore.ts";

type Stage = {
  /** Until the address has been read, nothing is shown. */
  stage: "opening" | "start" | "drive";
  /** Drive off as soon as the room answers. Read once by the pause menu. */
  joining: boolean;
};
export const useStage = create<Stage>(() => ({ stage: "opening", joining: false }));

/** `direct` skips the start screen: the menu asks about an invitation itself. */
export const openStage = (direct: boolean) => useStage.setState({ stage: direct ? "drive" : "start", joining: false });

function drive(paused: boolean, joining = false) {
  useGameStore.setState({ paused });
  useStage.setState({ stage: "drive", joining });
}

export const playSolo = () => drive(false);

/** The menu opens on the Friends page, with the link to send. */
export function hostOnline() {
  createRoom();
  drive(true);
}

/** The code in an invite link, in a message around it, or on its own. */
export function roomCodeIn(text: string): string | null {
  const code = /[?&]room=([^&#\s]+)/.exec(text)?.[1] ?? text.trim();
  return isRoomCode(code) ? code : null;
}

/** False when there is no room in the text. */
export function joinOnline(text: string): boolean {
  const code = roomCodeIn(text);
  if (!code) return false;
  joinRoom(code);
  drive(true, true);
  return true;
}
