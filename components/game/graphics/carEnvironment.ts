import type { Texture } from "three";

/** What the car reflects. Lighting owns the texture; it is already prefiltered,
 * so assign it to `material.envMap` as is and never dispose it. Listeners run
 * when the texture object changes, not when a live reflection redraws into it. */
export const carEnvironment: { texture: Texture | null; listeners: Set<() => void> } = {
  texture: null,
  listeners: new Set(),
};
