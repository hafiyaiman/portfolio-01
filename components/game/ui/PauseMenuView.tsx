"use client";

import { useState, type KeyboardEvent, type KeyboardEventHandler, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { Board } from "./Board";
import { inputHints } from "./inputHints";
import { MapCredits } from "./MapCredits";
import { rowId } from "./friendsRows";
import { useTouch } from "./useTouch";
import menu from "./menu.module.css";
import styles from "./RacingPauseMenu.module.css";

export const PAUSE_TABS = ["Drive", "Friends", "Leaderboard", "Graphics", "Audio", "Controls"] as const;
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
  /** Stands in front of the label, on a leaderboard. */
  place?: number;
  /** The player's own row on a leaderboard. */
  own?: boolean;
  /** Short text at the end of the row. */
  note?: string;
  label: string; value?: string; isCycler?: boolean; help: string;
  run: () => void; prev?: () => void; next?: () => void;
};

/** A step that has to be answered before the run is given up. */
export type PauseQuestion = { title: string; text: string; cancel: string };

type Props = {
  containerRef: RefObject<HTMLDivElement | null>;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
  /** Opened from the start screen: there is no run yet. */
  settingsOnly: boolean;
  title: string;
  tabs: readonly PauseTab[]; tab: PauseTab; setTab: (tab: PauseTab) => void;
  active: number; setActive: (index: number) => void; rows: PauseRow[];
  notice: string; score: number | null; controllerConnected: boolean;
  resume: () => void; question: PauseQuestion | null; children?: ReactNode;
  message?: string; news: string;
  /** Stands in the place of a list that has nothing in it yet. */
  empty?: string;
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
  return <input className={`${menu.field} ${styles.field}`} aria-label={label} aria-describedby="pause-help" data-pause-input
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
  const car = carOf(useGarageStore(state => state.build));
  const { tab, active, rows, question, settingsOnly } = props;
  const { keys } = inputHints(props.controllerConnected, useTouch());
  const leaving = question?.cancel ?? (settingsOnly ? "Back to the start" : "Resume driving");
  return <div ref={containerRef} className={`${styles.overlay} ${settingsOnly ? "" : styles.over}`} role="dialog" aria-modal="true"
    aria-labelledby="pause-title" tabIndex={-1} onKeyDown={props.onKeyDown}>
    <Board className={`${styles.sign} ${question ? styles.question : styles.pages}`} titleId="pause-title"
      title={question?.title ?? props.title}
      about={!question && !settingsOnly && <span className={styles.run}>{car.maker} {car.name}{props.score !== null && <><span className="sr-only">, </span><b>{Math.floor(props.score).toLocaleString("en-US")}</b> points</>}</span>}
      leave={{ label: leaving, run: props.resume, back: settingsOnly }}
      sections={question || props.tabs.length < 2 ? undefined : { label: "Menu pages", list: props.tabs.map(id => ({ id, label: id })), at: tab, go: id => props.setTab(id as PauseTab) }}
      foot={keys && <>
        <span className={styles.keys}><kbd>{keys.select}</kbd> Select</span>
        <span className={styles.keys}><kbd>{keys.confirm}</kbd> Confirm</span>
        {!question && props.tabs.length > 1 && <span className={styles.keys}><kbd>{keys.sections}</kbd> Page</span>}
        <span className={styles.keys}><kbd>{keys.back}</kbd> {question ? "Cancel" : settingsOnly ? "Back" : "Resume"}</span>
      </>}>
      <div className={`${menu.scroll} ${styles.main}`}>
        {question && <p className={`${menu.note} ${styles.message}`}>{question.text}</p>}
        {!question && props.message && <p className={`${menu.note} ${styles.message}`}>{props.message}</p>}
        <div className={menu.rows} role="group" aria-label={question ? "Confirm" : `${tab} options`}>
          {rows.map((row, i) => <div key={rowId(row)} data-row={rowId(row)}
            className={`${menu.row} ${styles.row} ${active === i ? `${menu.picked} ${styles.picked}` : ""} ${row.input ? styles.withField : ""} ${row.isCycler ? styles.stepping : ""} ${row.own ? styles.own : ""}`}
            // Not mouseenter: rows scrolling under a still pointer would steal the keyboard selection.
            onMouseMove={event => {
              if (active === i) return;
              props.setActive(i);
              // Enter goes to what has focus, so that has to be the yellow row.
              if (!(document.activeElement instanceof HTMLInputElement)) event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
            }}>
            <button type="button" data-pause-row={i} className={styles.action} aria-disabled={row.unavailable || undefined}
              onFocus={() => props.setActive(i)} onClick={row.run} aria-describedby={row.isCycler ? `pause-value-${i} pause-help` : "pause-help"}>
              {row.place !== undefined && <><span className={styles.place}>{row.place}</span> </>}
              <span className={row.place !== undefined ? styles.driver : undefined}>{row.label}</span>
              {/* The space keeps the words apart in the name of the button. */}
              {row.note && <> <span className={styles.value}>{row.note}</span></>}
            </button>
            {row.input && <Field label={row.label} field={row.input} onFocus={() => props.setActive(i)} />}
            {row.isCycler && <div className={styles.stepper}>
              <button type="button" onFocus={() => props.setActive(i)} onClick={row.prev ?? row.run} aria-label={`Previous ${row.label}`}><ChevronLeft size={20} aria-hidden="true" /></button>
              {/* One preset change updates several rows; announce only the selected one. */}
              <span id={`pause-value-${i}`} aria-live={active === i ? "polite" : "off"}>{row.value}</span>
              <button type="button" onFocus={() => props.setActive(i)} onClick={row.next ?? row.run} aria-label={`Next ${row.label}`}><ChevronRight size={20} aria-hidden="true" /></button>
            </div>}
          </div>)}
        </div>
        {!question && props.empty && <p className={styles.empty}>{props.empty}</p>}
        {tab === "Drive" && !question && <div className={styles.more}>
          <Link href="/" className={menu.link}>Exit to portfolio</Link>
          <a href="/models/CREDITS.md" target="_blank" rel="noreferrer" className={menu.link}>Credits</a>
          <MapCredits className={menu.credits} />
        </div>}
      </div>
      <p id="pause-help" className={`${menu.note} ${styles.help}`} role="status">{props.notice || rows[active]?.help}</p>
    </Board>
    <p className="sr-only" role="status">{props.news}</p>
    {props.children}
  </div>;
}
