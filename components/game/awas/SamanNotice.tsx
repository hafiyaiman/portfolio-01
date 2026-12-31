"use client";

import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { useGameStore } from "../stores/useGameStore";
import { openScreen } from "../ui/menuStore";
import { useTouch } from "../ui/useTouch";
import menu from "../ui/menu.module.css";
import { useAwasStore } from "./awasControl";
import { SPEED_LIMIT } from "./awasRule";
import { speedLine, useAwasBoard } from "./awasScores";
import styles from "./Saman.module.css";

const SHOWN_MS = 9000;

/** Stops the drive and shows the summons. */
export function openSaman() {
  openScreen("saman");
  useGameStore.getState().setPaused(true);
}

/** The flash of the camera, and for a while the news of the summons. The drive goes on under it. */
export function SamanNotice() {
  const id = useAwasStore(({ saman }) => saman?.id ?? 0), kmh = useAwasStore(({ saman }) => saman?.kmh ?? 0), line = speedLine(useAwasBoard(({ news }) => news)), touch = useTouch();
  // The one that was already there when the driving display came back is old news.
  const [seen, setSeen] = useState(id), fresh = id !== seen;
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setSeen(id), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [fresh, id]);
  return <>
    {fresh && <div key={id} className={styles.flash} aria-hidden="true" />}
    <div className={styles.notice} data-shown={fresh || undefined}>
      <div role="status">{fresh && <>
        <p className={styles.caught}><Camera size={18} aria-hidden="true" /> <span lang="ms">Kena saman AWAS!</span> <b>{Math.floor(kmh)} km/h</b></p>
        <p className={styles.line}>Limit {SPEED_LIMIT} km/h. {line}</p>
      </>}</div>
      {/* A button that keeps the focus would take the next press of Space, which is the handbrake. */}
      {fresh && <button type="button" className={`${menu.button} ${styles.see}`} onMouseDown={event => event.preventDefault()} onClick={openSaman}>View summons</button>}
      {fresh && !touch && <p className={`${styles.line} ${styles.hint}`}>Also in the pause menu.</p>}
    </div>
  </>;
}
