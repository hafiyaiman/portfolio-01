"use client";

import { useState } from "react";
import { useGameStore } from "../stores/useGameStore";
import { MenuScreen, resume } from "./MenuScreen";
import { restartAt, turnStart } from "./pauseButtons";
import { RowList } from "./RowList";
import { START_NAMES } from "./startNames";
import menu from "./menu.module.css";
import styles from "./Screens.module.css";

/** A new run, from here or from another start point. Nothing changes before Restart. */
export function RestartSign({ onBack }: { onBack: () => void }) {
  const [start, setStart] = useState(useGameStore.getState().startPoint), scored = useGameStore(state => state.score > 0);
  const turn = (by: 1 | -1) => setStart(now => turnStart(now, by));
  return <MenuScreen size="question" title="Restart" onBack={onBack} back="Cancel">
    <RowList aside label="Start point" rows={[{ label: "Start at", value: START_NAMES[start], isCycler: true, help: "", run: () => turn(1), next: () => turn(1), prev: () => turn(-1) }]} />
    <p className={`${menu.note} ${styles.message}`}>{scored ? "Your drift score will be lost." : "The car goes back to the start."}</p>
    <div className={styles.answers}>
      <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={() => { restartAt(start); resume(); }}>Restart</button>
      <button type="button" data-item className={menu.button} onClick={onBack}>Cancel</button>
    </div>
  </MenuScreen>;
}
