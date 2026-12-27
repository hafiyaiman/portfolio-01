"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { drivingInput, type DrivingAction } from "../physics/useDrivingInput";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { HIGH_BEAM } from "./highBeamSign";
import { padUnder } from "./padUnder";
import styles from "./SimpleGameHUD.module.css";

/** Pads for one thumb, which may slide from one to the next. More fingers may press at once. */
function PadGroup({ className, children }: { className: string; children: ReactNode }) {
  const group = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, number>());
  const pads = () => [...group.current!.querySelectorAll<HTMLElement>("[data-action]")];
  const press = (buttons: HTMLElement[]) => buttons.forEach((button, index) => {
    const down = [...fingers.current.values()].includes(index);
    if (button.hasAttribute("data-held") === down) return;
    button.toggleAttribute("data-held", down);
    drivingInput[button.dataset.action as DrivingAction] = down;
  });
  const touch = (event: PointerEvent) => {
    const held = fingers.current.get(event.pointerId);
    if (event.type === "pointermove" && held === undefined) return;
    const buttons = pads(), index = padUnder(buttons.map(button => button.getBoundingClientRect()), event.clientX, event.clientY, held);
    if (index < 0) return;
    if (held === undefined) group.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, index);
    if (index !== held) press(buttons);
  };
  const release = (event: PointerEvent) => {
    if (fingers.current.delete(event.pointerId)) press(pads());
  };
  useEffect(() => {
    const element = group.current!, held = fingers.current, buttons = pads();
    // Without this an iPhone still opens its magnifier over a held finger. React's own listener may not prevent it.
    const keep = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    element.addEventListener("touchstart", keep, { passive: false });
    return () => {
      element.removeEventListener("touchstart", keep);
      held.clear();
      press(buttons);
    };
  }, []);
  return <div ref={group} data-pads className={`${styles.pads} ${className}`} onPointerDown={touch} onPointerMove={touch}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{children}</div>;
}

function Pad({ action, name, width, height, children }: { action: DrivingAction; name: string; width: number; height: number; children: ReactNode }) {
  return <button type="button" data-action={action} aria-label={name} className={`${styles.pad} ${styles[action]}`}>
    <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">{children}</svg>
  </button>;
}

/** Steering for the left thumb, pedals and the handbrake for the right one. Plain shapes, filled like the round map. Touch screens only.
 * The horn is there for friends, so only in a room. The lights are a switch and a flash in one. */
export function TouchPads() {
  const together = useRoomStore(state => inRoom(state.status));
  return <>
    <PadGroup className={styles.steering}>
      <Pad action="left" name="Steer left" width={76} height={76}><circle className={styles.shape} cx="38" cy="38" r="35" /><path className={styles.icon} d="M43 25 30 38 43 51" /></Pad>
      <Pad action="right" name="Steer right" width={76} height={76}><circle className={styles.shape} cx="38" cy="38" r="35" /><path className={styles.icon} d="M33 25 46 38 33 51" /></Pad>
    </PadGroup>
    {/* A group of its own, so that a thumb sliding off the steering never sounds it. */}
    <PadGroup className={styles.signals}>
      <Pad action="highBeam" name="Lights. Tap for high beam or off, hold to flash" width={52} height={52}><circle className={styles.shape} cx="26" cy="26" r="24.5" /><path className={styles.icon} d={HIGH_BEAM} transform="translate(12 13)" /></Pad>
      {together && <Pad action="horn" name="Horn" width={52} height={52}><circle className={styles.shape} cx="26" cy="26" r="24.5" /><text x="26" y="31">Horn</text></Pad>}
    </PadGroup>
    <PadGroup className={styles.pedals}>
      {/* The parking brake lamp of a real dashboard. */}
      <Pad action="handbrake" name="Handbrake" width={64} height={52}>
        <circle className={styles.shape} cx="32" cy="26" r="24.5" />
        <path className={styles.icon} d="M28.5 34V18H33A5 5 0 0 1 33 28H28.5M19 15A17 17 0 0 0 19 37M45 15A17 17 0 0 1 45 37" />
      </Pad>
      <Pad action="brake" name="Brake" width={76} height={76}>
        <rect className={styles.shape} x="2" y="8" width="72" height="60" rx="14" />
        <text x="38" y="43">Brake</text>
      </Pad>
      <Pad action="throttle" name="Gas" width={64} height={108}>
        <path className={styles.shape} d="M19 2H45Q55 2 56 12L62 92Q62 106 49 106H15Q2 106 2 92L8 12Q9 2 19 2Z" />
        <text x="32" y="59">Gas</text>
      </Pad>
    </PadGroup>
  </>;
}
