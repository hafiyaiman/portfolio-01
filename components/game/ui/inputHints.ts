type Keys = { select: string; confirm: string; sections: string; back: string };
const KEYBOARD: Keys = { select: "↑ ↓", confirm: "Enter", sections: "Q / E", back: "Esc" };
const CONTROLLER: Keys = { select: "D-pad", confirm: "A / ×", sections: "LB / RB", back: "B / ○" };

/** Wording of the pause menu for the way the player drives. `keys` is null where buttons are tapped. */
export function inputHints(controller: boolean, touch: boolean) {
  return {
    keys: controller ? CONTROLLER : touch ? null : KEYBOARD,
    status: controller ? "Connected" : "Not connected",
    help: `Connect an Xbox, PlayStation or other gamepad and press any button, or drive with the ${touch ? "buttons on the screen" : "keyboard"}.`,
    audio: `The browser waits for you. ${touch ? "Tap" : "Click"} to turn the sound on.`,
  };
}
