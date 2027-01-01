import { create } from "zustand";

/** `restart` and `leave` ask before something is lost. */
export type Screen = "chase" | "race" | "fun" | "pack" | "hunt" | "tandem" | "car" | "friends" | "settings" | "leaderboard" | "saman" | "restart" | "leave";
/** The screens over Home or over pause. The last one is shown, and Back takes it away. */
export const useMenu = create<{
  stack: Screen[];
  /** The button of Home or pause that led away. Coming back with Back finds it again. */
  used: string | null;
}>(() => ({ stack: [], used: null }));

export const led = (used: string | null) => useMenu.setState({ used });

export const openScreen = (screen: Screen) => useMenu.setState(({ stack }) => {
  const at = stack.indexOf(screen);
  return { stack: at < 0 ? [...stack, screen] : stack.slice(0, at + 1) };
});

/** False when Home or pause itself is shown. */
export function backScreen(): boolean {
  const { stack } = useMenu.getState();
  if (!stack.length) return false;
  useMenu.setState({ stack: stack.slice(0, -1) });
  return true;
}
/** The next menu begins at its first button. */
export const closeScreens = () => useMenu.setState({ stack: [], used: null });
