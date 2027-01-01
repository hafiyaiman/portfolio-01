"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { readMode, stepMode, type CameraMode } from "./cameraModes.ts";

type CameraState = { mode: CameraMode; step: (by: 1 | -1) => void };

export const useCameraStore = create<CameraState>()(persist(set => ({
  mode: "follow",
  step: by => set(({ mode }) => ({ mode: stepMode(mode, by) })),
}), {
  name: "genting-camera",
  partialize: ({ mode }) => ({ mode }),
  merge: (saved, now) => ({ ...now, mode: readMode((saved as Partial<CameraState> | undefined)?.mode) }),
}));
