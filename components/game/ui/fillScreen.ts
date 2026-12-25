// TypeScript leaves this out, because Safari does not have it.
type Lockable = { lock?: (way: "landscape") => Promise<void> };

/** False on iPhones, where only the player can turn the screen. */
export const canFillScreen = () => typeof document.documentElement.requestFullscreen === "function" && document.fullscreenEnabled;

/** iPhones hide the browser only for a page opened from the home screen. */
export const needsHomeScreen = () => /iPhone|iPod/.test(navigator.userAgent) && !canFillScreen()
  && !window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;

/** Fullscreen and landscape. Browsers allow it only right after a tap. */
export async function fillScreen() {
  if (!canFillScreen()) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as Lockable | undefined)?.lock?.("landscape");
  } catch {
    // Refused. The cover asks the player to turn the phone.
  }
}

/** Also ends the lock. */
export async function leaveScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // The player was quicker.
  }
}

/** Whether a tap here may change the screen. It would close the keyboard or follow a link out of the game. */
export const mayFill = (target: Element | null) => !target?.closest("input, a");
