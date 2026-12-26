"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import Link from "next/link";
import { Board } from "./Board";
import { Poster } from "./Poster";
import menu from "./menu.module.css";
import styles from "./Notice.module.css";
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
    // The driving pads send no clicks.
    const lift = (event: PointerEvent) => { if (event.target instanceof Element && event.target.closest("[data-pads]")) tap(event); };
    document.addEventListener("click", tap, true);
    document.addEventListener("pointerup", lift, true);
    return () => {
      document.removeEventListener("click", tap, true);
      document.removeEventListener("pointerup", lift, true);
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
      className={styles.cover}>
      <Poster />
      <Board className={styles.sign} title="Turn your phone sideways" titleId="turn-title">
        <div className={styles.text}>
          <RotateCw aria-hidden="true" className={styles.turn} />
          <p id="turn-help">
            {canFillScreen() ? "Genting Drift is played in landscape and fills the screen." : "Genting Drift is played in landscape. If the screen does not turn, switch off the rotation lock of your phone."}
          </p>
          <HomeScreenTip />
          {canFillScreen() && <button type="button" className={`${menu.button} ${menu.primary}`}>Play fullscreen</button>}
          <Link href="/" className={menu.link}>Exit to portfolio</Link>
        </div>
      </Board>
    </div>}
  </>;
}
