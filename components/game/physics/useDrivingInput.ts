"use client";

import { useEffect } from "react";
import { spendPack } from "../packs/packControl.ts";
import { turnRadio } from "../radio/useRadioStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { actionForCode, codesForAction, useKeyBindings } from "../stores/useKeyBindings.ts";
import { shiftsByHand } from "./gears.ts";
import type { GearShift } from "./transmission.ts";

export type DrivingAction =
  | "throttle"
  | "brake"
  | "left"
  | "right"
  | "handbrake"
  | "horn"
  | "highBeam"
  | "lookBack";

export const drivingInput = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  horn: false,
  highBeam: false,
  lookBack: false,
  lookBackButton: false,
  shift: 0 as GearShift,
  // Analog inputs from controller:
  steerAxis: 0, // +1 (full left) to -1 (full right)
  throttleAxis: 0, // 0 to 1
  brakeAxis: 0, // 0 to 1
  controllerHandbrake: false,
  controllerHorn: false,
  controllerHighBeam: false,
};

export function clearDrivingInput() {
  drivingInput.throttle = false;
  drivingInput.brake = false;
  drivingInput.left = false;
  drivingInput.right = false;
  drivingInput.handbrake = false;
  drivingInput.horn = false;
  drivingInput.highBeam = false;
  drivingInput.lookBack = false;
  drivingInput.lookBackButton = false;
  drivingInput.shift = 0;
  drivingInput.steerAxis = 0;
  drivingInput.throttleAxis = 0;
  drivingInput.brakeAxis = 0;
  drivingInput.controllerHandbrake = false;
  drivingInput.controllerHorn = false;
  drivingInput.controllerHighBeam = false;
}

export function requestShift(step: Exclude<GearShift, 0>) {
  if (shiftsByHand() && !useGameStore.getState().paused) drivingInput.shift = step;
}

/** The side held on its own last: 1 left, -1 right. */
let alone = 0;

/**
 * Where to steer, from 1 (full left) to -1 (full right). Read it every step.
 * With both sides down the newer one wins, because a thumb often presses the next side before it lets go of the last.
 * Keys and pads go before the stick, which may drift a little on its own.
 */
export function steering(): number {
  const { left, right, steerAxis } = drivingInput;
  if (left && right) return -alone;
  alone = Number(left) - Number(right);
  return alone || (Math.abs(steerAxis) > 0.02 ? steerAxis : 0);
}

const HELD_ACTIONS: ReadonlySet<string> = new Set<DrivingAction>([
  "throttle",
  "brake",
  "left",
  "right",
  "handbrake",
  "horn",
  "highBeam",
  "lookBack",
]);

export function useDrivingInput() {
  useEffect(listenToKeys, []);
}

export function listenToKeys() {
  const held = new Set<string>();
  // While measuring, two windows on one computer both keep driving.
  const measuring = new URLSearchParams(window.location?.search).has("perf");
  const clear = () => {
    held.clear();
    clearDrivingInput();
  };
  const key = (event: KeyboardEvent) => {
    // A key held while a field takes focus still has to be released.
    if (
      event.type === "keydown" &&
      event.target instanceof HTMLElement &&
      /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)
    )
      return;
    const down = event.type === "keydown";
    if (useGameStore.getState().paused) {
      clear();
      return;
    }
    const bindings = useKeyBindings.getState().bindings;
    const action = actionForCode(bindings, event.code);
    if (action && HELD_ACTIONS.has(action)) {
      const heldAction = action as DrivingAction;
      if (down && heldAction === "lookBack" && (event.repeat || event.ctrlKey || event.metaKey || event.altKey)) return;
      // Space presses a button that has the focus. Let go there, it still lets go of the handbrake.
      const pressesButton = event.target instanceof HTMLButtonElement && event.code === "Space";
      if (pressesButton && down) return;
      if (!pressesButton) event.preventDefault();
      if (down) held.add(event.code);
      else held.delete(event.code);
      drivingInput[heldAction] = codesForAction(bindings, heldAction).some((code) => held.has(code));
    }
    if (down && !event.repeat && event.code === "Escape" && !useGameStore.getState().loading) {
      useGameStore.getState().setPaused(!useGameStore.getState().paused);
      clear();
    }
    if (down && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (action === "radioNext") turnRadio(1);
      else if (action === "radioPrev") turnRadio(-1);
      else if (action === "shiftUp") requestShift(1);
      else if (action === "shiftDown") requestShift(-1);
      // Enter always uses the pack too, unless it is bound to something else or presses a button that has the focus.
      else if (action === "usePack" || (!action && /^(Numpad)?Enter$/.test(event.code) && !(event.target instanceof HTMLButtonElement))) spendPack();
      else if (action === "recover") {
        clear();
        useGameStore.getState().resetInPlace();
      }
    }
  };
  const pause = () => {
    clear();
    // GameCanvas pauses once the road is there, if the player is still away.
    if (!useGameStore.getState().loading) useGameStore.getState().setPaused(true);
  };
  const blur = () => {
    if (measuring) clear();
    else pause();
  };
  const visibility = () => {
    if (document.hidden) pause();
  };
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    clear();
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    window.removeEventListener("blur", blur);
    document.removeEventListener("visibilitychange", visibility);
  };
}
