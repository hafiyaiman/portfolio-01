"use client";

import { create } from "zustand";

export const useAudioStore = create<{
  muted: boolean;
  volume: number;
  /** Whether friends in the room are heard. */
  friends: boolean;
  status: "locked" | "ready" | "unavailable";
  toggleMuted: () => void;
  toggleFriends: () => void;
  setVolume: (volume: number) => void;
}>((set) => ({
  muted: false,
  volume: 0.65,
  friends: true,
  status: "locked",
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
  toggleFriends: () => set((state) => ({ friends: !state.friends })),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
}));
