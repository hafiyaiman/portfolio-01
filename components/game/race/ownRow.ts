import { useLayoutEffect, useRef } from "react";

type Span = { top: number; bottom: number };

/** How far a list has to scroll until the row is in sight. */
export function stepTo(row: Span, view: Span): number {
  if (row.bottom > view.bottom + 1) return Math.min(row.bottom - view.bottom, row.top - view.top);
  return Math.min(0, row.top - view.top);
}

const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];

/** On a phone eight places do not fit, and the last would not see themselves. The list follows the player's row until they scroll it. */
export function useOwnRow<L extends HTMLElement, R extends HTMLElement>() {
  const list = useRef<L>(null), row = useRef<R>(null), follow = useRef(() => {});
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    let touched = false, theirs = false, put = box.scrollTop;
    follow.current = () => {
      if (theirs || !row.current) return;
      const view = box.getBoundingClientRect(), head = box.querySelector("thead");
      box.scrollTop += stepTo(row.current.getBoundingClientRect(), { top: head ? head.getBoundingClientRect().bottom : view.top, bottom: view.bottom });
      put = box.scrollTop;
    };
    const touch = (event: Event) => { if (!(event instanceof KeyboardEvent) || SCROLL_KEYS.includes(event.key)) touched = true; };
    // The browser scrolls too, when the list gets shorter. Only after a hand on it is it the player.
    const scrolled = () => { if (touched && Math.abs(box.scrollTop - put) > 1) theirs = true; };
    const hands = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const type of hands) box.addEventListener(type, touch, { passive: true });
    box.addEventListener("scroll", scrolled, { passive: true });
    // The line about the score comes later and takes some of the height.
    const size = new ResizeObserver(() => follow.current());
    size.observe(box);
    return () => {
      for (const type of hands) box.removeEventListener(type, touch);
      box.removeEventListener("scroll", scrolled);
      size.disconnect();
    };
  }, []);
  // Others finish, and the row moves.
  useLayoutEffect(() => follow.current());
  return { list, row };
}
