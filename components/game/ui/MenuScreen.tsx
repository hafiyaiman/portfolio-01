"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { RaceInvitation } from "../race/RaceInvitation";
import { useGameStore } from "../stores/useGameStore";
import { Board, type Section } from "./Board";
import { inputHints } from "./inputHints";
import { closeScreens } from "./menuStore";
import { useStage } from "./stage";
import { followPointer, useMenuKeys } from "./useMenuKeys";
import { usePad } from "./usePad";
import { useTouch } from "./useTouch";
import menu from "./menu.module.css";
import styles from "./Screens.module.css";

/** Closes every menu and drives on. */
export function resume() {
  closeScreens();
  useGameStore.getState().setPaused(false);
}

type Props = {
  title: string; about?: ReactNode;
  /** What Back does, and what the button for it is called. */
  onBack: () => void; back?: string;
  /** Leaves a menu rather than going back to one. */
  closes?: boolean;
  sections?: { label: string; list: readonly Section[]; at: string; go: (id: string) => void };
  recover?: () => void;
  size?: "page" | "wide" | "question";
  /** What Back does, in the line of keys. */
  backHint?: string;
  children: ReactNode;
};

/** A menu on its sign, over the poster of Home or over the stopped road. */
export function MenuScreen({ title, about, onBack, back = "Back", closes = false, sections, recover, size = "page", backHint = back, children }: Props) {
  const root = useRef<HTMLDivElement>(null), road = useStage(state => state.stage === "drive");
  const { keys } = inputHints(usePad().connected, useTouch());
  useMenuKeys(root, onBack, {
    recover, ...(road && { start: resume }),
    ...(sections && { page: (by: 1 | -1) => {
      const { list, at, go } = sections;
      go(list[(list.findIndex(({ id }) => id === at) + by + list.length) % list.length].id);
    } }),
  });
  useEffect(() => {
    const first = root.current?.querySelector<HTMLElement>("[data-first]");
    (first ?? root.current)?.focus({ preventScroll: true });
    // The button that led away may be further down a low screen.
    first?.scrollIntoView({ block: "nearest" });
  }, []);
  return <div ref={root} className={`${styles.overlay} ${road ? styles.over : ""}`} role="dialog" aria-modal="true" aria-labelledby="menu-title" tabIndex={-1} onMouseMove={followPointer}>
    <RaceInvitation />
    <Board className={`${styles.sign} ${styles[size]}`} title={title} titleId="menu-title" about={about} leave={{ label: back, run: onBack, back: !closes }} sections={sections}
      foot={keys && <>
        <span className={styles.keys}><kbd>{keys.select}</kbd> Select</span>
        <span className={styles.keys}><kbd>{keys.confirm}</kbd> Confirm</span>
        {sections && <span className={styles.keys}><kbd>{keys.sections}</kbd> Page</span>}
        <span className={styles.keys}><kbd>{keys.back}</kbd> {backHint}</span>
      </>}>
      <div className={`${menu.scroll} ${styles.main}`}>{children}</div>
    </Board>
  </div>;
}
