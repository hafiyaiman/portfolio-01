import { getActiveGamepad } from "../physics/useGamepad.ts";
import { nearest, type Direction } from "./nearest.ts";

export type MenuHandlers = {
  back?: () => void;
  /** Start on a controller. Without it, Start is Back. */
  start?: () => void;
  /** The next page, or the one before. */
  page?: (by: 1 | -1) => void;
  recover?: () => void;
  /** Off where the sticks themselves are being looked at. */
  sticks?: boolean;
};
type Heard = { do: "go"; way: Direction } | { do: "page"; by: 1 | -1 } | { do: "back" | "recover" | "swallow" };

const WAYS: Record<string, Direction> = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
const PAGES: Record<string, 1 | -1> = { q: -1, pageup: -1, e: 1, pagedown: 1 };

/** What a key means in a menu. Null: it is not ours, and does what it always does. */
export function menuKey({ key, repeat, inField, modified }: { key: string; repeat: boolean; inField: boolean; modified: boolean }): Heard | null {
  if (modified) return null;
  const name = key.toLowerCase();
  // Held down, these would go on to the screen that comes next.
  if (repeat && !inField && (name === "enter" || name === " " || name === "escape" || name === "r" || PAGES[name])) return { do: "swallow" };
  if (name === "escape") return { do: "back" };
  if (inField) return name === "arrowup" || name === "arrowdown" ? { do: "go", way: WAYS[name] } : null;
  if (WAYS[name]) return { do: "go", way: WAYS[name] };
  if (PAGES[name]) return { do: "page", by: PAGES[name] };
  return name === "r" ? { do: "recover" } : null;
}

/** Everything that can be gone to is marked `data-item`, and the one to begin with `data-first`.
 * In a `data-stepper`, left and right press the buttons with `data-turn`. What is marked `data-scroll` scrolls before it is left. */
export function listenToMenu(root: () => HTMLElement | null, handlers: () => MenuHandlers): () => void {
  const first = () => root()?.querySelector<HTMLElement>("[data-first]") ?? root()?.querySelector<HTMLElement>("[data-item]");
  /** The item with the focus. The arrows beside a value and a field belong to their row. */
  const at = () => {
    const active = document.activeElement as HTMLElement | null;
    return (active?.closest?.("[data-stepper]") ?? active?.closest?.("[data-row]"))?.querySelector<HTMLElement>("[data-item]") ?? active;
  };
  const go = (way: Direction) => {
    const items = [...root()?.querySelectorAll<HTMLElement>("[data-item]") ?? []], from = at();
    if (!from || !items.includes(from)) return first()?.focus();
    const value = way === "left" || way === "right" ? from.closest("[data-stepper]") : null;
    if (value) return value.querySelector<HTMLElement>(`[data-turn="${way === "right" ? 1 : -1}"]`)?.click();
    // A long list is read before it is left.
    if (from.hasAttribute?.("data-scroll") && (way === "up" || way === "down")) {
      const by = way === "down" ? 1 : -1, left = by > 0 ? from.scrollHeight - from.clientHeight - from.scrollTop : from.scrollTop;
      if (left > 1) return from.scrollBy({ top: by * from.clientHeight / 2 });
    }
    const step = (others: HTMLElement[]) => {
      const next = others[nearest(from.getBoundingClientRect(), others.map(item => item.getBoundingClientRect()), way)];
      next?.focus();
      return !!next;
    };
    const others = items.filter(item => item !== from), list = from.closest("nav, [role=group]");
    // The rest of a scrolling list lies hidden behind what is below it, so it comes first.
    if (!list || !step(others.filter(item => list.contains(item)))) step(others);
  };
  /** Back to the menu from a text field. Leaving the field keeps the text. */
  const leaveField = () => {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement)) return false;
    const row = field.closest?.("[data-row]")?.querySelector<HTMLElement>("button[data-item]");
    field.blur();
    (row ?? first())?.focus();
    return true;
  };
  const back = () => { if (!leaveField()) handlers().back?.(); };

  /** A menu that covers a stopped game keeps the focus inside. */
  const trap = (event: KeyboardEvent) => {
    const menu = root();
    if (event.key !== "Tab" || menu?.getAttribute("aria-modal") !== "true") return;
    const all = [...menu.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, [tabindex="0"]')], now = document.activeElement as HTMLElement;
    const end = event.shiftKey ? all[0] : all.at(-1), other = event.shiftKey ? all.at(-1) : all[0];
    if (now !== end && all.includes(now)) return;
    event.preventDefault();
    other?.focus();
  };

  const press = (event: KeyboardEvent) => {
    // Another menu may be on the screen in place of this one. Safari ends a composition with an Enter that only the old code gives away.
    if (event.isComposing || event.keyCode === 229 || !root()) return;
    trap(event);
    const heard = menuKey({ key: event.key, repeat: event.repeat, inField: event.target instanceof HTMLInputElement, modified: event.ctrlKey || event.metaKey || event.altKey });
    if (!heard) return;
    const { page, recover } = handlers();
    if ((heard.do === "page" && !page) || (heard.do === "recover" && !recover)) return;
    // The same press may not reach the road, which opens the menu with Escape.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (heard.do === "go") go(heard.way);
    else if (heard.do === "page") page!(heard.by);
    else if (heard.do === "recover") recover!();
    else if (heard.do === "back") back();
  };

  let request = requestAnimationFrame(poll), held = true, starting = false, lost = 0;
  function poll() {
    request = requestAnimationFrame(poll);
    // What had the focus may be gone. On its way from a field to a button it is nowhere for a moment.
    lost = root() && document.activeElement === document.body && document.hasFocus() ? lost + 1 : 0;
    if (lost > 3) first()?.focus({ preventScroll: true });
    const pad = getActiveGamepad();
    if (!pad) return;
    const on = (button: number) => !!pad.buttons[button]?.pressed, { sticks = true, page, start } = handlers(), [x, y] = sticks ? pad.axes : [0, 0];
    const way: Direction | null = on(12) || y < -0.5 ? "up" : on(13) || y > 0.5 ? "down" : on(14) || x < -0.5 ? "left" : on(15) || x > 0.5 ? "right" : null;
    const any = !!way || [0, 1, 4, 5, 9].some(on);
    // One step per press. A button still held from another screen does nothing.
    if (any && !held && root()) {
      if (way) go(way);
      else if (on(1)) back();
      else if (on(4) || on(5)) page?.(on(5) ? 1 : -1);
      else if (on(9)) starting = true;
      else if (document.activeElement instanceof HTMLElement && !(document.activeElement instanceof HTMLInputElement)) document.activeElement.click();
    }
    // The road opens the menu when Start goes down, so it closes when it comes up.
    if (starting && !on(9)) {
      starting = false;
      if (root() && !leaveField()) (start ?? handlers().back)?.();
    }
    held = any;
  }
  window.addEventListener("keydown", press, { capture: true });
  return () => {
    window.removeEventListener("keydown", press, { capture: true });
    cancelAnimationFrame(request);
  };
}
