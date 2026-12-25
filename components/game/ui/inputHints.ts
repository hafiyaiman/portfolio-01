type Keys = { select: string; confirm: string; sections: string; back: string };
const KEYBOARD: Keys = { select: "↑ ↓", confirm: "ENTER", sections: "Q / E", back: "ESC" };
const CONTROLLER: Keys = { select: "D-PAD", confirm: "A / ×", sections: "LB / RB", back: "B / ○" };

/** Wording of the pause menu for the way the player drives. `keys` is null where buttons are tapped. */
export function inputHints(controller: boolean, touch: boolean) {
  const connect = "Connect any Xbox, PlayStation, or generic gamepad and press any button, or drive";
  return {
    device: controller ? "CONTROLLER" : touch ? "TOUCH" : "KEYBOARD",
    keys: controller ? CONTROLLER : touch ? null : KEYBOARD,
    status: controller ? "CONNECTED" : touch ? "TOUCH / AUTO" : "KEYBOARD / AUTO",
    help: `${connect} ${touch ? "with the buttons on the screen" : "using WASD/arrows"}.`,
    audio: `Browser audio policy requires user interaction. ${touch ? "Tap" : "Click"} to start the audio synthesizer.`,
  };
}
