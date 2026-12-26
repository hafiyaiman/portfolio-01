"use client";

import { useEffect, useRef, type RefObject } from "react";
import { getActiveGamepad } from "../physics/useGamepad";
import { nearest, type Direction } from "./nearest";

const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/** Arrow keys and a controller walk over everything marked `data-item`. Not for the pause menu, whose left and right change values. */
export function useMenuKeys(root: RefObject<HTMLElement | null>, back?: () => void) {
  const leave = useRef(back);
  useEffect(() => { leave.current = back; }, [back]);

  useEffect(() => {
    const go = (direction: Direction) => {
      const items = [...root.current?.querySelectorAll<HTMLElement>("[data-item]") ?? []], from = document.activeElement;
      if (!from || !items.includes(from as HTMLElement)) return items.find(item => item.hasAttribute("data-first"))?.focus();
      const step = (others: HTMLElement[]) => {
        const next = others[nearest(from.getBoundingClientRect(), others.map(item => item.getBoundingClientRect()), direction)];
        next?.focus();
        return !!next;
      };
      const others = items.filter(item => item !== from), list = from.closest("nav, [role=group]");
      // The rest of a scrolling list lies hidden behind what is below it, so it comes first.
      if (!list || !step(others.filter(item => list.contains(item)))) step(others);
    };
    /** Back to the menu from a text field. Leaving the field keeps the text. */
    const leaveField = () => {
      if (!(document.activeElement instanceof HTMLInputElement)) return false;
      document.activeElement.blur();
      root.current?.querySelector<HTMLElement>("[data-first]")?.focus();
      return true;
    };
    const press = (event: KeyboardEvent) => {
      // Another menu may be on the screen in place of this one.
      if (event.isComposing || !root.current) return;
      if (event.key === "Escape") {
        if (!leaveField()) leave.current?.();
        return;
      }
      const direction = ARROWS[event.key];
      if (!direction) return;
      // Left and right belong to the text in a field.
      if (event.target instanceof HTMLInputElement && (direction === "left" || direction === "right")) return;
      event.preventDefault();
      go(direction);
    };
    let request = requestAnimationFrame(poll), held = true;
    function poll() {
      request = requestAnimationFrame(poll);
      const pad = getActiveGamepad();
      if (!pad) return;
      const on = (button: number) => !!pad.buttons[button]?.pressed;
      const direction: Direction | null = on(12) || pad.axes[1] < -0.5 ? "up" : on(13) || pad.axes[1] > 0.5 ? "down" : on(14) || pad.axes[0] < -0.5 ? "left" : on(15) || pad.axes[0] > 0.5 ? "right" : null;
      const any = !!direction || on(0) || on(1);
      // One step per press. A button still held from another screen does nothing.
      if (any && !held && root.current) {
        if (direction) go(direction);
        else if (on(1)) { if (!leaveField()) leave.current?.(); }
        else if (document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
      }
      held = any;
    }
    window.addEventListener("keydown", press);
    return () => {
      window.removeEventListener("keydown", press);
      cancelAnimationFrame(request);
    };
  }, [root]);
}
