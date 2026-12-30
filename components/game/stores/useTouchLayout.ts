"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { readTouchLayout, USUAL, type TouchLayout } from "../ui/touchLayout.ts";

/** Where the player put the buttons on this touch screen. */
export const useTouchLayout = create(persist((): TouchLayout => USUAL, {
  name: "genting-touch-layout",
  merge: saved => readTouchLayout(saved),
}));
