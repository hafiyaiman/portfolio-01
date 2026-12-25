"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import Link from "next/link";
import { useGameStore } from "../stores/useGameStore";
import { canFillScreen, fillScreen, leaveScreen, mayFill } from "./fillScreen";
import { HomeScreenTip } from "./HomeScreenTip";

/** Shortest side of the largest phones, in CSS pixels. Tablets have room for the game upright. */
const PHONE = 600;
const UPRIGHT = `(pointer: coarse) and (orientation: portrait) and (max-width: ${PHONE - 1}px)`;
const isPhone = () => window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < PHONE;

const subscribe = (changed: () => void) => {
  const query = window.matchMedia(UPRIGHT);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useUpright = () => useSyncExternalStore(subscribe, () => window.matchMedia(UPRIGHT).matches, () => false);

/** On phones the game fills the screen and is played sideways. */
export function PhoneScreen({ children }: { children: ReactNode }) {
  const upright = useUpright();
  const cover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tap = ({ target }: MouseEvent) => {
      if (isPhone() && mayFill(target instanceof Element ? target : null)) void fillScreen();
    };
    document.addEventListener("click", tap, true);
    return () => {
      document.removeEventListener("click", tap, true);
      void leaveScreen();
    };
  }, []);

  useEffect(() => {
    if (!upright) return;
    cover.current?.focus();
    // Later than the reset of a new game, which would let the car drive under the cover.
    let stopped = false;
    const pause = setTimeout(() => {
      stopped = !useGameStore.getState().paused;
      if (stopped) useGameStore.getState().setPaused(true);
    });
    return () => {
      clearTimeout(pause);
      if (stopped) useGameStore.getState().setPaused(false);
    };
  }, [upright]);

  return <>
    <div className="contents" inert={upright}>{children}</div>
    {upright && <div ref={cover} role="dialog" aria-modal="true" aria-labelledby="turn-title" aria-describedby="turn-help" tabIndex={-1}
      className="fixed inset-0 z-[1000] flex flex-col items-start justify-[safe_center] gap-6 overflow-y-auto bg-[var(--panel)] p-8 text-[var(--ink)] outline-none">
      <RotateCw size={48} aria-hidden="true" className="text-[var(--accent)]" />
      <h1 id="turn-title" className="text-4xl font-semibold leading-tight">Turn your phone sideways</h1>
      <p id="turn-help" className="text-base leading-normal text-[var(--muted)]">
        {canFillScreen() ? "Genting Drift is played in landscape and fills the screen." : "Genting Drift is played in landscape. If the screen does not turn, switch off the rotation lock of your phone."}
      </p>
      <HomeScreenTip className="max-w-prose text-base leading-normal text-[var(--muted)]" />
      {canFillScreen() && <button type="button" className="min-h-12 rounded-sm bg-[var(--accent)] px-6 text-base font-medium text-[var(--panel)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ink)] active:opacity-80">
        Play fullscreen
      </button>}
      <Link href="/" className="flex min-h-11 items-center text-sm text-[var(--muted)] underline underline-offset-4 hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--ink)]">Back to portfolio</Link>
    </div>}
  </>;
}
