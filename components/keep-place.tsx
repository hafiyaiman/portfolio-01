"use client";

import { useEffect } from "react";

import { ScrollTrigger } from "@/lib/motion";

const STORAGE_KEY = "scroll-place";
const SETTLE_MS = 2000;
const USER_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

let hasRestored = false;

/**
 * Pinned scenes add their height after load, so the browser lands reloads and
 * `#anchor` links in the wrong spot. This lands them again each time the scenes
 * re-measure, until the page settles or the visitor takes over.
 */
export function KeepPlace() {
  useEffect(() => {
    const [entry] = performance.getEntriesByType(
      "navigation",
    ) as PerformanceNavigationTiming[];
    const [path, top] = (sessionStorage.getItem(STORAGE_KEY) ?? "").split("|");
    const savedTop =
      !hasRestored &&
      entry?.type === "reload" &&
      path === window.location.pathname
        ? Number(top) || 0
        : null;

    const land = () => {
      if (savedTop !== null) {
        window.scrollTo(0, savedTop);
      } else if (window.location.hash) {
        document
          .getElementById(window.location.hash.slice(1))
          ?.scrollIntoView();
      }
    };

    let timer = 0;
    const startTimer = () => {
      timer = window.setTimeout(stop, SETTLE_MS);
    };
    const stop = () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", startTimer);
      ScrollTrigger.removeEventListener("refresh", land);
      USER_INPUT.forEach((type) => window.removeEventListener(type, stop));
    };

    const frame = requestAnimationFrame(() => {
      hasRestored = true;
      ScrollTrigger.addEventListener("refresh", land);
      USER_INPUT.forEach((type) =>
        window.addEventListener(type, stop, { passive: true }),
      );
      ScrollTrigger.refresh();
      land();

      if (document.readyState === "complete") {
        startTimer();
      } else {
        window.addEventListener("load", startTimer, { once: true });
      }
    });

    const save = () =>
      sessionStorage.setItem(
        STORAGE_KEY,
        `${window.location.pathname}|${Math.round(window.scrollY)}`,
      );

    window.addEventListener("pagehide", save);

    return () => {
      cancelAnimationFrame(frame);
      stop();
      window.removeEventListener("pagehide", save);
    };
  }, []);

  return null;
}
