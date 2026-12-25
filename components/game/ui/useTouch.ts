"use client";

import { useSyncExternalStore } from "react";

// The query that also shows the touch driving buttons.
const QUERY = "(pointer: coarse)";
const subscribe = (changed: () => void) => {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Whether the screen is mainly touched. */
export const useTouch = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
