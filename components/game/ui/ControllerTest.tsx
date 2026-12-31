"use client";

import { useEffect, useRef, useState } from "react";
import { getSelectedGamepadSlot, setSelectedGamepadSlot } from "../physics/useGamepad";
import { MenuBoard } from "./MenuBoard";
import { MenuStatus } from "./MenuStatus";
import { useMenuKeys } from "./useMenuKeys";
import menu from "./menu.module.css";
import layout from "./MenuLayout.module.css";
import styles from "./ControllerTest.module.css";

type Pad = { index: number; id: string; axes: number[]; pressed: number[] };

const read = (): Pad[] => (navigator.getGamepads?.() ?? []).flatMap(pad => pad ? [{
  index: pad.index, id: pad.id,
  axes: pad.axes.map(value => Math.round(value * 10) / 10),
  pressed: pad.buttons.flatMap((button, i) => (button.pressed || button.value > 0.1 ? [i] : [])),
}] : []);

const shake = (index: number) => void navigator.getGamepads()[index]?.vibrationActuator?.playEffect("dual-rumble", { duration: 600, strongMagnitude: 0.8, weakMagnitude: 0.8 });

/** Shows live what each connected controller sends. */
export function ControllerTest({ onClose }: { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  // The sticks are looked at here, and do not move the choice.
  useMenuKeys(root, onClose, { sticks: false });
  const [pads, setPads] = useState(read);
  const [chosen, setChosen] = useState(getSelectedGamepadSlot);
  useEffect(() => {
    let frame = requestAnimationFrame(poll);
    function poll() {
      const now = read();
      setPads(before => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
      setChosen(getSelectedGamepadSlot());
      frame = requestAnimationFrame(poll);
    }
    return () => cancelAnimationFrame(frame);
  }, []);
  // The first controller, so that pressing its A does not close the test. Also after one is unplugged.
  useEffect(() => {
    if (!root.current?.contains(document.activeElement)) (root.current?.querySelector<HTMLElement>("section button") ?? root.current?.querySelector<HTMLElement>("button"))?.focus();
  }, [pads.length]);
  return <div ref={root} className={layout.overlay} role="dialog" aria-modal="true" aria-labelledby="controller-title">
    <MenuStatus compact />
    <MenuBoard title="Controller test" titleId="controller-title" context="Settings" onBack={onClose} back="Close the controller test">
      <div className={menu.scroll}>
        <div className={layout.panel}>
          {!pads.length && <p className={styles.empty}>No controller found. Connect one and press any button on it.</p>}
          {pads.map(pad => <section key={pad.index} className={styles.pad}>
            <h2>{pad.id}</h2>
            <p>Buttons pressed: {pad.pressed.length ? pad.pressed.join(", ") : "none"}</p>
            <p>Sticks: {pad.axes.join(", ")}</p>
            <div className={styles.actions}>
              <button type="button" data-item data-first className={menu.button} onClick={() => shake(pad.index)}>Test vibration</button>
              <button type="button" data-item className={`${menu.button} ${chosen === pad.index ? styles.chosen : ""}`} aria-pressed={chosen === pad.index} onClick={() => setSelectedGamepadSlot(pad.index)}>{chosen === pad.index ? "Used for driving" : "Drive with this one"}</button>
            </div>
          </section>)}
        </div>
      </div>
    </MenuBoard>
  </div>;
}
