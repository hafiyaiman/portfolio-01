"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type KeyAction =
  | "throttle"
  | "brake"
  | "left"
  | "right"
  | "handbrake"
  | "horn"
  | "highBeam"
  | "lookBack"
  | "shiftUp"
  | "shiftDown"
  | "usePack"
  | "radioNext"
  | "radioPrev"
  | "recover"
  | "recenterCamera"
  | "toggleCamera";

export type KeyBindings = Record<KeyAction, string>;

export const KEY_ACTIONS: readonly { id: KeyAction; label: string }[] = [
  { id: "throttle", label: "Gas" },
  { id: "brake", label: "Brake / reverse" },
  { id: "left", label: "Steer left" },
  { id: "right", label: "Steer right" },
  { id: "handbrake", label: "Handbrake" },
  { id: "shiftUp", label: "Shift up" },
  { id: "shiftDown", label: "Shift down" },
  { id: "usePack", label: "Use a pack" },
  { id: "horn", label: "Horn" },
  { id: "highBeam", label: "Lights / flash" },
  { id: "lookBack", label: "Look back" },
  { id: "radioNext", label: "Next radio" },
  { id: "radioPrev", label: "Previous radio" },
  { id: "recover", label: "Recover car" },
  { id: "recenterCamera", label: "Recentre camera" },
  { id: "toggleCamera", label: "Switch camera" },
];

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  throttle: "KeyW",
  brake: "KeyS",
  left: "KeyA",
  right: "KeyD",
  handbrake: "Space",
  horn: "KeyH",
  highBeam: "KeyF",
  lookBack: "KeyB",
  shiftUp: "KeyX",
  shiftDown: "KeyZ",
  usePack: "KeyG",
  radioNext: "KeyE",
  radioPrev: "KeyQ",
  recover: "KeyR",
  recenterCamera: "KeyC",
  toggleCamera: "KeyV",
};

const ARROW_ALIASES: Record<string, KeyAction> = {
  ArrowUp: "throttle",
  ArrowDown: "brake",
  ArrowLeft: "left",
  ArrowRight: "right",
};

export function actionForCode(bindings: KeyBindings, code: string): KeyAction | null {
  for (const { id } of KEY_ACTIONS) if (bindings[id] === code) return id;
  return ARROW_ALIASES[code] ?? null;
}

export function codesForAction(bindings: KeyBindings, action: KeyAction): string[] {
  const codes = [bindings[action]];
  for (const [arrow, target] of Object.entries(ARROW_ALIASES)) {
    if (target === action && actionForCode(bindings, arrow) === action && !codes.includes(arrow)) codes.push(arrow);
  }
  return codes;
}

export function swapKeyBinding(bindings: KeyBindings, action: KeyAction, code: string): { bindings: KeyBindings; swappedWith: KeyAction | null } {
  const previous = bindings[action];
  if (previous === code) return { bindings, swappedWith: null };
  const conflict = KEY_ACTIONS.find(({ id }) => id !== action && bindings[id] === code)?.id ?? null;
  const next = { ...bindings, [action]: code };
  if (conflict) next[conflict] = previous;
  return { bindings: next, swappedWith: conflict };
}

export function formatKeyCode(code: string): string {
  if (code === "Space") return "Space";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  const named: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    ShiftLeft: "L Shift",
    ShiftRight: "R Shift",
    ControlLeft: "L Ctrl",
    ControlRight: "R Ctrl",
    AltLeft: "L Alt",
    AltRight: "R Alt",
    Tab: "Tab",
    Enter: "Enter",
    Backspace: "Backspace",
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    Minus: "-",
    Equal: "=",
  };
  return named[code] ?? code;
}

const SPARE_KEYS = [..."GTYUIOPLMXZEQCVBFHR"].map(letter => `Key${letter}`);

export function mergeBindings(saved?: Partial<KeyBindings>): KeyBindings {
  const merged = { ...DEFAULT_KEY_BINDINGS };
  if (!saved) return merged;
  for (const { id } of KEY_ACTIONS) {
    const code = saved[id];
    if (typeof code === "string" && code && code !== "Escape") merged[id] = code;
  }
  // An action newer than what was saved may want a key that the player has given to another one. J, K and N answer races, so none of them is given out.
  for (const { id } of KEY_ACTIONS) {
    if (saved[id] || !KEY_ACTIONS.some(other => other.id !== id && merged[other.id] === merged[id])) continue;
    merged[id] = SPARE_KEYS.find(code => !Object.values(merged).includes(code)) ?? merged[id];
  }
  return merged;
}

type KeyBindingsState = {
  bindings: KeyBindings;
  bindKey: (action: KeyAction, code: string) => KeyAction | null;
  resetKeyBindings: () => void;
};

export const useKeyBindings = create<KeyBindingsState>()(
  persist(
    (set, get) => ({
      bindings: { ...DEFAULT_KEY_BINDINGS },
      bindKey: (action, code) => {
        if (!code || code === "Escape") return null;
        const { bindings, swappedWith } = swapKeyBinding(get().bindings, action, code);
        set({ bindings });
        return swappedWith;
      },
      resetKeyBindings: () => set({ bindings: { ...DEFAULT_KEY_BINDINGS } }),
    }),
    {
      name: "genting-key-bindings",
      merge: (persisted, current) => {
        const state = persisted as Partial<KeyBindingsState> | undefined;
        return { ...current, bindings: mergeBindings(state?.bindings) };
      },
    },
  ),
);
