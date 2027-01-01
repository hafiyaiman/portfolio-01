"use client";

import { create } from "zustand";
import type { EmoteId } from "./emotes.ts";
import type { Player } from "./protocol.ts";

export type RoomEmote = { id: EmoteId; name: string; sequence: number };

export type RoomStatus =
  | "solo"
  /** Opened a link, not joined yet. */
  | "invited"
  /** Opened a link that is not complete. */
  | "badlink"
  | "connecting" | "joined" | "reconnecting"
  | "full"
  /** Too many people are online in all rooms together. */
  | "busy"
  /** The server's free allowance for today is used up. */
  | "daily"
  /** The same player joined from another tab. */
  | "replaced"
  | "outdated" | "unavailable";

export type RoomState = {
  status: RoomStatus;
  code: string | null;
  slot: number | null;
  name: string;
  /** Latest round trip to the room server in milliseconds. */
  pingMs: number | null;
  /** Everyone else in the room. */
  players: Player[];
  /** The latest join or leave, for screen readers and the menu. */
  news: string;
  emotes: boolean;
  chases: boolean;
  /** The room's server knows classes. */
  classes: boolean;
  nextEmote: number;
  carEmotes: Partial<Record<number, RoomEmote>>;
};

export const useRoomStore = create<RoomState>(() => ({
  status: "solo", code: null, slot: null, name: "", pingMs: null, players: [], news: "",
  emotes: false, chases: false, classes: false, nextEmote: 0, carEmotes: {},
}));

/** Alone no server decides about classes, so only a room can be without them. */
export const knowsClasses = ({ status, classes }: Pick<RoomState, "status" | "classes">) => status !== "joined" || classes;
export const inRoom = (status: RoomStatus) => status === "joined" || status === "reconnecting";
