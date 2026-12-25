"use client";

import { create } from "zustand";
import type { Player } from "./protocol.ts";

export type RoomStatus =
  | "solo"
  /** Opened a link, not joined yet. */
  | "invited"
  /** Opened a link that is not complete. */
  | "badlink"
  | "connecting" | "joined" | "reconnecting"
  | "full"
  /** The same player joined from another tab. */
  | "replaced"
  | "outdated" | "unavailable";

export type RoomState = {
  status: RoomStatus;
  code: string | null;
  slot: number | null;
  name: string;
  /** Everyone else in the room. */
  players: Player[];
  /** The latest join or leave, for screen readers and the menu. */
  news: string;
};

export const useRoomStore = create<RoomState>(() => ({ status: "solo", code: null, slot: null, name: "", players: [], news: "" }));

export const inRoom = (status: RoomStatus) => status === "joined" || status === "reconnecting";
