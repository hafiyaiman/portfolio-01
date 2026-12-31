"use client";

import { useEffect, useRef, type HTMLAttributes, type PointerEvent, type ReactNode } from "react";
import { isPolice } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { drivingInput, requestShift, type DrivingAction } from "../physics/useDrivingInput";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore";
import { HIGH_BEAM } from "./highBeamSign";
import { padUnder } from "./padUnder";
import type { Control } from "./touchLayout";
import styles from "./SimpleGameHUD.module.css";

/** Hears the fingers on all pads. A thumb may slide from one to the next in the same group. More fingers may press at once. */
function PadLayer({ children }: { children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, HTMLElement>());
  const pads = () => [...layer.current!.querySelectorAll<HTMLElement>("[data-action]")];
  const press = (buttons: HTMLElement[]) => buttons.forEach(button => {
    const down = [...fingers.current.values()].includes(button);
    if (button.hasAttribute("data-held") === down) return;
    button.toggleAttribute("data-held", down);
    drivingInput[button.dataset.action as DrivingAction] = down;
  });
  const touch = (event: PointerEvent) => {
    const held = fingers.current.get(event.pointerId);
    if (event.type === "pointermove" && !held) return;
    // A thumb that slides off the steering never sounds the horn, which is in another group.
    const buttons = pads(), near = held ? buttons.filter(button => button.parentElement === held.parentElement) : buttons;
    const button = near[padUnder(near.map(each => each.getBoundingClientRect()), event.clientX, event.clientY, held && near.indexOf(held))];
    if (!button) return;
    if (!held) layer.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, button);
    if (button !== held) press(buttons);
  };
  const release = (event: PointerEvent) => {
    if (fingers.current.delete(event.pointerId)) press(pads());
  };
  useEffect(() => {
    const element = layer.current!, held = fingers.current, buttons = pads();
    // Without this an iPhone still opens its magnifier over a held finger. React's own listener may not prevent it.
    const keep = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    element.addEventListener("touchstart", keep, { passive: false });
    return () => {
      element.removeEventListener("touchstart", keep);
      held.clear();
      press(buttons);
    };
  }, []);
  return <div ref={layer} data-pads className={styles.layer} onPointerDown={touch} onPointerMove={touch}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{children}</div>;
}

/** What a button is given by whoever draws it: its place, and in the layout editor also what makes it one to choose. */
export type Dress = (id: Control) => HTMLAttributes<HTMLButtonElement>;

function Pad({ action, name, width, height, dress, children }: { action: DrivingAction & Control; name: string; width: number; height: number; dress: Dress; children: ReactNode }) {
  return <button type="button" data-action={action} aria-label={name} {...dress(action)} className={`${styles.pad} ${styles[action]}`}>
    <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">{children}</svg>
  </button>;
}

/** Steering for the left thumb, pedals and the handbrake for the right one. Plain shapes, filled like the round map.
 * The horn is there for friends, so only in a room, but in a police car it also turns the siren. The lights are a switch and a flash in one. */
export function PadShapes({ dress, horn, police = false }: { dress: Dress; horn: boolean; police?: boolean }) {
  return <>
    <div className={`${styles.pads} ${styles.steering}`}>
      <Pad action="left" name="Steer left" width={76} height={76} dress={dress}><circle className={styles.shape} cx="38" cy="38" r="35" /><path className={styles.icon} d="M43 25 30 38 43 51" /></Pad>
      <Pad action="right" name="Steer right" width={76} height={76} dress={dress}><circle className={styles.shape} cx="38" cy="38" r="35" /><path className={styles.icon} d="M33 25 46 38 33 51" /></Pad>
    </div>
    <div className={`${styles.pads} ${styles.signals}`}>
      <Pad action="highBeam" name="Lights. Tap for high beam or off, hold to flash" width={52} height={52} dress={dress}><circle className={styles.shape} cx="26" cy="26" r="24.5" /><path className={styles.icon} d={HIGH_BEAM} transform="translate(12 13)" /></Pad>
      {horn && <Pad action="horn" name={police ? "Siren. Tap for roof lights, siren or off, hold for the horn" : "Horn"} width={52} height={52} dress={dress}><circle className={styles.shape} cx="26" cy="26" r="24.5" /><text x="26" y="31">{police ? "Siren" : "Horn"}</text></Pad>}
    </div>
    <div className={`${styles.pads} ${styles.pedals}`}>
      {/* The parking brake lamp of a real dashboard. */}
      <Pad action="handbrake" name="Handbrake" width={64} height={52} dress={dress}>
        <circle className={styles.shape} cx="32" cy="26" r="24.5" />
        <path className={styles.icon} d="M28.5 34V18H33A5 5 0 0 1 33 28H28.5M19 15A17 17 0 0 0 19 37M45 15A17 17 0 0 1 45 37" />
      </Pad>
      <Pad action="brake" name="Brake" width={76} height={76} dress={dress}>
        <rect className={styles.shape} x="2" y="8" width="72" height="60" rx="14" />
        <text x="38" y="43">Brake</text>
      </Pad>
      <Pad action="throttle" name="Gas" width={64} height={108} dress={dress}>
        <path className={styles.shape} d="M19 2H45Q55 2 56 12L62 92Q62 106 49 106H15Q2 106 2 92L8 12Q9 2 19 2Z" />
        <text x="32" y="59">Gas</text>
      </Pad>
    </div>
  </>;
}

/** The driving buttons of a touch screen. */
export function TouchPads({ manual, dress }: { manual: boolean; dress: Dress }) {
  const together = useRoomStore(state => inRoom(state.status)), police = useGarageStore(state => isPolice(state.build));
  return <>
    <PadLayer><PadShapes dress={dress} horn={together || police} police={police} /></PadLayer>
    {manual && <Shifts dress={dress} />}
  </>;
}

export function Shifts({ dress }: { dress: Dress }) {
  return <div className={styles.shifts} role="group" aria-label="Gear shifts">
    <ShiftButton step={-1} dress={dress} />
    <ShiftButton step={1} dress={dress} />
  </div>;
}

function ShiftButton({ step, dress }: { step: -1 | 1; dress: Dress }) {
  return <button type="button" aria-label={step === 1 ? "Shift up" : "Shift down"} {...dress(step === 1 ? "shiftUp" : "shiftDown")}
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      requestShift(step);
    }}
    onClick={event => { if (event.detail === 0) requestShift(step); }}>
    {step === 1 ? "+" : "−"}
  </button>;
}
