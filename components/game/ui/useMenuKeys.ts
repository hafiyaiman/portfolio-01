"use client";

import { useEffect, useRef, type MouseEvent, type RefObject } from "react";
import { listenToMenu, type MenuHandlers } from "./menuKeys";

/** Keys and a controller for the menu in `root`: see menuKeys.ts. */
export function useMenuKeys(root: RefObject<HTMLElement | null>, back?: () => void, more?: Omit<MenuHandlers, "back">) {
  const now = useRef<MenuHandlers>({});
  useEffect(() => { now.current = { ...more, back }; });
  useEffect(() => listenToMenu(() => root.current, () => now.current), [root]);
}

/** Yellow follows the pointer as well as the keys, so that there is always one answer to what Enter does. */
export function followPointer({ target }: MouseEvent) {
  if (document.activeElement instanceof HTMLInputElement) return;
  const item = (target as Element).closest("[data-stepper]")?.querySelector<HTMLElement>("[data-item]") ?? (target as Element).closest<HTMLElement>("button[data-item]");
  if (item !== document.activeElement) item?.focus({ preventScroll: true });
}
