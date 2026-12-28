"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { keepSelection, rowId, type Selection } from "./friendsRows";
import menu from "./menu.module.css";
import styles from "./Screens.module.css";

export type RowField = {
  value: string;
  /** Without these the text can only be read and selected. */
  readOnly?: boolean; maxLength?: number;
  /** Returns the text that is kept. */
  onCommit?: (value: string) => string;
};
export type MenuRow = {
  /** Tells rows with the same label apart. */
  id?: string;
  input?: RowField;
  /** Can be selected and read about, but not chosen. */
  unavailable?: boolean;
  /** Short text at the end of the row. */
  note?: string;
  label: string; value?: string; isCycler?: boolean; help: string;
  run: () => void; prev?: () => void; next?: () => void;
};

function Field({ label, field, onFocus }: { label: string; field: RowField; onFocus: () => void }) {
  const [text, setText] = useState(field.value);
  const [saved, setSaved] = useState(field.value);
  if (saved !== field.value) {
    setSaved(field.value);
    setText(field.value);
  }
  return <input className={`${menu.field} ${styles.field}`} aria-label={label} aria-describedby="menu-help"
    value={text} readOnly={field.readOnly} maxLength={field.maxLength} autoComplete="off" spellCheck={false} enterKeyHint="done"
    onFocus={event => { event.currentTarget.select(); onFocus(); }}
    onChange={event => setText(event.target.value)}
    onBlur={() => { if (field.onCommit) setText(field.onCommit(text)); }}
    onKeyDown={event => {
      // Safari ends a composition with an ordinary Enter that only the old key code gives away.
      if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
      // Otherwise the same press would also click the button that takes focus.
      event.preventDefault();
      event.currentTarget.closest("[data-row]")?.querySelector<HTMLElement>("[data-item]")?.focus();
    }} />;
}

type Props = {
  rows: MenuRow[]; label: string;
  /** Stands in for the help of the selected row. */
  notice?: string;
  /** Another row was gone to. */
  turned?: () => void;
  /** The row to begin with. */
  from?: string;
  /** Something else on the screen is the first choice: no row is yellow before it is gone to, and no help is shown. */
  aside?: boolean;
};

/** Rows to choose or to turn, with a line of help below them. */
export function RowList({ rows, label, notice, turned, from, aside = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Selection>({ id: from ?? null, index: 0 }), [inside, setInside] = useState(false);
  // The selected row keeps its place while others come and go.
  const kept = keepSelection(selection, rows.map(rowId));
  if (kept.id !== selection.id || kept.index !== selection.index) setSelection(kept);
  const active = kept.index;
  const select = (index: number) => {
    if (index === active) return;
    setSelection({ id: null, index });
    turned?.();
  };

  // A row that goes away takes the focus with it.
  useEffect(() => {
    if (aside || !inside) return;
    const check = setTimeout(() => {
      if (document.activeElement === document.body) root.current?.querySelectorAll<HTMLElement>("[data-item]")[active]?.focus({ preventScroll: true });
    });
    return () => clearTimeout(check);
  }, [active, rows, aside, inside]);

  return <>
    <div ref={root} className={menu.rows} role="group" aria-label={label} onFocus={() => setInside(true)}
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setInside(false); }}>
      {rows.map((row, i) => <div key={rowId(row)} data-row={rowId(row)} data-stepper={row.isCycler || undefined}
        className={`${menu.row} ${styles.row} ${active === i && (inside || !aside) ? `${menu.picked} ${styles.picked}` : ""} ${row.input ? styles.withField : ""} ${row.isCycler ? styles.stepping : ""}`}>
        <button type="button" data-item data-first={!aside && active === i || undefined} className={styles.action} aria-disabled={row.unavailable || undefined}
          onFocus={() => select(i)} onClick={row.run} aria-describedby={row.isCycler ? `menu-value-${i} menu-help` : "menu-help"}>
          <span>{row.label}</span>
          {/* The space keeps the words apart in the name of the button. */}
          {row.note && <> <span className={styles.value}>{row.note}</span></>}
        </button>
        {row.input && <Field label={row.label} field={row.input} onFocus={() => select(i)} />}
        {row.isCycler && <div className={styles.stepper}>
          <button type="button" data-turn="-1" onFocus={() => select(i)} onClick={row.prev ?? row.run} aria-label={`Previous ${row.label}`}><ChevronLeft size={20} aria-hidden="true" /></button>
          {/* One change of quality updates several rows; only the selected one is read aloud. */}
          <span id={`menu-value-${i}`} aria-live={active === i ? "polite" : "off"}>{row.value}</span>
          <button type="button" data-turn="1" onFocus={() => select(i)} onClick={row.next ?? row.run} aria-label={`Next ${row.label}`}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>}
      </div>)}
    </div>
    <p id="menu-help" className={`${menu.note} ${styles.help}`} role="status" hidden={aside && !notice}>{notice || (aside ? "" : rows[active]?.help)}</p>
  </>;
}
