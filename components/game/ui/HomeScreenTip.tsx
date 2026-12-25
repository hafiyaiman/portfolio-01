"use client";

import { useSyncExternalStore } from "react";
import { needsHomeScreen } from "./fillScreen";

const never = () => () => {};

/** How to play without the browser's bars on an iPhone. Nothing elsewhere. */
export function HomeScreenTip({ className }: { className?: string }) {
  const needed = useSyncExternalStore(never, needsHomeScreen, () => false);
  return needed && <p className={className}>To play fullscreen, tap Share in Safari (on newer iPhones it is in the menu beside the address), then <strong>Add to Home Screen</strong>. Open the game from its new icon.</p>;
}
