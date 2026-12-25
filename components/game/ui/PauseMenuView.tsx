"use client";

import type { KeyboardEventHandler, ReactNode, RefObject } from "react";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { inputHints } from "./inputHints";
import { MapCredits } from "./MapCredits";
import { useTouch } from "./useTouch";
import styles from "./RacingPauseMenu.module.css";

export const PAUSE_TABS = ["Race", "Controls", "Audio", "Graphics"] as const;
export type PauseTab = (typeof PAUSE_TABS)[number];
export type PauseRow = {
  label: string; value?: string; subtitle?: string; isCycler?: boolean;
  actionLabel?: string; icon?: ReactNode; help: string;
  run: () => void; prev?: () => void; next?: () => void;
};

/** A step that has to be answered before the run is given up. */
export type PauseQuestion = { title: string; text: string; cancel: string };

type Props = {
  containerRef: RefObject<HTMLDivElement | null>;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
  tab: PauseTab; setTab: (tab: PauseTab) => void;
  active: number; setActive: (index: number) => void; rows: PauseRow[];
  notice: string; score: number; multiplier: number; assist: string;
  controllerConnected: boolean; controllerName: string;
  resume: () => void; question: PauseQuestion | null; children?: ReactNode;
};

export function PauseMenuView({ containerRef, ...props }: Props) {
  const reduced = useReducedMotion();
  const { tab, active, rows, question } = props, confirming = question !== null;
  const { device, keys } = inputHints(props.controllerConnected, useTouch());
  return <div ref={containerRef} className={styles.overlay} role="dialog" aria-modal="true"
    aria-labelledby="pause-title" tabIndex={-1} onKeyDown={props.onKeyDown}>
    <motion.div className={styles.shell} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      transition={{ duration: reduced ? 0 : 0.12 }}>
      <header className={styles.header}>
        <h1 id="pause-title">{question?.title ?? "PAUSED"}</h1>
        <span>GENTING HIGHLANDS</span>
      </header>

      <section className={`${styles.menu} ${tab === "Graphics" && !confirming ? styles.dense : ""}`} aria-label="Pause actions">
        {!confirming && <nav className={styles.sections} aria-label="Pause menu sections">
          {PAUSE_TABS.map(t => <button key={t} type="button"
            aria-pressed={tab === t} onClick={() => props.setTab(t)}>{t === "Race" ? "Drive" : t}</button>)}
        </nav>}
        {question && <p className={styles.confirmation}>{question.text}</p>}
        <div className={styles.rows} aria-label={confirming ? "Confirm" : `${tab} options`}>
          {rows.map((row, i) => <div key={row.label} className={`${styles.row} ${active === i ? styles.selected : ""}`}
            // Not mouseenter: rows scrolling under a still pointer would steal the keyboard selection.
            onMouseMove={() => { if (active !== i) props.setActive(i); }}>
            <button type="button" data-pause-row={i} className={styles.action}
              onFocus={() => props.setActive(i)} onClick={row.run} aria-describedby={row.isCycler ? `pause-value-${i} pause-help` : "pause-help"}>
              {row.label}
            </button>
            {row.isCycler && <div className={styles.value}>
              <button type="button" onFocus={() => props.setActive(i)} onClick={row.prev ?? row.run} aria-label={`Previous ${row.label}`}><ChevronLeft size={16} /></button>
              {/* One preset change updates several rows; announce only the selected one. */}
              <span id={`pause-value-${i}`} aria-live={active === i ? "polite" : "off"}>{row.value}</span>
              <button type="button" onFocus={() => props.setActive(i)} onClick={row.next ?? row.run} aria-label={`Next ${row.label}`}><ChevronRight size={16} /></button>
            </div>}
          </div>)}
        </div>
        <p id="pause-help" className={styles.help} role="status">{props.notice || rows[active]?.help}</p>
        <div className={styles.secondary}>
          <button type="button" onClick={props.resume} aria-label={question?.cancel ?? "Resume driving"}>{confirming ? "Cancel" : "Back to driving"}</button>
          {!confirming && <Link href="/">Exit to portfolio</Link>}
          {!confirming && <a href="/models/CREDITS.md" target="_blank" rel="noreferrer">Credits</a>}
        </div>
        {!confirming && <MapCredits className={styles.mapCredits} />}
      </section>

      <aside className={styles.session} aria-label="Current session">
        <span>Nissan Silvia S15</span>
        <strong>{Math.floor(props.score).toLocaleString("en-US")} <small>PTS</small></strong>
        <span>{props.assist.toUpperCase()} / {device}</span>
      </aside>
      {keys && <footer className={styles.footer}>
        <span><kbd>{keys.select}</kbd> Select</span>
        <span><kbd>{keys.confirm}</kbd> Confirm</span>
        <span><kbd>{keys.sections}</kbd> Sections</span>
        <span><kbd>{keys.back}</kbd> {confirming ? "Cancel" : "Resume"}</span>
      </footer>}
    </motion.div>
    {props.children}
  </div>;
}
