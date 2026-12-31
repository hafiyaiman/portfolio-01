"use client";

import type { PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { useCrash } from "../physics/crashJokes";
import { useHuntStore } from "../hunt/huntControl";
import { useTandemStore } from "../tandem/tandemControl";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { useGameStore } from "../stores/useGameStore";
import { useTouch } from "./useTouch";
import menu from "./menu.module.css";
import styles from "./CrashSign.module.css";

const reset = () => useGameStore.getState().resetInPlace();
// A browser makes no click of a second finger while the first holds a pad.
const lift = (event: PointerEvent) => { if (event.pointerType === "touch") reset(); };

/** After an accident: a joke, and the way back onto the road without the pause menu. */
export function CrashSign() {
  const joke = useCrash(state => state.joke), fell = useCrash(state => state.fell), result = useRaceStore(state => viewOf(state) === "result");
  const hunted = useHuntStore(({ view }) => view);
  const tandem = useTandemStore(({ view }) => view === "result" || view === "between");
  const touch = useTouch(), controller = useGameStore(state => state.controllerConnected);
  // The result of a race, a hunt and a tandem stands in the same place.
  const free = !(result || tandem || hunted === "caught" || hunted === "escaped"), shown = free ? joke : null;
  return <div className={styles.crash} data-hunt={hunted !== "off" || undefined}>
    <div role="status">{shown && <p lang="ms">{shown}</p>}</div>
    {/* A button that keeps the focus would take the next press of Space, which is the handbrake. */}
    {(shown || (free && fell)) && <button type="button" className={`${menu.button} ${menu.primary} ${styles.reset}`} onMouseDown={event => event.preventDefault()} onPointerUp={lift} onClick={reset}>
      <RotateCcw size={18} aria-hidden="true" /> Reset car {controller ? <kbd>Back</kbd> : !touch && <kbd>R</kbd>}
    </button>}
  </div>;
}
