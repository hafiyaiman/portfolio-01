"use client";

import { useState, type KeyboardEvent, type KeyboardEventHandler, type ReactNode, type RefObject } from "react";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { inputHints } from "./inputHints";
import { MapCredits } from "./MapCredits";
import { rowId } from "./friendsRows";
import { useTouch } from "./useTouch";
import styles from "./RacingPauseMenu.module.css";

export const PAUSE_TABS = ["Race", "Controls", "Audio", "Graphics", "Friends"] as const;
export type PauseTab = (typeof PAUSE_TABS)[number];
export type PauseField = {
  value: string;
  /** Without these the text can only be read and selected. */
  readOnly?: boolean; maxLength?: number;
  /** Returns the text that is kept. */
  onCommit?: (value: string) => string;
};
export type PauseRow = {
  /** Tells rows with the same label apart. */
  id?: string;
  input?: PauseField;
  /** Can be selected and read about, but not chosen. */
  unavailable?: boolean;
  /** Short text at the end of the row. */
  note?: string;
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
  message?: string; news: string;
};

/** Safari ends a composition with an ordinary Enter that only the old key code gives away. */
export const isComposing = (event: KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

const leaveField = (field: HTMLElement) =>
  field.closest("[data-row]")?.querySelector<HTMLElement>("[data-pause-row]")?.focus();

function Field({ label, field, onFocus }: { label: string; field: PauseField; onFocus: () => void }) {
  const [text, setText] = useState(field.value);
  const [saved, setSaved] = useState(field.value);
  if (saved !== field.value) {
    setSaved(field.value);
    setText(field.value);
  }
  return <input className={styles.field} aria-label={label} aria-describedby="pause-help" data-pause-input
    value={text} readOnly={field.readOnly} maxLength={field.maxLength} autoComplete="off" spellCheck={false} enterKeyHint="done"
    onFocus={event => { event.currentTarget.select(); onFocus(); }}
    onChange={event => setText(event.target.value)}
    onBlur={() => { if (field.onCommit) setText(field.onCommit(text)); }}
    onKeyDown={event => {
      if (event.key !== "Enter" || isComposing(event)) return;
      // Otherwise the same press would also click the button that takes focus.
      event.preventDefault();
      leaveField(event.currentTarget);
    }} />;
}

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

      <section className={`${styles.menu} ${(tab === "Graphics" || rows.length > 7) && !confirming ? styles.dense : ""}`} aria-label="Pause actions">
        {!confirming && <nav className={styles.sections} aria-label="Pause menu sections">
          {PAUSE_TABS.map(t => <button key={t} type="button"
            aria-pressed={tab === t} onClick={() => props.setTab(t)}>{t === "Race" ? "Drive" : t}</button>)}
        </nav>}
        {question && <p className={styles.confirmation}>{question.text}</p>}
        {!confirming && props.message && <p className={styles.confirmation}>{props.message}</p>}
        <div className={styles.rows} aria-label={confirming ? "Confirm" : `${tab} options`}>
          {rows.map((row, i) => <div key={rowId(row)} data-row={rowId(row)} className={`${styles.row} ${active === i ? styles.selected : ""} ${row.input ? styles.withField : ""}`}
            // Not mouseenter: rows scrolling under a still pointer would steal the keyboard selection.
            onMouseMove={() => { if (active !== i) props.setActive(i); }}>
            <button type="button" data-pause-row={i} className={styles.action} aria-disabled={row.unavailable || undefined}
              onFocus={() => props.setActive(i)} onClick={row.run} aria-describedby={row.isCycler ? `pause-value-${i} pause-help` : "pause-help"}>
              {row.label}
              {/* The space keeps the words apart in the name of the button. */}
              {row.note && <> <span className={styles.note}>{row.note}</span></>}
            </button>
            {row.input && <Field label={row.label} field={row.input} onFocus={() => props.setActive(i)} />}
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
    <p className="sr-only" role="status">{props.news}</p>
    {props.children}
  </div>;
}
