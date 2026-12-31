"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { formatKeyCode, KEY_ACTIONS, useKeyBindings, type KeyAction } from "../stores/useKeyBindings";
import { MenuBoard } from "./MenuBoard";
import { MenuStatus } from "./MenuStatus";
import { useMenuKeys } from "./useMenuKeys";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./KeyBindingsScreen.module.css";

const labelOf = (action: KeyAction) => KEY_ACTIONS.find(({ id }) => id === action)?.label ?? action;

/** Lets the player rebind keyboard driving controls. */
export function KeyBindingsScreen({ onClose }: { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const { bindings, bindKey, resetKeyBindings } = useKeyBindings();
  const [listening, setListening] = useState<KeyAction | null>(null);
  const [notice, setNotice] = useState("");
  useMenuKeys(root, listening ? undefined : onClose, { sticks: false });

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setListening(null);
        setNotice("Cancelled.");
        return;
      }
      const swappedWith = bindKey(listening, event.code);
      setListening(null);
      setNotice(
        swappedWith
          ? `Bound ${labelOf(listening)} to ${formatKeyCode(event.code)} and swapped with ${labelOf(swappedWith)}.`
          : `Bound ${labelOf(listening)} to ${formatKeyCode(event.code)}.`,
      );
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening, bindKey]);

  const reset = () => {
    setListening(null);
    resetKeyBindings();
    setNotice("Keyboard bindings reset to defaults.");
  };

  return <div ref={root} className={layout.overlay} role="dialog" aria-modal="true" aria-labelledby="keybinds-title">
    <MenuStatus compact />
    <MenuBoard title="Keyboard" titleId="keybinds-title" context="Settings / Controls" onBack={onClose} back="Close keyboard bindings"
      foot={<>
        <p className={`${menu.note} ${styles.status}`}>{listening ? `Press a key for ${labelOf(listening)}. Esc cancels.` : notice || "Select an action and press the key you want to use. Esc always pauses."}</p>
        <button type="button" data-item className={menu.button} onClick={reset}><RotateCcw size={18} aria-hidden="true" />Reset defaults</button>
      </>}>
      <div className={menu.scroll}>
        <div className={styles.list} role="group" aria-label="Keyboard bindings">
          {KEY_ACTIONS.map(({ id, label }, index) => {
            const active = listening === id;
            return <button key={id} type="button" data-item data-first={index === 0 || undefined}
              className={`${menu.row} ${styles.row} ${active ? menu.picked : ""}`}
              aria-pressed={active} onClick={() => { setNotice(""); setListening(active ? null : id); }}>
              <strong>{label}</strong>
              <kbd className={styles.key}>{active ? "Press key..." : formatKeyCode(bindings[id])}</kbd>
            </button>;
          })}
        </div>
      </div>
    </MenuBoard>
  </div>;
}
