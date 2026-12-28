"use client";

import { useEffect } from "react";
import { leaveRace } from "../race/raceControl";
import { useRaceStore, viewOf } from "../race/useRaceStore";
import { MenuScreen, resume } from "./MenuScreen";
import menu from "./menu.module.css";
import styles from "./Screens.module.css";

/** Asks before a race is given up. It goes away with the race, whoever ended it. */
export function LeaveSign({ onBack, then }: { onBack: () => void; then?: () => void }) {
  const inRace = useRaceStore(state => { const view = viewOf(state); return view === "racing" || view === "waiting"; });
  useEffect(() => { if (!inRace) onBack(); }, [inRace, onBack]);
  return <MenuScreen size="question" title="Leave the race?" onBack={onBack} back="Cancel">
    <p className={`${menu.note} ${styles.message}`}>You will not finish it.</p>
    <div className={styles.answers}>
      <button type="button" data-item data-first className={`${menu.button} ${menu.primary}`} onClick={resume}>Keep racing</button>
      <button type="button" data-item className={menu.button} onClick={() => { leaveRace(); then?.(); }}>Leave race</button>
    </div>
  </MenuScreen>;
}
